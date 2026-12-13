import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SPLASH_HIDE_SCRIPT, SPLASH_MIN_MS } from '../SplashHide';

/** A15: the inline splash hide reaches the native SplashScreen plugin two frames after it runs (and not before the launch's 2s), and does nothing in a browser. */

const run = () => new Function(SPLASH_HIDE_SCRIPT)();
afterEach(() => {
  delete (window as { Capacitor?: unknown }).Capacitor;
  delete (document as { currentScript?: unknown }).currentScript;
  document.documentElement.removeAttribute('data-ch-au-boot');
  document.body.innerHTML = '';
  vi.useRealTimers();
});

describe('Shell · splash hide on first paint (A15)', () => {
  it('in the app: hides the splash on the second frame, with the fade CapacitorProvider uses, never before 2s', () => {
    vi.useFakeTimers({ toFake: ['requestAnimationFrame', 'setTimeout'] });
    const now = vi.spyOn(performance, 'now').mockReturnValue(500);
    const nativePromise = vi.fn(() => Promise.resolve());
    (window as { Capacitor?: unknown }).Capacitor = { isNativePlatform: () => true, nativePromise };
    run();
    vi.advanceTimersByTime(SPLASH_MIN_MS - 500 - 1);
    expect(nativePromise).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    vi.advanceTimersToNextFrame();
    expect(nativePromise).not.toHaveBeenCalled();
    vi.advanceTimersToNextFrame();
    expect(nativePromise).toHaveBeenCalledWith('SplashScreen', 'hide', { fadeOutDuration: 250 });
    now.mockRestore();
  });

  it('in the app, past 2s already: the second frame', () => {
    vi.useFakeTimers({ toFake: ['requestAnimationFrame', 'setTimeout'] });
    const now = vi.spyOn(performance, 'now').mockReturnValue(SPLASH_MIN_MS + 300);
    const nativePromise = vi.fn(() => Promise.resolve());
    (window as { Capacitor?: unknown }).Capacitor = { isNativePlatform: () => true, nativePromise };
    run();
    vi.advanceTimersByTime(0);
    vi.advanceTimersToNextFrame();
    expect(nativePromise).not.toHaveBeenCalled();
    vi.advanceTimersToNextFrame();
    expect(nativePromise).toHaveBeenCalledWith('SplashScreen', 'hide', { fadeOutDuration: 250 });
    now.mockRestore();
  });

  it('in a browser, or a bridge without the call: nothing, and nothing thrown', () => {
    expect(run).not.toThrow();
    const nativePromise = vi.fn();
    (window as { Capacitor?: unknown }).Capacitor = { isNativePlatform: () => false, nativePromise };
    expect(run).not.toThrow();
    (window as { Capacitor?: unknown }).Capacitor = { isNativePlatform: () => true };
    expect(run).not.toThrow();
    expect(nativePromise).not.toHaveBeenCalled();
  });

  it('a copy inside the /golf skeleton does nothing while the front-door cover hides it; sign in\'s own copy hides', () => {
    vi.useFakeTimers({ toFake: ['requestAnimationFrame', 'setTimeout'] });
    const now = vi.spyOn(performance, 'now').mockReturnValue(SPLASH_MIN_MS + 1);
    const nativePromise = vi.fn(() => Promise.resolve());
    (window as { Capacitor?: unknown }).Capacitor = { isNativePlatform: () => true, nativePromise };
    document.documentElement.setAttribute('data-ch-au-boot', '');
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
    now.mockRestore();
  });
});

describe('Shell · the launch splash: 2s at least, until the page paints, 8s at most', () => {
  const root = process.cwd();
  const read = (p: string) => readFileSync(join(root, p), 'utf8');

  it('the native auto-hide is the 8s ceiling, and stays on (it can never hang)', () => {
    const ts = read('capacitor.config.ts').match(/SplashScreen:\s*{[^}]*}/)![0];
    expect(ts).toMatch(/launchAutoHide:\s*true/);
    expect(ts).toMatch(/launchShowDuration:\s*8000/);
    const json = JSON.parse(read('ios/App/App/capacitor.config.json')).plugins.SplashScreen;
    expect(json).toMatchObject({ launchAutoHide: true, launchShowDuration: 8000 });
    expect(SPLASH_MIN_MS).toBe(2000);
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
});
