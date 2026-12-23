/**
 * Audit rows 53 + 56 — first-page composition of the notification feed.
 * 64% of calendar rows sat unread (one user at 407, 1,581 older than 30
 * days) and a burst of calendar rows pushed every CoachHelm receipt out of a
 * limit-N page. Receipts whose insight is gone kept counting as unread.
 */
import { describe, it, expect } from 'vitest';
import {
  CALENDAR_UNREAD_MAX_AGE_DAYS,
  calendarUnreadCutoffIso,
  categorizeNotificationRow,
  composeFirstPage,
  countsInBell,
  insightIdOfReceipt,
  unreadIn,
  withChatName,
  type UnifiedNotificationItem,
} from './unified-notifications-model';

const NOW = new Date('2026-09-28T12:00:00Z');
const daysAgo = (d: number) => new Date(NOW.getTime() - d * 86_400_000).toISOString();

function cal(id: string, ageDays: number, read = false): UnifiedNotificationItem {
  return {
    id,
    source: 'golf_calendar_notifications',
    category: 'events',
    title: `event ${id}`,
    body: null,
    action_url: null,
    created_at: daysAgo(ageDays),
    read_at: read ? daysAgo(ageDays) : null,
  };
}
function ch(id: string, ageDays: number): UnifiedNotificationItem {
  return {
    id,
    source: 'notifications',
    category: 'coachhelm',
    title: `insight ${id}`,
    body: null,
    action_url: null,
    created_at: daysAgo(ageDays),
    read_at: null,
  };
}

describe('calendarUnreadCutoffIso', () => {
  it('is 30 days before now', () => {
    expect(CALENDAR_UNREAD_MAX_AGE_DAYS).toBe(30);
    expect(calendarUnreadCutoffIso(NOW)).toBe(daysAgo(30));
  });
});

describe('composeFirstPage', () => {
  it('collapses calendar rows older than the cutoff into one read summary item', () => {
    const page = composeFirstPage({
      notifications: [],
      calendar: [cal('c1', 1), cal('c2', 40), cal('c3', 45)],
      staleCalendarCount: 57,
      limit: 10,
      now: NOW,
    });
    expect(page.map((i) => i.id)).toEqual(['c1', 'calendar-older-summary']);
    const summary = page[1]!;
    expect(summary.title).toBe('57 older calendar updates');
    expect(summary.read_at).not.toBeNull();
    expect(summary.action_url).toBe('/golf/dashboard/calendar');
  });

  it('names old messages and old calendar updates apart, each opening its own page (messages-30)', () => {
    const page = composeFirstPage({ notifications: [], calendar: [cal('c1', 1)], staleCalendarCount: 1, staleMessageCount: 12, limit: 10, now: NOW });
    expect(page.slice(1).map((i) => [i.title, i.action_url, i.category])).toEqual([
      ['12 older messages', '/golf/dashboard/messages', 'messages'],
      ['1 older calendar update', '/golf/dashboard/calendar', 'events'],
    ]);
    expect(page.slice(1).every((i) => i.read_at)).toBe(true);
  });

  it('keeps to the page size with both summaries on it', () => {
    const calendar = Array.from({ length: 12 }, (_, i) => cal(`c${i}`, 0.01 * (i + 1)));
    expect(composeFirstPage({ notifications: [], calendar, staleCalendarCount: 3, staleMessageCount: 3, limit: 10, now: NOW })).toHaveLength(10);
  });

  it('adds no summary when nothing is stale', () => {
    const page = composeFirstPage({ notifications: [], calendar: [cal('c1', 1)], staleCalendarCount: 0, limit: 10, now: NOW });
    expect(page.map((i) => i.id)).toEqual(['c1']);
  });

  it('reserves CoachHelm slots so a calendar burst cannot push receipts off the page', () => {
    const calendar = Array.from({ length: 12 }, (_, i) => cal(`c${i}`, 0.01 * (i + 1)));
    const notifications = [ch('h1', 3), ch('h2', 4), ch('h3', 5), ch('h4', 6)];
    const page = composeFirstPage({ notifications, calendar, staleCalendarCount: 0, limit: 9, now: NOW });
    expect(page).toHaveLength(9);
    // min(5, floor(9/3)) = 3 reserved slots
    expect(page.filter((i) => i.category === 'coachhelm').map((i) => i.id)).toEqual(['h1', 'h2', 'h3']);
    // still newest-first
    const times = page.map((i) => Date.parse(i.created_at));
    expect([...times].sort((a, b) => b - a)).toEqual(times);
  });

  it('does not displace anything when CoachHelm items already fit', () => {
    const page = composeFirstPage({
      notifications: [ch('h1', 0.001)],
      calendar: [cal('c1', 1), cal('c2', 2)],
      staleCalendarCount: 0,
      limit: 3,
      now: NOW,
    });
    expect(page.map((i) => i.id)).toEqual(['h1', 'c1', 'c2']);
  });
});

