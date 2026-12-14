import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LAUNCH_CEILING_MS, LAUNCH_MARK_ATTR } from '@/lib/native/helm-launch';
import { SPLASH_HIDE_SCRIPT, SPLASH_MIN_MS } from '../SplashHide';

/**
 * A15 and the launch hand-off (owner, 2026-12-13: "Turn and hand-off"). SplashHide's inline script is the page's side:
 * with the app's launch overlay (the HelmLaunch plugin) it reports the page painted and, on sign in, the lockup mark's
 * rect, keeping that mark hidden until the overlay says its own copy sits on it; on binaries from before the overlay it
 * hides the SplashScreen splash after 2s as before. In a browser it does nothing.
 */

const run = () => new Function(SPLASH_HIDE_SCRIPT)();
type Win = { Capacitor?: unknown; __helmLaunch?: string };
const win = window as unknown as Win;
const root = document.documentElement;

/** Microtasks, then a frame, a few times: enough for the script's promise chain to move one step per frame. */
async function frames(count: number) {
  for (let i = 0; i < count; i++) {
    for (let j = 0; j < 10; j++) await Promise.resolve();
    vi.advanceTimersToNextFrame();
  }
  for (let j = 0; j < 10; j++) await Promise.resolve();
}

/** A deferred promise the test resolves when it decides the native side answers. */
function deferred<T>() {
  let resolve!: (v: T) => void;
  let reject!: (e: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

function lockupMark(rect = { left: 24, top: 300, width: 28, height: 28 }) {
  document.body.innerHTML = '<div class="ch-au-lockup__mark"><svg class="ch-helm-mark"></svg><span>Golf<b>Helm</b></span></div>';
  const svg = document.querySelector('.ch-helm-mark') as SVGElement;
  svg.getBoundingClientRect = () => ({ ...rect, right: rect.left + rect.width, bottom: rect.top + rect.height, x: rect.left, y: rect.top, toJSON() {} }) as DOMRect;
  return svg;
}

afterEach(() => {
  delete win.Capacitor;
  delete win.__helmLaunch;
  delete (document as { currentScript?: unknown }).currentScript;
  root.removeAttribute('data-ch-au-boot');
  root.removeAttribute(LAUNCH_MARK_ATTR);
  document.body.innerHTML = '';
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('Shell · splash hide on binaries before the launch overlay (A15)', () => {
  it('hides the SplashScreen splash on the second frame, never before 2s', () => {
    vi.useFakeTimers({ toFake: ['requestAnimationFrame', 'setTimeout'] });
    vi.spyOn(performance, 'now').mockReturnValue(500);
    const nativePromise = vi.fn(() => Promise.resolve());
    win.Capacitor = { isNativePlatform: () => true, nativePromise, PluginHeaders: [{ name: 'SplashScreen' }] };
    run();
    vi.advanceTimersByTime(SPLASH_MIN_MS - 500 - 1);
    expect(nativePromise).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    vi.advanceTimersToNextFrame();
    expect(nativePromise).not.toHaveBeenCalled();
    vi.advanceTimersToNextFrame();
    expect(nativePromise).toHaveBeenCalledWith('SplashScreen', 'hide', { fadeOutDuration: 250 });
  });

  it('past 2s already: the second frame', () => {
    vi.useFakeTimers({ toFake: ['requestAnimationFrame', 'setTimeout'] });
    vi.spyOn(performance, 'now').mockReturnValue(SPLASH_MIN_MS + 300);
    const nativePromise = vi.fn(() => Promise.resolve());
    win.Capacitor = { isNativePlatform: () => true, nativePromise };
    run();
    vi.advanceTimersByTime(0);
    vi.advanceTimersToNextFrame();
    expect(nativePromise).not.toHaveBeenCalled();
    vi.advanceTimersToNextFrame();
    expect(nativePromise).toHaveBeenCalledWith('SplashScreen', 'hide', { fadeOutDuration: 250 });
  });

  it('in a browser, or a bridge without the call: nothing, and nothing thrown', () => {
    expect(run).not.toThrow();
    const nativePromise = vi.fn();
    win.Capacitor = { isNativePlatform: () => false, nativePromise };
    expect(run).not.toThrow();
    win.Capacitor = { isNativePlatform: () => true };
    expect(run).not.toThrow();
    expect(nativePromise).not.toHaveBeenCalled();
  });

  it('a copy inside the /golf skeleton does nothing while the front-door cover hides it; sign in\'s own copy speaks', () => {
    vi.useFakeTimers({ toFake: ['requestAnimationFrame', 'setTimeout'] });
    vi.spyOn(performance, 'now').mockReturnValue(SPLASH_MIN_MS + 1);
    const nativePromise = vi.fn(() => Promise.resolve());
    win.Capacitor = { isNativePlatform: () => true, nativePromise };
    root.setAttribute('data-ch-au-boot', '');
    document.body.innerHTML = '<div data-ch-boot-skeleton><script id="sk"></script></div><main><script id="own"></script></main>';
    const as = (id: string) => Object.defineProperty(document, 'currentScript', { value: document.getElementById(id), configurable: true });
    as('sk');
    run();
    vi.advanceTimersByTime(0);
    vi.advanceTimersToNextFrame();
    vi.advanceTimersToNextFrame();
    expect(nativePromise).not.toHaveBeenCalled();
    as('own');
    run();
    vi.advanceTimersByTime(0);
    vi.advanceTimersToNextFrame();
    vi.advanceTimersToNextFrame();
    expect(nativePromise).toHaveBeenCalledTimes(1);
  });
});

describe('Shell · the launch hand-off (HelmLaunch)', () => {
  let calls: Array<[string, unknown]>;
  let answers: Record<string, () => Promise<unknown>>;

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['requestAnimationFrame', 'setTimeout', 'clearTimeout'] });
    calls = [];
    answers = {
      prepare: () => Promise.resolve({ active: true, captured: true }),
      handoff: () => Promise.resolve({ active: true, mode: 'glide' }),
      finish: () => Promise.resolve(),
    };
    const nativePromise = vi.fn((plugin: string, method: string, options?: unknown) => {
      calls.push([`${plugin}.${method}`, options]);
      return answers[method]?.() ?? Promise.resolve();
    });
    win.Capacitor = { isNativePlatform: () => true, nativePromise, PluginHeaders: [{ name: 'SplashScreen' }, { name: 'HelmLaunch' }] };
  });

  it('sign in: sends the mark\'s rect, hides the mark until the glide is done, shows it, then says finish', async () => {
    lockupMark();
    const glide = deferred<unknown>();
    answers.handoff = () => glide.promise;
    run();
    expect(win.__helmLaunch).toBe('pending');
    await frames(3);
    expect(calls[0]).toEqual(['HelmLaunch.prepare', { rect: { x: 24, y: 300, width: 28, height: 28 } }]);
    // Captured: the page's mark is hidden before the glide is asked for.
    await frames(1);
    expect(root.hasAttribute(LAUNCH_MARK_ATTR)).toBe(true);
    await frames(3);
    expect(calls.map((c) => c[0])).toEqual(['HelmLaunch.prepare', 'HelmLaunch.handoff']);
    expect(calls[1]![1]).toMatchObject({ mark: true });
    // Mid-glide (native has not answered): still hidden, no finish.
    await frames(10);
    expect(root.hasAttribute(LAUNCH_MARK_ATTR)).toBe(true);
    expect(calls).toHaveLength(2);
    // Native: the copy sits on the mark. The page shows its own, lets it paint, then finish.
    glide.resolve({ active: true, mode: 'glide' });
    await frames(1);
    expect(root.hasAttribute(LAUNCH_MARK_ATTR)).toBe(false);
    expect(calls).toHaveLength(2);
    await frames(3);
    expect(calls[2]![0]).toBe('HelmLaunch.finish');
    expect(win.__helmLaunch).toBe('done');
  });

  it('no mark on the page (signed in, a gate): watches for it for a second, then asks for the fade, hiding nothing', async () => {
    run();
    await frames(30);
    expect(calls).toHaveLength(0);
    await frames(50);
    expect(calls).toEqual([['HelmLaunch.handoff', { mark: false, haptics: true }]]);
    expect(root.hasAttribute(LAUNCH_MARK_ATTR)).toBe(false);
    await frames(1);
    expect(win.__helmLaunch).toBe('done');
  });

  it('the overlay cannot place its copy: the fade, and the mark is never hidden', async () => {
    lockupMark();
    answers.prepare = () => Promise.resolve({ active: true, captured: false });
    run();
    await frames(5);
    expect(calls.map((c) => c[0])).toEqual(['HelmLaunch.prepare', 'HelmLaunch.handoff']);
    expect(calls[1]![1]).toMatchObject({ mark: false });
    expect(root.hasAttribute(LAUNCH_MARK_ATTR)).toBe(false);
  });

  it('the glide fails natively: the mark comes back', async () => {
    lockupMark();
    answers.handoff = () => Promise.reject(new Error('gone'));
    run();
    await frames(8);
    expect(root.hasAttribute(LAUNCH_MARK_ATTR)).toBe(false);
    expect(win.__helmLaunch).toBe('done');
  });

  it('native never answers: the mark is back by the 8s ceiling', async () => {
    lockupMark();
    answers.handoff = () => new Promise(() => {});
    run();
    await frames(8);
    expect(root.hasAttribute(LAUNCH_MARK_ATTR)).toBe(true);
    vi.advanceTimersByTime(LAUNCH_CEILING_MS);
    expect(root.hasAttribute(LAUNCH_MARK_ATTR)).toBe(false);
    expect(win.__helmLaunch).toBe('done');
  });

  it('waits for the document to be parsed (SkyScript\'s cover lifted, the streamed route in place) before measuring', async () => {
    lockupMark();
    const state = vi.spyOn(document, 'readyState', 'get').mockReturnValue('loading');
    run();
    await frames(6);
    expect(calls).toHaveLength(0);
    state.mockReturnValue('interactive');
    document.dispatchEvent(new Event('DOMContentLoaded'));
    await frames(4);
    expect(calls[0]![0]).toBe('HelmLaunch.prepare');
  });

  it('the /golf loading skeleton is not a destination: its copy stays quiet, the route\'s own copy speaks', async () => {
    document.body.innerHTML = '<div data-ch-boot-skeleton><script id="sk"></script></div>';
    Object.defineProperty(document, 'currentScript', { value: document.getElementById('sk'), configurable: true });
    run();
    await frames(6);
    expect(calls).toHaveLength(0);
    expect(win.__helmLaunch).toBeUndefined();
  });

  it('one hand-off per page: a second copy (the skeleton, then the route) stays quiet', async () => {
    run();
    run();
    await frames(80);
    expect(calls.filter((c) => c[0] === 'HelmLaunch.handoff')).toHaveLength(1);
  });

  it('passes the in-app haptics switch to the next launch\'s ticks', async () => {
    localStorage.setItem('helm-haptics-enabled', 'false');
    run();
    await frames(80);
    expect(calls[0]![1]).toMatchObject({ haptics: false });
    localStorage.removeItem('helm-haptics-enabled');
  });
});

