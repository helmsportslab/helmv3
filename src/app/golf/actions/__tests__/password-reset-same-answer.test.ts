import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * Asking for a reset link answers the same for every address. A failure is only said when it would be the same failure
 * for any address: mail is not set up at all, or this network has asked too often. One that can only happen to an address
 * with an account stays quiet.
 */
const outcome = vi.hoisted(() => ({ value: 'sent' }));
const later = vi.hoisted(() => ({ tasks: [] as (() => Promise<unknown>)[] }));
const refused = vi.hoisted(() => new Set<string>());
const logServerError = vi.hoisted(() => vi.fn(async () => undefined));

vi.mock('next/headers', () => ({ headers: async () => new Map([['x-forwarded-for', '203.0.113.9']]), cookies: async () => ({ get: () => undefined, set: () => {} }) }));
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));
vi.mock('@/lib/auth/rate-limit', () => ({
  RATE_LIMITS: {},
  resetRateLimit: vi.fn(),
  formatTimeRemaining: () => '',
  checkRateLimit: async (key: string) => ({ allowed: ![...refused].some((p) => key.startsWith(p)), remaining: 1, resetAt: 0 }),
}));
vi.mock('next/server', async (original) => ({ ...(await original<typeof import('next/server')>()), after: (task: () => Promise<unknown>) => void later.tasks.push(task) }));
const sendPasswordResetEmail = vi.hoisted(() => vi.fn(async (): Promise<string> => outcome.value));
vi.mock('@/lib/auth/send-password-reset', () => ({ passwordResetMailReady: () => outcome.value !== 'unconfigured', sendPasswordResetEmail }));
vi.mock('@/lib/server-error-logger', () => ({ logServerError, logServerException: vi.fn(async () => undefined), logServerEvent: vi.fn(async () => undefined) }));
vi.mock('@/lib/admin-logger', () => ({ logSignup: vi.fn(async () => null), logLogin: vi.fn(async () => null), logSecurityEvent: vi.fn(async () => null) }));
vi.mock('@/lib/supabase/server', () => ({ createClient: vi.fn() }));
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: vi.fn() }));
vi.mock('@/app/golf/actions/teams', () => ({ redeemStaffInvite: vi.fn() }));
vi.mock('@/lib/analytics/posthog-server', () => ({ captureServer: vi.fn(async () => undefined) }));

import { isUserInputRejection } from '@/lib/admin/observe-action-result';
import { requestPasswordResetAction } from '../auth';

const ask = () => requestPasswordResetAction('player@example.test');
const SAME = { success: true, message: 'If an account exists with this email, a password reset link will be sent.' };

beforeEach(() => {
  outcome.value = 'sent';
  refused.clear();
  later.tasks = [];
  vi.clearAllMocks();
  sendPasswordResetEmail.mockImplementation(async () => outcome.value);
});

describe('asking for a reset link', () => {
  it.each(['sent', 'no-account', 'send-failed', 'link-failed'])('answers the same when the outcome is %s', async (o) => {
    outcome.value = o;
    expect(await ask()).toEqual(SAME);
  });

  it('replies first and sends the mail after, so the reply never waits for it', async () => {
    let finish = (_: string) => {};
    sendPasswordResetEmail.mockImplementation(() => new Promise<string>((resolve) => (finish = resolve)));
    expect(await ask()).toEqual(SAME);
    expect(sendPasswordResetEmail).not.toHaveBeenCalled();
    const sending = Promise.all(later.tasks.map((task) => task()));
    expect(sendPasswordResetEmail).toHaveBeenCalledTimes(1);
    finish('sent');
    await sending;
  });

  it.each(['send-failed', 'link-failed'])('still logs a mail that ended as %s', async (o) => {
    outcome.value = o;
    await ask();
    await Promise.all(later.tasks.map((task) => task()));
    expect(logServerError).toHaveBeenCalledWith(expect.stringContaining(o), expect.anything());
  });

  it('logs a mail that broke, and one that never finished', async () => {
    sendPasswordResetEmail.mockRejectedValue(new Error('render broke'));
    await ask();
    await Promise.all(later.tasks.map((task) => task()));
    expect(logServerError).toHaveBeenCalledWith(expect.stringContaining('render broke'), expect.anything());

    later.tasks = [];
    sendPasswordResetEmail.mockImplementation(() => new Promise(() => {}));
    await ask();
    vi.useFakeTimers();
    try {
      const sending = Promise.all(later.tasks.map((task) => task()));
      await vi.advanceTimersByTimeAsync(20_000);
      await sending;
    } finally {
      vi.useRealTimers();
    }
    expect(logServerError).toHaveBeenLastCalledWith(expect.stringContaining('no answer in time'), expect.anything());
  });

  it('answers the same when one address has been asked for too often', async () => {
    refused.add('password-reset:email:');
    expect(await ask()).toEqual(SAME);
  });

  it('says it did not send when mail is not set up, which is so for every address', async () => {
    outcome.value = 'unconfigured';
    const r = await ask();
    expect(r).toEqual({ success: false, error: expect.stringMatching(/couldn’t send/i) });
    expect(r.error).not.toMatch(/account/i);
  });

  it('says it did not send when this network has asked too often, whatever the address', async () => {
    refused.add('password-reset:ip-all:');
    const r = await ask();
    expect(r).toEqual({ success: false, error: expect.stringMatching(/couldn’t send/i) });
    // A limit doing its job is not an incident.
    expect(isUserInputRejection(r.error!)).toBe(true);
  });
});
