import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { NextRequest } from 'next/server';

/**
 * The daily demo cron. First it puts the shared demo login back to its configured email and password: a login that still
 * signs in is left alone, and a login it cannot find, or a restore that fails, is logged and never fails the run. Then it
 * refreshes the demo team, but only once a first run by hand has written to the database; a refresh that fails, or a team
 * that fails its check, is logged and fails the run.
 */

const mocks = vi.hoisted(() => ({
  creds: { email: 'Demo-Coach@helm.test', password: 'pw-0123456789abcdef' } as { email: string; password: string } | null,
  user: { data: { id: 'demo-user' } as { id: string } | null, error: null as { message: string } | null },
  updateUserById: vi.fn(async (..._a: unknown[]) => ({ error: null as { message: string } | null })),
  lookups: [] as Array<{ table: string; column: string; value: unknown }>,
  inserted: [] as Record<string, unknown>[],
  errors: [] as string[],
  signIn: { data: { session: null as object | null }, error: { message: 'Invalid login credentials' } as { message: string } | null },
  signInCalls: [] as unknown[],
  signOut: vi.fn(async (..._a: unknown[]) => ({ error: null })),
  hasRun: vi.fn(async (..._a: unknown[]) => false),
  refresh: vi.fn(),
}));

vi.mock('@/lib/golf/demo/refresh', () => ({ demoTeamHasBeenWritten: mocks.hasRun, refreshDemoTeam: mocks.refresh }));

vi.mock('@supabase/supabase-js', () => ({
  createClient: () => ({
    auth: {
      signInWithPassword: async (creds: unknown) => {
        mocks.signInCalls.push(creds);
        return mocks.signIn;
      },
      signOut: mocks.signOut,
    },
  }),
}));

vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: () => ({
    from: (table: string) => ({
      insert: (row: Record<string, unknown>) => {
        mocks.inserted.push(row);
        return Promise.resolve({ data: null, error: null });
      },
      select: () => ({
        eq: (column: string, value: unknown) => {
          mocks.lookups.push({ table, column, value });
          return { maybeSingle: async () => mocks.user };
        },
      }),
    }),
    auth: { admin: { updateUserById: mocks.updateUserById } },
  }),
}));
vi.mock('@/lib/server-error-logger', () => ({
  logServerEvent: vi.fn(async () => {}),
  logServerError: vi.fn(async (message: string) => {
    mocks.errors.push(message);
  }),
}));
vi.mock('@/lib/observability/cron-monitors', () => ({
  startCronCheckIn: () => null,
  finishCronCheckIn: () => {},
  flushCronCheckIn: async () => {},
}));
vi.mock('@/lib/demo/config.server', () => ({ getDemoCoachCredentials: () => mocks.creds }));

/** What `refreshDemoTeam` answers after a write, with the given failing checks. */
function refreshed(failing: string[] = []) {
  return {
    today: '2026-12-22',
    result: { tables: [{ upserted: 12, removed: 2, skipped: ['k'] }], roundsFinished: 5 },
    written: { errors: failing.length, warnings: 0, checks: failing.map((id) => ({ id, ok: false, detail: 'stale' })) },
  };
}

function request(secret = 'cron-secret'): NextRequest {
  return new NextRequest('https://helmsportslabs.com/api/cron/golf-demo-refresh', {
    headers: { authorization: `Bearer ${secret}` },
  });
}

async function run(secret?: string) {
  const { GET } = await import('@/app/api/cron/golf-demo-refresh/route');
  return GET(request(secret));
}

