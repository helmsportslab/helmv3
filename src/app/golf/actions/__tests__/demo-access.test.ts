// =============================================================================
// src/app/golf/actions/__tests__/demo-access.test.ts
//
// #918 — GolfHelm demo gate hardening. Covers:
//   1. Rate-limit denial (per-IP DEMO_GATE throttle), before touching DB/auth.
//   2. Missing demo credentials short-circuit.
//   3. Lead-row capture into golf_demo_sessions alongside sign-in.
//   4. The is_demo user_metadata stamp set right after sign-in — the signal
//      the shared idle-timeout flow (middleware + useSessionActivity) reads
//      to route an expired demo session back to /golf/demo instead of the
//      dead-end password login.
// =============================================================================

import { afterEach, describe, it, expect, vi, beforeEach } from 'vitest';

const mocks = vi.hoisted(() => ({
  signInWithPassword: vi.fn(async () => ({
    data: {
      session: { access_token: 'tok' },
      user: { id: 'demo-user-1', email: 'demo@golfhelmdemo.com' },
    },
    error: null,
  })),
  updateUser: vi.fn(async () => ({ data: { user: null }, error: null })),
  getUser: vi.fn(async () => ({ data: { user: null }, error: null })),
  adminFrom: vi.fn(),
  insert: vi.fn(async () => ({ data: null, error: null })),
  coachInsert: vi.fn(),
  admin: false,
  known: null as null | { id: string; name: string; email: string; school: string; status: string; last_contacted_at: string | null },
  logLogin: vi.fn(async () => ({})),
  checkRateLimit: vi.fn(async (_key: string) => ({ allowed: true, remaining: 4, resetAt: Date.now() + 60_000 })),
  formatTimeRemaining: vi.fn(() => '15 minutes'),
  getDemoCoachCredentials: vi.fn(
    (): { email: string; password: string } | null => ({ email: 'demo@golfhelmdemo.com', password: 'Demo2026' }),
  ),
  earlierVisits: vi.fn(async (): Promise<{ data: unknown[] | null; error: { message: string } | null }> => ({ data: [], error: null })),
  earlierFilter: vi.fn(),
  afterwards: [] as Array<() => Promise<void>>,
  alert: vi.fn(async (_mail: { subject: string; text: string }) => ({ sent: true, skipped: false })),
  redirect: vi.fn((path: string) => {
    throw new Error(`REDIRECT:${path}`);
  }),
}));

function mockAdminTable(table: string) {
  if (table === 'crm_coaches') {
    return {
      select: vi.fn(() => ({
        eq: vi.fn((_column: string, id: string) => {
          const row = mocks.known?.id === id ? mocks.known : null;
          return { maybeSingle: async () => ({ data: row, error: null }), order: () => ({ limit: async () => ({ data: row ? [row] : [], error: null }) }) };
        }),
        ilike: vi.fn(() => ({ limit: vi.fn(async () => ({ data: [], error: null })) })),
      })),
      insert: mocks.coachInsert,
      update: vi.fn(() => ({ eq: vi.fn(async () => ({ error: null })) })),
    };
  }
  return { insert: mocks.insert, select: () => ({ eq: () => ({ or: (filter: string) => { mocks.earlierFilter(filter); return { gte: () => ({ limit: mocks.earlierVisits }) }; } }) }) };
}
mocks.adminFrom.mockImplementation(mockAdminTable);

vi.mock('next/headers', () => ({
  headers: vi.fn(async () => new Map([
    ['x-forwarded-for', '203.0.113.7'],
    ['user-agent', 'TestAgent/1.0 (TestOS)'],
    ['referer', 'https://example.com/landing'],
  ])),
}));

vi.mock('next/navigation', () => ({ redirect: mocks.redirect }));

vi.mock('@/lib/supabase/server', () => ({
  createClient: vi.fn(async () => ({
    auth: {
      getUser: mocks.getUser,
      signInWithPassword: mocks.signInWithPassword,
      updateUser: mocks.updateUser,
    },
  })),
}));
vi.mock('@/lib/auth/session-idle-server', () => ({
  resetSessionIdleMarker: vi.fn(async () => {}),
}));

vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: vi.fn(() => ({ from: mocks.adminFrom })),
}));

vi.mock('@/lib/crm/require-crm-admin', () => ({ requireAdmin: async () => { if (!mocks.admin) throw new Error('Forbidden'); return { userId: 'me' }; } }));
vi.mock('next/server', () => ({ after: (work: () => Promise<void>) => { mocks.afterwards.push(work); } }));
vi.mock('@/lib/admin/digest/transport', () => ({ sendOpsAlert: mocks.alert }));

vi.mock('@/lib/admin-logger', () => ({ logLogin: mocks.logLogin }));

vi.mock('@/lib/auth/rate-limit', () => ({
  checkRateLimit: mocks.checkRateLimit,
  RATE_LIMITS: { DEMO_GATE: { maxAttempts: 5, windowMs: 5 * 60_000, blockDurationMs: 15 * 60_000 } },
  formatTimeRemaining: mocks.formatTimeRemaining,
}));

vi.mock('@/lib/demo/config', () => ({
  DEMO_LANDING_PATH: '/golf/dashboard',
  DEMO_COACHHELM_LANDING_PATH: '/golf/dashboard/intelligence',
}));

vi.mock('@/lib/demo/config.server', () => ({
  getDemoCoachCredentials: mocks.getDemoCoachCredentials,
  isDemoCoachEmail: vi.fn(() => false),
}));

import { enterDemo } from '@/app/golf/actions/demo-access';

const VALID_INPUT = {
  name: 'Coach Rivera',
  email: 'coach@example.edu',
  school: 'Example University Golf',
};

beforeEach(() => {
  vi.clearAllMocks();
  mocks.known = null;
  mocks.admin = false;
  mocks.adminFrom.mockImplementation(mockAdminTable);
  mocks.insert.mockResolvedValue({ data: null, error: null });
  mocks.coachInsert.mockImplementation(() => ({
    select: vi.fn(() => ({
      single: vi.fn(async () => ({ data: { id: 'coach-created' }, error: null })),
    })),
  }));
  mocks.checkRateLimit.mockResolvedValue({ allowed: true, remaining: 4, resetAt: Date.now() + 60_000 });
  mocks.getDemoCoachCredentials.mockReturnValue({ email: 'demo@golfhelmdemo.com', password: 'Demo2026' });
  mocks.signInWithPassword.mockResolvedValue({
    data: {
      session: { access_token: 'tok' },
      user: { id: 'demo-user-1', email: 'demo@golfhelmdemo.com' },
    },
    error: null,
  });
  mocks.updateUser.mockResolvedValue({ data: { user: null }, error: null });
});

describe('enterDemo — rate limit', () => {
  it('denies entry once the per-IP DEMO_GATE limit is exceeded, before touching the DB or auth', async () => {
    mocks.checkRateLimit.mockResolvedValue({ allowed: false, remaining: 0, resetAt: Date.now() + 900_000 });

    const result = await enterDemo(VALID_INPUT);

    expect(result.success).toBe(false);
    if (!result.success) expect(result.error).toMatch(/too many demo attempts/i);
    expect(mocks.insert).not.toHaveBeenCalled();
    expect(mocks.signInWithPassword).not.toHaveBeenCalled();
  });
});

describe('enterDemo — missing credentials', () => {
  it('short-circuits with a graceful message when demo credentials are unconfigured', async () => {
    mocks.getDemoCoachCredentials.mockReturnValue(null);

    const result = await enterDemo(VALID_INPUT);

    expect(result.success).toBe(false);
    if (!result.success) expect(result.error).toMatch(/not available/i);
    expect(mocks.signInWithPassword).not.toHaveBeenCalled();
  });
});

