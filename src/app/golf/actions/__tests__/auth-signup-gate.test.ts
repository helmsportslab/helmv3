import { describe, it, expect, afterEach, beforeEach, vi } from 'vitest';

/**
 * B8-1 — the signup access-code gate is enforced SERVER-SIDE.
 *
 * Before this, the gate lived only in the signup page's client component:
 * `grep -rn validateAccessCode src` found no server-side caller at all, so
 * `signupAction` was directly POST-able and the gate was decorative.
 *
 * These specs drive the REAL gate (access-code.ts) through `signupAction` —
 * only the request primitives (headers/cookies), the limiter, and the Supabase
 * clients are stubbed. That's deliberate: the regression that matters here is
 * "a legitimate coach-invited player can no longer sign up", and mocking the
 * gate itself would test nothing.
 */

// ── request primitives ───────────────────────────────────────────────────
const cookieJar = new Map<string, string>();

vi.mock('next/headers', () => ({
  headers: vi.fn(async () => new Map([['x-forwarded-for', '203.0.113.9']])),
  cookies: vi.fn(async () => ({
    get: (name: string) => {
      const value = cookieJar.get(name);
      return value === undefined ? undefined : { name, value };
    },
    set: (name: string, value: string) => {
      cookieJar.set(name, value);
    },
  })),
}));

vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));

// ── limiters (both modules: auth.ts uses one, access-code.ts the other) ──
const allow = { allowed: true, remaining: 9, resetAt: Date.now() + 60_000 };

vi.mock('@/lib/auth/rate-limit', () => ({
  checkRateLimit: vi.fn(async () => allow),
  resetRateLimit: vi.fn(),
  RATE_LIMITS: { LOGIN: {}, SIGNUP: { maxAttempts: 10, windowMs: 3_600_000 }, GOLF_SIGNUP: { maxAttempts: 60, windowMs: 3_600_000 }, PASSWORD_RESET: {} },
  formatTimeRemaining: () => '1 minute',
}));

vi.mock('@/lib/auth/supabase-rate-limit', () => ({
  checkRateLimit: vi.fn(async () => allow),
  RATE_LIMITS: { SIGNUP: { maxAttempts: 10, windowMs: 3_600_000 }, SIGNUP_SAME_CODE: { maxAttempts: 60, windowMs: 3_600_000 }, SIGNUP_ALL: { maxAttempts: 200, windowMs: 3_600_000 } },
}));

// ── Supabase ─────────────────────────────────────────────────────────────
const signUp = vi.fn();
const getUser = vi.fn(async () => ({ data: { user: null } }));

vi.mock('@/lib/supabase/server', () => ({
  createClient: vi.fn(async () => ({ auth: { signUp, getUser } })),
}));

// golf_teams.join_code lookup behind the gate.
const maybeSingle = vi.fn(async () => ({ data: null as { id: string } | null, error: null }));
const teamQuery = {
  select: () => teamQuery,
  eq: () => teamQuery,
  limit: () => teamQuery,
  maybeSingle,
};

vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: () => ({ from: () => teamQuery }),
}));

// ── logging / telemetry ──────────────────────────────────────────────────
const logSecurityEvent = vi.fn(async () => null);

vi.mock('@/lib/admin-logger', () => ({
  logSignup: vi.fn(async () => null),
  logLogin: vi.fn(async () => null),
  logSecurityEvent: (...args: unknown[]) => logSecurityEvent(...(args as [])),
}));

vi.mock('@/lib/server-error-logger', () => ({
  logServerError: vi.fn(async () => undefined),
  logServerException: vi.fn(async () => undefined),
}));

vi.mock('@/app/golf/actions/teams', () => ({
  redeemStaffInvite: vi.fn(async () => ({ success: true })),
}));
const grantCoachRole = vi.fn(async (..._args: unknown[]) => true);
vi.mock('@/lib/auth/grant-coach-role', () => ({ grantCoachRole: (...args: unknown[]) => grantCoachRole(...args) }));
const saveTermsAgreement = vi.fn(async (..._args: unknown[]) => undefined);
vi.mock('@/lib/auth/save-terms-agreement', () => ({ saveTermsAgreement: (...args: unknown[]) => saveTermsAgreement(...args) }));
vi.mock('@/lib/analytics/posthog-server', () => ({ captureServer: vi.fn(async () => undefined) }));
vi.mock('@/lib/demo/config.server', () => ({ isDemoCoachEmail: () => false }));

import { signupAction } from '../auth';

const GRANT_COOKIE = 'helm_golf_signup_gate';
const STRONG_PASSWORD = 'Fairway!42x';

function signUpSucceeds() {
  signUp.mockResolvedValue({
    data: { user: { id: 'user-1' }, session: { access_token: 'tok' } },
    error: null,
  });
}

