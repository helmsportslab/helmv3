/**
 * SET-C7: a CoachHelm notice older than 30 days no longer counts as unread in the bell. Any other kind counts for as long
 * as it is unread, and an old notice whose insight is gone is not taken off the count a second time.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

type Row = { id: string; user_id: string; read_at: null; created_at: string; data: Record<string, string> };
const db = vi.hoisted(() => ({ rows: [] as unknown[] }));

vi.mock('@/lib/supabase/server', () => ({
  createClient: async () => ({
    auth: { getUser: async () => ({ data: { user: { id: 'u1' } } }) },
    from: () => {
      const keep: ((row: Row) => boolean)[] = [];
      const chain: Record<string, unknown> = {};
      for (const method of ['select', 'is', 'limit', 'order']) chain[method] = () => chain;
      chain.eq = (column: keyof Row, value: unknown) => { keep.push((row) => row[column] === value); return chain; };
      chain.not = () => { keep.push((row) => !!row.data.insightId); return chain; };
      chain.or = (filter: string) => {
        const since = /^data->>coachhelm_category\.is\.null,created_at\.gte\.(.+)$/.exec(filter)?.[1];
        if (!since) throw new Error(`unread filter not understood: ${filter}`);
        keep.push((row) => !row.data.coachhelm_category || row.created_at >= since);
        return chain;
      };
      chain.then = (resolve: (value: unknown) => unknown) => {
        const data = (db.rows as Row[]).filter((row) => keep.every((test) => test(row)));
        return Promise.resolve({ data, count: data.length, error: null }).then(resolve);
      };
      return chain;
    },
  }),
}));
vi.mock('@/lib/admin/observed-action', () => ({ withAdminObserved: (_n: string, _o: unknown, fn: unknown) => fn }));
vi.mock('@/lib/server-error-logger', () => ({ logServerError: vi.fn() }));
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));
vi.mock('@/lib/coachhelm/delivery/own-reads-client', () => ({ visibleReadIds: async () => new Set(['open']) }));

import { getNotificationsUnreadCount } from '../unified-notifications';
import { partitionExpiredReceipts } from '../unified-notifications-model';

const daysAgo = (days: number) => new Date(Date.now() - days * 86_400_000).toISOString();
const row = (id: string, days: number, data: Record<string, string>): Row => ({ id, user_id: 'u1', read_at: null, created_at: daysAgo(days), data });
const insight = (insightId: string) => ({ coachhelm_category: 'new_insight', insightId });
const unread = async () => (await getNotificationsUnreadCount()).data?.unread;

beforeEach(() => { db.rows = []; });

describe('the bell count leaves out old CoachHelm notices (SET-C7)', () => {
  it('counts the one from 29 days ago and not the one from 31', async () => {
    db.rows = [row('new', 29, insight('open')), row('old', 31, insight('open'))];
    expect(await unread()).toBe(1);
  });

  it('still counts a message from 31 days ago', async () => {
    db.rows = [row('message', 31, {})];
    expect(await unread()).toBe(1);
  });

  it('does not take an old notice about a closed insight off the count twice', async () => {
    db.rows = [row('message', 1, {}), row('old', 31, insight('gone')), row('recent', 2, insight('gone'))];
    expect(await unread()).toBe(1);
    const feed = partitionExpiredReceipts([row('old', 31, insight('gone'))], new Set(['open']), daysAgo(30));
    expect(feed).toEqual({ expired: new Set(['old']), expiredUnread: 0 });
  });
});
