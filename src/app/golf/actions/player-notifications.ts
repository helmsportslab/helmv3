'use server';

/**
 * Server Actions for Player Notification Badges & Unseen Announcements
 *
 * Provides:
 * - Badge counts for sidebar (announcements, tasks, messages)
 * - Unseen announcements for the login modal
 * - Mark announcements as seen
 * - Recent announcements for the player hub
 */

import { createClient } from '@/lib/supabase/server';
import { MESSAGE_NOTIFICATION_TYPE, calendarUnreadCutoffIso } from './unified-notifications-model';
import { countUnreadMessages, readViewerParticipants } from '@/lib/golf/unread-message-count';
import { startNotificationState } from '@/lib/golf/notification-state';
import { createAdminClient } from '@/lib/supabase/admin';
import { revalidatePath } from 'next/cache';
import { logServerError } from '@/lib/server-error-logger';
import type { GolfAnnouncementMeta } from '@/lib/types/golf';
import { withAdminObserved } from '@/lib/admin/observed-action';
import { describeError } from '@/lib/utils/describe-error';
import { verifyPlayerAccess, verifyTeamAccess } from '@/lib/auth/verify-player-access';
import { getUserResilient } from '@/lib/auth/resilient-get-user';

// ============================================================================
// TYPES
// ============================================================================

interface ActionResult<T = void> {
  success: boolean;
  data?: T;
  error?: string;
  /**
   * True when the caller has no live session — the 45s badge poll in
   * notification-badge-context.tsx keeps calling this after logout/session
   * expiry until the tab reloads, which is expected, not an incident. Signals
   * the client to stop polling instead of repeating the same expected miss.
   * Mirrors getCoachNotificationCounts.
   */
  authExpired?: boolean;
}

/**
 * Each count is NULL when it is UNKNOWN — a read it rests on failed — which is not the same as 0. The badge provider
 * holds the count it last showed rather than dropping the badge to 0 (placeholders audit, 3 Dec 2026, #14).
 */
export interface PlayerNotificationCounts {
  unreadAnnouncements: number | null;
  pendingTasks: number | null;
  /** NULL means UNKNOWN — a read failed. Not the same as "no unread messages". */
  unreadMessages: number | null;
  unseenTravel: number | null;
  calendarNotifications: number | null;
  unseenAnnouncements: GolfAnnouncementMeta[];
  lastSeenAt: string | null;
}

// ============================================================================
// GET PLAYER NOTIFICATION COUNTS
// ============================================================================

/**
 * Returns badge counts + unseen announcements for the login modal.
 * Runs parallel queries for performance.
 */
