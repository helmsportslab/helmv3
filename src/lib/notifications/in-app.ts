import 'server-only';

import { createHash } from 'node:crypto';
import { createAdminClient } from '@/lib/supabase/admin';
import { logServerError } from '@/lib/server-error-logger';
import { describeError } from '@/lib/utils/describe-error';
import type { Json } from '@/lib/types/database';

/**
 * In-app bell fan-out for events whose only other delivery is email.
 *
 * Why this exists: `sendEmailNotification` is gated by the customer-email kill
 * switch, and its own comment used to claim the generic `notifications` table
 * "is not read by any golf UI, so we skip it." That has not been true since
 * the unified notification surface shipped — `getUnifiedNotifications` and
 * `getNotificationsUnreadCount` (src/app/golf/actions/unified-notifications.ts)
 * read exactly that table to drive NotificationBell and the badge context. So
 * with the email gate off, a player whose coach created a qualifier or
 * assigned them a development plan received NO signal anywhere: no email, no
 * bell row, no badge. The only way to find out was to browse to the page.
 *
 * Writing the row here, rather than inside the email path, is the point: the
 * in-app signal must not inherit the email gate's state.
 *
 * SERVICE-ROLE, for the same reason announcements.ts uses it on this table:
 * RLS on `notifications` permits self-inserts only, and these rows are written
 * FOR a player BY the coach's request. Callers must have already authorized
 * the recipient set (both current callers derive it from the coach's own team
 * via golf_players.user_id).
 *
 * Best-effort by contract: a failure is logged and swallowed. The bell is a
 * convenience surface; it must never take down the action that triggered it.
 * Resolves `true` when the rows were written (or there was nobody to write
 * for), `false` when the insert failed, so a caller that must say whether a
 * player was told can tell; it never throws.
 */
export async function recordInAppNotification(input: {
  /** auth user id — NOT a golf_players.id / golf_coaches.id domain id. */
  userIds: readonly string[];
  type: 'event_reminder' | 'dev_plan_assigned';
  title: string;
  body: string;
  actionUrl: string;
  /**
   * Categorization tag read by `categorizeNotificationRow`. Rows sharing the
   * `event_reminder` enum value are told apart by a discriminator here.
   */
  data?: Record<string, Json>;
  /** For the error log, so a failure names the feature that lost its signal. */
  context: string;
}): Promise<boolean> {
  const userIds = [...new Set(input.userIds.filter(Boolean))];
  if (userIds.length === 0) return true;

  try {
    const { error } = await createAdminClient()
      .from('notifications')
      .insert(
        userIds.map((userId) => ({
          user_id: userId,
          type: input.type,
          title: input.title,
          body: input.body,
          action_url: input.actionUrl,
          data: (input.data ?? null) as Json,
          read: false,
        })),
      );
    if (error) {
      await logServerError(
        `${input.context}: in-app notification insert failed for ${userIds.length} recipient(s); they will see no bell entry or badge for this event: ${error.message}`,
        { action: input.context, featureArea: 'notifications' },
        'warning',
      );
      return false;
    }
    return true;
  } catch (err) {
    await logServerError(
      `${input.context}: in-app notification insert threw: ${describeError(err)}`,
      { action: input.context, featureArea: 'notifications' },
      'warning',
    );
    return false;
  }
}

/** The same parts always give the same uuid (version 8, from a SHA-256), so a notice sent again finds its own row. */
function noticeId(parts: ReadonlyArray<string | number | null>): string {
  const h = createHash('sha256').update(JSON.stringify(parts)).digest('hex');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-8${h.slice(13, 16)}-8${h.slice(17, 20)}-${h.slice(20, 32)}`;
}

/**
 * One bell row for one person that is written once however often it is sent: `key` names the event, and a second send of
 * it leaves the row as it is and answers `already`. Same rules as `recordInAppNotification`; never throws.
 */
export async function recordInAppNotificationOnce(
  input: Omit<Parameters<typeof recordInAppNotification>[0], 'userIds'> & { userId: string; key: ReadonlyArray<string | number | null> },
): Promise<'written' | 'already' | 'failed'> {
  try {
    const { data, error } = await createAdminClient()
      .from('notifications')
      .upsert(
        {
          id: noticeId([input.context, input.userId, ...input.key]),
          user_id: input.userId,
          type: input.type,
          title: input.title,
          body: input.body,
          action_url: input.actionUrl,
          data: (input.data ?? null) as Json,
          read: false,
        },
        { onConflict: 'id', ignoreDuplicates: true },
      )
      .select('id');
    if (error) throw error;
    return data?.length ? 'written' : 'already';
  } catch (err) {
    await logServerError(
      `${input.context}: in-app notification insert failed: ${describeError(err)}`,
      { action: input.context, featureArea: 'notifications' },
      'warning',
    );
    return 'failed';
  }
}
