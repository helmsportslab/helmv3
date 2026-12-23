import { calendarUnreadCutoffIso } from '@/app/golf/actions/unified-notifications-model';

/** A chat message is counted by Messages, so the bell's number leaves its row out. The row stays in the bell's list. */
export const BELL_CHAT_TYPE = 'message';

/** SET-C7: which `notifications` rows count as unread. A CoachHelm row older than the calendar's cutoff no longer does; every other kind still does. */
export const countsAsUnread = () => `data->>coachhelm_category.is.null,created_at.gte.${calendarUnreadCutoffIso()}`;

interface HeadCount extends PromiseLike<{ count: number | null; error: unknown }> {
  eq(column: string, value: string): HeadCount;
  neq(column: string, value: string): HeadCount;
  is(column: string, value: null): HeadCount;
  gte(column: string, value: string): HeadCount;
}

/**
 * The unread calendar rows that count in the bell's number, as a head count: the person's own, newer than the cutoff
 * (older ones collapse into the feed's summary row), chat messages left out.
 */
export function bellCalendarUnread(client: object, userId: string): PromiseLike<{ count: number | null; error: unknown }> {
  const from = (client as { from: (table: string) => { select: (columns: string, options: { count: 'exact'; head: true }) => HeadCount } }).from;
  return from
    .call(client, 'golf_calendar_notifications')
    .select('id', { count: 'exact', head: true })
    .eq('user_id', userId)
    .is('read_at', null)
    .neq('notification_type', BELL_CHAT_TYPE)
    .gte('created_at', calendarUnreadCutoffIso());
}