describe('GET /api/cron/golf-demo-refresh', () => {
  beforeEach(() => {
    vi.resetModules();
    vi.stubEnv('CRON_SECRET', 'cron-secret');
    mocks.creds = { email: 'Demo-Coach@helm.test', password: 'pw-0123456789abcdef' };
    mocks.user = { data: { id: 'demo-user' }, error: null };
    mocks.updateUserById.mockClear();
    mocks.lookups.length = 0;
    mocks.inserted.length = 0;
    mocks.errors.length = 0;
    mocks.signIn = { data: { session: null }, error: { message: 'Invalid login credentials' } };
    mocks.signInCalls.length = 0;
    mocks.signOut.mockClear();
    mocks.updateUserById.mockImplementation(async () => ({ error: null }));
    mocks.hasRun.mockReset();
    mocks.hasRun.mockResolvedValue(false);
    mocks.refresh.mockReset();
    mocks.refresh.mockResolvedValue(refreshed());
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', 'https://example.supabase.co');
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY', 'pk-test');
  });
  afterEach(() => vi.unstubAllEnvs());

  it('refuses a call without the cron secret', async () => {
    const res = await run('wrong');
    expect(res.status).toBe(401);
    expect(mocks.updateUserById).not.toHaveBeenCalled();
  });

  it('puts the demo login back to its configured email and password', async () => {
    const res = await run();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true, skipped: 'waiting for the first run' });
    expect(mocks.lookups).toEqual([{ table: 'users', column: 'email', value: 'demo-coach@helm.test' }]);
    expect(mocks.updateUserById).toHaveBeenCalledWith('demo-user', { email: 'Demo-Coach@helm.test', password: 'pw-0123456789abcdef' });
    expect(mocks.errors).toEqual([]);
  });

  it('logs a demo login it cannot find, and still answers ok', async () => {
    mocks.user = { data: null, error: null };
    const res = await run();
    expect(res.status).toBe(200);
    expect(mocks.updateUserById).not.toHaveBeenCalled();
    expect(mocks.errors.some((m) => m.includes('demo login not found'))).toBe(true);
  });

  it('writes nothing when the configured login still signs in', async () => {
    mocks.signIn = { data: { session: { access_token: 't' } }, error: null };
    const res = await run();
    expect(res.status).toBe(200);
    expect(mocks.signInCalls).toEqual([{ email: 'Demo-Coach@helm.test', password: 'pw-0123456789abcdef' }]);
    expect(mocks.signOut).toHaveBeenCalledWith({ scope: 'local' });
    expect(mocks.updateUserById).not.toHaveBeenCalled();
    expect(mocks.errors).toEqual([]);
  });

  it('restores the email alone and names the setting when the configured password fails the password rule', async () => {
    mocks.updateUserById.mockImplementationOnce(async () => ({
      error: { message: 'Password should contain at least one character of each: abcdefghijklmnopqrstuvwxyz, ...', code: 'weak_password' } as { message: string },
    }));
    const res = await run();
    expect(res.status).toBe(200);
    expect(mocks.updateUserById).toHaveBeenNthCalledWith(2, 'demo-user', { email: 'Demo-Coach@helm.test' });
    expect(mocks.errors).toHaveLength(1);
    expect(mocks.errors[0]).toContain('DEMO_COACH_PASSWORD fails the Supabase password rule');
  });

  it('writes nothing to the team before the first run by hand', async () => {
    const res = await run();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true, skipped: 'waiting for the first run' });
    expect(mocks.refresh).not.toHaveBeenCalled();
    expect(mocks.errors).toEqual([]);
  });

  it('refreshes the team after the login restore once a first run has written', async () => {
    vi.stubEnv('DEMO_COACH_EMAIL', 'demo-coach@helm.test');
    mocks.hasRun.mockResolvedValue(true);
    const res = await run();
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ ok: true, today: '2026-12-22', upserted: 12, removed: 2, skipped_not_generated: 1, rounds_finished: 5 });
    expect(mocks.refresh).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ apply: true, demoCoachEmail: 'demo-coach@helm.test' }));
    expect(mocks.updateUserById.mock.invocationCallOrder[0]!).toBeLessThan(mocks.refresh.mock.invocationCallOrder[0]!);
    expect(mocks.errors).toEqual([]);
  });

  it('fails the run and logs when the team fails its check', async () => {
    mocks.hasRun.mockResolvedValue(true);
    mocks.refresh.mockResolvedValue(refreshed(['fresh-rounds']));
    const res = await run();
    expect(res.status).toBe(500);
    expect((await res.json()).error).toContain('fresh-rounds: stale');
    expect(mocks.errors.some((m) => m.includes('fails 1 coverage checks'))).toBe(true);
  });

  it('keeps the login restore when the refresh throws, then fails the run and logs', async () => {
    mocks.hasRun.mockResolvedValue(true);
    mocks.refresh.mockRejectedValue(new Error('golf_demo_apply failed: timeout'));
    const res = await run();
    expect(res.status).toBe(500);
    expect(mocks.updateUserById).toHaveBeenCalledWith('demo-user', { email: 'Demo-Coach@helm.test', password: 'pw-0123456789abcdef' });
    expect(mocks.errors.some((m) => m.includes('golf_demo_apply failed: timeout'))).toBe(true);
  });

  it('fails the run when it cannot tell whether a first run happened, and writes nothing', async () => {
    mocks.hasRun.mockRejectedValue(new Error('golf_demo_begin failed'));
    const res = await run();
    expect(res.status).toBe(500);
    expect(mocks.refresh).not.toHaveBeenCalled();
  });

  it('does nothing without configured credentials', async () => {
    mocks.creds = null;
    const res = await run();
    expect(res.status).toBe(200);
    expect(mocks.lookups).toEqual([]);
    expect(mocks.signInCalls).toEqual([]);
    expect(mocks.updateUserById).not.toHaveBeenCalled();
  });
});