describe('countsInBell (messages-29)', () => {
  it('counts an unread event and an unread CoachHelm row, never a new message or a read row', () => {
    expect(countsInBell(cal('c', 1))).toBe(true);
    expect(countsInBell(ch('h', 1))).toBe(true);
    expect(countsInBell({ ...cal('m', 1), category: 'messages' })).toBe(false);
    expect(countsInBell(cal('c', 1, true))).toBe(false);
  });
});

describe('insightIdOfReceipt', () => {
  it('reads data.insightId from a CoachHelm receipt', () => {
    expect(insightIdOfReceipt({ insightId: 'i1', coachhelm_category: 'new_insight' })).toBe('i1');
    expect(insightIdOfReceipt({ coachhelm_category: 'weekly_digest' })).toBeNull();
    expect(insightIdOfReceipt(null)).toBeNull();
  });
});

describe('categorizeNotificationRow per-category CoachHelm types', () => {
  it('files a coachhelm_* type as CoachHelm even without the data tag', () => {
    expect(categorizeNotificationRow({ type: 'coachhelm_goal_missed', data: null })).toBe('coachhelm');
  });
});

describe('partitionExpiredReceipts', () => {
  it('expires receipts whose insight is not visible, counting unread once per row', async () => {
    const { partitionExpiredReceipts } = await import('./unified-notifications-model');
    const rows = [
      { id: 'n1', read_at: null, data: { insightId: 'gone' } },
      { id: 'n1', read_at: null, data: { insightId: 'gone' } },
      { id: 'n2', read_at: '2026-09-01T00:00:00Z', data: { insightId: 'gone' } },
      { id: 'n3', read_at: null, data: { insightId: 'live' } },
      { id: 'n4', read_at: null, data: { coachhelm_category: 'weekly_digest' } },
    ];
    const out = partitionExpiredReceipts(rows, new Set(['live']));
    expect([...out.expired].sort()).toEqual(['n1', 'n2']);
    expect(out.expiredUnread).toBe(1);
  });
});

describe('one line per chat (messages-67)', () => {
  const CHAT = '/golf/dashboard/messages?conversation=33333333-3333-4333-8333-333333333333';
  const DM = '/golf/dashboard/messages?conversation=44444444-4444-4444-8444-444444444444';
  const msg = (id: string, ageDays: number, from: string, over: Partial<UnifiedNotificationItem> = {}): UnifiedNotificationItem => ({
    ...cal(id, ageDays),
    category: 'messages',
    title: `Message from ${from}`,
    body: `words ${id}`,
    action_url: CHAT,
    ...over,
  });
  const page = (calendar: UnifiedNotificationItem[]) => composeFirstPage({ notifications: [], calendar, staleCalendarCount: 0, limit: 30, now: NOW });

  it('14 messages in one chat are one line that says 14, and leave room for the rest', () => {
    const rows = Array.from({ length: 14 }, (_, k) => msg(`m${k}`, 1 + k / 100, k % 2 ? 'Sam Lee' : 'Coach Reed'));
    const items = page([...rows, cal('e1', 2)]);
    expect(items.map((i) => i.id)).toEqual(['m0', 'e1']);
    expect(items[0]!.title).toBe('14 new messages');
    const named = withChatName(items[0]!, 'Team chat');
    expect(named.title).toBe('Team chat, 14 new');
    expect(named.body).toBe('Coach Reed: words m0');
    expect(unreadIn(named)).toBe(14);
  });

  it('a direct chat goes by the person, and two chats stay two lines', () => {
    const items = page([msg('a', 1, 'Sam Lee', { action_url: DM }), msg('b', 1.1, 'Sam Lee', { action_url: DM }), msg('c', 2, 'Coach Reed')]);
    expect(items.map((i) => i.title)).toEqual(['Sam Lee, 2 new', 'Message from Coach Reed']);
  });

  it('read rows never count: one unread keeps its own words, and a chat that is all read is one read line', () => {
    const read = { read_at: daysAgo(1) };
    const one = page([msg('a', 1, 'Sam Lee', read), msg('b', 2, 'Coach Reed')]);
    expect(one).toHaveLength(1);
    expect(one[0]).toMatchObject({ id: 'b', title: 'Message from Coach Reed', read_at: null });
    const none = page([msg('a', 1, 'Sam Lee', read), msg('b', 2, 'Coach Reed', read)]);
    expect(none).toHaveLength(1);
    expect(none[0]).toMatchObject({ id: 'a', title: 'Message from Sam Lee', read_at: read.read_at });
  });
});