describe('signupAction — server-side access-code gate (B8-1)', () => {
  const original = process.env.SIGNUP_ACCESS_CODE;

  beforeEach(() => {
    cookieJar.clear();
    maybeSingle.mockResolvedValue({ data: null, error: null });
    signUpSucceeds();
    process.env.SIGNUP_ACCESS_CODE = 'HELM25';
  });

  afterEach(() => {
    if (original === undefined) delete process.env.SIGNUP_ACCESS_CODE;
    else process.env.SIGNUP_ACCESS_CODE = original;
    vi.clearAllMocks();
  });

  it('saves which terms the new account agreed to, and nothing when no account is made', async () => {
    cookieJar.set(GRANT_COOKIE, 'HELM25');
    await signupAction('new@example.com', STRONG_PASSWORD, 'player', 'New', 'Player');
    expect(saveTermsAgreement).toHaveBeenCalledTimes(1);
    expect(saveTermsAgreement).toHaveBeenCalledWith('user-1', 'auth.signupAction');

    saveTermsAgreement.mockClear();
    signUp.mockResolvedValue({ data: { user: null, session: null }, error: { message: 'no', status: 400 } });
    await signupAction('new@example.com', STRONG_PASSWORD, 'player', 'New', 'Player');
    expect(saveTermsAgreement).not.toHaveBeenCalled();
  });

  // (a) valid global access code
  it('creates the account when the grant carries the global access code', async () => {
    cookieJar.set(GRANT_COOKIE, 'HELM25');

    const result = await signupAction('New@Example.com', STRONG_PASSWORD, 'coach', 'New', 'Coach');

    expect(result).toEqual({ success: true, redirectTo: '/golf/coach' });
    expect(signUp).toHaveBeenCalledTimes(1);
  });

  it('makes the new account a coach from the server, only once the code has passed', async () => {
    cookieJar.set(GRANT_COOKIE, 'HELM25');
    await signupAction('new@example.com', STRONG_PASSWORD, 'coach', 'New', 'Coach');
    expect(grantCoachRole.mock.calls).toEqual([['user-1', 'auth.signupAction']]);

    grantCoachRole.mockClear();
    await signupAction('player@example.com', STRONG_PASSWORD, 'player', 'New', 'Player');
    cookieJar.clear();
    await signupAction('nocode@example.com', STRONG_PASSWORD, 'coach', 'No', 'Code');
    expect(grantCoachRole).not.toHaveBeenCalled();
  });

  it('makes the account a coach even when the e-mail still has to be confirmed', async () => {
    cookieJar.set(GRANT_COOKIE, 'HELM25');
    signUp.mockResolvedValue({ data: { user: { id: 'user-1' }, session: null }, error: null });
    await signupAction('new@example.com', STRONG_PASSWORD, 'coach', 'New', 'Coach');
    expect(grantCoachRole).toHaveBeenCalledTimes(1);
  });

  // (b) valid team join code — the coach-invited player path
  it('carries the team join code into onboarding so the player auto-joins', async () => {
    // Not the global code: only the golf_teams.join_code lookup can pass it.
    maybeSingle.mockResolvedValue({ data: { id: 'team-1' }, error: null });
    cookieJar.set(GRANT_COOKIE, 'K7PQX4MN');

    const result = await signupAction('player@example.com', STRONG_PASSWORD, 'player', 'New', 'Player');

    // `?joinCode=` is the parameter completePlayerOnboarding already consumes
    // to attach the player to the inviting team. This previously asserted a
    // bare '/golf/player', which pinned the bug: the gate verified the code
    // and discarded it in the same breath, so a coach-invited player finished
    // onboarding with NO team and had to be invited a second time.
    expect(result).toEqual({ success: true, redirectTo: '/golf/player?joinCode=K7PQX4MN' });
    expect(signUp).toHaveBeenCalledTimes(1);
  });

  // (b1) If email confirmation is ever on, the link in the inbox must not drop the team.
  it('points the confirmation link at onboarding with the team code, and a coach or global code at the dashboard', async () => {
    maybeSingle.mockResolvedValue({ data: { id: 'team-1' }, error: null });
    cookieJar.set(GRANT_COOKIE, 'K7PQX4MN');
    await signupAction('player@example.com', STRONG_PASSWORD, 'player', 'New', 'Player');
    expect(signUp.mock.calls[0]![0].options.emailRedirectTo).toMatch(/\/golf\/player\?joinCode=K7PQX4MN$/);

    signUp.mockClear();
    maybeSingle.mockResolvedValue({ data: null, error: null });
    cookieJar.set(GRANT_COOKIE, 'HELM25');
    await signupAction('c@example.com', STRONG_PASSWORD, 'coach', 'New', 'Coach');
    expect(signUp.mock.calls[0]![0].options.emailRedirectTo).toMatch(/\/golf\/dashboard$/);
  });

  it('a signup that made the account but no session says to sign in, in the words the screen turns into that', async () => {
    maybeSingle.mockResolvedValue({ data: { id: 'team-1' }, error: null });
    cookieJar.set(GRANT_COOKIE, 'K7PQX4MN');
    signUp.mockResolvedValue({ data: { user: { id: 'user-1' }, session: null }, error: null });
    const result = await signupAction('player@example.com', STRONG_PASSWORD, 'player', 'New', 'Player');
    expect(result).toEqual({ success: false, error: 'Account created but session could not be established. Please try signing in.' });
  });

  // (b1b) By the time the account is made the code has already matched: a throttle on account creation says what is wrong.
  it('says "too many sign-ups from this network" (not that the code did not match) when account creation is throttled', async () => {
    maybeSingle.mockResolvedValue({ data: { id: 'team-1' }, error: null });
    cookieJar.set(GRANT_COOKIE, 'K7PQX4MN');
    const { checkRateLimit } = await import('@/lib/auth/rate-limit');
    vi.mocked(checkRateLimit).mockResolvedValueOnce({ allowed: false, remaining: 0, resetAt: Date.now() + 5 * 60_000 });
    const result = await signupAction('player@example.com', STRONG_PASSWORD, 'player', 'New', 'Player');
    expect(result.success).toBe(false);
    expect(result.error).toMatch(/Too many sign-ups from this network right now\. Please try again in/);
    expect(result.error).not.toMatch(/match/i);
    expect(checkRateLimit).toHaveBeenCalledWith(expect.stringMatching(/^signup:ip:/), expect.objectContaining({ maxAttempts: 60 }));
    expect(signUp).not.toHaveBeenCalled();
  });

  // (b2) A TEAM CODE SIGNS UP PLAYERS ONLY (owner decision 2026-09-30).
  //
  // The team code is shared with the whole roster, so it can never mint a coach:
  // not new-program onboarding (the duplicate-program bug at UNCW and
  // Shenandoah), and not an assistant either (any player could self-promote and
  // read teammates' data). `role` comes from the client, so the server refuses
  // it, and does so before auth.signUp so no stranded account is left behind.
  it.each(['coach', 'assistant_request'])(
    'refuses role %s on a TEAM CODE before creating any account',
    async (role) => {
      maybeSingle.mockResolvedValue({ data: { id: 'team-1' }, error: null });
      cookieJar.set(GRANT_COOKIE, 'K7PQX4MN');

      const result = await signupAction(
        'coach@example.com',
        STRONG_PASSWORD,
        role as Parameters<typeof signupAction>[2],
        'New',
        'Coach',
      );

      expect(result.success).toBe(false);
      expect(result.error).toMatch(/staff invite code/);
      expect(signUp).not.toHaveBeenCalled();
    },
  );

  // (b3) the GLOBAL access code is not a team, so there is nothing to join.
  it('does not carry a join code when the global access code was used', async () => {
    // No team matches, so only the global-code branch can pass this.
    maybeSingle.mockResolvedValue({ data: null, error: null });
    cookieJar.set(GRANT_COOKIE, 'HELM25');

    const result = await signupAction('player2@example.com', STRONG_PASSWORD, 'player', 'New', 'Player');

    expect(result).toEqual({ success: true, redirectTo: '/golf/player' });
  });

  // (c) neither — a direct POST with no gate
  it('refuses, and never calls auth.signUp, when there is no grant at all', async () => {
    const result = await signupAction('attacker@example.com', STRONG_PASSWORD, 'coach');

    expect(result.success).toBe(false);
    expect(result.error).toMatch(/access code/i);
    expect(signUp).not.toHaveBeenCalled();
  });

  it('refuses a grant whose code matches neither the global code nor any team', async () => {
    maybeSingle.mockResolvedValue({ data: null, error: null });
    cookieJar.set(GRANT_COOKIE, 'ZZZZZZZZ');

    const result = await signupAction('attacker@example.com', STRONG_PASSWORD, 'player');

    expect(result.success).toBe(false);
    expect(signUp).not.toHaveBeenCalled();
  });

  it('records a security event when the gate is bypassed', async () => {
    await signupAction('attacker@example.com', STRONG_PASSWORD, 'coach');

    expect(logSecurityEvent).toHaveBeenCalledWith(
      expect.stringContaining('without a valid access-code grant'),
      'warning',
      expect.objectContaining({ email: 'attacker@example.com' }),
    );
  });

  it('still rejects a weak password before it ever reaches the gate', async () => {
    // Ordering guard: password feedback stays immediate, as it was before B8-1.
    const result = await signupAction('new@example.com', 'short', 'coach');

    expect(result.success).toBe(false);
    expect(signUp).not.toHaveBeenCalled();
  });
});
