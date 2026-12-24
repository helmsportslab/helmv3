import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createFakeSupabase } from '@/test/fixtures/fake-supabase';

/**
 * Two coaches (or one coach on two devices) open the same prospect, and both save. The second save used to send every
 * field as it was when the form opened, so it put the first coach's change back without a word. A save now names what it
 * changed and what each of those fields held when it opened: another field's newer value stands, and the same field's is
 * reported, never overwritten.
 */

vi.mock('@/lib/server-error-logger', () => ({ logServerError: vi.fn().mockResolvedValue(undefined) }));
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));
vi.mock('@/lib/observability/supabase/observe-storage', () => ({ observeStorageResult: vi.fn() }));
vi.mock('@/lib/golf/dashboard-request-cache', () => ({ resolveCoachActiveTeamForRequest: vi.fn(async () => ({ status: 'ok', teamId: 'team-1' })) }));

const createClientMock = vi.fn();
vi.mock('@/lib/supabase/server', () => ({ createClient: () => createClientMock() }));

import { updateRecruit } from '../recruiting';

type Row = Record<string, unknown>;

function world(over: Row = {}, onRead?: (row: Row, reads: number) => void) {
  const row: Row = {
    id: 'rec-1', team_id: 'team-1', first_name: 'Ellie', last_name: 'Morrow', hs_class: 2027, email: 'ellie@example.com', phone: null,
    hometown: 'Durham', state: 'NC', notes: null, status: 'watched', next_step_label: null, next_step_date: null,
    created_at: '2026-12-01T10:00:00.000Z', updated_at: '2026-12-01T10:00:00.000Z', ...over,
  };
  const fake = createFakeSupabase({
    user: { id: 'user-1' },
    tables: { golf_coaches: [{ id: 'coach-1', user_id: 'user-1', organization_id: 'org-1' }], golf_recruits: [row] },
  });
  let reads = 0;
  createClientMock.mockResolvedValue({
    ...fake,
    from: (table: string) => {
      const b = fake.from(table) as unknown as Record<string, (...a: unknown[]) => unknown>;
      if (table !== 'golf_recruits' || !onRead) return b;
      // Another coach's write that lands between this save's read and its write.
      return {
        ...b,
        select: (...a: unknown[]) => {
          const q = b.select!(...a) as Record<string, (...x: unknown[]) => unknown>;
          const wrap = (inner: Record<string, (...x: unknown[]) => unknown>): unknown =>
            new Proxy(inner, {
              get: (t, k: string) =>
                k === 'maybeSingle'
                  ? async () => {
                      const got = structuredClone(await t.maybeSingle!());
                      onRead(row, ++reads);
                      return got;
                    }
                  : k === 'eq'
                    ? (...x: unknown[]) => wrap(t.eq!(...x) as never)
                    : t[k],
            });
          return wrap(q);
        },
      };
    },
  });
  return row;
}

beforeEach(() => vi.clearAllMocks());

describe('updateRecruit, two saves from the same starting copy', () => {
  it('on different fields: the second keeps the first change, and answers with the prospect as it now is', async () => {
    const row = world();
    expect((await updateRecruit('rec-1', { hometown: 'Raleigh' }, { was: { hometown: 'Durham' } })).success).toBe(true);
    const second = await updateRecruit('rec-1', { email: 'new@example.com' }, { was: { email: 'ellie@example.com' } });
    expect(second.success).toBe(true);
    expect(row).toMatchObject({ hometown: 'Raleigh', email: 'new@example.com' });
    expect(second.data?.recruit).toMatchObject({ hometown: 'Raleigh', email: 'new@example.com' });
  });

  it('on the same field: the second changes nothing and says which field clashed, with the newer copy', async () => {
    const row = world();
    await updateRecruit('rec-1', { hometown: 'Raleigh' }, { was: { hometown: 'Durham' } });
    const second = await updateRecruit('rec-1', { hometown: 'Cary', phone: '555-0100' }, { was: { hometown: 'Durham', phone: '' } });
    expect(second.success).toBe(false);
    expect(second.data?.clash).toEqual(['hometown']);
    expect(second.data?.recruit).toMatchObject({ hometown: 'Raleigh', phone: null });
    expect(row).toMatchObject({ hometown: 'Raleigh', phone: null });
  });

  it('a repeat of a save that already landed is saved, not a clash', async () => {
    world();
    await updateRecruit('rec-1', { hometown: 'Raleigh' }, { was: { hometown: 'Durham' } });
    expect((await updateRecruit('rec-1', { hometown: 'Raleigh' }, { was: { hometown: 'Durham' } })).success).toBe(true);
  });

  it('blank and null are the same nothing, and a state’s capitals are not a change', async () => {
    const row = world({ state: 'nc' });
    expect((await updateRecruit('rec-1', { phone: '555-0100', state: 'SC' }, { was: { phone: '', state: 'NC' } })).success).toBe(true);
    expect(row).toMatchObject({ phone: '555-0100', state: 'SC' });
  });

  it('a change that lands between the read and the write is read again: another field stands, the same field clashes', async () => {
    const other = world({}, (r, n) => {
      if (n === 1) Object.assign(r, { notes: 'Saw her Saturday', updated_at: '2026-12-02T10:00:00.000Z' });
    });
    expect((await updateRecruit('rec-1', { hometown: 'Raleigh' }, { was: { hometown: 'Durham' } })).success).toBe(true);
    expect(other).toMatchObject({ notes: 'Saw her Saturday', hometown: 'Raleigh' });

    const same = world({}, (r, n) => {
      if (n === 1) Object.assign(r, { hometown: 'Cary', updated_at: '2026-12-02T10:00:00.000Z' });
    });
    const res = await updateRecruit('rec-1', { hometown: 'Raleigh' }, { was: { hometown: 'Durham' } });
    expect(res).toMatchObject({ success: false, data: { clash: ['hometown'] } });
    expect(same.hometown).toBe('Cary');
  });

  it('a prospect on another team, or gone, is not found', async () => {
    const row = world({ team_id: 'team-2' });
    expect(await updateRecruit('rec-1', { hometown: 'Raleigh' }, { was: { hometown: 'Durham' } })).toEqual({ success: false, error: 'Recruit not found' });
    expect(row.hometown).toBe('Durham');
  });
});
