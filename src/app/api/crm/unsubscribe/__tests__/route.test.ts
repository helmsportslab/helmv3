// Someone who unsubscribes must be on the list for that reason. An entry that was already there for another one (a bounce,
// or an address added by hand) can be allowed again later, and used to be taken as "already unsubscribed".
import { beforeEach, describe, expect, it, vi } from 'vitest';

const db = vi.hoisted(() => ({ list: [] as Array<{ email: string; reason: string }>, status: null as string | null, linkWorks: true }));
vi.mock('@/lib/server-error-logger', () => ({ logServerError: vi.fn(async () => {}) }));
vi.mock('@/lib/crm/unsubscribe-token', async (original) => ({ ...(await original<object>()), verifyUnsubToken: () => db.linkWorks }));
vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: () => ({
    from: (table: string) => {
      const wants: Record<string, string> = {};
      const query = {
        select: () => query,
        eq: (column: string, value: string) => { wants[column] = value; return query; },
        maybeSingle: async () => {
          if (table === 'crm_coaches') return { data: { email: 'Pat@x.edu' }, error: null };
          const found = db.list.filter((row) => Object.entries(wants).every(([k, v]) => row[k as 'email'] === v));
          return found.length > 1 ? { data: null, error: { message: 'more than one row' } } : { data: found[0] ?? null, error: null };
        },
        insert: async (row: { email: string; reason: string }) => { db.list.push({ email: row.email, reason: row.reason }); return { error: null }; },
        update: (row: { email_status: string }) => ({ eq: async () => { db.status = row.email_status; return { error: null }; } }),
      };
      return query;
    },
  }),
}));

import { GET, POST } from '../route';

const COACH = '11111111-1111-4111-8111-111111111111';
const unsubscribe = () => POST(new Request(`http://localhost/api/crm/unsubscribe?c=${COACH}&t=0123456789abcdef`, { method: 'POST' }));
const reasons = () => db.list.map((row) => row.reason).sort();

beforeEach(() => { db.list = []; db.status = null; db.linkWorks = true; });

describe('unsubscribing', () => {
  it.each([[[]], [['manual']], [['hard_bounce', 'manual']]])('is recorded when the list already holds %j', async (before) => {
    db.list = before.map((reason) => ({ email: 'pat@x.edu', reason }));
    expect((await unsubscribe()).status).toBe(200);
    expect(reasons()).toEqual([...before, 'unsubscribed'].sort());
    expect(db.status).toBe('unsubscribed');
  });

  it('is recorded once', async () => {
    await unsubscribe();
    await unsubscribe();
    expect(reasons()).toEqual(['unsubscribed']);
  });

  it('tells someone with a link that no longer works how to stop the email', async () => {
    db.linkWorks = false;
    const response = await GET(new Request(`http://localhost/api/crm/unsubscribe?c=${COACH}&t=old`));
    expect(response.status).toBe(400);
    expect(await response.text()).toMatch(/mailto:[^"]+\?subject=unsubscribe/);
    expect(db.list).toEqual([]);
  });
});
