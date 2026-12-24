'use server';

/**
 * Server Actions for Coach Notification Badge Counts
 *
 * Provides notification counts for coaches:
 * - Unread calendar notifications (RSVP responses, etc.)
 * - Unread messages
 */

import { createClient } from '@/lib/supabase/server';
import { withAdminObserved } from '@/lib/admin/observed-action';
import { MESSAGE_NOTIFICATION_TYPE, calendarUnreadCutoffIso } from './unified-notifications-model';
import { countUnreadMessages, readViewerParticipants } from '@/lib/golf/unread-message-count';
import { getGolfActiveTeamConversationIds } from '@/app/actions/messages';

interface ActionResult<T = void> {
  success: boolean;
  data?: T;
  error?: string;
  /**
   * True when the caller has no live session — the 45s badge poll in
   * notification-badge-context.tsx keeps calling this after logout/session
   * expiry until the tab reloads, which is expected, not an incident. Signals
   * the client to stop polling instead of repeating the same expected miss.
   */
  authExpired?: boolean;
}

export interface CoachNotificationCounts {
  /** NULL means UNKNOWN — the read failed. Not the same as "no unread calendar notifications". */
  calendarNotifications: number | null;
  /** NULL means UNKNOWN — a read failed. Not the same as "no unread messages". */
  unreadMessages: number | null;
}

/**
 * Returns badge counts for a coach.
 * Queries golf_calendar_notifications and golf_messages.
 */
async function getCoachNotificationCountsImpl(
  _userId: string,
  _teamId?: string,
): Promise<ActionResult<CoachNotificationCounts>> {
  try {
    const supabase = await createClient();

    const { data: { user } } = await supabase.auth.getUser();
    if (!user) {
      // Silent, expected empty result — see ActionResult.authExpired above.
      // Not a `{success:false}` soft failure: that shape would get persisted
      // to the Bridge (error_logs/admin_events) by observeActionSoftFailure
      // on every 45s poll for the lifetime of a stale/logged-out tab.
      return {
        success: true,
        data: { calendarNotifications: 0, unreadMessages: 0 },
        authExpired: true,
      };
    }

    // DS-04: every query below used to key off the caller-supplied `_userId`,
    // never the session. golf_participants_select_v2 grants read on ANY
    // participant row in a conversation you also belong to, so passing a
    // teammate's id returned their last_read_at — and the per-conversation
    // count below then revealed their unread count. The parameter is kept for
    // the exported signature (notification-badge-context.tsx) but is now
    // ignored: identity comes from the session only.
    const viewerId = user.id;

    // Run queries in parallel
    const [calendarResult, conversationsResult] = await Promise.all([
      // 1. Unread calendar notifications
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      (supabase as any)
        .from('golf_calendar_notifications')
        .select('id', { count: 'exact', head: true })
        .eq('user_id', viewerId)
        .is('read_at', null)
        // New messages are counted on the Messages tab, not again on the bell (messages-29).
        .neq('notification_type', MESSAGE_NOTIFICATION_TYPE)
        // Older calendar rows no longer count as unread (audit row 56); the
        // feed collapses them into one summary item. Same cutoff as the feed.
        .gte('created_at', calendarUnreadCutoffIso()) as Promise<{ count: number | null; error: unknown }>,

      // 2. Conversations the coach participates in, with their read and hide marks
      readViewerParticipants(supabase, viewerId),
    ]);

    // A failed read leaves `count` null, and `|| 0` drew that as "nothing unread", so the coach's bell dropped to 0
    // during an outage. Null is passed on as UNKNOWN and the badge keeps its last value, as messages below do.
    const calendarNotifications = calendarResult.error != null ? null : (calendarResult.count ?? 0);

    // Count unread messages.
    //
    // `count || 0` mapped the error channel onto the empty-result value: on a
    // failed read `count` is null, so a fault rendered as a confident "no
    // unread messages". Each conversation is counted independently, so a
    // partial failure produced a partially-wrong badge (2 instead of 7) with
    // nothing to indicate it. A failed participants read is worse — it yields
    // [], skipping the loop, and zeroes every conversation at once.
    //
    // `null` now means UNKNOWN, and the badge holds its previous value rather
    // than dropping to zero. Deliberately NOT returning `{success:false}`: the
    // note at the top of this file records that doing so makes
    // observeActionSoftFailure persist a row on every 45-second poll for the
    // life of a stale tab, which would flood the Bridge during exactly the
    // outage this is meant to survive. For the same reason there is no new log
    // line on this path.
    let unreadMessages: number | null = 0;
    const participantsError = conversationsResult.error != null;
    const participants = conversationsResult.data || [];

    if (participantsError) {
      unreadMessages = null;
    } else {
      // A deleted (hidden) conversation is skipped until a new message brings
      // it back, as the inbox does (src/lib/golf/unread-message-count.ts). One unreadable
      // conversation makes the TOTAL unknown.
      // The active team's conversations only, as the inbox shows: a coach on two teams saw a badge counting the other
      // team's unread with no row to clear it (audit 2026-10-31). Null (couldn't scope) counts them all, as before.
      const scope = await getGolfActiveTeamConversationIds().catch(() => null);
      const scoped = scope ? participants.filter((p) => scope.includes(p.conversation_id)) : participants;
      unreadMessages = await countUnreadMessages(supabase, viewerId, scoped);
    }

    return {
      success: true,
      data: {
        calendarNotifications,
        unreadMessages,
      },
    };
  } catch (error) {
    return { success: false, error: error instanceof Error ? error.message : 'Failed to fetch coach notification counts' };
  }
}

const observedGetCoachNotificationCounts = withAdminObserved(
  'getCoachNotificationCounts',
  { sport: 'golf', feature: 'notifications' },
  getCoachNotificationCountsImpl,
);

export async function getCoachNotificationCounts(
  userId: string,
  _teamId?: string,
): Promise<ActionResult<CoachNotificationCounts>> {
  return observedGetCoachNotificationCounts(userId, _teamId);
}