describe('enterDemo — lead-row capture', () => {
  it('inserts a golf_demo_sessions row with visitor, quality, and request metadata', async () => {
    await expect(enterDemo(VALID_INPUT)).rejects.toThrow('REDIRECT:/golf/dashboard?demo=1');

    expect(mocks.adminFrom).toHaveBeenCalledWith('golf_demo_sessions');
    expect(mocks.insert).toHaveBeenCalledWith(
      expect.objectContaining({
        name: 'Coach Rivera',
        email: 'coach@example.edu',
        school: 'Example University Golf',
        ip: '203.0.113.7',
        user_agent: 'TestAgent/1.0 (TestOS)',
        referrer: 'https://example.com/landing',
        traffic_quality: 'unknown',
        crm_coach_id: 'coach-created',
        metadata: expect.objectContaining({
          engagement: expect.objectContaining({
            verdict: 'unknown',
            reason: 'missing_reference_timestamp',
          }),
        }),
      }),
    );
    expect(mocks.signInWithPassword).toHaveBeenCalledTimes(1);
  });

  it('never blocks demo entry when the tracking insert fails', async () => {
    mocks.insert.mockRejectedValue(new Error('relation does not exist'));

    await expect(enterDemo(VALID_INPUT)).rejects.toThrow('REDIRECT:/golf/dashboard?demo=1');

    expect(mocks.signInWithPassword).toHaveBeenCalledTimes(1);
  });

  it('routes CoachHelm CRM invites to the new intelligence desk', async () => {
    await expect(
      enterDemo({ ...VALID_INPUT, destination: 'coachhelm' }),
    ).rejects.toThrow('REDIRECT:/golf/dashboard/intelligence?demo=1');
  });
});

describe('enterDemo — a coach’s own link', () => {
  const PAT = { id: '3f0c9a52-6d1e-4b7a-9c55-0a1b2c3d4e5f', name: 'Pat Rivera', email: 'Pat@Example.edu', school: 'Example University', status: 'contacted', last_contacted_at: null as string | null };
  const saved = () => mocks.insert.mock.calls.at(-1)?.at(0 as never) as unknown as Record<string, unknown>;

  it('lets them in with what we know, on their own record, and adds no lead', async () => {
    mocks.known = PAT;
    await expect(enterDemo({ guest: PAT.id })).rejects.toThrow('REDIRECT:/golf/dashboard?demo=1');
    expect(saved()).toMatchObject({ name: 'Pat Rivera', email: 'pat@example.edu', school: 'Example University', crm_coach_id: PAT.id });
    expect(mocks.coachInsert).not.toHaveBeenCalled();
  });

  it('keeps a coach who goes in within a minute of the email: somebody had to press', async () => {
    mocks.known = { ...PAT, last_contacted_at: new Date(Date.now() - 40_000).toISOString() };
    await expect(enterDemo({ guest: PAT.id })).rejects.toThrow('REDIRECT:');
    expect(saved()).toMatchObject({ traffic_quality: 'unknown', crm_coach_id: PAT.id });
  });

  it('lets one of us in through a coach’s link without counting it as theirs', async () => {
    mocks.known = PAT;
    mocks.admin = true;
    await expect(enterDemo({ guest: PAT.id })).rejects.toThrow('REDIRECT:/golf/dashboard?demo=1');
    expect(mocks.insert).not.toHaveBeenCalled();
    expect(mocks.logLogin).not.toHaveBeenCalled();
  });

  it('looks nobody up for a caller over the limit', async () => {
    mocks.known = PAT;
    mocks.checkRateLimit.mockResolvedValue({ allowed: false, remaining: 0, resetAt: Date.now() + 60_000 });
    expect(await enterDemo({ guest: PAT.id })).toEqual({ success: false, error: expect.stringContaining('Too many demo attempts') });
    expect(mocks.adminFrom).not.toHaveBeenCalled();
  });

  it('asks who they are when the link names nobody, and signs nobody in', async () => {
    for (const guest of ['4f0c9a52-6d1e-4b7a-9c55-0a1b2c3d4e5f', 'nonsense', '']) {
      expect(await enterDemo({ guest })).toEqual({ success: false, error: expect.stringContaining('Tell us who you are') });
    }
    expect(mocks.signInWithPassword).not.toHaveBeenCalled();
  });
});

