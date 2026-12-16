import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const steps = vi.hoisted(() => ({ order: [] as string[], teardownMs: 0 }));
vi.mock('@/lib/utils/push-registration', () => ({
  teardownDeviceTokenOnSignOut: () =>
    new Promise<void>((done) =>
      setTimeout(() => {
        steps.order.push('teardown done');
        done();
      }, steps.teardownMs),
    ),
}));
vi.mock('@/lib/golf/client-resource-cache', () => ({ clearAllCachedResources: () => {} }));
vi.mock('@/lib/supabase/client', () => ({ createClient: () => ({ auth: { signOut: async () => ({ error: null }) } }) }));
vi.mock('../track', () => ({ chReport: () => {} }));
const shellClear = vi.hoisted(() => vi.fn(async () => {}));
vi.mock('@/lib/native/helm-shell', () => ({ clearShellForSignOut: shellClear }));

import { CH_PUSH_TEARDOWN_WAIT_MS, chSignOut } from '../sign-out';

let replace: ReturnType<typeof vi.fn>;
beforeEach(() => {
  vi.useFakeTimers();
  steps.order.length = 0;
  replace = vi.fn();
  Object.defineProperty(window, 'location', { configurable: true, value: { ...window.location, replace } });
  vi.spyOn(globalThis, 'fetch').mockImplementation(async () => {
    steps.order.push('session ended');
    return new Response('{"success":true}', { status: 200 });
  });
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe('chSignOut', () => {
  it('ends the session only once the push token is switched off (a slow one included)', async () => {
    steps.teardownMs = 900;
    const done = chSignOut();
    await vi.advanceTimersByTimeAsync(1000);
    await done;
    expect(steps.order).toEqual(['teardown done', 'session ended']);
    expect(replace).toHaveBeenCalledWith('/golf/login');
  });

  it('in the app, clears the Home Screen quick actions and the icon’s badge before the session ends', async () => {
    shellClear.mockClear();
    shellClear.mockImplementationOnce(async () => {
      steps.order.push('shell cleared');
    });
    steps.teardownMs = 0;
    const done = chSignOut();
    await vi.advanceTimersByTimeAsync(10);
    await done;
    expect(shellClear).toHaveBeenCalledTimes(1);
    expect(steps.order.indexOf('shell cleared')).toBeLessThan(steps.order.indexOf('session ended'));
  });

  it('a shell clear that hangs or fails never holds sign-out up', async () => {
    shellClear.mockImplementationOnce(() => new Promise(() => {}));
    steps.teardownMs = 0;
    const done = chSignOut();
    await vi.advanceTimersByTimeAsync(CH_PUSH_TEARDOWN_WAIT_MS + 10);
    await done;
    expect(replace).toHaveBeenCalledWith('/golf/login');
  });

  it('never waits on the token longer than 1.5s: the person is signed out regardless', async () => {
    steps.teardownMs = 10_000;
    const done = chSignOut();
    await vi.advanceTimersByTimeAsync(CH_PUSH_TEARDOWN_WAIT_MS + 10);
    await done;
    expect(steps.order).toEqual(['session ended']);
    expect(replace).toHaveBeenCalledWith('/golf/login');
  });
});

describe('chEndSession', () => {
  it("drops the service worker's cached pages before the login page loads (a shared phone, offline)", async () => {
    const deleted: string[] = [];
    vi.stubGlobal('caches', {
      keys: async () => ['golfhelm-v1-static', 'golfhelm-v1-dynamic', 'golfhelm-v1-api'],
      delete: async (name: string) => {
        deleted.push(name);
        steps.order.push(`deleted ${name}`);
        return true;
      },
    });
    replace.mockImplementation(() => steps.order.push('login loaded'));
    steps.teardownMs = 0;
    const done = chSignOut();
    await vi.advanceTimersByTimeAsync(10);
    await done;
    expect(deleted.sort()).toEqual(['golfhelm-v1-api', 'golfhelm-v1-dynamic']);
    // Both deletes landed before the jump to login, which would cut them off.
    expect(steps.order.at(-1)).toBe('login loaded');
    expect(steps.order.filter((s) => s.startsWith('deleted'))).toHaveLength(2);
  });
});
