import { describe, expect, it, vi } from 'vitest';
import type { UnifiedNotificationItem } from '@/app/golf/actions/unified-notifications-model';
import { readOlder } from '../bell-older';

const NOW = Date.parse('2026-12-30T12:00:00Z');
const DAY = 86_400_000;
const row = (id: string, ageMs: number, over: Partial<UnifiedNotificationItem> = {}): UnifiedNotificationItem => ({
  id, source: 'notifications', category: 'tasks', title: id, body: null, action_url: null, created_at: new Date(NOW - ageMs).toISOString(), read_at: null, ...over,
});
const read = (rows: UnifiedNotificationItem[], size = 100) =>
  vi.fn(async (before: string) => rows.filter((r) => Date.parse(r.created_at) < Date.parse(before)).slice(0, size));
const ids = (items: readonly UnifiedNotificationItem[]) => items.map((i) => i.id);

describe('readOlder: the unread rows the badge counts and the list lacks', () => {
  it('brings in only what the badge counts: no messages, nothing read, no calendar row or CoachHelm receipt past 30 days', async () => {
    const listed = [row('a', 0)];
    const rows = [
      ...listed,
      row('task', 40 * DAY),
      row('msg', 1000, { source: 'golf_calendar_notifications', category: 'messages' }),
      row('read', 2000, { read_at: new Date(NOW).toISOString() }),
      row('event', 3000, { source: 'golf_calendar_notifications', category: 'events' }),
      row('oldEvent', 31 * DAY, { source: 'golf_calendar_notifications', category: 'events' }),
      row('oldInsight', 32 * DAY, { category: 'coachhelm', lapses: true }),
      row('oldFocusArea', 33 * DAY, { category: 'coachhelm' }),
    ].sort((x, y) => Date.parse(y.created_at) - Date.parse(x.created_at));
    const out = await readOlder({ read: read(rows), listed, want: 9, now: NOW });
    expect(ids(out.items)).toEqual(['event', 'oldFocusArea', 'task']);
    expect(out.next).toBeNull();
  });

  it('starts at the top, so a row the first page left out between two listed ones is found', async () => {
    const [a, b, c] = [row('a', 1000), row('b', 2000), row('c', 3000)];
    const out = await readOlder({ read: read([a, b, c]), listed: [a, c], want: 1, now: NOW });
    expect(ids(out.items)).toEqual(['b']);
  });

  it('loses none that share a time across the end of a page', async () => {
    const rows = [row('a', 1000), row('b', 2000), row('c', 2000), row('d', 2000), row('e', 3000)];
    const out = await readOlder({ read: read(rows, 3), listed: [rows[0]!], want: 4, now: NOW });
    // Three rows share one time and a page holds three: the walk moves on rather than asking for ever.
    expect(ids(out.items)).toContain('e');
    const four = await readOlder({ read: read(rows, 4), listed: [rows[0]!], want: 4, now: NOW });
    expect(ids(four.items)).toEqual(['b', 'c', 'd', 'e']);
  });

  it('stops after five pages with something to show, and goes on from there when asked again', async () => {
    const rows = Array.from({ length: 700 }, (_, i) => row(`r${i}`, i * 1000, { read_at: i === 150 || i === 650 ? null : new Date(NOW).toISOString() }));
    const get = read(rows);
    const first = await readOlder({ read: get, listed: rows.slice(0, 30), want: 2, now: NOW });
    expect(get).toHaveBeenCalledTimes(5);
    expect(ids(first.items)).toEqual(['r150']);
    expect(first.next).not.toBeNull();
    const second = await readOlder({ read: get, listed: rows.slice(0, 30), want: 1, from: first.next!, now: NOW });
    expect(ids(second.items)).toEqual(['r650']);
  });
});
