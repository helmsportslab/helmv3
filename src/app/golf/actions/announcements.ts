'use server';

/**
 * Server Actions for Enhanced Announcements
 *
 * Handles:
 * - Creating announcements with recipients, documents, and tasks
 * - Fetching enriched announcement data for coach and player views
 * - Task completion by players
 * - Acknowledgement (delegates to communication.ts)
 * - Deleting announcements
 */

import { anyObjectionableLanguage, OBJECTIONABLE_LANGUAGE_MESSAGE } from '@/lib/moderation/word-filter';
import { createClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { fetchAllRowsResult } from '@/lib/supabase/fetch-all-rows';
import { revalidatePath } from 'next/cache';
import { updateTag } from '@/lib/cache/safe-update-tag';
import { CACHE_TAGS } from '@/lib/cache/tags';
import { z } from 'zod';
import { formatSafeErrorResponse } from '@/lib/validation/server-action-validator';
import { notifyTeamAnnouncement } from '@/lib/notifications';
import { sendBulkPushNotification } from '@/lib/notifications/push';
import type { SupabaseClient } from '@supabase/supabase-js';
import { resolveCoachTeamIdWithCookie } from '@/lib/golf/resolve-team-server';
import { validateCoachTeamAccess } from '@/lib/golf/resolve-team';
import type { GolfAnnouncementMeta, GolfAnnouncementEnriched } from '@/lib/types/golf';
import { logServerError } from '@/lib/server-error-logger';
import { withAdminObserved } from '@/lib/admin/observed-action';
import { withGolfAction } from '@/lib/golf/with-golf-action';
import { describeError } from '@/lib/utils/describe-error';

// ============================================================================
// CONSTANTS
// ============================================================================

/**
 * Hard bound on the announcements feed (P275). PostgREST hard-caps any query at
 * 1000 rows, so an unbounded `.select()` on a long-lived team would silently
 * truncate at row 1000 in driver-order — corrupting recentCount / totals. We
 * cap the feed at the 200 most-recent (newest-first) so the result is bounded
 * AND deterministic: the rows shown are always the freshest, and "this week"
 * recency is unaffected (recent rows always sort to the top).
 */
const ANNOUNCEMENTS_FEED_LIMIT = 200;

/**
 * Defensive cap on the per-announcement junction fan-out reads (recipients /
 * acks / tasks / docs / assignments). With the feed bounded to 200 rows these
 * `.in()` reads are already small for realistic teams, but an explicit limit
 * keeps us honestly inside the 1000-row PostgREST cap at 10x data instead of
 * silently truncating mid-set.
 */
const ANNOUNCEMENTS_FANOUT_LIMIT = 1000;

// ============================================================================
// TYPES
// ============================================================================

interface ActionResult<T = void> {
  success: boolean;
  data?: T;
  error?: string;
}

// ============================================================================
// VALIDATION SCHEMAS
// ============================================================================

const createAnnouncementSchema = z.object({
  title: z.string().min(1, 'Title is required').max(200, 'Title must be 200 characters or fewer'),
  body: z.string().min(1, 'Message is required').max(10000, 'Message must be 10,000 characters or fewer'),
  urgency: z.enum(['low', 'normal', 'high', 'urgent']),
  requiresAcknowledgement: z.boolean(),
  recipientPlayerIds: z.array(z.string().uuid()).nullable(), // null = all team
  documentIds: z.array(z.string().uuid()),
  inlineTasks: z.array(z.object({
    title: z.string().min(1).max(200),
    description: z.string().max(2000).optional(),
    dueDate: z.string().optional(),
  })),
});

// ============================================================================
// HELPERS
// ============================================================================

async function getCoachTeamId(
  supabase: SupabaseClient,
  organizationId: string | null,
  coachId: string | null
): Promise<string | null> {
  // Cookie-aware: honours the program head's golf_active_team selection
  // (validated server-side) so coach WRITES target the toggled team.
  return resolveCoachTeamIdWithCookie(supabase, organizationId, coachId);
}


/**
 * "May this user see this team's announcements?" — one resolver, two call
 * sites (the list and the detail), which each carried their own copy.
 *
 * All three reads discarded their error. supabase-js resolves a failure as
 * `{ data: null, error }`, so a dropped connection produced no coach row and
 * no player row and fell to the final `else`, answering **"Not authorized for
 * this team"** — to a coach, or to a rostered player, about their own team.
 * Announcements are how a team is told things, so the player sees a locked
 * door where the message was, is given nothing to retry, and concludes there
 * is nothing to read.
 *
 * Denying when the check cannot run is correct and is kept. Only the sentence
 * changes.
 *
 * `viaCoach` means "a coach authorized for THIS team", and nothing looser:
 * callers take the role from it (the list action below no longer trusts the
 * isCoach / playerId it is handed, security review S5, 2026-10-16). A coach
 * who is not staffed here but also holds a player profile used to come back
 * `viaCoach: true` with no membership check at all; they now go through the
 * player path, so they read this team only if they are an active member of it,
 * and only as a player.
 */
const ANNOUNCEMENT_AUTHZ_UNREADABLE =
  "Couldn't verify your access to this team's announcements. Please try again.";
const NOT_AUTHORIZED_FOR_TEAM = 'Not authorized for this team';

type TeamViewer =
  | { ok: true; player: { id: string } | null; viaCoach: boolean }
  | { ok: false; error: string };

async function resolveTeamAnnouncementViewer(
  supabase: Awaited<ReturnType<typeof createClient>>,
  userId: string,
  teamId: string,
  action: string,
): Promise<TeamViewer> {
  const { data: coachCheck, error: coachError } = await supabase
    .from('golf_coaches')
    .select('id, organization_id')
    .eq('user_id', userId)
    .maybeSingle();

  const { data: playerCheck, error: playerError } = await supabase
    .from('golf_players')
    .select('id')
    .eq('user_id', userId)
    .maybeSingle();

  // Either read failing means we cannot tell who this is — which is not the
  // same as knowing they are nobody.
  if (coachError || playerError) {
    await logServerError(
      `[${action}] viewer identity read failed: ${describeError(coachError ?? playerError)}`,
      { action: `announcements.${action}`, featureArea: 'announcements' },
      'warning',
    );
    return { ok: false, error: ANNOUNCEMENT_AUTHZ_UNREADABLE };
  }

  if (coachCheck) {
    // Staff-strict: authorize the coach iff staffed on the requested team
    // (a program head on both men's & women's can read either), instead of
    // authorizing ANY same-org team. Not tied to the active-team toggle.
    const coachAuthorized = await validateCoachTeamAccess(
      supabase, coachCheck.id, teamId, coachCheck.organization_id,
    );
    if (coachAuthorized) return { ok: true, player: playerCheck, viaCoach: true };
    if (!playerCheck) return { ok: false, error: NOT_AUTHORIZED_FOR_TEAM };
    // Not this team's coach, but also a player: decided by membership below.
  }

  if (playerCheck) {
    const { data: memberCheck, error: memberError } = await supabase
      .from('golf_team_members')
      .select('id')
      .eq('player_id', playerCheck.id)
      .eq('team_id', teamId)
      .eq('status', 'active')
      .maybeSingle();

    if (memberError) {
      await logServerError(
        `[${action}] membership read failed for player ${playerCheck.id}: ${describeError(memberError)}`,
        { action: `announcements.${action}`, featureArea: 'announcements' },
        'warning',
      );
      return { ok: false, error: ANNOUNCEMENT_AUTHZ_UNREADABLE };
    }
    if (!memberCheck) return { ok: false, error: NOT_AUTHORIZED_FOR_TEAM };
    return { ok: true, player: playerCheck, viaCoach: false };
  }

  return { ok: false, error: NOT_AUTHORIZED_FOR_TEAM };
}

/**
 * The roster read behind every "send this to the whole team" decision.
 *
 * This used to discard its error and return `[]`, and `[]` is the single most
 * dangerous value it can return: downstream, "no players" and "we could not
 * read the players" are the same empty array, and every guard here is written
 * as `targetPlayerIds.length > 0`. A failed read therefore did not fail — it
 * quietly meant "send to nobody", while the announcement itself was created
 * and the action returned success.
 *
 * So the result now says which of the two happened, and callers must decide.
 */
type TeamRosterIds =
  | { ok: true; ids: string[] }
  | { ok: false; error: unknown };

async function getTeamPlayerIds(
  supabase: SupabaseClient,
  teamId: string
): Promise<TeamRosterIds> {
  const { data, error } = await supabase
    .from('golf_team_members')
    .select('player_id')
    .eq('team_id', teamId)
    .eq('status', 'active');
  if (error) return { ok: false, error };
  return { ok: true, ids: (data || []).map(m => m.player_id) };
}

/**
 * The active players a post went to: the ones it was addressed to, or the whole roster when it names nobody. A player who
 * has left the team is not told again. Null when either read fails, so no caller mistakes "couldn't tell" for "nobody".
 */
async function announcementPlayerIds(supabase: SupabaseClient, announcementId: string, teamId: string): Promise<string[] | null> {
  const [addressed, roster] = await Promise.all([
    supabase.from('golf_announcement_recipients').select('player_id').eq('announcement_id', announcementId),
    getTeamPlayerIds(supabase, teamId),
  ]);
  if (addressed.error || !roster.ok) {
    await logServerError(
      `[updateAnnouncement] recipient read failed for announcement ${announcementId}: ${describeError(addressed.error ?? (roster.ok ? null : roster.error))}`,
      { action: 'announcements.updateAnnouncement', featureArea: 'announcements' },
    );
    return null;
  }
  const chosen = new Set((addressed.data ?? []).map((r) => r.player_id as string));
  return chosen.size === 0 ? roster.ids : roster.ids.filter((id) => chosen.has(id));
}

/**
 * Tells the players a post went to: the bell, email and push. A new post and an edit that asks again share it, so both reach
 * the same people the same way. Never throws and never fails its caller: the post is already saved and visible in the app.
 * `playerIds` must already be checked against the coach's own team.
 */
async function notifyAnnouncementPlayers(
  supabase: Awaited<ReturnType<typeof createClient>>,
  post: { announcementId: string; coachId: string; playerIds: string[]; title: string; body: string; urgency: 'low' | 'normal' | 'high' | 'urgent' },
): Promise<{ emailSent: boolean; pushSent: boolean }> {
  let emailSent = false;
  let pushSent = false;
  try {
    const { data: coachProfile } = await supabase
      .from('golf_coaches')
      .select('full_name')
      .eq('id', post.coachId)
      .single();

    const coachName = coachProfile?.full_name?.trim() || 'Your Coach';

    if (post.playerIds.length > 0) {
      // Get user_ids for target players
      // The `error` is READ. Discarded, a failure left playerRows null, the
      // guard below fell through, and the ENTIRE email + push block was
      // skipped — announcement created, targeted players never told, coach
      // saw success.
      //
      // The comment further down already documents a PREVIOUS instance of
      // this exact class in this same block (a coach-scoped read of
      // public.users returning [] and "silently starving BOTH the email loop
      // and the push below"). This read, one step earlier, still had the hole.
      //
      // Stays fire-and-forget: the announcement is real and visible in-app
      // either way, so this logs rather than failing the action.
      const { data: playerRows, error: playerRowsError } = await supabase
        .from('golf_players')
        .select('user_id')
        .in('id', post.playerIds);

      if (playerRowsError) {
        await logServerError(
          `[createAnnouncement] recipient lookup failed for announcement ${post.announcementId}; ${post.playerIds.length} targeted player(s) were NOT notified: ${describeError(playerRowsError)}`,
          { action: 'announcements.createEnrichedAnnouncement', featureArea: 'announcements' },
        );
      }

      if (playerRows && playerRows.length > 0) {
        // `user_id` is nullable once an account is deleted and the player's history
        // is preserved (20260819200000). A null is not a recipient — drop it so the
        // rest of the batch still gets notified, matching the three fan-outs in
        // golf.ts that already do this. NOT NULL in production today, so this
        // removes nothing yet: that is what lets it ship before the migration.
        const userIds = playerRows.map(p => p.user_id).filter((id): id is string => Boolean(id));

        // Get emails for those users.
        //
        // SERVICE-ROLE, not the caller's client. `public.users` only allows
        // `users_select_own` (auth.uid() = id) and `admin_read_all`, so a
        // coach reading their players' rows here returned `[]` — silently
        // starving BOTH the email loop and the push below, which is why
        // every row in golf_announcements has send_push = false. Not a
        // privilege widening: `userIds` is derived from post.playerIds,
        // already authorized above against the coach's own team.
        const { data: userRows, error: userRowsError } = await createAdminClient()
          .from('users')
          .select('id, email')
          .in('id', userIds);

        // Same observability the message fan-out has. Without this, a failed
        // lookup skips the whole email+push block, the action still returns
        // success:true with send_email/send_push false, and nothing records
        // that delivery was attempted at all — the exact silent-failure
        // class this change exists to remove.
        // `userIds.length > 0` matters only after 20260819200000: a batch whose
        // players are ALL anonymized has nobody to look up, and reporting that as
        // a delivery failure would be the failure-vs-empty conflation this guard
        // was added to remove, pointed the other way.
        if (userIds.length > 0 && (userRowsError || !userRows || userRows.length === 0)) {
          await logServerError(
            userRowsError
              ? `[createEnrichedAnnouncement] Recipient lookup FAILED for ${userIds.length} player(s): ${userRowsError.message}`
              : `[createEnrichedAnnouncement] ${userIds.length} player(s) resolved to 0 user rows — announcement not delivered`,
            { action: 'announcements.createEnrichedAnnouncement' },
          );
        }

        if (userRows && userRows.length > 0) {
          // In-app bell fan-out: one `notifications` row per recipient, so a
          // new announcement surfaces in the NotificationBell (badge + feed)
          // and the dark-rail Team badge — not only in email/push. Mirrors
          // task-reminders.ts's shared `event_reminder` enum idiom; the
          // `data.announcement_id` tag is what categorizes the row as an
          // announcement (unified-notifications-model.ts). SERVICE-ROLE for
          // the same reason as the users read above: recipients derive from
          // post.playerIds already authorized against the coach's own team,
          // and RLS on `notifications` only permits self-inserts. Best-effort
          // like the rest of this block: a failure logs, never blocks.
          const { error: bellError } = await createAdminClient()
            .from('notifications')
            .insert(
              userRows.map((u) => ({
                user_id: u.id,
                type: 'event_reminder' as const,
                title: post.title,
                body:
                  post.body.length > 160
                    ? `${post.body.slice(0, 157)}…`
                    : post.body,
                // The post itself, not the top of the page (messages-28).
                action_url: `/golf/dashboard/team-hub?tab=ann&post=${post.announcementId}`,
                data: { announcement_id: post.announcementId },
                read: false,
              })),
            );
          if (bellError) {
            await logServerError(
              `[createEnrichedAnnouncement] bell notification insert failed for announcement ${post.announcementId}; ${userRows.length} recipient(s) will not see it in-app until they visit the page: ${describeError(bellError)}`,
              { action: 'announcements.createEnrichedAnnouncement', featureArea: 'announcements' },
              'warning',
            );
          }

          // Non-blocking: notify all players in parallel. send_email reflects
          // whether at least one addressable recipient was emailed.
          const emailResults = await Promise.allSettled(
            userRows.map(u =>
              u.email
                ? notifyTeamAnnouncement(u.id, u.email, post.title, post.body, coachName, post.announcementId)
                : Promise.resolve()
            )
          );
          emailSent = userRows.some(u => !!u.email) &&
            emailResults.some(r => r.status === 'fulfilled');

          // Send push notifications
          const recipientUserIdsForPush = userRows.map(u => u.id);
          if (recipientUserIdsForPush.length > 0) {
            // `pushSent` is PERSISTED to golf_announcements.send_push below, so
            // setting it unconditionally recorded "push sent" in the database
            // for an announcement no device accepted. sendBulkPushNotification
            // now returns real counts (it used to report every user as sent
            // regardless), so use them: at least one delivery is a send, zero
            // is not, and zero is worth saying out loud.
            const pushResult = await sendBulkPushNotification(
              'team_announcement',
              recipientUserIdsForPush,
              // `urgency` rides along for the class gate (P-10): an urgent announcement is never held for a class.
              { title: post.title, content: post.body, urgency: post.urgency, announcementId: post.announcementId },
            );
            pushSent = pushResult.sent > 0;
            if (pushResult.failed > 0) {
              await logServerError(
                `[createAnnouncement] push reached ${pushResult.sent}/${recipientUserIdsForPush.length} recipients (${pushResult.failed} failed) for announcement ${post.announcementId}`,
                { action: 'announcements.createEnrichedAnnouncement', featureArea: 'announcements' },
                pushResult.sent === 0 ? 'error' : 'warning',
              );
            }
          }
        }
      }
    }
  } catch (notifErr) {
    // Never block announcement creation on notification failure
    await logServerError(`[createAnnouncement] Notification error (non-fatal): ${describeError(notifErr)}`, { action: 'announcements.createEnrichedAnnouncement' });
  }
  return { emailSent, pushSent };
}

/**
 * Removes an announcement we just created and could not finish addressing.
 * Tries the caller's own client first (the coach can delete their team's
 * posts), then the service role as a backstop so an RLS surprise cannot leave
 * a private post live for the whole team. Scoped to the one id we created.
 * Returns whether a row was actually removed.
 */
async function discardUnaddressedAnnouncement(
  supabase: SupabaseClient,
  announcementId: string,
): Promise<boolean> {
  const attempts: Array<() => SupabaseClient> = [() => supabase, () => createAdminClient() as unknown as SupabaseClient];
  for (const client of attempts) {
    try {
      const { data, error } = await client()
        .from('golf_announcements')
        .delete()
        .eq('id', announcementId)
        .select('id');
      if (!error && (data?.length ?? 0) > 0) return true;
    } catch {
      // fall through to the next client
    }
  }
  return false;
}

// ============================================================================
// CREATE ENRICHED ANNOUNCEMENT
// ============================================================================

const sameIds = (a: readonly string[], b: readonly string[]) => {
  const left = new Set(a);
  const right = new Set(b);
  return left.size === right.size && [...left].every((id) => right.has(id));
};

/**
 * The announcement this exact request already made in the last two minutes, or null. Any read that fails answers null:
 * a rare second copy is better than a post that silently never went out. Inline tasks aren't compared, so a request
 * carrying them is never treated as a repeat.
 */
async function findRepeatAnnouncement(
  supabase: Awaited<ReturnType<typeof createClient>>,
  teamId: string,
  coachId: string,
  post: { title: string; body: string; urgency: string; requiresAcknowledgement: boolean; recipientPlayerIds: string[] | null; documentIds: string[]; inlineTasks: unknown[] },
): Promise<string | null> {
  if (post.inlineTasks.length > 0) return null;
  const { data: recent, error } = await supabase
    .from('golf_announcements')
    .select('id, body, urgency, requires_acknowledgement')
    .eq('team_id', teamId)
    .eq('created_by', coachId)
    .eq('title', post.title)
    .gte('created_at', new Date(Date.now() - 2 * 60 * 1000).toISOString())
    .limit(5);
  if (error) return null;
  // The body is compared here, not in the query: a long one would pass the URL limit.
  const same = (recent ?? []).filter((a) => a.body === post.body && a.urgency === post.urgency && !!a.requires_acknowledgement === post.requiresAcknowledgement);
  for (const candidate of same) {
    const [recipients, documents] = await Promise.all([
      supabase.from('golf_announcement_recipients').select('player_id').eq('announcement_id', candidate.id),
      supabase.from('golf_announcement_documents').select('document_id').eq('announcement_id', candidate.id),
    ]);
    if (recipients.error || documents.error) return null;
    const sameRecipients = sameIds((recipients.data ?? []).map((r) => r.player_id), post.recipientPlayerIds ?? []);
    const sameDocuments = sameIds((documents.data ?? []).map((d) => d.document_id), post.documentIds);
    if (sameRecipients && sameDocuments) return candidate.id;
  }
  return null;
}

async function createEnrichedAnnouncementImpl(input: {
  title: string;
  body: string;
  urgency: 'low' | 'normal' | 'high' | 'urgent';
  requiresAcknowledgement: boolean;
  recipientPlayerIds: string[] | null;
  documentIds: string[];
  inlineTasks: Array<{ title: string; description?: string; dueDate?: string }>;
}): Promise<ActionResult<{ announcementId: string; attachmentsError?: string }>> {
  try {
    const validated = createAnnouncementSchema.parse(input);
    // Null is the whole team. An empty list is nobody, and a post with no recipient rows reads as the whole team.
    if (validated.recipientPlayerIds?.length === 0) {
      return { success: false, error: 'Choose at least one player, or send it to the whole team.' };
    }
    // App Store 1.2: what a coach posts to the team is held to the message filter, tasks included.
    if (anyObjectionableLanguage([validated.title, validated.body, ...validated.inlineTasks.flatMap((t) => [t.title, t.description])])) {
      return { success: false, error: OBJECTIONABLE_LANGUAGE_MESSAGE };
    }
    const supabase = await createClient();

    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return { success: false, error: 'Not authenticated' };

    const { data: coach } = await supabase
      .from('golf_coaches')
      .select('id, organization_id')
      .eq('user_id', user.id)
      .single();
    if (!coach) return { success: false, error: 'Coach profile not found' };

    const teamId = await getCoachTeamId(supabase, coach.organization_id, coach.id);
    if (!teamId) return { success: false, error: 'Coach not assigned to a team' };

    // DS-B10-1: recipientPlayerIds only went through shape validation (uuid
    // array) — never checked against the actual roster. Left unchecked, a
    // coach could point task assignments + the service-role email/push fan-out
    // below at ANY player uuid, not just this team's. Intersect with the
    // active roster before the id is used anywhere.
    // Resolve the roster ONCE, and BEFORE anything is written.
    //
    // It used to be read twice, both times after validation and the second time
    // after the announcement row already existed — so a roster read that failed
    // left a published announcement addressed to nobody. Reading it up front
    // means a failure costs nothing: we return before creating anything.
    const roster = await getTeamPlayerIds(supabase, teamId);
    if (!roster.ok) {
      await logServerError(
        `[createEnrichedAnnouncement] roster read failed: ${describeError(roster.error)}`,
        { action: 'announcements.createEnrichedAnnouncement', featureArea: 'announcements', userId: user.id },
      );
      return { success: false, error: "Couldn't load your roster just now, so nothing was sent. Please try again." };
    }

    if (validated.recipientPlayerIds && validated.recipientPlayerIds.length > 0) {
      // Note this is now reached only when the roster read SUCCEEDED. Before,
      // a failed read emptied `rosterIds` and every selected player was
      // therefore "not on your team" — accusing the coach of picking the wrong
      // players when the truth was that we could not check.
      const rosterIds = new Set(roster.ids);
      const invalidIds = validated.recipientPlayerIds.filter(pid => !rosterIds.has(pid));
      if (invalidIds.length > 0) {
        return { success: false, error: 'Some selected players are not on your team' };
      }
    }

    // Attached documents must be this team's own. The ids arrive from the
    // browser and the link row is all a player needs to open the file from the
    // announcement, so an unchecked id attached another team's document (or one
    // of this team's coach-only documents) to a post players can read. Checked
    // before anything is written, like the roster above.
    if (validated.documentIds.length > 0) {
      const { data: ownDocs, error: ownDocsError } = await supabase
        .from('golf_documents')
        .select('id')
        .eq('team_id', teamId)
        // Files only: a practice-plan row (N-00 010400, file_url NULL) is not an attachment, so it fails this check (N-10 shim).
        .not('file_url', 'is', null)
        .in('id', validated.documentIds);
      if (ownDocsError) {
        await logServerError(
          `[createEnrichedAnnouncement] document check failed: ${describeError(ownDocsError)}`,
          { action: 'announcements.createEnrichedAnnouncement', featureArea: 'announcements', userId: user.id },
        );
        return { success: false, error: "Couldn't check the attached files just now, so nothing was sent. Please try again." };
      }
      const own = new Set((ownDocs ?? []).map((d) => d.id));
      if (validated.documentIds.some((id) => !own.has(id))) {
        return { success: false, error: "Some attached files aren't in your team's documents" };
      }
    }

    // Who this actually reaches. Resolved before the write for the reason above.
    const targetPlayerIds = validated.recipientPlayerIds ?? roster.ids;

    // A retry after a lost response: the post that landed is the answer, not a second notice to every player.
    // Only the whole request counts as the same post, so new recipients or files always go out as their own.
    const repeatId = await findRepeatAnnouncement(supabase, teamId, coach.id, validated);
    if (repeatId) return { success: true, data: { announcementId: repeatId } };

    // 1. Create the announcement
    const { data: announcement, error: annError } = await supabase
      .from('golf_announcements')
      .insert({
        team_id: teamId,
        title: validated.title,
        body: validated.body,
        urgency: validated.urgency,
        requires_acknowledgement: validated.requiresAcknowledgement,
        send_push: false,
        send_email: false,
        published_at: new Date().toISOString(),
        created_by: coach.id,
      })
      .select()
      .single();

    if (annError || !announcement) {
      return { success: false, error: 'Failed to create announcement' };
    }

    const announcementId = announcement.id;

    // 2. Insert recipients (only if specific players selected)
    //
    // This insert's error was discarded, and an announcement with NO recipient
    // rows is read everywhere as "all team" (recipients.length === 0 is
    // isAllTeam; the player-side RLS and the feed filter do the same). So a
    // failed insert turned a post the coach addressed to two players into one
    // every player on the team could read, and told the coach it went out as
    // chosen. The announcement is therefore not allowed to outlive its
    // recipients: on failure it is deleted and the action fails, so nothing is
    // visible and Retry re-sends cleanly.
    if (validated.recipientPlayerIds && validated.recipientPlayerIds.length > 0) {
      const recipientRows = validated.recipientPlayerIds.map(pid => ({
        announcement_id: announcementId,
        player_id: pid,
      }));
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const { error: recipientsError } = await (supabase as any)
        .from('golf_announcement_recipients')
        .insert(recipientRows);

      if (recipientsError) {
        const discarded = await discardUnaddressedAnnouncement(supabase, announcementId);
        await logServerError(
          `[createEnrichedAnnouncement] recipients insert failed for announcement ${announcementId}; ${discarded ? 'the announcement was deleted' : 'DELETE ALSO FAILED, the announcement is live team-wide'}: ${describeError(recipientsError)}`,
          { action: 'announcements.createEnrichedAnnouncement', featureArea: 'announcements', userId: user.id },
          'error',
        );
        return {
          success: false,
          error: discarded
            ? "Couldn't address the announcement to the players you picked, so it wasn't sent. Please try again."
            : "Couldn't address the announcement to the players you picked, and it may be visible to the whole team. Open Announcements and delete it if you see it.",
        };
      }
    }

    // 3. Link documents
    //
    // The insert's error was discarded, so a post whose attachments failed said
    // it had posted, and the coach believed players had the files. The post is
    // real and stays (one statement, so none of the links landed either); the
    // failure comes back beside the id so the caller can say the files did not
    // attach. `success` stays true: callers that never look at the field behave
    // as before, and nothing may replay the post to fix the links.
    let attachmentsError: string | undefined;
    if (validated.documentIds.length > 0) {
      const docRows = validated.documentIds.map((docId, i) => ({
        announcement_id: announcementId,
        document_id: docId,
        sort_order: i,
      }));
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const { error: attachError } = await (supabase as any)
        .from('golf_announcement_documents')
        .insert(docRows);
      if (attachError) {
        attachmentsError = "The announcement was posted, but its files didn't attach.";
        await logServerError(
          `[createEnrichedAnnouncement] attachment insert failed for announcement ${announcementId}; posted without ${docRows.length} file(s): ${describeError(attachError)}`,
          { action: 'announcements.createEnrichedAnnouncement', featureArea: 'announcements' },
          'error'
        );
      }
    }

    // 4. Create inline tasks, link them, and assign to players.
    // F097: batched. The previous loop did, per task, a serial round-trip set
    // (insert task → insert link → insert assignments). For T tasks on a P-player
    // team that was up to T×(2 + …) sequential queries. We now insert ALL tasks
    // in one call, ALL announcement links in one call, and ALL assignments in
    // one call — keeping the same data shape and the same sort_order semantics.
    if (validated.inlineTasks.length > 0) {
      // COLUMN NAMES, CHECKED AGAINST THE LIVE TABLE.
      //
      // This wrote `created_by`, and golf_tasks has no such column — it has
      // `assigned_by`, which is what createTask (tasks.ts:312) uses. Postgres
      // answers 42703 undefined_column, supabase-js RESOLVES that as
      // `{ data: null, error }` rather than throwing, and the error was
      // discarded. `insertedTaskIds` came back empty, the `length > 0` guard
      // skipped the links and the assignments, and the action returned
      // success — so a coach who attached tasks to an announcement was told
      // it all went out, and not one task existed.
      //
      // `status` was 'active'. The column is free text defaulting to
      // 'pending', and every other writer and reader in the product uses
      // 'pending' — an 'active' row would have inserted and then been
      // invisible to the tasks list, which is the same bug one layer later.
      const taskRows = validated.inlineTasks.map(task => ({
        team_id: teamId,
        assigned_by: coach.id,
        title: task.title,
        description: task.description || null,
        due_date: task.dueDate || null,
        status: 'pending',
      }));

      // Bulk insert tasks, returning ids in insertion order so we can map them
      // back to their sort_order index.
      const insertedTasksResult = await (supabase
        .from('golf_tasks' as any) // eslint-disable-line @typescript-eslint/no-explicit-any
        .insert(taskRows)
        .select('id')) as unknown as { data: Array<{ id: string }> | null; error: { message?: string } | null };

      if (insertedTasksResult.error) {
        await logServerError(
          `[createEnrichedAnnouncement] inline task insert failed for announcement ${announcementId}; the announcement exists but carries no tasks: ${describeError(insertedTasksResult.error)}`,
          { action: 'announcements.createEnrichedAnnouncement', featureArea: 'announcements' },
          'error'
        );
      }

      const insertedTaskIds = (insertedTasksResult.data || []).map(t => t.id);

      if (insertedTaskIds.length > 0) {
        // Link every task to the announcement in one insert (index = sort_order).
        const linkRows = insertedTaskIds.map((taskId, i) => ({
          announcement_id: announcementId,
          task_id: taskId,
          sort_order: i,
        }));
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const linkResult = await (supabase as any)
          .from('golf_announcement_tasks')
          .insert(linkRows) as { error: { message?: string } | null };

        if (linkResult.error) {
          // The tasks now exist but are attached to nothing, so they appear on
          // the task list orphaned from the announcement that explained them.
          await logServerError(
            `[createEnrichedAnnouncement] task link insert failed for announcement ${announcementId}; tasks exist but are not attached to it: ${describeError(linkResult.error)}`,
            { action: 'announcements.createEnrichedAnnouncement', featureArea: 'announcements' },
            'error'
          );
        }

        // Assign every task to every target player in one insert.
        if (targetPlayerIds.length > 0) {
          const assignedAt = new Date().toISOString();
          const assignmentRows = insertedTaskIds.flatMap(taskId =>
            targetPlayerIds.map(pid => ({
              task_id: taskId,
              player_id: pid,
              status: 'pending',
              assigned_at: assignedAt,
            }))
          );
          const assignmentResult = await (supabase
            .from('golf_task_assignments' as any) // eslint-disable-line @typescript-eslint/no-explicit-any
            .insert(assignmentRows)) as unknown as { error: { message?: string } | null };

          if (assignmentResult.error) {
            // Worst of the three: the task exists and is linked, so the coach
            // sees it on the announcement — but it is assigned to nobody, so
            // no player is ever asked to do it and the completion count sits
            // at 0/0 looking finished.
            await logServerError(
              `[createEnrichedAnnouncement] task assignment insert failed for announcement ${announcementId}; the tasks reached no players: ${describeError(assignmentResult.error)}`,
              { action: 'announcements.createEnrichedAnnouncement', featureArea: 'announcements' },
              'error'
            );
          }
        }
      }
    }

    // 5. Send email + push notifications to target players (fire-and-forget).
    // F096: the row is inserted with send_email/send_push = false, but this
    // block actually DOES dispatch both — so the persisted flags lied about
    // delivery. Track what really fired and reconcile the flags below.
    const { emailSent, pushSent } = await notifyAnnouncementPlayers(supabase, {
      announcementId,
      coachId: coach.id,
      playerIds: targetPlayerIds,
      title: validated.title,
      body: validated.body,
      urgency: validated.urgency,
    });

    // Reconcile the persisted delivery flags with what actually dispatched
    // (F096). Best-effort: a failure here must not fail the create.
    if (emailSent || pushSent) {
      await supabase
        .from('golf_announcements')
        .update({ send_email: emailSent, send_push: pushSent })
        .eq('id', announcementId);
    }

    // Clubhouse addresses: the old Fairway ones only redirect now (GAP-R-14).
    revalidatePath('/golf/dashboard/team-hub');
    revalidatePath('/golf/dashboard/messages');
    updateTag(CACHE_TAGS.DASHBOARD);
    return { success: true, data: { announcementId, ...(attachmentsError ? { attachmentsError } : {}) } };

  } catch (error) {
    if (error instanceof z.ZodError) {
      // Surface the specific offending field + its constraint (Nielsen #9 —
      // help users recover from errors) instead of a generic catch-all toast.
      const issue = error.issues[0];
      return {
        success: false,
        error: issue?.message
          ? issue.message
          : 'Invalid input. Please check your entries.',
      };
    }
    return formatSafeErrorResponse(error);
  }
}

// withGolfAction nests INSIDE withAdminObserved — see the identical note on
// roster.ts's removePlayerFromTeam. withAdminObserved still owns the
// demoSafe gate + request-context scope; withGolfAction now owns the
// classify -> RLS-denial-capture -> log sequence for whatever reaches it
// (createEnrichedAnnouncementImpl already catches everything internally and
// returns an ActionResult, so this is mainly the soft-failure observation
// path today, plus a safety net for any future uncaught throw).
// `observeSoftFailures: false` on the outer wrapper avoids a duplicate log.
const golfActionCreateEnrichedAnnouncement = withGolfAction(
  'createEnrichedAnnouncement',
  {
    featureArea: 'golf-announcements',
    feature: 'announcements',
    rlsContext: { table: 'golf_announcements', verb: 'insert' },
    toErrorResult: (message) => ({ success: false, error: message }),
  },
  createEnrichedAnnouncementImpl,
);

const observedCreateEnrichedAnnouncement = withAdminObserved(
  'createEnrichedAnnouncement',
  { demoSafe: true, sport: 'golf', feature: 'announcements', observeSoftFailures: false },
  golfActionCreateEnrichedAnnouncement,
);

export async function createEnrichedAnnouncement(input: {
  title: string;
  body: string;
  urgency: 'low' | 'normal' | 'high' | 'urgent';
  requiresAcknowledgement: boolean;
  recipientPlayerIds: string[] | null;
  documentIds: string[];
  inlineTasks: Array<{ title: string; description?: string; dueDate?: string }>;
}): Promise<ActionResult<{ announcementId: string; attachmentsError?: string }>> {
  return observedCreateEnrichedAnnouncement(input);
}

// ============================================================================
// GET ANNOUNCEMENTS WITH META (list view)
// ============================================================================

async function getAnnouncementsWithMetaImpl(
  teamId: string,
  _userId: string,
  _isCoach: boolean,
  _playerId?: string | null,
): Promise<ActionResult<GolfAnnouncementMeta[]>> {
  try {
    const supabase = await createClient();

    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return { success: false, error: 'Not authenticated' };

    const viewer = await resolveTeamAnnouncementViewer(
      supabase, user.id, teamId, 'getAnnouncementsWithMeta',
    );
    if (!viewer.ok) return { success: false, error: viewer.error };

    // The role and the player come from the session, never from the caller.
    // Both used to be arguments: a player who passed isCoach=true got the coach
    // view (every targeted announcement, teammates' acknowledgements with
    // names), and a playerId of someone else got that player's view (security
    // review S5, 2026-10-16). The arguments are kept so callers compile, and
    // ignored.
    const isCoach = viewer.viaCoach;
    const playerId = isCoach ? null : (viewer.player?.id ?? null);

    // Fetch the most-recent announcements for this team. Bounded (P275): an
    // unbounded select silently truncates at PostgREST's 1000-row cap in
    // driver-order; the .limit() makes the cut deterministic (freshest first).
    const { data: announcements, error } = await supabase
      .from('golf_announcements')
      .select('*')
      .eq('team_id', teamId)
      .order('published_at', { ascending: false })
      .limit(ANNOUNCEMENTS_FEED_LIMIT);

    if (error) return { success: false, error: 'Failed to load announcements' };
    if (!announcements || announcements.length === 0) {
      return { success: true, data: [] };
    }

    const announcementIds = announcements.map(a => a.id);

    // Fetch all recipients for these announcements (P275: bounded fan-out).
    // DS-B10-3: use the admin client, not the RLS-scoped one. Team membership
    // is already authorized above; golf_ann_recipients_select_own would
    // otherwise limit a player caller to only their OWN recipient rows,
    // making every targeted announcement look empty (= "all-team") to the
    // L558-563 filter below and defeating it entirely.
    // The `error` is READ, and a failure fails CLOSED. This is the recipient
    // gate itself: the filter at the bottom of this function treats "no
    // recipient rows" as "addressed to the whole team". A failed read also
    // produces no recipient rows, so discarding the error made every TARGETED
    // announcement — the ones a coach deliberately sent to a subset — read as
    // all-team and publish to the entire roster. A gate that fails open is not
    // a gate.
    //
    // PAGINATED, unlike the sibling fan-outs below. `.limit(1000)` does not
    // lift PostgREST's cap — it caps the read, and the read comes back short
    // with NO error. The filter below reads "no recipient rows" as "addressed
    // to the whole team", so once a team accumulates more than 1000 recipient
    // rows across its recent announcements, every announcement past the cut is
    // republished to the entire roster. That needs no fault at all: nothing
    // errors, so nothing is logged, and the fail-closed branch above never
    // fires. The acks/tasks/docs fan-outs keep the bounded limit on purpose —
    // they feed display counts, where truncation is a wrong number rather than
    // a disclosure.
    const { data: allRecipients, error: recipientsError } = await fetchAllRowsResult<{
      announcement_id: string;
      player_id: string;
    }>((from, to) =>
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      (createAdminClient() as any)
        .from('golf_announcement_recipients')
        .select('announcement_id, player_id')
        .in('announcement_id', announcementIds)
        .range(from, to) as PromiseLike<{
          data: Array<{ announcement_id: string; player_id: string }> | null;
          error: { message: string; code?: string | null } | null;
        }>,
    );

    if (recipientsError) {
      await logServerError(
        `[getAnnouncementsWithMeta] recipient gate read failed: ${describeError(recipientsError)}`,
        { action: 'announcements.getAnnouncementsWithMeta', featureArea: 'announcements' },
      );
      // Refusing to render is the only honest option: we cannot tell an
      // all-team announcement from a targeted one we failed to resolve.
      return { success: false, error: 'Could not load announcements right now. Please try again.' };
    }

    // Fetch all acknowledgements (P275: bounded fan-out)
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { data: allAcks, error: acksError } = await (supabase as any)
      .from('golf_announcement_acknowledgements')
      .select('announcement_id, player_id')
      .in('announcement_id', announcementIds)
      .limit(ANNOUNCEMENTS_FANOUT_LIMIT) as { data: Array<{ announcement_id: string; player_id: string }> | null; error: unknown };

    // Fetch task counts via announcement_tasks (P275: bounded fan-out)
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { data: allAnnTasks, error: annTasksError } = await (supabase as any)
      .from('golf_announcement_tasks')
      .select('announcement_id, task_id')
      .in('announcement_id', announcementIds)
      .limit(ANNOUNCEMENTS_FANOUT_LIMIT) as { data: Array<{ announcement_id: string; task_id: string }> | null; error: unknown };

    // Fetch document counts (P275: bounded fan-out)
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { data: allAnnDocs, error: annDocsError } = await (supabase as any)
      .from('golf_announcement_documents')
      .select('announcement_id')
      .in('announcement_id', announcementIds)
      .limit(ANNOUNCEMENTS_FANOUT_LIMIT) as { data: Array<{ announcement_id: string }> | null; error: unknown };

    // A failed count read drew "0 of N acknowledged" and hid the attachments control: refuse, like the gate above.
    const countsError = acksError ?? annTasksError ?? annDocsError;
    if (countsError) {
      await logServerError(
        `[getAnnouncementsWithMeta] acknowledgement, task or document read failed: ${describeError(countsError)}`,
        { action: 'announcements.getAnnouncementsWithMeta', featureArea: 'announcements' },
      );
      return { success: false, error: 'Could not load announcements right now. Please try again.' };
    }

    // Fetch task assignment completions if we have linked tasks.
    // F098: scope the read EXPLICITLY by player_id for the player view. A coach
    // sees the whole team's progress (task_count / completed_task_count are team
    // aggregates), but a player must see only THEIR own assignment status —
    // otherwise their announcement card showed teammates' task counts/completions.
    const taskIds = (allAnnTasks || []).map(at => at.task_id);
    let completedAssignments: Array<{ task_id: string; status: string }> = [];
    let totalAssignments: Array<{ task_id: string }> = [];
    if (taskIds.length > 0) {
      let assignmentsQuery = (supabase
        .from('golf_task_assignments' as any) // eslint-disable-line @typescript-eslint/no-explicit-any
        .select('task_id, status')
        .in('task_id', taskIds)
        .limit(ANNOUNCEMENTS_FANOUT_LIMIT)); // P275: bounded fan-out
      if (!isCoach && playerId) {
        assignmentsQuery = assignmentsQuery.eq('player_id', playerId);
      }
      const { data: assignments } = await assignmentsQuery as unknown as { data: Array<{ task_id: string; status: string }> | null };
      totalAssignments = assignments || [];
      completedAssignments = (assignments || []).filter(a => a.status === 'completed');
    }

    // The active roster: the denominator of the acknowledgement progress a coach reads to decide whether everyone has
    // signed the waiver, and the filter on both sides of it. A failed read drew "N of 0"; it refuses now, like the
    // reads above.
    const teamPlayers = await getTeamPlayerIds(supabase, teamId);
    if (!teamPlayers.ok) {
      await logServerError(
        `[getAnnouncements] roster count read failed — acknowledgement denominator unknown: ${describeError(teamPlayers.error)}`,
        { action: 'announcements.getAnnouncements', featureArea: 'announcements' },
      );
      return { success: false, error: 'Could not load announcements right now. Please try again.' };
    }
    const activeRoster = new Set(teamPlayers.ids);

    // Fetch player info for acknowledged players (for avatar display)
    const allAckPlayerIds = [...new Set((allAcks || []).map(a => a.player_id))];
    const ackPlayerMap: Record<string, { player_id: string; first_name: string | null; last_name: string | null; avatar_url: string | null }> = {};
    if (isCoach && allAckPlayerIds.length > 0) {
      const { data: ackPlayers } = await supabase
        .from('golf_players')
        .select('id, first_name, last_name, avatar_url')
        .in('id', allAckPlayerIds);
      if (ackPlayers) {
        for (const p of ackPlayers) {
          ackPlayerMap[p.id] = { player_id: p.id, first_name: p.first_name, last_name: p.last_name, avatar_url: p.avatar_url };
        }
      }
    }

    // Build meta for each announcement
    const recipientsByAnn = groupBy(allRecipients || [], 'announcement_id');
    const acksByAnn = groupBy(allAcks || [], 'announcement_id');
    const tasksByAnn = groupBy(allAnnTasks || [], 'announcement_id');
    const docsByAnn = groupBy(allAnnDocs || [], 'announcement_id');

    const enriched: GolfAnnouncementMeta[] = announcements.map(ann => {
      const recipients = recipientsByAnn[ann.id] || [];
      const acks = acksByAnn[ann.id] || [];
      const annTaskLinks = tasksByAnn[ann.id] || [];
      const annDocs = docsByAnn[ann.id] || [];

      const isAllTeam = recipients.length === 0;
      // Both numbers over the players still on the team, so a removed player's ack or recipient row can't read
      // "8 of 7" or "4 of 5" beside "No one is waiting on it" (which already lists the active roster only).
      // Coach view only: a player's read of the roster is whatever RLS shows them, so their counts stay as stored.
      const audience = isAllTeam ? activeRoster : new Set(recipients.map((r) => r.player_id).filter((id) => activeRoster.has(id)));
      const totalRecipients = isCoach ? audience.size : isAllTeam ? activeRoster.size : recipients.length;
      const audienceAcks = isCoach ? acks.filter((a) => audience.has(a.player_id)) : acks;

      // Count tasks and completions for this announcement's tasks
      const annTaskIds = annTaskLinks.map(t => t.task_id);
      const annAssignments = totalAssignments.filter(a => annTaskIds.includes(a.task_id));
      const annCompleted = completedAssignments.filter(a => annTaskIds.includes(a.task_id));

      // Get acknowledged player info (first 5 for avatar stack)
      const acknowledgedPlayers = isCoach
        ? audienceAcks.slice(0, 5).map(a => ackPlayerMap[a.player_id]).filter((p): p is NonNullable<typeof p> => !!p)
        : undefined;

      return {
        ...ann,
        recipient_count: recipients.length,
        acknowledged_count: audienceAcks.length,
        total_recipients: totalRecipients,
        task_count: annAssignments.length,
        completed_task_count: annCompleted.length,
        document_count: annDocs.length,
        has_player_acknowledged: !isCoach && playerId
          ? acks.some(a => a.player_id === playerId)
          : undefined,
        acknowledged_players: acknowledgedPlayers,
      };
    });

    // For players, filter to only show announcements they're a recipient of (or all-team)
    if (!isCoach && playerId) {
      const filtered = enriched.filter(ann => {
        const recipients = recipientsByAnn[ann.id] || [];
        if (recipients.length === 0) return true; // all team
        return recipients.some(r => r.player_id === playerId);
      });
      return { success: true, data: filtered };
    }

    return { success: true, data: enriched };

  } catch (error) {
    return formatSafeErrorResponse(error);
  }
}

const observedGetAnnouncementsWithMeta = withAdminObserved(
  'getAnnouncementsWithMeta',
  { sport: 'golf', feature: 'announcements' },
  getAnnouncementsWithMetaImpl,
);

/**
 * The team's announcements as the signed-in person may read them. `_userId`,
 * `_isCoach` and `_playerId` are ignored: the role and the player are resolved
 * from the session (resolveTeamAnnouncementViewer).
 */
export async function getAnnouncementsWithMeta(
  teamId: string,
  _userId: string,
  _isCoach: boolean,
  _playerId?: string | null,
): Promise<ActionResult<GolfAnnouncementMeta[]>> {
  return observedGetAnnouncementsWithMeta(teamId, _userId, _isCoach, _playerId);
}

// ============================================================================
// GET ANNOUNCEMENT DETAIL (expanded view)
// ============================================================================

async function getAnnouncementDetailImpl(
  announcementId: string
): Promise<ActionResult<GolfAnnouncementEnriched>> {
  try {
    const supabase = await createClient();

    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return { success: false, error: 'Not authenticated' };

    // Fetch announcement
    const { data: ann, error } = await supabase
      .from('golf_announcements')
      .select('*')
      .eq('id', announcementId)
      .single();

    if (error || !ann) return { success: false, error: 'Announcement not found' };

    const viewer = await resolveTeamAnnouncementViewer(
      supabase, user.id, ann.team_id, 'getAnnouncementDetail',
    );
    if (!viewer.ok) return { success: false, error: viewer.error };

    // Recipient gating applies to a PLAYER's own view. A coach reaching this
    // through staff access sees the announcement regardless of targeting —
    // unchanged from the original `else if (playerCheck)` structure.
    if (!viewer.viaCoach && viewer.player) {
      const playerCheck = viewer.player;

      // DS-B10-3: team membership is not recipient membership. A targeted
      // announcement deliberately excludes non-recipients, but the check
      // above only verified the player is on the team. Resolve the true
      // recipient set with the admin client — golf_ann_recipients_select_own
      // RLS hides other players' recipient rows from this caller's own
      // scoped client, which previously made this look like "all-team" to
      // every player. An empty recipient set still means "all-team" (do not
      // turn that into a denial); a non-empty set that excludes this player
      // is reported as "not found" so existence isn't leaked.
      // The `error` is READ, and a failure fails CLOSED — see the matching note
      // in getAnnouncementsWithMeta. An empty set legitimately means "all-team",
      // so a discarded error was indistinguishable from "everyone may read
      // this", which is the wrong side to guess on for a targeted announcement.
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const { data: recipientGate, error: gateError } = await (createAdminClient() as any)
        .from('golf_announcement_recipients')
        .select('player_id')
        .eq('announcement_id', announcementId) as { data: Array<{ player_id: string }> | null; error: { message?: string } | null };

      if (gateError) {
        await logServerError(
          `[getAnnouncementDetail] recipient gate read failed: ${describeError(gateError)}`,
          { action: 'announcements.getAnnouncementDetail', featureArea: 'announcements' },
        );
        return { success: false, error: 'Announcement not found' };
      }

      const gateRecipientIds = (recipientGate || []).map(r => r.player_id);
      if (gateRecipientIds.length > 0 && !gateRecipientIds.includes(playerCheck.id)) {
        return { success: false, error: 'Announcement not found' };
      }
    }

    // Fetch recipients with player info
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { data: recipients } = await (supabase as any)
      .from('golf_announcement_recipients')
      .select('player_id')
      .eq('announcement_id', announcementId) as { data: Array<{ player_id: string }> | null };

    const recipientPlayerIds = (recipients || []).map(r => r.player_id);
    let recipientPlayers: Array<{ id: string; first_name: string | null; last_name: string | null; avatar_url: string | null }> = [];
    if (recipientPlayerIds.length > 0) {
      const { data: players } = await supabase
        .from('golf_players')
        .select('id, first_name, last_name, avatar_url')
        .in('id', recipientPlayerIds);
      recipientPlayers = players || [];
    }

    const enrichedRecipients = (recipients || []).map(r => ({
      player_id: r.player_id,
      player: recipientPlayers.find(p => p.id === r.player_id) || null,
    }));

    // Fetch documents
    // Both document reads are CHECKED. Discarded, a failure on the junction read
    // showed the announcement with NO attachments at all, and a failure on the
    // detail read below showed the attachment slots with every document null.
    // Either way a coach posts "sign the attached waiver" and the player sees an
    // announcement whose waiver is simply not there — silently, with the
    // announcement itself looking perfectly fine.
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { data: annDocs, error: annDocsError } = await (supabase as any)
      .from('golf_announcement_documents')
      .select('id, document_id, sort_order')
      .eq('announcement_id', announcementId)
      .order('sort_order', { ascending: true }) as { data: Array<{ id: string; document_id: string; sort_order: number }> | null; error: { message: string } | null };

    if (annDocsError) {
      await logServerError(
        `[getAnnouncementDetail] attachment list read failed for announcement ${announcementId}; it will render with no attachments: ${describeError(annDocsError)}`,
        { action: 'announcements.getAnnouncementDetail', featureArea: 'announcements' },
      );
    }

    const docIds = (annDocs || []).map(d => d.document_id);
    let docDetails: Array<{ id: string; title: string; file_url: string; file_type: string; file_size: number }> = [];
    if (docIds.length > 0) {
      const { data, error: docDetailsError } = await supabase
        .from('golf_documents')
        .select('id, title, file_url, file_type, file_size')
        .in('id', docIds)
        // A practice-plan row has no file to show or open (N-10 shim).
        .not('file_url', 'is', null);

      if (docDetailsError) {
        await logServerError(
          `[getAnnouncementDetail] attachment detail read failed for announcement ${announcementId}; ${docIds.length} attachment(s) will render blank: ${describeError(docDetailsError)}`,
          { action: 'announcements.getAnnouncementDetail', featureArea: 'announcements' },
        );
      }

      docDetails = (data || []) as Array<{ id: string; title: string; file_url: string; file_type: string; file_size: number }>;
    }

    const enrichedDocs = (annDocs || []).map(d => ({
      ...d,
      document: docDetails.find(doc => doc.id === d.document_id) || null,
    }));

    // Fetch tasks
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { data: annTasks } = await (supabase as any)
      .from('golf_announcement_tasks')
      .select('id, task_id, sort_order')
      .eq('announcement_id', announcementId)
      .order('sort_order', { ascending: true }) as { data: Array<{ id: string; task_id: string; sort_order: number }> | null };

    const taskIds = (annTasks || []).map(t => t.task_id);
    interface TaskDetail { id: string; title: string; description: string | null; due_date: string | null }
    let taskDetails: TaskDetail[] = [];
    if (taskIds.length > 0) {
      const { data } = await (supabase
        .from('golf_tasks' as any) // eslint-disable-line @typescript-eslint/no-explicit-any
        .select('id, title, description, due_date')
        .in('id', taskIds)) as unknown as { data: TaskDetail[] | null };
      taskDetails = data || [];
    }

    // Fetch task assignments with player info
    interface TaskAssignment { id: string; task_id: string; player_id: string; status: string; completed_at: string | null }
    let allAssignments: TaskAssignment[] = [];
    if (taskIds.length > 0) {
      const { data } = await (supabase
        .from('golf_task_assignments' as any) // eslint-disable-line @typescript-eslint/no-explicit-any
        .select('id, task_id, player_id, status, completed_at')
        .in('task_id', taskIds)) as unknown as { data: TaskAssignment[] | null };
      allAssignments = data || [];
    }

    // Get player info for assignments
    const assignmentPlayerIds = [...new Set(allAssignments.map(a => a.player_id))];
    let assignmentPlayers: Array<{ id: string; first_name: string | null; last_name: string | null }> = [];
    if (assignmentPlayerIds.length > 0) {
      const { data } = await supabase
        .from('golf_players')
        .select('id, first_name, last_name')
        .in('id', assignmentPlayerIds);
      assignmentPlayers = data || [];
    }

    const enrichedTasks = (annTasks || []).map(at => ({
      ...at,
      task: taskDetails.find(t => t.id === at.task_id) || null,
      assignments: allAssignments
        .filter(a => a.task_id === at.task_id)
        .map(a => ({
          ...a,
          player: assignmentPlayers.find(p => p.id === a.player_id) || null,
        })),
    }));

    // Fetch acknowledgements
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { data: acks } = await (supabase as any)
      .from('golf_announcement_acknowledgements')
      .select('id, announcement_id, player_id, acknowledged_at')
      .eq('announcement_id', announcementId)
      .order('acknowledged_at', { ascending: false }) as { data: Array<{ id: string; announcement_id: string; player_id: string; acknowledged_at: string }> | null };

    // Fetch player info for acknowledgements (names + avatars)
    const ackPlayerIds = [...new Set((acks || []).map(a => a.player_id))];
    const ackPlayerInfoMap: Record<string, { first_name: string | null; last_name: string | null; avatar_url: string | null }> = {};
    if (ackPlayerIds.length > 0) {
      const { data: ackPlayers } = await supabase
        .from('golf_players')
        .select('id, first_name, last_name, avatar_url')
        .in('id', ackPlayerIds);
      if (ackPlayers) {
        for (const p of ackPlayers) {
          ackPlayerInfoMap[p.id] = { first_name: p.first_name, last_name: p.last_name, avatar_url: p.avatar_url };
        }
      }
    }

    // Get total recipients for progress tracking
    const isAllTeam = (recipients || []).length === 0;
    let totalRecipients = 0;
    if (isAllTeam) {
      // Same denominator, same caveat as getAnnouncements above.
      const teamPlayers = await getTeamPlayerIds(supabase, ann.team_id);
      if (!teamPlayers.ok) {
        await logServerError(
          `[getAnnouncementById] roster count read failed — acknowledgement denominator is wrong: ${describeError(teamPlayers.error)}`,
          { action: 'announcements.getAnnouncementById', featureArea: 'announcements' },
        );
      }
      totalRecipients = teamPlayers.ok ? teamPlayers.ids.length : 0;
    } else {
      totalRecipients = (recipients || []).length;
    }

    // Calculate task stats
    const taskCount = allAssignments.length;
    const completedTaskCount = allAssignments.filter(a => a.status === 'completed').length;

    const enriched: GolfAnnouncementEnriched = {
      ...ann,
      recipients: enrichedRecipients,
      documents: enrichedDocs,
      tasks: enrichedTasks,
      acknowledgements: (acks || []).map(a => ({
        id: a.id,
        announcement_id: a.announcement_id,
        player_id: a.player_id,
        acknowledged_at: a.acknowledged_at,
        player: ackPlayerInfoMap[a.player_id] || null,
      })),
      total_recipients: totalRecipients,
      acknowledged_count: (acks || []).length,
      task_count: taskCount,
      completed_task_count: completedTaskCount,
    };

    return { success: true, data: enriched };

  } catch (error) {
    return formatSafeErrorResponse(error);
  }
}

const observedGetAnnouncementDetail = withAdminObserved(
  'getAnnouncementDetail',
  { sport: 'golf', feature: 'announcements' },
  getAnnouncementDetailImpl,
);

export async function getAnnouncementDetail(
  announcementId: string
): Promise<ActionResult<GolfAnnouncementEnriched>> {
  return observedGetAnnouncementDetail(announcementId);
}

// ============================================================================
// COMPLETE ANNOUNCEMENT TASK (player action)
// ============================================================================

async function completeAnnouncementTaskImpl(
  taskId: string
): Promise<ActionResult> {
  try {
    const supabase = await createClient();

    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return { success: false, error: 'Not authenticated' };

    const { data: player } = await supabase
      .from('golf_players')
      .select('id')
      .eq('user_id', user.id)
      .maybeSingle();
    if (!player) return { success: false, error: 'Player not found' };

    // Update the assignment status. `.select('id')` so a write that matched no
    // row (a task that is not assigned to this player, or one RLS hid) is
    // visible: an UPDATE of zero rows is not an error, and it used to answer
    // success while nothing was completed.
    const { data: updated, error } = await (supabase
      .from('golf_task_assignments' as any) // eslint-disable-line @typescript-eslint/no-explicit-any
      .update({
        status: 'completed',
        completed_at: new Date().toISOString(),
      })
      .eq('task_id', taskId)
      .eq('player_id', player.id)
      .select('id')) as unknown as { data: Array<{ id: string }> | null; error: { message?: string } | null };

    if (error) return { success: false, error: 'Failed to complete task' };
    if (!updated || updated.length === 0) {
      return { success: false, error: "That task isn't assigned to you." };
    }

    // Clubhouse addresses: the old Fairway ones only redirect now (GAP-R-14).
    revalidatePath('/golf/dashboard/team-hub');
    revalidatePath('/golf/dashboard/messages');
    updateTag(CACHE_TAGS.DASHBOARD);
    return { success: true };

  } catch (error) {
    return formatSafeErrorResponse(error);
  }
}

// See the note on createEnrichedAnnouncement above — same nesting, same
// reason (demoSafe stays on the outer withAdminObserved layer).
const golfActionCompleteAnnouncementTask = withGolfAction(
  'completeAnnouncementTask',
  {
    featureArea: 'golf-announcements',
    feature: 'announcements',
    rlsContext: { table: 'golf_task_assignments', verb: 'update' },
    toErrorResult: (message) => ({ success: false, error: message }),
  },
  completeAnnouncementTaskImpl,
);

const observedCompleteAnnouncementTask = withAdminObserved(
  'completeAnnouncementTask',
  { demoSafe: true, sport: 'golf', feature: 'announcements', observeSoftFailures: false },
  golfActionCompleteAnnouncementTask,
);

export async function completeAnnouncementTask(
  taskId: string
): Promise<ActionResult> {
  return observedCompleteAnnouncementTask(taskId);
}

// ============================================================================
// DELETE ANNOUNCEMENT (coach action)
// ============================================================================

async function deleteAnnouncementImpl(
  announcementId: string
): Promise<ActionResult> {
  try {
    const supabase = await createClient();

    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return { success: false, error: 'Not authenticated' };

    const { data: coach } = await supabase
      .from('golf_coaches')
      .select('id, organization_id')
      .eq('user_id', user.id)
      .single();
    if (!coach) return { success: false, error: 'Coach not found' };

    // Load the announcement's team so we can authorize by team access.
    const { data: ann } = await supabase
      .from('golf_announcements')
      .select('id, team_id')
      .eq('id', announcementId)
      .single();

    if (!ann) {
      return { success: false, error: 'Announcement not found' };
    }

    // F036/F037: authorize ANY coach staffed on the announcement's team, not
    // only the original author. Co-coaches (e.g. an assistant, or a program
    // head over both men's & women's) could previously never delete an
    // announcement a colleague posted, since the check was created_by === coach.id.
    const authorized = await validateCoachTeamAccess(supabase, coach.id, ann.team_id, coach.organization_id);
    if (!authorized) {
      return { success: false, error: 'Not authorized to delete this announcement' };
    }

    // CASCADE handles junction tables. `.select('id')` because a DELETE that
    // RLS filters to zero rows is not an error — the post stayed up while the
    // coach was told it was deleted.
    const { data: deleted, error } = await supabase
      .from('golf_announcements')
      .delete()
      .eq('id', announcementId)
      .select('id');

    if (error) return { success: false, error: 'Failed to delete announcement' };
    if (!deleted || deleted.length === 0) {
      return { success: false, error: "Couldn't delete this announcement. It may already be gone." };
    }

    // Clubhouse addresses: the old Fairway ones only redirect now (GAP-R-14).
    revalidatePath('/golf/dashboard/team-hub');
    revalidatePath('/golf/dashboard/messages');
    updateTag(CACHE_TAGS.DASHBOARD);
    return { success: true };

  } catch (error) {
    return formatSafeErrorResponse(error);
  }
}

// See the note on createEnrichedAnnouncement above — same nesting, same
// reason (demoSafe stays on the outer withAdminObserved layer).
const golfActionDeleteAnnouncement = withGolfAction(
  'deleteAnnouncement',
  {
    featureArea: 'golf-announcements',
    feature: 'announcements',
    rlsContext: { table: 'golf_announcements', verb: 'delete' },
    toErrorResult: (message) => ({ success: false, error: message }),
  },
  deleteAnnouncementImpl,
);

const observedDeleteAnnouncement = withAdminObserved(
  'deleteAnnouncement',
  { demoSafe: true, sport: 'golf', feature: 'announcements', observeSoftFailures: false },
  golfActionDeleteAnnouncement,
);

export async function deleteAnnouncement(
  announcementId: string
): Promise<ActionResult> {
  return observedDeleteAnnouncement(announcementId);
}

// ============================================================================
// UPDATE ANNOUNCEMENT (coach action)
// ============================================================================

/**
 * Editable fields are exactly the ones createEnrichedAnnouncement writes onto
 * the golf_announcements ROW itself: title, body, urgency, and
 * requires_acknowledgement (confirmed against src/lib/types/database.ts —
 * those four plus team_id/created_by/timestamps are the whole row; audience
 * lives in the separate golf_announcement_recipients junction table).
 *
 * Recipient targeting, attachments (golf_announcement_documents), and inline
 * tasks (golf_announcement_tasks / golf_tasks / golf_task_assignments) are
 * deliberately NOT editable here. Changing any of them means deleting and
 * re-inserting junction rows for the new set — exactly the
 * DELETE-then-INSERT-in-a-save-path shape the Review Gate blocks
 * (helmv3-destructive-write-pattern) — and re-targeting would also silently
 * orphan acknowledgements/task-completions tied to the old recipient set.
 * Delete-and-recreate remains the path for changing those.
 *
 * requires_acknowledgement CAN change. That only affects what's asked of
 * players going forward: turning it off or on never touches a sign off
 * already given.
 *
 * `askAgain` is the one way sign offs are cleared (HUB-C09). A coach who
 * changed the bus time needs everyone to read the new words, so the post's
 * golf_announcement_acknowledgements rows go and the people it went to are
 * told again, as for a new post. Left out, an edit fixes the text and nothing
 * else. It counts only while the post still asks for a sign off.
 */
const updateAnnouncementSchema = z.object({
  title: z.string().min(1, 'Title is required').max(200, 'Title must be 200 characters or fewer'),
  body: z.string().min(1, 'Message is required').max(10000, 'Message must be 10,000 characters or fewer'),
  urgency: z.enum(['low', 'normal', 'high', 'urgent']),
  requiresAcknowledgement: z.boolean(),
  askAgain: z.boolean().optional(),
});

async function updateAnnouncementImpl(
  announcementId: string,
  input: {
    title: string;
    body: string;
    urgency: 'low' | 'normal' | 'high' | 'urgent';
    requiresAcknowledgement: boolean;
    askAgain?: boolean;
  }
): Promise<ActionResult> {
  try {
    const validated = updateAnnouncementSchema.parse(input);
    if (anyObjectionableLanguage([validated.title, validated.body])) return { success: false, error: OBJECTIONABLE_LANGUAGE_MESSAGE };
    const supabase = await createClient();

    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return { success: false, error: 'Not authenticated' };

    // Bind `error` on every read (audit:supabase-errors): a failed read must
    // not render as "no coach" / "no announcement". PGRST116 is PostgREST's
    // zero-rows code for .single() — that one IS the not-found case.
    const { data: coach, error: coachError } = await supabase
      .from('golf_coaches')
      .select('id, organization_id')
      .eq('user_id', user.id)
      .single();
    if (coachError && coachError.code !== 'PGRST116') {
      return { success: false, error: 'Failed to load coach profile' };
    }
    if (!coach) return { success: false, error: 'Coach not found' };

    // Load the announcement's team so we can authorize by team access —
    // identical shape to deleteAnnouncement's own lookup just below it.
    const { data: ann, error: annError } = await supabase
      .from('golf_announcements')
      .select('id, team_id')
      .eq('id', announcementId)
      .single();
    if (annError && annError.code !== 'PGRST116') {
      return { success: false, error: 'Failed to load announcement' };
    }

    if (!ann) {
      return { success: false, error: 'Announcement not found' };
    }

    // Same authorization as delete (F036/F037): any coach staffed on the
    // announcement's team, not only the original author.
    const authorized = await validateCoachTeamAccess(supabase, coach.id, ann.team_id, coach.organization_id);
    if (!authorized) {
      return { success: false, error: 'Not authorized to edit this announcement' };
    }

    // Who to ask again, read before anything is written: a failed read then costs nothing.
    let askAgainOf: string[] | null = null;
    if (validated.askAgain && validated.requiresAcknowledgement) {
      askAgainOf = await announcementPlayerIds(supabase, announcementId, ann.team_id);
      if (!askAgainOf) return { success: false, error: "Couldn't check who this went to, so nothing was changed. Please try again." };
    }

    // `.select('id')`: an UPDATE that RLS filters to zero rows is not an error,
    // and the edit used to be reported saved when nothing changed.
    const { data: updated, error } = await supabase
      .from('golf_announcements')
      .update({
        title: validated.title,
        body: validated.body,
        urgency: validated.urgency,
        requires_acknowledgement: validated.requiresAcknowledgement,
        updated_at: new Date().toISOString(),
      })
      .eq('id', announcementId)
      .select('id');

    if (error) return { success: false, error: 'Failed to update announcement' };
    if (!updated || updated.length === 0) {
      return { success: false, error: "Couldn't save your changes. The announcement may have been deleted." };
    }

    if (askAgainOf) {
      // SERVICE-ROLE: a player owns their own sign off, so a coach's client removes none of them and reports no error.
      // Scoped to the one post checked against this coach's team above. Saving again is safe, so a failure asks for that.
      const { error: clearError } = await createAdminClient()
        .from('golf_announcement_acknowledgements')
        .delete()
        .eq('announcement_id', announcementId);
      if (clearError) {
        await logServerError(
          `[updateAnnouncement] clearing sign offs failed for announcement ${announcementId}: ${describeError(clearError)}`,
          { action: 'announcements.updateAnnouncement', featureArea: 'announcements', userId: user.id },
        );
        return { success: false, error: "Your changes are saved, but players weren't asked again. Save once more to ask them." };
      }
      await notifyAnnouncementPlayers(supabase, {
        announcementId,
        coachId: coach.id,
        playerIds: askAgainOf,
        title: validated.title,
        body: validated.body,
        urgency: validated.urgency,
      });
    }

    // Clubhouse addresses: the old Fairway ones only redirect now (GAP-R-14).
    revalidatePath('/golf/dashboard/team-hub');
    revalidatePath('/golf/dashboard/messages');
    updateTag(CACHE_TAGS.DASHBOARD);
    return { success: true };

  } catch (error) {
    if (error instanceof z.ZodError) {
      const issue = error.issues[0];
      return {
        success: false,
        error: issue?.message
          ? issue.message
          : 'Invalid input. Please check your entries.',
      };
    }
    return formatSafeErrorResponse(error);
  }
}

// See the note on createEnrichedAnnouncement above — same nesting, same
// reason (demoSafe stays on the outer withAdminObserved layer).
const golfActionUpdateAnnouncement = withGolfAction(
  'updateAnnouncement',
  {
    featureArea: 'golf-announcements',
    feature: 'announcements',
    rlsContext: { table: 'golf_announcements', verb: 'update' },
    toErrorResult: (message) => ({ success: false, error: message }),
  },
  updateAnnouncementImpl,
);

const observedUpdateAnnouncement = withAdminObserved(
  'updateAnnouncement',
  { demoSafe: true, sport: 'golf', feature: 'announcements', observeSoftFailures: false },
  golfActionUpdateAnnouncement,
);

export async function updateAnnouncement(
  announcementId: string,
  input: {
    title: string;
    body: string;
    urgency: 'low' | 'normal' | 'high' | 'urgent';
    requiresAcknowledgement: boolean;
    askAgain?: boolean;
  }
): Promise<ActionResult> {
  return observedUpdateAnnouncement(announcementId, input);
}

// ============================================================================
// HELPER: Group array by key
// ============================================================================

function groupBy<T>(arr: T[], key: keyof T): Record<string, T[]> {
  return arr.reduce((acc, item) => {
    const k = String(item[key]);
    if (!acc[k]) acc[k] = [];
    acc[k].push(item);
    return acc;
  }, {} as Record<string, T[]>);
}
