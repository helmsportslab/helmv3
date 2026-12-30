import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * Send a suggestion's server action (CH-1913, CH-1006): who sent it comes from the session, the text is checked, the
 * rate limit holds, the email goes through the ops transport with the right subject, recipients and Reply-To, and a
 * missing config is a failure the sheet can show, never a throw. Offline: Supabase and Resend are fakes.
 */
const m = vi.hoisted(() => ({
  user: null as null | { id: string; email?: string },
  coach: null as null | Record<string, unknown>,
  player: null as null | Record<string, unknown>,
  teamName: 'UNCW Women’s Golf' as string | null,
  send: vi.fn(async (_payload: Record<string, unknown>) => ({ data: { id: 'msg-1' }, error: null as null | { message: string } })),
  rate: vi.fn(async () => ({ allowed: true, remaining: 4, resetAt: 0 })),
  logError: vi.fn(async (..._args: unknown[]) => undefined),
}));

vi.mock('@/lib/supabase/server', () => ({
  createClient: async () => ({
    auth: { getUser: async () => ({ data: { user: m.user }, error: null }) },
    from: (table: string) => {
      const row = table === 'golf_coaches' ? m.coach : table === 'golf_players' ? m.player : m.teamName ? { name: m.teamName } : null;
      const q = { select: () => q, eq: () => q, maybeSingle: async () => ({ data: row, error: null }) };
      return q;
    },
  }),
}));
vi.mock('@/lib/golf/dashboard-request-cache', () => ({
  resolveCoachActiveTeamForRequest: async () => ({ status: 'ok', teamId: 'team-1' }),
  readTeamForRequest: async () => ({ data: m.teamName ? { name: m.teamName } : null, error: null }),
  getActivePlayerTeamMembership: async () => ({ data: { team_id: 'team-1', golf_teams: { id: 'team-1', name: m.teamName } }, error: null }),
}));
vi.mock('@/lib/auth/rate-limit', () => ({ checkRateLimit: m.rate }));
vi.mock('@/lib/server-error-logger', () => ({ logServerError: m.logError }));
// The wrapper's own behaviour is tested where it lives; here it is the function it wraps.
vi.mock('@/lib/admin/observed-action', () => ({ withAdminObserved: (_n: string, _o: unknown, fn: unknown) => fn }));
vi.mock('resend', () => ({
  Resend: class {
    emails = { send: m.send };
  },
}));

import { sendSuggestion } from '../suggestion';
import { __resetOpsTransportForTests } from '@/lib/admin/digest/transport';

const USER = { id: '6b1f3c1e-2a7d-4b8e-9f00-1234567890ab', email: 'dana@school.edu' };
const input = { text: '  Let me filter <rounds> by course  ', page: 'P011', route: '/golf/dashboard/rounds', platform: 'ios-app' };

beforeEach(() => {
  __resetOpsTransportForTests();
  m.user = USER;
  m.coach = { id: 'coach-1', full_name: 'Dana Reyes', organization_id: 'org-1', onboarding_completed: true };
  m.player = null;
  m.teamName = 'UNCW Women’s Golf';
  m.send.mockClear();
  m.rate.mockClear();
  m.rate.mockResolvedValue({ allowed: true, remaining: 4, resetAt: 0 });
  m.logError.mockClear();
  vi.stubEnv('OPS_DIGEST_RESEND_API_KEY', 'ops-key');
  vi.stubEnv('OPS_DIGEST_TO', 'admin@helm.test, owner@helm.test');
  vi.stubEnv('VERCEL_ENV', 'production');
  vi.stubEnv('NEXT_PUBLIC_SENTRY_RELEASE', 'abc1234');
});
afterEach(() => vi.unstubAllEnvs());

function payload(): Record<string, unknown> {
  return m.send.mock.calls[0]?.[0] as Record<string, unknown>;
}