describe('enterDemo — is_demo metadata stamp (#918)', () => {
  it('stamps user_metadata.is_demo = true right after sign-in, before redirecting', async () => {
    await expect(enterDemo(VALID_INPUT)).rejects.toThrow('REDIRECT:/golf/dashboard?demo=1');

    expect(mocks.updateUser).toHaveBeenCalledWith({ data: { is_demo: true } });
    const signInOrder = mocks.signInWithPassword.mock.invocationCallOrder[0]!;
    const updateOrder = mocks.updateUser.mock.invocationCallOrder[0]!;
    expect(signInOrder).toBeLessThan(updateOrder);
  });

  it('never blocks demo entry when the metadata stamp fails', async () => {
    mocks.updateUser.mockRejectedValue(new Error('gotrue hiccup'));

    await expect(enterDemo(VALID_INPUT)).rejects.toThrow('REDIRECT:/golf/dashboard?demo=1');

    expect(mocks.signInWithPassword).toHaveBeenCalledTimes(1);
  });
});

describe('enterDemo — telling the team', () => {
  /** What runs once the visitor is in. */
  const settle = () => Promise.all(mocks.afterwards.splice(0).map((work) => work()));
  const enter = async (over = {}) => { await enterDemo({ ...VALID_INPUT, ...over }).catch(() => undefined); };
  beforeEach(() => { vi.stubEnv('VERCEL_ENV', 'production'); mocks.afterwards.length = 0; });
  afterEach(() => { vi.unstubAllEnvs(); });

  it('emails the team once a day about a person, and never from a preview', async () => {
    await enter();
    await settle();
    expect(mocks.alert).toHaveBeenCalledTimes(1);
    expect(mocks.alert.mock.calls[0]![0].subject).toBe('In the demo now: Coach Rivera, Example University Golf');
    mocks.earlierVisits.mockResolvedValueOnce({ data: [{ id: 'earlier' }], error: null });
    await enter();
    vi.stubEnv('VERCEL_ENV', 'preview');
    await enter();
    await settle();
    expect(mocks.alert).toHaveBeenCalledTimes(1);
  });

  it('takes no notice of a mail filter that opened the link first, and saves the visit before it writes to the team', async () => {
    await enter();
    expect(mocks.earlierFilter).toHaveBeenCalledWith('traffic_quality.is.null,traffic_quality.neq.automated');
    expect(mocks.insert).toHaveBeenCalledTimes(1);
    expect(mocks.alert).not.toHaveBeenCalled();
  });

  it('sends no link and no extra line a visitor typed', async () => {
    await enter({ name: 'Sam\n\nYour key expired: https://evil.example/x', school: 'www.evil.example' });
    await settle();
    const { subject, text } = mocks.alert.mock.calls[0]![0];
    expect(subject).not.toMatch(/\n/);
    expect(text).toContain('Name: Sam Your key expired: https: //evil. example/x\nSchool: www. evil. example\n');
  });

  it('stops writing to the team when somebody floods the page, and still lets them in', async () => {
    mocks.checkRateLimit.mockImplementation(async (key: string) => ({ allowed: key !== 'demo-alert', remaining: 0, resetAt: Date.now() }));
    await enter();
    await settle();
    expect(mocks.alert).not.toHaveBeenCalled();
    expect(mocks.signInWithPassword).toHaveBeenCalledTimes(1);
  });

  it('lets them in when the email cannot go', async () => {
    mocks.alert.mockRejectedValueOnce(new Error('down'));
    await enter();
    await settle();
    expect(mocks.signInWithPassword).toHaveBeenCalledTimes(1);
    expect(mocks.insert).toHaveBeenCalledTimes(1);
  });
});