describe('Shell · the launch: 2s at least, until the page paints, 8s at most', () => {
  const root = process.cwd();
  const read = (p: string) => readFileSync(join(root, p), 'utf8');

  it('the overlay owns the launch: the SplashScreen plugin\'s launch splash is off, the overlay\'s hold and ceiling match the page\'s', () => {
    const ts = read('capacitor.config.ts').match(/SplashScreen:\s*{[^}]*}/)![0];
    expect(ts).toMatch(/launchShowDuration:\s*0\b/);
    const json = JSON.parse(read('ios/App/App/capacitor.config.json')).plugins.SplashScreen;
    expect(json).toMatchObject({ launchShowDuration: 0 });
    const swift = read('ios/App/App/CapacitorView.swift');
    expect(Number(swift.match(/static let minimumHold = ([\d.]+)/)![1]) * 1000).toBe(SPLASH_MIN_MS);
    expect(Number(swift.match(/static let ceiling = ([\d.]+)/)![1]) * 1000).toBe(LAUNCH_CEILING_MS);
    expect(read('ios/App/App/GolfBridgeViewController.swift')).toContain('registerPluginInstance(HelmLaunchPlugin())');
  });

  it('the overlay turns the wheel about the centre the layer script measured', () => {
    const meta = JSON.parse(read('config/native-canvas/launch-layers.json'));
    const swift = read('ios/App/App/CapacitorView.swift');
    const m = swift.match(/static let wheelCentre = CGPoint\(x: ([\d.]+), y: ([\d.]+)\)/)!;
    expect(Number(m[1])).toBeCloseTo(meta.centre.x, 3);
    expect(Number(m[2])).toBeCloseTo(meta.centre.y, 3);
  });

  it('every signed-out entry the app can open mounts SplashHide after its screen', () => {
    const src = read('src/clubhouse/routes/auth.tsx');
    const routes = ['ClubhouseSignInRoute', 'ClubhouseSignedInResetRoute', 'ClubhouseResetPasswordRoute', 'ClubhouseJoinTeamRoute', 'ClubhouseJoinInvalidRoute', 'ClubhouseJoinUncheckedRoute', 'ClubhouseStaffInviteRoute', 'ClubhouseCoachPendingRoute', 'ClubhouseDemoRoute'];
    for (const name of routes) {
      const at = src.indexOf(`function ${name}(`);
      expect(at, name).toBeGreaterThan(-1);
      const body = src.slice(at, src.indexOf('\n}\n', at));
      expect(body, name).toContain('<SplashHide />');
    }
    expect(read('src/app/golf/(dashboard)/layout.tsx')).toContain('<SplashHide />');
  });

  it('the page hides only the lockup\'s Helm mark while the overlay holds its copy', () => {
    expect(read('src/clubhouse/styles/auth.css')).toMatch(/html\[data-ch-launch-mark\] \.ch-au-lockup__mark \.ch-helm-mark \{\s*opacity: 0;/);
  });
});
