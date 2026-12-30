import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * The new-password page's own calls, over a fake auth client: a link is "expired" only when the server refused it, the
 * form comes back after a reload only for the session that link made, and "signed out everywhere else" is only said when
 * the server did it. Synthetic people only.
 */

const auth = vi.hoisted(() => ({
  getSession: vi.fn(),
  getUser: vi.fn(),
  verifyOtp: vi.fn(),
  updateUser: vi.fn(),
  sharedUpdate: vi.fn(),
  detach: vi.fn(),
  admin: { signOut: vi.fn() },
}));
// The page's shared client, and the one held to a single session that the save goes through.
vi.mock('@/lib/supabase/client', () => ({
  createClient: () => ({ auth: { ...auth, updateUser: auth.sharedUpdate } }),
  createDetachedClient: () => ({ auth: { setSession: auth.detach, updateUser: auth.updateUser } }),
}));
vi.mock('@/app/golf/actions/auth', () => ({ requestPasswordResetAction: vi.fn() }));
vi.mock('../../../lib/track', () => ({ chReport: vi.fn() }));
vi.mock('@/lib/golf/client-resource-cache', () => ({ clearAllCachedResources: vi.fn() }));
vi.mock('@/lib/offline/private-caches', () => ({ clearPrivateServiceWorkerCaches: vi.fn(async () => undefined) }));

import { resetWrites } from '../reset-writes';

const jwt = (sessionId: string) => `h.${btoa(JSON.stringify({ session_id: sessionId })).replace(/=+$/, '')}.s`;
const PLAYER = { id: 'user-1', email: 'player@example.test' };
const OTHER = { id: 'user-2', email: 'other@example.test' };
const session = (sessionId: string, user = PLAYER) => ({ access_token: jwt(sessionId), refresh_token: `r-${sessionId}`, user });
const signedInAs = (s: ReturnType<typeof session> | null) => auth.getSession.mockResolvedValue({ data: { session: s }, error: null });
const accept = async (sessionId = 'recovery-1') => {
  signedInAs(null);
  auth.verifyOtp.mockResolvedValue({ data: { user: PLAYER, session: session(sessionId) }, error: null });
  expect(await resetWrites.verifyLink('token')).toMatchObject({ ok: true });
  signedInAs(session(sessionId));
  auth.getUser.mockResolvedValue({ data: { user: PLAYER }, error: null });
};

beforeEach(() => {
  window.sessionStorage.clear();
  signedInAs(null);
  auth.detach.mockResolvedValue({ data: {}, error: null });
});
afterEach(() => {
  vi.resetAllMocks();
  vi.useRealTimers();
});

describe('checking the link', () => {
  it.each([
    ['used or expired', { status: 403, code: 'otp_expired' }],
    ['malformed', { status: 400, code: 'validation_failed' }],
  ])('a link the server refuses is refused: %s', async (_name, error) => {
    auth.verifyOtp.mockResolvedValue({ data: { user: null, session: null }, error });
    expect(await resetWrites.verifyLink('token')).toEqual({ ok: false });
  });

  it.each([
    ['no connection', { name: 'AuthRetryableFetchError', status: 0 }],
    ['a server fault', { name: 'AuthRetryableFetchError', status: 503 }],
    ['too many tries', { status: 429, code: 'over_request_rate_limit' }],
    ['an answer nobody can read', { name: 'AuthUnknownError' }],
    ['the app’s own key refused', { name: 'AuthApiError', status: 401 }],
  ])('CH-15293 a link that could not be checked is not called expired: %s', async (_name, error) => {
    auth.verifyOtp.mockResolvedValue({ data: { user: null, session: null }, error });
    expect(await resetWrites.verifyLink('token')).toEqual({ ok: false, unchecked: true });
  });

  it('CH-15293 a check that throws is not a refusal either', async () => {
    auth.verifyOtp.mockRejectedValue(new TypeError('Failed to fetch'));
    expect(await resetWrites.verifyLink('token')).toEqual({ ok: false, unchecked: true });
  });
});

