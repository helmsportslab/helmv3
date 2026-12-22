import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  role: 'admin',
  createAdminClient: vi.fn(),
  selects: [] as Array<[string, string]>,
  rows: {} as Record<string, unknown>,
  failing: null as string | null,
}));

vi.mock('server-only', () => ({}));
vi.mock('@/lib/server-error-logger', () => ({ logServerException: vi.fn(async () => {}) }));
vi.mock('@/lib/supabase/server', () => ({
  createClient: async () => ({
    auth: { getUser: async () => ({ data: { user: { id: 'admin-1' } } }) },
    from: () => ({ select: () => ({ eq: () => ({ single: async () => ({ data: { role: mocks.role }, error: null }) }) }) }),
  }),
}));
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: mocks.createAdminClient }));

import { getCrmSyncHealth, getGmailHealth } from '../crm-sync-health';

function from(table: string) {
  const chain: Record<string, unknown> = {};
  for (const method of ['eq', 'is', 'or', 'not', 'neq', 'gte', 'order', 'limit', 'range', 'maybeSingle']) chain[method] = () => chain;
  chain.select = (columns: string) => { mocks.selects.push([table, columns]); return chain; };
  chain.then = (resolve: (r: unknown) => unknown) =>
    Promise.resolve(
      mocks.failing === table
        ? { data: null, error: { message: 'down' }, count: null }
        : { data: mocks.rows[table] ?? null, error: null, count: 0 },
    ).then(resolve);
  return chain;
}

beforeEach(() => {
  mocks.role = 'admin';
  mocks.selects = [];
  mocks.failing = null;
  mocks.createAdminClient.mockReset().mockReturnValue({ from });
  mocks.rows = {
    background_job_logs: { started_at: '2026-12-21T22:20:00Z' },
    email_events: { created_at: '2026-12-21T11:00:00Z' },
    crm_google_calendar_tokens: null,
    users: [{ email: 'Pat@Example.edu' }, { email: null }],
    crm_coaches: [
      { id: 'c1', name: 'Pat', school: 'Example', status: 'engaged', email: 'pat@example.edu ' },
      { id: 'c2', name: 'Sam', school: 'Other', status: 'contacted', email: 'sam@other.edu' },
      { id: 'c3', name: 'No email', school: 'Third', status: 'contacted', email: null },
    ],
  };
});

describe('getCrmSyncHealth', () => {
  it('lists coaches who have an account but are not marked Won', async () => {
    const health = await getCrmSyncHealth();
    expect(health.signedUp).toEqual([{ id: 'c1', name: 'Pat', school: 'Example', status: 'engaged' }]);
    expect(health.gmail.lastOkAt).toBe('2026-12-21T22:20:00Z');
    expect(health.calendar.connected).toBe(false);
  });

  it('says when the newest Gmail run did nothing', async () => {
    mocks.rows.background_job_logs = { started_at: '2026-12-21T22:20:00Z', metadata: { skipped: 'not-armed' } };
    expect((await getCrmSyncHealth()).gmail.blockedReason).toBe('not-armed');
  });

  it('never reads the Google tokens it reports on', async () => {
    await getCrmSyncHealth();
    expect(mocks.selects.filter(([t]) => t === 'crm_google_calendar_tokens').map(([, c]) => c)).toEqual(['calendar_name, bookings_read_at']);
  });

  it('fails rather than reporting a source it could not read as silent', async () => {
    mocks.failing = 'background_job_logs';
    await expect(getCrmSyncHealth()).rejects.toThrow('Could not read the');
  });

  it('refuses anyone who is not an admin before using the service role', async () => {
    mocks.role = 'coach';
    await expect(getCrmSyncHealth()).rejects.toThrow('Forbidden');
    expect(mocks.createAdminClient).not.toHaveBeenCalled();
  });
});

describe('getGmailHealth', () => {
  it('gives the Inbox the same answer Settings shows, without reading the rest', async () => {
    mocks.rows.background_job_logs = { started_at: '2026-12-21T22:20:00Z', metadata: { skipped: 'not-armed' } };
    const gmail = await getGmailHealth();
    expect(new Set(mocks.selects.map(([table]) => table))).toEqual(new Set(['background_job_logs']));
    expect(gmail).toEqual((await getCrmSyncHealth()).gmail);
    expect(gmail.blockedReason).toBe('not-armed');
  });

  it('fails when it can’t tell, and refuses anyone who is not an admin', async () => {
    mocks.failing = 'background_job_logs';
    await expect(getGmailHealth()).rejects.toThrow('Could not read the');
    mocks.role = 'coach';
    await expect(getGmailHealth()).rejects.toThrow('Forbidden');
  });
});
