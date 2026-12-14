import type { UnifiedNotificationItem } from '@/app/golf/actions/unified-notifications-model';
import { relativeTime } from '../lib/dates';

/**
 * The bell's small shared rules (shell/Bell.tsx, BellSheet.tsx, BellFocus.tsx, BellBriefing.tsx): an item's identity, a
 * local read mark and the age it shows. The stacks these once fed are gone: the one-at-a-time sheet replaced them
 * (docs/clubhouse/notifications, owner 13 Dec 2026).
 */
/** The item's identity across both sources (an id is only unique within its table). */
export function notificationKey(item: Pick<UnifiedNotificationItem, 'id' | 'source'>): string {
  return `${item.source}:${item.id}`;
}

/** The items marked read now: a local copy with `read_at` set on the given keys, so the sheet moves on at once. */
export function markLocallyRead(items: readonly UnifiedNotificationItem[], keys: ReadonlySet<string>, at: string): UnifiedNotificationItem[] {
  return items.map((i) => (keys.has(notificationKey(i)) && !i.read_at ? { ...i, read_at: at } : i));
}

/** A notification's age as the feed shows it: Now, 9m, 2h, 3d, then the date. */
export function ago(iso: string, now = Date.now()): string {
  return relativeTime(iso, 'short', now);
}
