import { describe, expect, it } from 'vitest';
import type { UnifiedNotificationItem } from '@/app/golf/actions/unified-notifications-model';
import { ago, markLocallyRead, notificationKey } from '../notification-stacks';

const item = (id: string, category: UnifiedNotificationItem['category'], minutesAgo: number, read = false): UnifiedNotificationItem => ({
  id,
  source: 'notifications',
  category,
  title: id,
  body: null,
  action_url: null,
  created_at: new Date(Date.UTC(2026, 9, 12, 12) - minutesAgo * 60000).toISOString(),
  read_at: read ? '2026-10-12T12:00:00.000Z' : null,
});

describe('markLocallyRead', () => {
  it('marks only the given items and keeps an earlier read time', () => {
    const items = [item('a', 'messages', 1), item('b', 'messages', 2), item('c', 'events', 3, true)];
    const next = markLocallyRead(items, new Set([notificationKey(items[0]!), notificationKey(items[2]!)]), '2026-10-12T13:00:00.000Z');
    expect(next[0]!.read_at).toBe('2026-10-12T13:00:00.000Z');
    expect(next[1]!.read_at).toBeNull();
    expect(next[2]!.read_at).toBe('2026-10-12T12:00:00.000Z');
  });
});

describe('notificationKey', () => {
  it('tells the two sources apart (an id is only unique within its table)', () => {
    expect(notificationKey({ id: '1', source: 'notifications' })).not.toBe(notificationKey({ id: '1', source: 'golf_calendar_notifications' }));
  });
});

describe('ago', () => {
  it('shows a short age', () => {
    expect(ago(new Date(Date.UTC(2026, 9, 12, 11, 51)).toISOString(), Date.UTC(2026, 9, 12, 12))).toBe('9m');
  });
});
