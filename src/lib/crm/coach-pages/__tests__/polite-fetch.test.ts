import { describe, expect, it } from 'vitest';
import { AGENT, createReader, readRobots } from '../polite-fetch';

/** A site made of canned answers. Time moves only when something waits. */
function web(pages: Record<string, { status?: number; body?: string; to?: string; type?: string } | 'down'>, isPublic: (host: string) => boolean = () => true) {
  const asked: Array<{ url: string; at: number }> = [];
  let clock = 0;
  let open = 0;
  let mostOpen = 0;
  const reader = createReader({
    now: () => clock,
    sleep: async (ms) => { clock += ms; },
    isPublic: async (host) => isPublic(host),
    fetch: (async (url: string, init: RequestInit) => {
      expect((init.headers as Record<string, string>)['user-agent']).toBe(AGENT);
      asked.push({ url, at: clock });
      open += 1;
      mostOpen = Math.max(mostOpen, open);
      await Promise.resolve();
      open -= 1;
      const page = pages[url] ?? (url.endsWith('/robots.txt') ? { status: 404 } : { status: 404 });
      if (page === 'down') throw new TypeError('fetch failed');
      return new Response(page.body ?? '', { status: page.to ? 302 : page.status ?? 200, headers: { 'content-type': page.type ?? 'text/html', ...(page.to ? { location: page.to } : {}) } });
    }) as unknown as typeof fetch,
  });
  return { read: (url: string, until = 1e9) => reader.read(url, until), asked, urls: () => asked.map((a) => a.url), mostOpen: () => mostOpen };
}

const HOST = 'https://golf.example.edu';

it('says nothing about who is reading', () => expect(AGENT).not.toMatch(/helm|@|golf/i));

describe('robots.txt', () => {
  const rules = (text: string) => readRobots(text);
  it('takes the longest rule that fits, and a tie allows', () => {
    const r = rules('User-agent: *\nDisallow: /staff\nAllow: /staff-directory\nDisallow: /*.pdf$\nDisallow: /a\nAllow: /a');
    expect([r.allows('/staff/1'), r.allows('/staff-directory'), r.allows('/x/y.pdf'), r.allows('/x/y.pdf?z'), r.allows('/a'), r.allows('/')]).toEqual([false, true, false, true, true, true]);
  });
  it('follows the group for everybody, unless one names it', () => {
    expect(rules('User-agent: Otherbot\nDisallow: /\n\nUser-agent: *\nDisallow:').allows('/x')).toBe(true);
    expect(rules('User-agent: a\nUser-agent: *\nDisallow: /x').allows('/x')).toBe(false);
    expect(rules('User-agent: *\nDisallow:\n\nUser-agent: Staff-Page-Reader\nDisallow: /').allows('/x')).toBe(false);
  });
  it('waits as long as it asks, and never less than two seconds', () => {
    expect(rules('User-agent: *\nCrawl-delay: 30').delayMs).toBe(30_000);
    expect(rules('').delayMs).toBe(2_000);
  });
  it('is quick with a rule full of stars', () => {
    const start = Date.now();
    rules(`User-agent: *\nDisallow: /${'*a'.repeat(5_000)}b$`).allows(`/${'a'.repeat(20_000)}`);
    expect(Date.now() - start).toBeLessThan(500);
  });
});

