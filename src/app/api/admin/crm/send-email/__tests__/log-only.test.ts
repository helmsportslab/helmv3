// "I sent this from Gmail" only writes to the log. Supabase returns its errors instead of throwing them, so a row that
// never saved used to count as logged.
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ writes: [] as Array<{ table: string; coach: string; value: Record<string, unknown> }>, fails: (_w: { table: string; coach: string }) => false as boolean }));
vi.mock('server-only', () => ({}));
vi.mock('@/lib/server-error-logger', () => ({ logServerError: vi.fn(async () => {}) }));
vi.mock('@/lib/admin/require-super-admin', () => ({ checkSuperAdminAccess: async () => ({ allowed: true, context: { userId: 'admin-1', email: null } }) }));
vi.mock('@/lib/supabase/untyped', () => ({ fromUntyped: vi.fn() }));
vi.mock('@/lib/supabase/server', () => {
  const save = (table: string, coach: string, value: Record<string, unknown>) => {
    const write = { table, coach, value };
    const failed = mocks.fails(write);
    if (!failed) mocks.writes.push(write);
    return { error: failed ? { message: 'down' } : null };
  };
  return {
    createClient: async () => ({
      auth: { getUser: async () => ({ data: { user: { id: 'admin-1', email: null } } }) },
      from: (table: string) => ({
        insert: async (value: { coach_id: string }) => save(table, value.coach_id, value),
        update: (value: Record<string, unknown>) => {
          let coach = '';
          const query = {
            eq: (column: string, v: string) => { if (column === 'id') coach = v; return query; },
            then: (resolve: (r: unknown) => unknown) => Promise.resolve(save(table, coach, value)).then(resolve),
          };
          return query;
        },
      }),
    }),
  };
});

import { POST } from '../route';

const send = async () => {
  const response = await POST(new Request('http://localhost/api/admin/crm/send-email', {
    method: 'POST',
    body: JSON.stringify({ logOnly: true, subject: 'Hello', body: '', recipients: [{ id: 'c1', email: 'a@x.edu', name: 'A' }, { id: 'c2', email: 'b@x.edu', name: 'B' }] }),
  }));
  return { status: response.status, body: (await response.json()) as unknown };
};

beforeEach(() => { mocks.writes = []; mocks.fails = () => false; });

describe('logging a Gmail send', () => {
  it('writes one contact and one date for each coach', async () => {
    expect(await send()).toEqual({ status: 200, body: { logged: 2, failed: [] } });
    expect(mocks.writes.filter((w) => w.table === 'crm_contact_log').map((w) => w.coach)).toEqual(['c1', 'c2']);
    expect(mocks.writes.filter((w) => w.value.last_contacted_at).map((w) => w.coach)).toEqual(['c1', 'c2']);
  });

  it('names who wasn’t logged, and carries on with the rest', async () => {
    mocks.fails = (w) => w.coach === 'c1' && w.table === 'crm_contact_log';
    expect((await send()).body).toEqual({ logged: 1, failed: ['a@x.edu'] });
    expect(mocks.writes.some((w) => w.coach === 'c1')).toBe(false);
  });
});
