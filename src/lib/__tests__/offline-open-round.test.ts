// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';

/**
 * APP-C04: the iPhone app opened with no signal shows the bundled offline page. It now asks the app which round was
 * open and says so, and goes back to that round, not Home, when signal returns.
 */
const html = readFileSync(join(process.cwd(), 'public/offline.html'), 'utf8');
const script = html.match(/<script>([\s\S]*?)<\/script>/)![1]!;
const ID = '7f0c1d9e-1111-4222-8333-444455556666';
const HOME = 'https://helmsportslabs.com/golf/dashboard';

type Answer = Record<string, unknown> | Error | undefined;

async function open(answer: Answer, protocol = 'capacitor:') {
  document.body.innerHTML = html.match(/<body>([\s\S]*?)<script>/)![1]!;
  const location = { protocol, hostname: protocol === 'https:' ? 'helmsportslabs.com' : 'localhost', replace: vi.fn(), reload: vi.fn() };
  const listeners: Record<string, () => void> = {};
  const nativePromise = vi.fn(() => (answer instanceof Error ? Promise.reject(answer) : Promise.resolve(answer ?? {})));
  const win = {
    addEventListener: (name: string, fn: () => void) => { listeners[name] = fn; },
    Capacitor: answer === undefined ? undefined : { nativePromise },
  };
  const retry = new Function('window', 'location', 'document', `${script}\nreturn helmRetry;`)(win, location, document) as () => void;
  await Promise.resolve();
  await Promise.resolve();
  await Promise.resolve();
  return { location, retry, online: () => listeners.online!(), nativePromise, title: document.querySelector('h1')!.textContent, text: document.querySelector('.lede')!.textContent };
}

afterEach(() => {
  document.body.innerHTML = '';
});

describe('offline page with a round open', () => {
  it('names the course and hole, and says the round is saved', async () => {
    const page = await open({ roundId: ID, course: 'Pine Hollow', hole: 7 });
    expect(page.nativePromise).toHaveBeenCalledWith('HelmOpenRound', 'read', {});
    expect(page.title).toBe('Your round is saved');
    expect(page.text).toContain('Pine Hollow');
    expect(page.text).toContain('hole 7');
  });

  it('signal back, or Try again, goes to that round', async () => {
    const page = await open({ roundId: ID, course: 'Pine Hollow', hole: 7 });
    page.online();
    expect(page.location.replace).toHaveBeenLastCalledWith(`${HOME}/rounds/continue/${ID}`);
    page.retry();
    expect(page.location.replace).toHaveBeenCalledTimes(2);
  });

  it('a round started with no signal goes to the page that restores it', async () => {
    const page = await open({ course: 'Pine Hollow', hole: 2 });
    page.retry();
    expect(page.location.replace).toHaveBeenCalledWith(`${HOME}/rounds/new`);
  });

  it('with no course name it still reads as a sentence', async () => {
    const page = await open({ roundId: ID, hole: 3 });
    expect(page.text).not.toMatch(/undefined|null| at \./);
    expect(page.text).toContain('hole 3');
  });

  it('course text is text, never markup, and a bad id never becomes an address', async () => {
    const page = await open({ roundId: '../../admin', course: '<img src=x>', hole: 4 });
    expect(document.querySelector('img')).toBeNull();
    page.retry();
    expect(page.location.replace).toHaveBeenCalledWith(HOME);
  });
});

describe('offline page with no round open is as before', () => {
  it.each([['nothing kept', {}], ['an older app', new Error('UNIMPLEMENTED')], ['no app bridge', undefined]] as [string, Answer][])('%s', async (_name, answer) => {
    const page = await open(answer);
    expect(page.title).toBe("You're offline");
    page.retry();
    expect(page.location.replace).toHaveBeenCalledWith(HOME);
  });

  it('on the web it reloads the page it stands on and asks nothing', async () => {
    const page = await open({ roundId: ID, course: 'Pine Hollow', hole: 7 }, 'https:');
    expect(page.nativePromise).not.toHaveBeenCalled();
    page.retry();
    expect(page.location.reload).toHaveBeenCalled();
  });
});
