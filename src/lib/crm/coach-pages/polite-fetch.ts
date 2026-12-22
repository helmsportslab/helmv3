/**
 * Reads public web pages the way the sites ask for it: robots.txt is honoured with its delay, a site gets one request
 * at a time with a pause after it, and one that refuses is not asked again. It says it is a reader and nothing else:
 * no name, no address, nobody's product.
 *
 * Every address is checked to be a public one right before it is opened, redirects and robots.txt included. One gap is
 * left: the name is looked up once for the check and again by the connection, so a site whose DNS answer changes in
 * between could still lead inside. Closing it means pinning the address, which Node's fetch can't do by itself.
 */
import { isSafePushEndpointShape, resolvesToPublicHost } from '@/lib/security/ssrf';

export const AGENT = 'Mozilla/5.0 (compatible; staff-page-reader/1.0)';
const AGENT_NAME = 'staff-page-reader';
const PAUSE_MS = 2_000;
const TIMEOUT_MS = 15_000;
/** The biggest staff directories are about 3 MB. */
const MAX_BYTES = 5_000_000;
const MAX_REDIRECTS = 5;
/** No real page has a longer address. */
const MAX_URL = 2_000;
/** A request that can't be answered before the run is over isn't started. */
const LEAST_MS = 1_000;

export type WhyNot =
  /** robots.txt asks readers to stay away from it. */
  | 'robots'
  /** 401, 403, 429 or 503: the site doesn't want this. */
  | 'refused'
  | 'missing'
  | 'unreachable'
  /** The site's own delay would run past the time there is. */
  | 'no_time';

/** `cut`: the page is bigger than is read, so what isn't on it may be further down. */
export type Read = { url: string; html: string; cut?: true } | { why: WhyNot };

export interface PageReader {
  read: (url: string, until: number) => Promise<Read>;
}

export interface Tools {
  fetch: typeof fetch;
  now: () => number;
  sleep: (ms: number) => Promise<void>;
  /** Whether a name points at the public internet. */
  isPublic: (host: string) => Promise<boolean>;
}

const TOOLS: Tools = {
  fetch: (...args) => fetch(...args),
  now: () => Date.now(),
  sleep: (ms) => new Promise((done) => setTimeout(done, ms)),
  isPublic: resolvesToPublicHost,
};

interface Rules {
  allows: (path: string) => boolean;
  delayMs: number;
}

/** The group for this reader by name, else the one for everybody. The longest rule that fits decides, and a tie allows. */
export function readRobots(text: string): Rules {
  const groups: Array<{ agents: string[]; rules: Array<{ allow: boolean; path: string }>; delay: number | null }> = [];
  let naming = false;
  for (const raw of text.split(/\r\n|\r|\n/, 5_000)) {
    const line = raw.slice(0, 500).split('#', 1)[0]!.trim();
    const colon = line.indexOf(':');
    if (colon < 1) continue;
    const field = line.slice(0, colon).trim().toLowerCase();
    const value = line.slice(colon + 1).trim();
    if (field === 'user-agent') {
      if (!naming) groups.push({ agents: [], rules: [], delay: null });
      groups.at(-1)!.agents.push(value.toLowerCase());
      naming = true;
      continue;
    }
    naming = false;
    const group = groups.at(-1);
    if (!group) continue;
    if ((field === 'allow' || field === 'disallow') && value) group.rules.push({ allow: field === 'allow', path: value });
    if (field === 'crawl-delay' && Number(value) >= 0) group.delay = Number(value);
  }
  const named = groups.filter((group) => group.agents.some((agent) => agent !== '*' && agent !== '' && AGENT_NAME.startsWith(agent)));
  const mine = named.length > 0 ? named : groups.filter((group) => group.agents.includes('*'));
  const rules = mine.flatMap((group) => group.rules);
  return {
    delayMs: Math.max(PAUSE_MS, ...mine.map((group) => (group.delay ?? 0) * 1_000)),
    allows: (path) => {
      let best: { allow: boolean; length: number } | null = null;
      for (const rule of rules) {
        if (!fitsRule(path, rule.path)) continue;
        if (!best || rule.path.length > best.length || (rule.path.length === best.length && rule.allow)) best = { allow: rule.allow, length: rule.path.length };
      }
      return best?.allow ?? true;
    },
  };
}

/** `*` is anything and a last `$` is the end. Walks the parts, so a rule full of stars can't hang it. */
function fitsRule(path: string, rule: string): boolean {
  const ends = rule.endsWith('$');
  const parts = (ends ? rule.slice(0, -1) : rule).split('*');
  if (!path.startsWith(parts[0]!)) return false;
  let at = parts[0]!.length;
  for (const [i, part] of parts.slice(1).entries()) {
    const isLast = i === parts.length - 2;
    const found = ends && isLast ? path.length - part.length : path.indexOf(part, at);
    if (found < at || !path.startsWith(part, found)) return false;
    at = found + part.length;
  }
  return !ends || at === path.length;
}

async function readText(response: Response): Promise<{ text: string; cut: boolean }> {
  const body = response.body?.getReader();
  if (!body) return { text: '', cut: false };
  const decoder = new TextDecoder();
  let text = '';
  let size = 0;
  for (;;) {
    const { done, value } = await body.read();
    if (done) return { text: text + decoder.decode(), cut: false };
    size += value.byteLength;
    text += decoder.decode(value, { stream: true });
    if (size > MAX_BYTES) {
      await body.cancel();
      return { text, cut: true };
    }
  }
}