describe('reading', () => {
  it('asks for robots.txt once, then for one page at a time with the pause between', async () => {
    const site = web({ [`${HOST}/robots.txt`]: { body: 'User-agent: *\nCrawl-delay: 30' }, [`${HOST}/a`]: { body: 'A' }, [`${HOST}/b`]: { body: 'B' } });
    expect(await Promise.all([site.read(`${HOST}/a`), site.read(`${HOST}/b`)])).toEqual([{ url: `${HOST}/a`, html: 'A' }, { url: `${HOST}/b`, html: 'B' }]);
    expect(site.asked).toEqual([{ url: `${HOST}/robots.txt`, at: 0 }, { url: `${HOST}/a`, at: 30_000 }, { url: `${HOST}/b`, at: 60_000 }]);
    expect(site.mostOpen()).toBe(1);
  });

  it('leaves alone what robots.txt closes', async () => {
    const site = web({ [`${HOST}/robots.txt`]: { body: 'User-agent: *\nDisallow: /' } });
    expect(await site.read(`${HOST}/a`)).toEqual({ why: 'robots' });
    expect(site.urls()).toEqual([`${HOST}/robots.txt`]);
  });

  it.each([401, 403, 429, 503])('never asks again after a %i', async (status) => {
    const site = web({ [`${HOST}/a`]: { status } });
    expect(await site.read(`${HOST}/a`)).toEqual({ why: 'refused' });
    expect(await site.read(`${HOST}/b`)).toEqual({ why: 'refused' });
    expect(site.urls()).toEqual([`${HOST}/robots.txt`, `${HOST}/a`]);
  });

  it('takes a page that asks whether you are a person as a no', async () => {
    const site = web({ [`${HOST}/a`]: { body: '<html><script>window.awsWafCookieDomainList = [];</script></html>' } });
    expect(await site.read(`${HOST}/a`)).toEqual({ why: 'refused' });
    expect(await site.read(`${HOST}/b`)).toEqual({ why: 'refused' });
    expect(site.urls()).toEqual([`${HOST}/robots.txt`, `${HOST}/a`]);
  });

  it('stays away when robots.txt itself is refused or broken', async () => {
    expect(await web({ [`${HOST}/robots.txt`]: { status: 403 } }).read(`${HOST}/a`)).toEqual({ why: 'refused' });
    const broken = web({ [`${HOST}/robots.txt`]: { status: 500 } });
    expect(await broken.read(`${HOST}/a`)).toEqual({ why: 'unreachable' });
    expect(broken.urls()).toEqual([`${HOST}/robots.txt`]);
  });

  it('follows a page that moved, and asks the new site for its rules', async () => {
    const site = web({ [`${HOST}/a`]: { to: 'http://sports.example.org/team' }, 'https://sports.example.org/robots.txt': { body: 'User-agent: *\nDisallow: /team' } });
    expect(await site.read(`${HOST}/a`)).toEqual({ why: 'robots' });
    expect(site.urls()).toEqual([`${HOST}/robots.txt`, `${HOST}/a`, 'https://sports.example.org/robots.txt']);
  });

  it('never goes round in circles, or inside', async () => {
    expect(await web({ [`${HOST}/a`]: { to: '/a' } }).read(`${HOST}/a`)).toEqual({ why: 'unreachable' });
    const inside = web({ [`${HOST}/a`]: { to: 'https://admin.example.net/' } }, (host) => host !== 'admin.example.net');
    expect(await inside.read(`${HOST}/a`)).toEqual({ why: 'unreachable' });
    expect(inside.urls()).not.toContain('https://admin.example.net/');
    const rules = web({ [`${HOST}/robots.txt`]: { to: 'https://admin.example.net/robots.txt' } }, (host) => host !== 'admin.example.net');
    expect(await rules.read(`${HOST}/a`)).toEqual({ why: 'unreachable' });
    expect(rules.urls()).toEqual([`${HOST}/robots.txt`]);
    for (const to of ['http://169.254.169.254/latest', 'https://10.0.0.1/', 'https://[::1]/', 'file:///etc/passwd', 'https://a:b@golf.example.edu/', 'https://:b@golf.example.edu/', `https://golf.example.edu/${'a'.repeat(3_000)}`]) {
      const sent = web({ [`${HOST}/a`]: { to } });
      expect(await sent.read(`${HOST}/a`)).toEqual({ why: 'unreachable' });
      expect(sent.urls()).toEqual([`${HOST}/robots.txt`, `${HOST}/a`]);
    }
    const none = web({});
    for (const url of ['http://169.254.169.254/x', 'http://localhost/x', 'https://golf.example.edu:8443/x', 'file:///etc/passwd', 'https://a:b@golf.example.edu/', 'https://:b@golf.example.edu/']) expect(await none.read(url)).toEqual({ why: 'unreachable' });
    expect(none.asked).toEqual([]);
  });

  it('stops when the pause would run past the time there is', async () => {
    const site = web({ [`${HOST}/robots.txt`]: { body: 'User-agent: *\nCrawl-delay: 30' }, [`${HOST}/a`]: { body: 'A' } });
    await site.read(`${HOST}/a`, 50_000);
    expect(await site.read(`${HOST}/b`, 50_000)).toEqual({ why: 'no_time' });
    expect(site.urls()).toHaveLength(2);
  });

  it('tells a page that isn’t there from a site that is down', async () => {
    expect(await web({}).read(`${HOST}/a`)).toEqual({ why: 'missing' });
    expect(await web({ [`${HOST}/a`]: { type: 'application/pdf' } }).read(`${HOST}/a`)).toEqual({ why: 'missing' });
    expect(await web({ [`${HOST}/a`]: 'down' }).read(`${HOST}/a`)).toEqual({ why: 'unreachable' });
  });

  it('keeps the pause on its way through a site’s own redirects', async () => {
    const site = web({ [`${HOST}/robots.txt`]: { body: 'User-agent: *\nCrawl-delay: 30' }, [`${HOST}/a`]: { to: '/b' }, [`${HOST}/b`]: { to: '/c' }, [`${HOST}/c`]: { body: 'C' } });
    expect(await site.read(`${HOST}/a`)).toEqual({ url: `${HOST}/c`, html: 'C' });
    expect(site.asked.map((a) => a.at)).toEqual([0, 30_000, 60_000, 90_000]);
  });

  it('starts nothing that can’t be answered in time, robots.txt and its redirects included', async () => {
    const pages = Object.fromEntries(Array.from({ length: 6 }, (_, n) => [`${HOST}/${n ? `robots${n}` : 'robots'}.txt`, { to: `/robots${n + 1}.txt` }]));
    const late = web(pages);
    expect(await late.read(`${HOST}/a`, 500)).toEqual({ why: 'no_time' });
    expect(late.asked).toEqual([]);
    // 14 seconds a hop, asked for with 20 left: the second hop is the last.
    let clock = 0;
    let asked = 0;
    const slow = createReader({ now: () => clock, sleep: async (ms) => { clock += ms; }, isPublic: async () => true, fetch: (async () => { clock += 14_000; asked += 1; return new Response(null, { status: 302, headers: { location: `/robots${asked}.txt` } }); }) as unknown as typeof fetch });
    expect(await slow.read(`${HOST}/a`, 20_000)).toEqual({ why: 'no_time' });
    expect([asked, clock]).toEqual([2, 28_000]);
  });

  it('says when a page was too big to read to its end', async () => {
    const site = web({ [`${HOST}/a`]: { body: 'a'.repeat(5_100_000) }, [`${HOST}/b`]: { body: 'b' } });
    expect(await site.read(`${HOST}/a`)).toMatchObject({ cut: true });
    expect(await site.read(`${HOST}/b`)).not.toHaveProperty('cut');
  });
});
