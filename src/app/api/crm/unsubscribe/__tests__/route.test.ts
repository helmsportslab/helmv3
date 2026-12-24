// Someone who unsubscribes must be on the list for that reason. An entry that was already there for another one (a bounce,
// or an address added by hand) can be allowed again later, and used to be taken as "already unsubscribed".
import { beforeEach, describe, expect, it, vi } from 'vitest';

const db = vi.hoisted(() => ({ list: [] as Array<{ email: string; reason: string }>, status: null as string | null, linkWorks: true, down: false }));
vi.mock('@/lib/server-error-logger', () => ({ logServerError: vi.fn(async () => {}) }));
vi.mock('@/lib/crm/unsubscribe-token', async (original) => ({ ...(await original<object>()), verifyUnsubToken: () => db.linkWorks }));
vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: () => ({
    from: () => {
      const query = {
        select: () => query,
        eq: () => query,
        maybeSingle: async () => ({ data: { email: 'Pat@x.edu' }, error: null }),
        // The table is unique by address and reason, and gives back only the rows it added.
        upsert: (row: { email: string; reason: string }, on: { onConflict: string; ignoreDuplicates: boolean }) => ({
          select: async () => {
            if (db.down) return { data: null, error: { message: 'timeout' } };
            expect(on).toEqual({ onConflict: 'email,reason', ignoreDuplicates: true });
            if (db.list.some((r) => r.email === row.email && r.reason === row.reason)) return { data: [], error: null };
            db.list.push({ email: row.email, reason: row.reason });
            return { data: [{ id: 'new' }], error: null };
          },
        }),
        update: (row: { email_status: string }) => ({ eq: () => ({ or: async () => { db.status = row.email_status; return { error: null }; } }) }),
      };
      return query;
    },
  }),
}));

import { GET, POST } from '../route';

const COACH = '11111111-1111-4111-8111-111111111111';
const unsubscribe = () => POST(new Request(`http://localhost/api/crm/unsubscribe?c=${COACH}&t=0123456789abcdef`, { method: 'POST' }));
const reasons = () => db.list.map((row) => row.reason).sort();

beforeEach(() => { db.list = []; db.status = null; db.linkWorks = true; db.down = false; });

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

  it('asks to be told again when the list could not be written', async () => {
    db.down = true;
    expect((await unsubscribe()).status).toBe(500);
    expect(db.status).toBeNull();
  });

  it('tells someone with a link that no longer works how to stop the email', async () => {
    db.linkWorks = false;
    const response = await GET(new Request(`http://localhost/api/crm/unsubscribe?c=${COACH}&t=old`));
    expect(response.status).toBe(400);
    expect(await response.text()).toMatch(/mailto:[^"]+\?subject=unsubscribe/);
    expect(db.list).toEqual([]);
  });
});