const REFUSALS = new Set([401, 403, 429, 503]);

/** A page that only asks whether you are a person. It is a no, and it is not worked around. */
function isChallenge(response: Response, html: string): boolean {
  return response.headers.has('x-amzn-waf-action') || (html.length < 10_000 && /awsWafCookie|_Incapsula_Resource|cf-chl-|sgcaptcha/i.test(html));
}

interface Site {
  /** Everything asked of it, one after another. */
  line: Promise<unknown>;
  rules: Rules | null;
  /** When it may be asked again. */
  freeAt: number;
  refused: boolean;
}

/** One of these for a whole run, so two schools on one site still take turns. */
export function createReader(tools: Partial<Tools> = {}): PageReader {
  const { fetch: get, now, sleep, isPublic } = { ...TOOLS, ...tools };
  const sites = new Map<string, Site>();
  const siteOf = (host: string) => {
    const known = sites.get(host) ?? { line: Promise.resolve(), rules: null, freeAt: 0, refused: false };
    sites.set(host, known);
    return known;
  };

  const isOver = (until: number) => now() + LEAST_MS > until;
  const ask = (url: string, until: number) =>
    get(url, { headers: { 'user-agent': AGENT, accept: 'text/html,application/xhtml+xml' }, redirect: 'manual', signal: AbortSignal.timeout(Math.max(1, Math.min(TIMEOUT_MS, until - now()))) });

  /** RFC 9309: no robots.txt means no rules, and one that can't be read means stay away. */
  async function rulesOf(host: string, site: Site, until: number): Promise<Rules | WhyNot> {
    if (site.rules) return site.rules;
    let url = `https://${host}/robots.txt`;
    for (let hop = 0; hop <= MAX_REDIRECTS; hop += 1) {
      if (isOver(until)) return 'no_time';
      const response = await ask(url, until);
      const to = response.status >= 300 && response.status < 400 ? response.headers.get('location') : null;
      if (to) {
        const next = safeUrl(to, url);
        if (!next || !(await isPublic(next.hostname))) return 'unreachable';
        url = next.href;
        continue;
      }
      if (REFUSALS.has(response.status)) return 'refused';
      if (response.status >= 500) return 'unreachable';
      site.rules = readRobots(response.ok ? (await readText(response)).text.slice(0, 500_000) : '');
      // It was a request like any other, so the first page waits its turn, too.
      site.freeAt = now() + site.rules.delayMs;
      return site.rules;
    }
    return 'unreachable';
  }

  async function readOne(url: URL, until: number): Promise<Read | { to: URL }> {
    const site = siteOf(url.host);
    if (site.refused) return { why: 'refused' };
    try {
      if (!(await isPublic(url.hostname))) return { why: 'unreachable' };
      const rules = await rulesOf(url.host, site, until);
      if (typeof rules === 'string') {
        site.refused = rules === 'refused';
        return { why: rules };
      }
      if (!rules.allows(url.pathname + url.search)) return { why: 'robots' };
      const wait = site.freeAt - now();
      if (isOver(until - Math.max(wait, 0))) return { why: 'no_time' };
      if (wait > 0) await sleep(wait);
      const response = await ask(url.href, until);
      site.freeAt = now() + rules.delayMs;
      if (REFUSALS.has(response.status)) {
        site.refused = true;
        return { why: 'refused' };
      }
      const to = response.status >= 300 && response.status < 400 ? response.headers.get('location') : null;
      if (to) {
        const next = safeUrl(to, url.href);
        return next ? { to: next } : { why: 'unreachable' };
      }
      if (response.status >= 500) return { why: 'unreachable' };
      if (!response.ok || !/html/i.test(response.headers.get('content-type') ?? 'text/html')) return { why: 'missing' };
      const { text: html, cut } = await readText(response);
      if (isChallenge(response, html)) {
        site.refused = true;
        return { why: 'refused' };
      }
      return { url: url.href, html, ...(cut ? { cut } : {}) };
    } catch {
      // A time-out, a broken certificate or a name that no longer exists. It is tried again when it is next due.
      return { why: isOver(until) ? 'no_time' : 'unreachable' };
    }
  }

  return {
    async read(address, until) {
      let url = safeUrl(address);
      for (let hop = 0; url && hop <= MAX_REDIRECTS; hop += 1) {
        const site = siteOf(url.host);
        const target = url;
        const turn = site.line.then(() => readOne(target, until));
        site.line = turn;
        const answer = await turn;
        if (!('to' in answer)) return answer;
        url = answer.to;
      }
      return { why: 'unreachable' };
    },
  };
}

/** Always https, and never an inside address, a port or a sign-in. */
function safeUrl(address: string, from?: string): URL | null {
  try {
    const url = new URL(address, from);
    if (url.protocol === 'http:') url.protocol = 'https:';
    url.hash = '';
    return url.port || url.username || url.password || url.href.length > MAX_URL || !url.hostname.includes('.') || !isSafePushEndpointShape(url.href) ? null : url;
  } catch {
    return null;
  }
}
