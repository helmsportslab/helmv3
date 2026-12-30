import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const m = vi.hoisted(() => ({
  notices: 0,
  accepted: 0,
  people: ['u1', 'u2'],
  fail: null as string | null,
  logged: vi.fn(async (..._args: unknown[]) => {}),
}));

vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: () => ({
    from: (table: string) => {
      const q = { counting: false };
      const chain: Record<string, unknown> = {
        select: (_c: string, o?: { head?: boolean }) => {
          q.counting = Boolean(o?.head);
          return chain;
        },
        insert: async () => ({ data: null, error: null }),
        then: (ok: (v: unknown) => unknown) =>
          Promise.resolve(
            m.fail === table
              ? { data: null, count: null, error: { message: 'timeout' } }
              : q.counting
                ? { data: null, count: table === 'notifications' ? m.notices : m.accepted, error: null }
                : { data: m.people.map((user_id) => ({ user_id })), error: null },
          ).then(ok),
      };
      for (const step of ['gte', 'eq', 'in', 'order', 'range']) chain[step] = () => chain;
      return chain;
    },
  }),
}));
vi.mock('@/lib/server-error-logger', () => ({ logServerEvent: m.logged, logServerException: vi.fn(), logServerError: vi.fn() }));
vi.mock('@/lib/observability/cron-monitors', () => ({
  startCronCheckIn: () => null,
  finishCronCheckIn: () => {},
  flushCronCheckIn: async () => {},
}));

async function run() {
  const { GET } = await import('../route');
  return GET(new NextRequest('https://helmsportslabs.com/api/cron/push-health', { headers: { authorization: 'Bearer s' } }));
}

describe('GET /api/cron/push-health', () => {
  beforeEach(() => {
    vi.stubEnv('CRON_SECRET', 's');
    m.logged.mockClear();
    m.fail = null;
    m.notices = 72;
    m.accepted = 0;
  });
  afterEach(() => vi.unstubAllEnvs());

  it('warns once when notices were made and no phone took a push', async () => {
    const body = await (await run()).json();
    expect(body).toMatchObject({ health: 'silent', notices: 72, accepted: 0 });
    expect(m.logged).toHaveBeenCalledTimes(1);
    expect(m.logged.mock.calls[0]![2]).toBe('error');
  });

  it('says nothing when a phone took one, or when there was too little to judge', async () => {
    m.accepted = 1;
    expect((await (await run()).json()).health).toBe('working');
    m.accepted = 0;
    m.notices = 3;
    expect((await (await run()).json()).health).toBe('quiet');
    expect(m.logged).not.toHaveBeenCalled();
  });

  it('fails the run on a failed read instead of calling pushes healthy', async () => {
    m.fail = 'device_tokens';
    const failed = await run().then((r) => r.status >= 500, () => true);
    expect(failed).toBe(true);
  });
});