describe('a reload after the link was accepted', () => {
  it('brings the form back for the session the link made', async () => {
    await accept();
    auth.verifyOtp.mockClear();
    expect(await resetWrites.verifyLink('')).toEqual({ ok: true, email: PLAYER.email, previous: null });
    expect(auth.verifyOtp).not.toHaveBeenCalled();
    expect(auth.getUser).toHaveBeenCalledWith(jwt('recovery-1'));
  });

  it('keeps nothing about the person or the session’s keys in the browser store', async () => {
    await accept();
    const kept = JSON.stringify({ ...window.sessionStorage });
    for (const secret of [PLAYER.email, PLAYER.id, jwt('recovery-1'), 'token']) expect(kept).not.toContain(secret);
  });

  it('an ordinary sign-in never opens the form', async () => {
    signedInAs(session('password-1'));
    auth.getUser.mockResolvedValue({ data: { user: PLAYER }, error: null });
    expect(await resetWrites.verifyLink('')).toEqual({ ok: false });
  });

  it.each([
    ['the same person', PLAYER],
    ['someone else', OTHER],
  ])('a later ordinary sign-in in the same tab does not inherit it: %s', async (_name, user) => {
    await accept();
    signedInAs(session('password-1', user));
    auth.getUser.mockResolvedValue({ data: { user }, error: null });
    expect(await resetWrites.verifyLink('')).toEqual({ ok: false });
    // And it is forgotten, not left waiting.
    signedInAs(session('recovery-1'));
    expect(await resetWrites.verifyLink('')).toEqual({ ok: false });
  });

  it('a session the server has ended does not open it', async () => {
    await accept();
    auth.getUser.mockResolvedValue({ data: { user: null }, error: { status: 403, code: 'session_not_found' } });
    expect(await resetWrites.verifyLink('')).toEqual({ ok: false });
  });

  it('CH-15293 a session that could not be checked asks to try again, and the next try can open it', async () => {
    await accept();
    auth.getUser.mockResolvedValueOnce({ data: { user: null }, error: { name: 'AuthRetryableFetchError', status: 0 } });
    expect(await resetWrites.verifyLink('')).toEqual({ ok: false, unchecked: true });
    expect(await resetWrites.verifyLink('')).toMatchObject({ ok: true });
  });

  it.each([
    ['the session could not be refreshed', () => auth.getSession.mockResolvedValueOnce({ data: { session: null }, error: { name: 'AuthRetryableFetchError', status: 0 } })],
    ['the app’s own key was refused', () => auth.getUser.mockResolvedValueOnce({ data: { user: null }, error: { name: 'AuthApiError', status: 401 } })],
  ])('CH-15293 keeps waiting for an answer when %s', async (_name, fault) => {
    await accept();
    fault();
    expect(await resetWrites.verifyLink('')).toEqual({ ok: false, unchecked: true });
    expect(await resetWrites.verifyLink('')).toMatchObject({ ok: true });
  });

  it('is over an hour after the link was accepted', async () => {
    await accept();
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(Date.now() + 61 * 60_000);
    expect(await resetWrites.verifyLink('')).toEqual({ ok: false });
  });

  it('is over once the password is saved', async () => {
    await accept();
    auth.updateUser.mockResolvedValue({ error: null });
    expect(await resetWrites.savePassword('Birdie#2026')).toEqual({ ok: true });
    expect(await resetWrites.verifyLink('')).toEqual({ ok: false });
  });

  it('is not over when a save is refused for the password itself', async () => {
    await accept();
    auth.updateUser.mockResolvedValue({ error: { code: 'weak_password' } });
    await resetWrites.savePassword('Birdie#2026');
    expect(await resetWrites.verifyLink('')).toMatchObject({ ok: true });
  });
});