describe('sendSuggestion', () => {
  it('refuses a caller who is not signed in, and sends nothing', async () => {
    m.user = null;
    await expect(sendSuggestion(input)).resolves.toEqual({ ok: false, reason: 'signed-out' });
    expect(m.send).not.toHaveBeenCalled();
    expect(m.rate).not.toHaveBeenCalled();
  });

  it('refuses an account with no golf coach or player profile', async () => {
    m.coach = null;
    await expect(sendSuggestion(input)).resolves.toEqual({ ok: false, reason: 'signed-out' });
    expect(m.send).not.toHaveBeenCalled();
  });

  it('refuses empty text (after trimming) and text over 2000 characters, without counting them against the limit', async () => {
    await expect(sendSuggestion({ ...input, text: '   \n ' })).resolves.toEqual({ ok: false, reason: 'empty' });
    await expect(sendSuggestion({ ...input, text: 'x'.repeat(2001) })).resolves.toEqual({ ok: false, reason: 'too-long' });
    expect(m.rate).not.toHaveBeenCalled();
    expect(m.send).not.toHaveBeenCalled();
    // 2000 exactly, with the spaces trimmed off, is allowed.
    await expect(sendSuggestion({ ...input, text: `  ${'x'.repeat(2000)}  ` })).resolves.toEqual({ ok: true });
  });

  it('holds about five an hour per user', async () => {
    m.rate.mockResolvedValueOnce({ allowed: false, remaining: 0, resetAt: 0 });
    await expect(sendSuggestion(input)).resolves.toEqual({ ok: false, reason: 'rate-limited' });
    expect(m.rate).toHaveBeenCalledWith(`clubhouse-suggestion:${USER.id}`, { maxAttempts: 5, windowMs: 3_600_000 });
    expect(m.send).not.toHaveBeenCalled();
  });

  it('emails the owners with the subject, recipients, Reply-To and an escaped body carrying every detail', async () => {
    await expect(sendSuggestion(input)).resolves.toEqual({ ok: true });
    const p = payload();
    expect(p.subject).toBe('Suggestion from Dana Reyes (Coach, UNCW Women’s Golf)');
    expect(p.to).toEqual(['admin@helm.test', 'owner@helm.test']);
    expect(p.replyTo).toBe('dana@school.edu');
    const text = p.text as string;
    expect(text.startsWith('Let me filter <rounds> by course\n')).toBe(true);
    for (const line of ['From: Dana Reyes', 'Role: Coach', 'Team: UNCW Women’s Golf', 'Email: dana@school.edu', `User id: ${USER.id}`, 'Screen: P011 · /golf/dashboard/rounds', 'Platform: iOS app', 'Release: abc1234']) {
      expect(text).toContain(line);
    }
    expect(text).toMatch(/Sent: \d{4}-\d{2}-\d{2} \d{2}:\d{2} UTC/);
    const html = p.html as string;
    expect(html).toContain('Let me filter &lt;rounds&gt; by course');
    expect(html).not.toContain('<rounds>');
  });

  it('names a player from their profile and team, never from anything the browser sent', async () => {
    m.coach = null;
    m.player = { id: 'player-1', first_name: 'Jo', last_name: 'Kim', onboarding_completed: true };
    m.teamName = 'Varsity';
    await sendSuggestion({ ...input, name: 'Someone Else', role: 'coach' } as typeof input);
    expect(payload().subject).toBe('Suggestion from Jo Kim (Player, Varsity)');
  });

  it('drops a screen or platform that does not fit its pattern, and still sends', async () => {
    await expect(sendSuggestion({ ...input, page: '<P1>', route: 'javascript:alert(1)', platform: 'toaster' })).resolves.toEqual({ ok: true });
    expect(payload().text).toContain('Screen: Unknown');
    expect(payload().text).toContain('Platform: Unknown');
  });

  it('marks a send from outside production in the subject', async () => {
    vi.stubEnv('VERCEL_ENV', 'preview');
    await sendSuggestion(input);
    expect(payload().subject).toBe('[preview] Suggestion from Dana Reyes (Coach, UNCW Women’s Golf)');
  });

  it('with no ops key, fails (never throws) and logs a reason without the words or the email', async () => {
    vi.stubEnv('OPS_DIGEST_RESEND_API_KEY', '');
    await expect(sendSuggestion(input)).resolves.toEqual({ ok: false, reason: 'unavailable' });
    expect(m.send).not.toHaveBeenCalled();
    expect(m.logError).toHaveBeenCalledTimes(1);
    const logged = JSON.stringify(m.logError.mock.calls[0]);
    expect(logged).toContain('ops-transport-not-configured');
    expect(logged).not.toContain('filter');
    expect(logged).not.toContain('dana@school.edu');
  });

  it('with no recipients, fails and logs', async () => {
    vi.stubEnv('OPS_DIGEST_TO', '');
    await expect(sendSuggestion(input)).resolves.toEqual({ ok: false, reason: 'unavailable' });
    expect(JSON.stringify(m.logError.mock.calls[0])).toContain('missing-recipient');
  });

  it('when Resend refuses or throws, fails without quoting its message', async () => {
    m.send.mockResolvedValueOnce({ data: null as unknown as { id: string }, error: { message: 'Invalid replyTo dana@school.edu' } });
    await expect(sendSuggestion(input)).resolves.toEqual({ ok: false, reason: 'unavailable' });
    expect(JSON.stringify(m.logError.mock.calls[0])).not.toContain('dana@school.edu');
    m.send.mockRejectedValueOnce(new Error('network down'));
    await expect(sendSuggestion(input)).resolves.toEqual({ ok: false, reason: 'unavailable' });
  });

  it('a team that cannot be read says No team and still sends', async () => {
    m.teamName = null;
    await expect(sendSuggestion(input)).resolves.toEqual({ ok: true });
    expect(payload().subject).toBe('Suggestion from Dana Reyes (Coach, No team)');
  });
});