async function getPlayerNotificationCountsImpl(
  playerId: string,
  userId: string,
  teamId: string,
): Promise<ActionResult<PlayerNotificationCounts>> {
  try {
    const supabase = await createClient();

    // Resilient, not raw — a transient GoTrue error must not read as logged out.
    const { user } = await getUserResilient(supabase);
    if (!user) {
      // Silent, expected empty result — see ActionResult.authExpired above. A
      // `{success:false}` here is persisted to the Bridge by withAdminObserved
      // on EVERY 45s poll for the lifetime of a stale tab. Measured 2026-09-09:
      // fingerprint f402b5ab "[getPlayerNotificationCounts] Not authenticated",
      // 7 rows, all from one player's session that had expired. The coach
      // branch already returned this shape; the player branch did not.
      return {
        success: true,
        data: {
          unreadAnnouncements: 0,
          pendingTasks: 0,
          unreadMessages: null,
          unseenTravel: 0,
          calendarNotifications: 0,
          unseenAnnouncements: [],
          lastSeenAt: null,
        },
        authExpired: true,
      };
    }

    // DS: playerId/userId/teamId arrived from the client and were previously
    // used as bare filters with no binding to the caller. Verify the caller
    // actually owns playerId (or coaches the player's team), owns teamId,
    // and that the supplied userId is the caller's own — RLS on the tables
    // below currently backstops this, but authorization must not rest on
    // that alone.
    if (userId !== user.id) return { success: false, error: 'Not authorized' };
    const playerAccess = await verifyPlayerAccess(playerId, user.id, supabase);
    if (!playerAccess.allowed) return { success: false, error: 'Not authorized' };

    // DS follow-up: the teamId binding was originally `verifyTeamAccess`, which
    // resolves through `public.coach_id_for_team` and is therefore
    // COACH-STAFF-ONLY — on this player-facing path it denied EVERY player, so
    // the badge counts froze and the recipient-visibility fix below never ran.
    // teamId is still caller-supplied and still has to be bound to the caller:
    // the verified player must be an ACTIVE member of teamId. (RLS on
    // golf_team_members exposes exactly the caller's own active memberships, so
    // a non-member teamId returns no row here.)
    const { data: membership, error: membershipError } = await supabase
      .from('golf_team_members')
      .select('id')
      .eq('team_id', teamId)
      .eq('player_id', playerId)
      .eq('status', 'active')
      .maybeSingle();
    if (membershipError || !membership) return { success: false, error: 'Not authorized' };

    // A coach reaching this through verifyPlayerAccess's coach branch staffs
    // SOME team of the player's — keep the staff check for them so a coach
    // can't read another of that player's teams that they don't staff.
    if (playerAccess.reason === 'coach') {
      const teamAccess = await verifyTeamAccess(teamId, user.id, supabase);
      if (!teamAccess.allowed) return { success: false, error: 'Not authorized' };
    }

    // Run all queries in parallel
    const [
      notifStateResult,
      announcementsResult,
      acksResult,
      tasksResult,
      conversationsResult,
      calendarNotifResult,
    ] = await Promise.all([
      // 1. Get notification state (last_announcements_seen_at, last_travel_seen_at)
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      (supabase as any)
        .from('golf_player_notification_state')
        .select('last_announcements_seen_at, last_travel_seen_at')
        .eq('player_id', playerId)
        .maybeSingle() as Promise<{ data: { last_announcements_seen_at: string; last_travel_seen_at: string } | null; error: unknown }>,

      // 2. Get all team announcements (published, last 30 days)
      supabase
        .from('golf_announcements')
        .select('*')
        .eq('team_id', teamId)
        // A test post is on no player's page, so a count of it could never be cleared.
        .eq('is_test', false)
        .not('published_at', 'is', null)
        .gte('published_at', new Date(Date.now() - 30 * 86400000).toISOString())
        .order('published_at', { ascending: false }),

      // 3. Get player's acknowledgements
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      (supabase as any)
        .from('golf_announcement_acknowledgements')
        .select('announcement_id')
        .eq('player_id', playerId) as Promise<{ data: Array<{ announcement_id: string }> | null; error: unknown }>,

      // 4. Get pending task count
      (supabase
        .from('golf_task_assignments' as 'golf_shots')
        .select('id', { count: 'exact', head: true })
        .eq('player_id' as 'id', playerId)
        .eq('status' as 'id', 'pending')) as unknown as Promise<{ count: number | null; error: unknown }>,

      // 5. Get unread messages count: the player's conversations, with their read and hide marks
      readViewerParticipants(supabase, userId),

      // 6. Get unread calendar notifications count
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      (supabase as any)
        .from('golf_calendar_notifications')
        .select('id', { count: 'exact', head: true })
        .eq('user_id', userId)
        .is('read_at', null)
        // New messages are counted on the Messages tab, not again on the bell (messages-29).
        .neq('notification_type', MESSAGE_NOTIFICATION_TYPE)
        // Older calendar rows no longer count as unread (audit row 56); the
        // feed collapses them into one summary item. Same cutoff as the feed.
        .gte('created_at', calendarUnreadCutoffIso()) as Promise<{ count: number | null; error: unknown }>,
    ]);

    const lastSeenAt = notifStateResult.data?.last_announcements_seen_at || null;
    const announcements = announcementsResult.data || [];
    const playerAcks = new Set((acksResult.data || []).map(a => a.announcement_id));

    // DS: the recipients read used to go through the RLS/authenticated client,
    // where the player-recipients SELECT policy only returns the CALLER's own
    // rows. That made every announcement targeted at a subset of teammates
    // excluding the caller look "all-team" (no visible recipients = fail open),
    // leaking its title/body. Read the full recipient set for just these
    // already-team-scoped announcement ids with the admin client so the
    // visibility filter below sees every recipient, not only the caller's.
    const announcementIds = announcements.map((ann) => ann.id);
    let allRecipients: Array<{ announcement_id: string; player_id: string }> = [];
    // True when we could not establish who a targeted announcement is for. The
    // visibility filter below must then surface NOTHING rather than guess.
    let recipientGateUnresolved = false;
    if (announcementIds.length > 0) {
      const admin = createAdminClient();
      // The `error` is READ, and a failure fails CLOSED. The comment directly
      // above already names the hazard — "no visible recipients = fail open" —
      // but the error channel was still discarded, so a FAILED read produced
      // exactly the empty set that comment warns about, and every targeted
      // announcement leaked its title and body to the whole roster.
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const { data: recipientRows, error: recipientsError } = await (admin as any)
        .from('golf_announcement_recipients')
        .select('announcement_id, player_id')
        .in('announcement_id', announcementIds);

      if (recipientsError) {
        await logServerError(
          `[getPlayerNotificationCounts] recipient gate read failed: ${describeError(recipientsError)}`,
          { action: 'player-notifications.getPlayerNotificationCounts', featureArea: 'announcements' },
        );
        recipientGateUnresolved = true;
      }

      allRecipients = (recipientRows as Array<{ announcement_id: string; player_id: string }> | null) ?? [];
    }

    // Build recipient map: announcement_id -> player_ids[]
    const recipientsByAnn: Record<string, string[]> = {};
    for (const r of allRecipients) {
      if (!recipientsByAnn[r.announcement_id]) recipientsByAnn[r.announcement_id] = [];
      recipientsByAnn[r.announcement_id]!.push(r.player_id);
    }

    // Filter announcements visible to this player.
    //
    // When the recipient gate could not be resolved, surface NOTHING. An
    // undercounted badge is recoverable and self-corrects on the next poll;
    // showing a coach's targeted announcement to the whole roster is neither.
    const visibleAnnouncements = recipientGateUnresolved ? [] : announcements.filter(ann => {
      const recipients = recipientsByAnn[ann.id];
      if (!recipients || recipients.length === 0) return true; // all team
      return recipients.includes(playerId);
    });

    // Count unread announcements (for badge)
    let unreadAnnouncements = 0;
    for (const ann of visibleAnnouncements) {
      const isAcked = playerAcks.has(ann.id);
      if (ann.requires_acknowledgement && !isAcked) {
        unreadAnnouncements++;
      } else if (!ann.requires_acknowledgement && ann.published_at) {
        // One time for the whole tab, set when the player has Announcements on screen (markAnnouncementsSeen). It was
        // "under a day old", which stayed after they had read it and went away at 24 hours if they never had.
        if (!lastSeenAt || new Date(ann.published_at) > new Date(lastSeenAt)) unreadAnnouncements++;
      }
    }
    // Unknown, not a count, when a read it rests on failed: the announcements, the player's acknowledgements, when they
    // last looked, or who a targeted post is for. The badge then holds what it showed (placeholders audit, 3 Dec 2026, #14).
    const announcementsUnknown = announcementsResult.error != null || acksResult.error != null || notifStateResult.error != null || recipientGateUnresolved;

    // Get unseen announcements (for login modal)
    // Skip already-acknowledged announcements — they're clearly not "new" to the player
    const unseenAnnouncements: GolfAnnouncementMeta[] = [];
    for (const ann of visibleAnnouncements) {
      const isAcked = playerAcks.has(ann.id);
      if (isAcked) continue; // already acknowledged = not new

      const isUnseen = lastSeenAt
        ? ann.published_at && new Date(ann.published_at) > new Date(lastSeenAt)
        : true; // no state row yet = everything is unseen

      if (isUnseen) {
        const recipients = recipientsByAnn[ann.id] || [];
        unseenAnnouncements.push({
          ...ann,
          recipient_count: recipients.length,
          acknowledged_count: 0, // not needed for modal
          total_recipients: recipients.length || 0,
          task_count: 0,
          completed_task_count: 0,
          document_count: 0,
          has_player_acknowledged: false,
        });
      }
    }

    // Count unread messages - batch query instead of N+1.
    // Byte-identical swallow to the coach action — see the note there. `null`
    // means UNKNOWN so the badge holds its previous value instead of showing a
    // confident zero, and no failure is logged on this 45-second poll path.
    let unreadMessages: number | null = 0;
    const participantsError = conversationsResult.error != null;
    const participants = conversationsResult.data || [];

    if (participantsError) {
      unreadMessages = null;
    } else {
      // Parallel per-conversation counts (each has its own last_read_at); a
      // deleted (hidden) conversation is skipped until a new message brings it
      // back, as the inbox does (src/lib/golf/unread-message-count.ts).
      unreadMessages = await countUnreadMessages(supabase, userId, participants);
    }

    // Count unseen travel itineraries
    const lastTravelSeenAt = notifStateResult.data?.last_travel_seen_at || null;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    let travelQuery = (supabase as any)
      .from('golf_travel_itineraries')
      .select('id', { count: 'exact', head: true })
      .eq('team_id', teamId);
    if (lastTravelSeenAt) {
      travelQuery = travelQuery.gt('created_at', lastTravelSeenAt);
    }
    const travelResult = await travelQuery as { count: number | null; error: unknown };
    // Unknown when either read failed: no count, nor every trip counted as new because when they last looked is unread.
    const unseenTravel = notifStateResult.error != null || travelResult.error != null ? null : (travelResult.count ?? 0);

    // A count whose read failed is null, never 0 (see PlayerNotificationCounts): `count || 0` drew a failed read as
    // "nothing pending" and dropped the badge.
    return {
      success: true,
      data: {
        unreadAnnouncements: announcementsUnknown ? null : unreadAnnouncements,
        pendingTasks: tasksResult.error != null ? null : (tasksResult.count ?? 0),
        unreadMessages,
        unseenTravel,
        calendarNotifications: calendarNotifResult.error != null ? null : (calendarNotifResult.count ?? 0),
        unseenAnnouncements,
        lastSeenAt,
      },
    };
  } catch (error) {
    await logServerError(
      `Unexpected error: ${describeError(error)}`,
      { action: 'player_notifications.getPlayerNotificationCounts', featureArea: 'notifications' }
    );
    return { success: false, error: error instanceof Error ? error.message : 'Failed to fetch notification counts' };
  }
}