describe('saving the new password', () => {
  beforeEach(() => {
    auth.updateUser.mockResolvedValue({ error: null });
  });

  it('saves for the session the link opened, also after that session was refreshed', async () => {
    await accept();
    signedInAs({ ...session('recovery-1'), access_token: `${jwt('recovery-1')}2` });
    expect(await resetWrites.savePassword('Birdie#2026')).toEqual({ ok: true });
    expect(auth.updateUser).toHaveBeenCalledTimes(1);
    // With exactly the session that was compared, never whatever the browser holds by then.
    expect(auth.detach).toHaveBeenCalledWith({ access_token: `${jwt('recovery-1')}2`, refresh_token: 'r-recovery-1' });
    expect(auth.sharedUpdate).not.toHaveBeenCalled();
  });

  it('saves after a reload brought the form back', async () => {
    await accept();
    await resetWrites.verifyLink('');
    expect(await resetWrites.savePassword('Birdie#2026')).toEqual({ ok: true });
  });

  it.each([
    ['another account', OTHER],
    ['the same account', PLAYER],
  ])('saves nothing once this device has signed in again: %s', async (_name, user) => {
    await accept();
    signedInAs(session('later-1', user));
    expect(await resetWrites.savePassword('Birdie#2026')).toEqual({ ok: false, failure: { kind: 'replaced' } });
    expect(auth.updateUser).not.toHaveBeenCalled();
    // The form is over: going back to the first session does not reopen it.
    signedInAs(session('recovery-1'));
    expect(await resetWrites.savePassword('Birdie#2026')).toMatchObject({ ok: false });
    expect(auth.updateUser).not.toHaveBeenCalled();
  });

  it('saves nothing with no session left, or before a link was accepted', async () => {
    await accept();
    signedInAs(null);
    expect(await resetWrites.savePassword('Birdie#2026')).toEqual({ ok: false, failure: { kind: 'expired' } });
    auth.verifyOtp.mockResolvedValue({ data: { user: null, session: null }, error: { status: 403, code: 'otp_expired' } });
    await resetWrites.verifyLink('token');
    signedInAs(session('password-1'));
    expect(await resetWrites.savePassword('Birdie#2026')).toMatchObject({ ok: false });
    expect(auth.updateUser).not.toHaveBeenCalled();
  });

  it.each([
    ['is refused', { status: 403, code: 'session_not_found' }, 'expired'],
    ['could not be checked', { name: 'AuthRetryableFetchError', status: 0 }, 'banner'],
  ])('saves nothing when the session it was opened for %s', async (_name, error, kind) => {
    await accept();
    auth.detach.mockResolvedValue({ data: {}, error });
    expect(await resetWrites.savePassword('Birdie#2026')).toMatchObject({ ok: false, failure: { kind } });
    expect(auth.updateUser).not.toHaveBeenCalled();
  });

  it('keeps the form when the session could not be read, and the next try saves', async () => {
    await accept();
    auth.getSession.mockResolvedValueOnce({ data: { session: null }, error: { name: 'AuthRetryableFetchError', status: 0 } });
    expect(await resetWrites.savePassword('Birdie#2026')).toMatchObject({ ok: false, failure: { kind: 'banner' } });
    expect(await resetWrites.savePassword('Birdie#2026')).toEqual({ ok: true });
  });
});

describe('signing the other devices out', () => {
  beforeEach(async () => {
    await accept();
  });

  it('asks only for the session that saved the password', async () => {
    signedInAs(session('later-1', OTHER));
    expect(await resetWrites.revokeOthers()).toBe(false);
    expect(auth.admin.signOut).not.toHaveBeenCalled();
  });

  it('says it worked when the server did it', async () => {
    signedInAs(session('recovery-1'));
    auth.admin.signOut.mockResolvedValue({ data: null, error: null });
    expect(await resetWrites.revokeOthers()).toBe(true);
    expect(auth.admin.signOut).toHaveBeenCalledWith(jwt('recovery-1'), 'others');
  });

  it.each([[{ status: 500 }], [{ status: 403, code: 'session_not_found' }], [{ status: 401 }]])('says it did not when the server refuses: %j', async (error) => {
    signedInAs(session('recovery-1'));
    auth.admin.signOut.mockResolvedValue({ data: null, error });
    expect(await resetWrites.revokeOthers()).toBe(false);
  });

  it('says it did not when it throws, or when there is no session to ask with', async () => {
    signedInAs(session('recovery-1'));
    auth.admin.signOut.mockRejectedValue(new TypeError('Failed to fetch'));
    expect(await resetWrites.revokeOthers()).toBe(false);
    signedInAs(null);
    expect(await resetWrites.revokeOthers()).toBe(false);
  });
});
