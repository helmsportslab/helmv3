import { beforeEach, describe, expect, it, vi } from 'vitest';

/** EAR-C55: the bell writes Mark all read after its Undo has passed, so it names the newest one that was on screen. */
const calls = vi.hoisted(() => [] as Array<[string, string, ...unknown[]]>);
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));
vi.mock('@/lib/admin/observed-action', () => ({ withAdminObserved: (_n: string, _o: object, fn: unknown) => fn }));
vi.mock('@/lib/supabase/server', () => ({
  createClient: async () => ({
    auth: { getUser: async () => ({ data: { user: { id: 'u-1' } } }) },
    from: (table: string) => {
      const q: Record<string, unknown> = { then: (ok: (v: { error: null }) => unknown) => Promise.resolve({ error: null }).then(ok) };
      for (const m of ['update', 'eq', 'is', 'lte']) q[m] = (...a: unknown[]) => (calls.push([table, m, ...a]), q);
      return q;
    },
  }),
}));

import { markAllNotificationsRead } from '../unified-notifications';

const limits = () => calls.filter((c) => c[1] === 'lte');

describe('markAllNotificationsRead', () => {
  beforeEach(() => void (calls.length = 0));

  it('with a time, leaves whatever arrived after it unread, in both lists', async () => {
    const upTo = '2026-11-02T11:55:00.123456+00:00';
    expect((await markAllNotificationsRead(upTo)).success).toBe(true);
    expect(limits()).toEqual([
      ['notifications', 'lte', 'created_at', upTo],
      ['golf_calendar_notifications', 'lte', 'created_at', upTo],
    ]);
  });

  it('without one, marks every unread one', async () => {
    expect((await markAllNotificationsRead()).success).toBe(true);
    expect(limits()).toEqual([]);
    expect(calls.filter((c) => c[1] === 'update')).toHaveLength(2);
  });

  it('refuses anything that is not a time, and writes nothing', async () => {
    expect((await markAllNotificationsRead('yesterday')).success).toBe(false);
    expect(calls).toEqual([]);
  });
});