const observedGetPlayerNotificationCounts = withAdminObserved(
  'getPlayerNotificationCounts',
  { sport: 'golf', feature: 'notifications' },
  getPlayerNotificationCountsImpl,
);

export async function getPlayerNotificationCounts(
  playerId: string,
  userId: string,
  teamId: string,
): Promise<ActionResult<PlayerNotificationCounts>> {
  return observedGetPlayerNotificationCounts(playerId, userId, teamId);
}

// ============================================================================
// MARK ANNOUNCEMENTS SEEN
// ============================================================================

/**
 * Moves last_announcements_seen_at on, clearing the posts up to then from this player's badge. `upTo` is the time of the
 * newest post they had on screen: one posted since the page loaded still counts. It never moves back. Without it, now.
 */
async function markAnnouncementsSeenImpl(upTo?: string): Promise<ActionResult> {
  try {
    const now = new Date();
    if (upTo !== undefined && !Number.isFinite(Date.parse(upTo))) return { success: false, error: 'Failed to update notification state' };
    const seenAt = upTo !== undefined && Date.parse(upTo) < now.getTime() ? upTo : now.toISOString();
    const supabase = await createClient();

    // Resilient, not raw — a transient GoTrue error must not read as logged out.
    const { user } = await getUserResilient(supabase);
    if (!user) return { success: false, error: 'Not authenticated' };

    const { data: player } = await supabase
      .from('golf_players')
      .select('id')
      .eq('user_id', user.id)
      .maybeSingle();

    if (!player) return { success: false, error: 'Player not found' };

    const { data: state, error: stateError } = await supabase
      .from('golf_player_notification_state')
      .select('last_announcements_seen_at')
      .eq('player_id', player.id)
      .maybeSingle();
    if (stateError) return { success: false, error: 'Failed to update notification state' };
    if (state?.last_announcements_seen_at && Date.parse(state.last_announcements_seen_at) >= Date.parse(seenAt)) return { success: true };
    // A first save must not mark trips they never opened as seen too.
    if (!state && (await startNotificationState(supabase, player.id))) return { success: false, error: 'Failed to update notification state' };

    // Upsert notification state
    const { error } = await supabase
      .from('golf_player_notification_state')
      .upsert(
        {
          player_id: player.id,
          last_announcements_seen_at: seenAt,
          updated_at: now.toISOString(),
        },
        { onConflict: 'player_id' }
      );

    if (error) return { success: false, error: 'Failed to update notification state' };

    // WAVE W2: the Hub's triage content lives on /golf/dashboard now (the
    // standalone /hub route is a redirect stub) — revalidate the real surface.
    revalidatePath('/golf/dashboard');
    // Clubhouse addresses: the old Fairway ones only redirect now (GAP-R-14).
    revalidatePath('/golf/dashboard/team-hub');
    revalidatePath('/golf/dashboard/messages');
    return { success: true };
  } catch (error) {
    await logServerError(
      `Unexpected error: ${describeError(error)}`,
      { action: 'player_notifications.markAnnouncementsSeen', featureArea: 'notifications' }
    );
    return { success: false, error: error instanceof Error ? error.message : 'Failed to mark announcements seen' };
  }
}

