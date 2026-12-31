import { CALENDAR_UNREAD_MAX_AGE_DAYS, countsInBell, type UnifiedNotificationItem } from '@/app/golf/actions/unified-notifications-model';
import { notificationKey } from './notification-stacks';

/**
 * CH-1307: the unread rows the badge counts and the bell's first page doesn't hold, found by reading the same feed back in
 * time (`getUnifiedNotifications({ before })`). That read has no "unread only", so a walk can cross pages of read rows.
 */

/** Pages one ask reads once it has something to show, and at most. */
const PAGES = 5;
const MOST_PAGES = 20;

/** Does the badge count this row? As the server counts it (lib/golf/bell-count.ts): calendar and tagged CoachHelm rows for 30 days. */
export function badgeCounts(item: UnifiedNotificationItem, now: number = Date.now()): boolean {
  if (!countsInBell(item)) return false;
  const lapses = item.source === 'golf_calendar_notifications' || item.lapses;
  return !lapses || Date.parse(item.created_at) >= now - CALENDAR_UNREAD_MAX_AGE_DAYS * 86_400_000;
}

/** Just past a row's time, so the next page starts with it again and one written in the same moment isn't stepped over. */
const from1ms = (iso: string) => new Date(Date.parse(iso) + 1).toISOString();

/** Where the next page starts, or null when the feed goes no further back. */
function nextFrom(page: readonly UnifiedNotificationItem[], at: string): string | null {
  const last = page[page.length - 1];
  if (!last) return null;
  // The server drops receipts whose insight is gone after it has read its page, so the calendar's rows can run on past
  // where the other table's stop: the next page starts from the nearer end.
  const lastOwn = page.findLast((i) => i.source === 'notifications') ?? last;
  return [from1ms(lastOwn.created_at), from1ms(last.created_at), last.created_at].find((t) => Date.parse(t) < Date.parse(at)) ?? null;
}

export interface OlderRead {
  items: UnifiedNotificationItem[];
  /** Where to go on from; null once the feed has no more. */
  next: string | null;
}

/** Reads back from the newest listed row, or from where the last read stopped, until `want` are found. Throws when a read does. */
export async function readOlder({
  read,
  listed,
  want,
  from,
  now = Date.now(),
}: {
  read: (before: string) => Promise<readonly UnifiedNotificationItem[]>;
  listed: readonly UnifiedNotificationItem[];
  want: number;
  from?: string;
  now?: number;
}): Promise<OlderRead> {
  const known = new Set(listed.map(notificationKey));
  const items: UnifiedNotificationItem[] = [];
  // From the top, not the list's end: the first page holds places for CoachHelm, so it can skip a row newer than its last.
  const top = Math.max(...listed.map((i) => Date.parse(i.created_at)).filter(Number.isFinite), 0);
  let next: string | null = from ?? new Date(top + 1).toISOString();
  for (let n = 0; next && items.length < want && n < (items.length ? PAGES : MOST_PAGES); n++) {
    const page = await read(next);
    for (const item of page) {
      const key = notificationKey(item);
      if (known.has(key) || !badgeCounts(item, now)) continue;
      known.add(key);
      items.push(item);
    }
    next = nextFrom(page, next);
  }
  return { items, next };
}
