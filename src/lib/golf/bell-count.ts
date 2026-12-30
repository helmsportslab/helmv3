import 'server-only';

/**
 * How many rows the bell counts as unread, in one place: the bell in the app and the number on the phone's app icon read
 * it here, so the two never disagree. `null` means a read failed, never "nothing unread".
 */
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@/lib/types/database';
import { visibleReadIds } from '@/lib/coachhelm/delivery/own-reads-client';
import {
  MESSAGE_NOTIFICATION_TYPE,
  calendarUnreadCutoffIso,
  insightIdOfReceipt,
  partitionExpiredReceipts,
  type RawNotificationRow,
} from '@/app/golf/actions/unified-notifications-model';

type Client = SupabaseClient<Database>;

/** SET-C7: a CoachHelm row older than the calendar's cutoff no longer counts as unread; every other kind still does. */
export const countsAsUnread = () => `data->>coachhelm_category.is.null,created_at.gte.${calendarUnreadCutoffIso()}`;

const RECEIPT_EXPIRY_SCAN_LIMIT = 500;

/**
 * Ids of the user's CoachHelm receipts whose insight is no longer visible, over `pageRows` plus every unread receipt.
 * Fails open: on any trouble nothing is treated as expired.
 */
export async function expiredReceipts(
  client: Client,
  userId: string,
  pageRows: ReadonlyArray<{ id: string; read_at: string | null; created_at: string | null; data: RawNotificationRow['data'] }>,
): Promise<{ expired: Set<string>; expiredUnread: number }> {
  const none = { expired: new Set<string>(), expiredUnread: 0 };
  try {
    const { data: unreadRows, error } = await client
      .from('notifications')
      .select('id, read_at, created_at, data')
      .eq('user_id', userId)
      .is('read_at', null)
      .or(countsAsUnread())
      .not('data->>insightId', 'is', null)
      .limit(RECEIPT_EXPIRY_SCAN_LIMIT);
    if (error) return none;

    const rows = [...pageRows, ...((unreadRows ?? []) as typeof pageRows)];
    const insightIds = [...new Set(rows.map((r) => insightIdOfReceipt(r.data)).filter((id): id is string => !!id))];
    if (insightIds.length === 0) return none;

    const visible = await visibleReadIds(client, userId, insightIds);
    if (!visible) return none;
    return partitionExpiredReceipts(rows, visible, calendarUnreadCutoffIso());
  } catch {
    return none;
  }
}

/** Unread rows in `notifications`, without the receipts the bell's list no longer shows. */
export async function countUnreadNotifications(client: Client, userId: string): Promise<number | null> {
  const { count, error } = await client
    .from('notifications')
    .select('id', { count: 'exact', head: true })
    .eq('user_id', userId)
    .is('read_at', null)
    .or(countsAsUnread());
  if (error) return null;
  const { expiredUnread } = await expiredReceipts(client, userId, []);
  return Math.max(0, (count ?? 0) - expiredUnread);
}

/** Unread calendar rows. New messages are counted with Messages, not again here (messages-29). */
export async function countUnreadCalendar(client: Client, userId: string): Promise<number | null> {
  const { count, error } = await client
    .from('golf_calendar_notifications')
    .select('id', { count: 'exact', head: true })
    .eq('user_id', userId)
    .is('read_at', null)
    .neq('notification_type', MESSAGE_NOTIFICATION_TYPE)
    .gte('created_at', calendarUnreadCutoffIso());
  return error ? null : (count ?? 0);
}