const observedMarkAnnouncementsSeen = withAdminObserved(
  'markAnnouncementsSeen',
  { sport: 'golf', feature: 'notifications' },
  markAnnouncementsSeenImpl,
);

export async function markAnnouncementsSeen(upTo?: string): Promise<ActionResult> {
  return observedMarkAnnouncementsSeen(upTo);
}

// ============================================================================
// MARK TRAVEL SEEN
// ============================================================================

/**
 * Updates last_travel_seen_at to now, clearing the travel badge for this player.
 */
async function markTravelSeenImpl(): Promise<ActionResult> {
  try {
    const supabase = await createClient();

    // Resilient, not raw — a transient GoTrue error must not read as logged out.
    const { user } = await getUserResilient(supabase);
    if (!user) return { success: false, error: 'Not authenticated' };

    const { data: player } = await supabase
      .from('golf_players')
      .select('id')
      .eq('user_id', user.id)
      .maybeSingle();

    if (!player) return { success: false, error: 'Player not found' };

    const { data: state, error: stateError } = await supabase
      .from('golf_player_notification_state')
      .select('player_id')
      .eq('player_id', player.id)
      .maybeSingle();
    if (stateError) return { success: false, error: 'Failed to update notification state' };
    // A first save must not mark posts they never opened as seen too.
    if (!state && (await startNotificationState(supabase, player.id))) return { success: false, error: 'Failed to update notification state' };

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { error } = await (supabase as any)
      .from('golf_player_notification_state')
      .upsert(
        {
          player_id: player.id,
          last_travel_seen_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'player_id' }
      );

    if (error) return { success: false, error: 'Failed to update notification state' };

    // WAVE W2: the Hub's triage content lives on /golf/dashboard now (the
    // standalone /hub route is a redirect stub) — revalidate the real surface.
    revalidatePath('/golf/dashboard');
    // Clubhouse addresses: the old Fairway ones only redirect now (GAP-R-14).
    revalidatePath('/golf/dashboard/team-hub');
    return { success: true };
  } catch (error) {
    await logServerError(
      `Unexpected error: ${describeError(error)}`,
      { action: 'player_notifications.markTravelSeen', featureArea: 'notifications' }
    );
    return { success: false, error: error instanceof Error ? error.message : 'Failed to mark travel seen' };
  }
}

