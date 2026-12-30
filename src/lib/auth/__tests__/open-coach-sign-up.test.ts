import { beforeEach, describe, expect, it, vi } from 'vitest';

/** Baseball and Lift Lab sign-up stay open to coaches without a code, so their own server action makes the coach. */

const signUp = vi.fn();
const upsert = vi.fn(async () => ({ error: null }));
const grantCoachRole = vi.fn(async (..._args: unknown[]) => true);
const allow = { allowed: true, remaining: 9, resetAt: Date.now() + 60_000 };

vi.mock('next/headers', () => ({
  headers: vi.fn(async () => new Map([['x-forwarded-for', '203.0.113.9']])),
  cookies: vi.fn(async () => ({ get: () => undefined, set: () => {} })),
}));
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));
vi.mock('@/lib/auth/grant-coach-role', () => ({ grantCoachRole: (...args: unknown[]) => grantCoachRole(...args) }));
vi.mock('@/lib/auth/rate-limit', () => ({
  checkRateLimit: vi.fn(async () => allow),
  resetRateLimit: vi.fn(),
  RATE_LIMITS: { LOGIN: {}, SIGNUP: {}, PASSWORD_RESET: {} },
  formatTimeRemaining: () => '1 minute',
}));
vi.mock('@/lib/auth/supabase-rate-limit', () => ({
  checkRateLimit: vi.fn(async () => allow),
  resetRateLimit: vi.fn(),
  RATE_LIMITS: { LOGIN: {}, SIGNUP: {}, PASSWORD_RESET: {} },
  formatTimeRemaining: () => '1 minute',
}));
vi.mock('@/lib/supabase/server', () => ({
  createClient: vi.fn(async () => ({ auth: { signUp }, from: () => ({ upsert }) })),
}));
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: vi.fn() }));
vi.mock('@/lib/admin-logger', () => ({ logSignup: vi.fn(async () => null), logLogin: vi.fn(async () => null), logSecurityEvent: vi.fn(async () => null) }));
vi.mock('@/lib/server-error-logger', () => ({ logServerError: vi.fn(async () => undefined), logServerException: vi.fn(async () => undefined) }));

import { signupAction } from '@/app/baseball/actions/auth';
import { liftingSignupAction } from '@/app/lifting/actions/auth';

const PASSWORD = 'Fairway!42x';

describe('open coach sign-up', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    signUp.mockResolvedValue({ data: { user: { id: 'user-1' }, session: { access_token: 'tok' } }, error: null });
  });

  it('a baseball coach is made a coach by the server, a baseball player is not', async () => {
    await signupAction('player@example.com', PASSWORD, 'player', 'A', 'Player');
    expect(grantCoachRole).not.toHaveBeenCalled();
    await signupAction('coach@example.com', PASSWORD, 'coach', 'A', 'Coach');
    expect(grantCoachRole.mock.calls).toEqual([['user-1', 'baseball.signupAction']]);
  });

  it('a Lift Lab coach is made a coach by the server', async () => {
    expect(await liftingSignupAction('lift@example.com', PASSWORD, 'A Coach')).toEqual({ success: true });
    expect(grantCoachRole.mock.calls).toEqual([['user-1', 'lifting.signupAction']]);
  });

  it('a refused sign-up grants nothing', async () => {
    signUp.mockResolvedValue({ data: { user: null, session: null }, error: { message: 'User already registered' } });
    await signupAction('coach@example.com', PASSWORD, 'coach');
    await liftingSignupAction('lift@example.com', PASSWORD, 'A Coach');
    expect(grantCoachRole).not.toHaveBeenCalled();
  });
});
