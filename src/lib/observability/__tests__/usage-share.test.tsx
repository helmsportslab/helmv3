import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/** settings-11: the saved choice, off until a clear yes. */

const h = vi.hoisted(() => ({ getSession: vi.fn(), updateUser: vi.fn() }));
vi.mock('@/lib/supabase/client', () => ({ createClient: () => ({ auth: { getSession: h.getSession, updateUser: h.updateUser } }) }));
vi.mock('next/navigation', () => ({ usePathname: () => '/' }));

const signedIn = (metadata: Record<string, unknown>) => h.getSession.mockResolvedValue({ data: { session: { user: { user_metadata: metadata } } } });
const cookie = (value: string | null) => (document.cookie = value === null ? 'sb-x-auth-token=; Max-Age=0; path=/' : `sb-x-auth-token=${value}; path=/`);
const YES = { usage_share: { status: 'yes', at: '2026-12-22T00:00:00Z', version: 1 } };

let lib: typeof import('../usage-share');
beforeEach(async () => {
  vi.resetModules();
  vi.clearAllMocks();
  cookie('a');
  lib = await import('../usage-share');
});
afterEach(() => cookie(null));

describe('hasSharedUsage', () => {
  it.each([[undefined], [null], [{}], [{ usage_share: 'yes' }], [{ usage_share: true }], [{ usage_share: { status: 'no', version: 1 } }], [{ usage_share: { status: 'yes' } }], [{ usage_share: { status: 'yes', version: 0 } }]])(
    '%j is not a yes',
    (metadata) => expect(lib.hasSharedUsage(metadata)).toBe(false),
  );
  it('a yes to what is shared today is', () => expect(lib.hasSharedUsage(YES)).toBe(true));
});

describe('readUsageShare', () => {
  it('starts as no, and turns on for a saved yes', async () => {
    expect(lib.isSharingUsage()).toBe(false);
    signedIn(YES);
    await lib.readUsageShare();
    expect(lib.isSharingUsage()).toBe(true);
  });

  it('with nobody signed in it is no, and sign-in is not even asked', async () => {
    cookie(null);
    await lib.readUsageShare();
    expect(lib.isSharingUsage()).toBe(false);
    expect(h.getSession).not.toHaveBeenCalled();
  });

  it('signing out stops it, and the next person starts from their own choice', async () => {
    signedIn(YES);
    await lib.readUsageShare();
    cookie(null);
    await lib.readUsageShare();
    expect(lib.isSharingUsage()).toBe(false);
    cookie('b');
    signedIn({});
    await lib.readUsageShare();
    expect(lib.isSharingUsage()).toBe(false);
  });

  it('looks once per sign-in, not once per page', async () => {
    signedIn(YES);
    await Promise.all([lib.readUsageShare(), lib.readUsageShare()]);
    await lib.readUsageShare();
    expect(h.getSession).toHaveBeenCalledTimes(1);
  });

  it('a read that fails is no, and the next page looks again', async () => {
    h.getSession.mockRejectedValueOnce(new Error('offline'));
    await lib.readUsageShare();
    expect(lib.isSharingUsage()).toBe(false);
    signedIn(YES);
    await lib.readUsageShare();
    expect(lib.isSharingUsage()).toBe(true);
  });

  it('the demo’s shared sign-in is never on', async () => {
    signedIn({ ...YES, is_demo: true });
    await lib.readUsageShare();
    expect(lib.isSharingUsage()).toBe(false);
  });
});

describe('saveUsageShare', () => {
  it('keeps the choice with the person, and turns on only once it is saved', async () => {
    h.updateUser.mockResolvedValueOnce({ error: { message: 'no network' } });
    await expect(lib.saveUsageShare(true)).resolves.toEqual({ success: false, error: 'no network' });
    expect(lib.isSharingUsage()).toBe(false);
    h.updateUser.mockResolvedValueOnce({ error: null });
    await expect(lib.saveUsageShare(true)).resolves.toEqual({ success: true });
    expect(h.updateUser).toHaveBeenLastCalledWith({ data: { usage_share: { status: 'yes', at: expect.any(String), version: 1 } } });
    expect(lib.isSharingUsage()).toBe(true);
  });

  it('a slow read that began before a no does not undo it', async () => {
    let answer: (v: unknown) => void = () => {};
    h.getSession.mockReturnValue(new Promise((r) => (answer = r)));
    const read = lib.readUsageShare();
    h.updateUser.mockResolvedValue({ error: null });
    await lib.saveUsageShare(false);
    answer({ data: { session: { user: { user_metadata: YES } } } });
    await read;
    expect(lib.isSharingUsage()).toBe(false);
  });
});