const observedMarkTravelSeen = withAdminObserved(
  'markTravelSeen',
  { sport: 'golf', feature: 'notifications' },
  markTravelSeenImpl,
);

export async function markTravelSeen(): Promise<ActionResult> {
  return observedMarkTravelSeen();
}

// ============================================================================
// GET PLAYER HUB ANNOUNCEMENTS
// ============================================================================

/**
 * Returns last 5 player-visible announcements for the hub section.
 * Lightweight version of getAnnouncementsWithMeta.
 */
async function getPlayerHubAnnouncementsImpl(
  teamId: string,
  playerId: string,
): Promise<ActionResult<GolfAnnouncementMeta[]>> {
  try {
    const supabase = await createClient();

    // Resilient, not raw — a transient GoTrue error must not read as logged out.
    const { user } = await getUserResilient(supabase);
    if (!user) return { success: false, error: 'Not authenticated' };

    // Single RPC call — replaces the 5-query block
    // (announcements → recipients → acks → docs → tasks → JS visibility filter).
    // Server-side visibility matches the old semantic: no recipients rows = all-team;
    // otherwise player must be in recipients.
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { data, error } = await (supabase as any).rpc('get_player_hub_announcements', {
      p_team_id:   teamId,
      p_player_id: playerId,
    });

    if (error) return { success: false, error: 'Failed to load announcements' };

    const rows = (data as GolfAnnouncementMeta[] | null) ?? [];
    return { success: true, data: rows };
  } catch (error) {
    await logServerError(
      `Unexpected error: ${describeError(error)}`,
      { action: 'player_notifications.getPlayerHubAnnouncements', featureArea: 'notifications' }
    );
    return { success: false, error: error instanceof Error ? error.message : 'Failed to fetch hub announcements' };
  }
}

const observedGetPlayerHubAnnouncements = withAdminObserved(
  'getPlayerHubAnnouncements',
  { sport: 'golf', feature: 'notifications' },
  getPlayerHubAnnouncementsImpl,
);

export async function getPlayerHubAnnouncements(
  teamId: string,
  playerId: string,
): Promise<ActionResult<GolfAnnouncementMeta[]>> {
  return observedGetPlayerHubAnnouncements(teamId, playerId);
}
