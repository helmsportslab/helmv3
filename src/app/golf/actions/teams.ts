'use server';

import { randomInt } from 'crypto';
import { createClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { fromUntyped } from '@/lib/supabase/untyped';
import { logServerError } from '@/lib/server-error-logger';
import { resolveCoachTeamIdWithCookie } from '@/lib/golf/resolve-team-server';
import { revalidatePath } from 'next/cache';
import { withAdminObserved } from '@/lib/admin/observed-action';
import { maybeCaptureRlsDenial } from '@/lib/admin/rls-denial';
import { describeError } from '@/lib/utils/describe-error';
import { coachUserIdsOf } from '@/lib/golf/coachless-teams';
import { tellOtherCoaches } from '@/lib/golf/coach-notices';
import { sendTeamApproval } from '@/lib/notifications/team-approval';
import { comingEventsWithoutPlayer } from '@/lib/golf/new-player-events';
import { getUserResilient } from '@/lib/auth/resilient-get-user';
import { readTeamTimezone } from '@/lib/golf/team-timezone';
import { inactiveRefusal } from '@/lib/golf/inactive-team-words';
import { ownInactiveTeam } from '@/lib/golf/own-inactive-team';
import { FINISH_ROUND_FIRST, isSavedRoundRefusal } from '@/lib/golf/leave-team-words';
import {
  signStaffInvite,
  verifyStaffInvite,
  STAFF_INVITE_TTL_MS,
  type StaffInviteRole,
} from '@/lib/golf/staff-invite';

// ============================================================================
// TYPES
// ============================================================================

export interface TeamActionResult<T = void> {
  success: boolean;
  data?: T;
  error?: string;
}

export interface TeamData {
  id: string;
  name: string;
  season: string | null;
  join_code: string;
  created_at: string | null;
}

export interface TeamValidationResult {
  canJoin: boolean;
  /**
   * The player is ALREADY on the team they are trying to join. Distinct from
   * every other `canJoin: false`, because the caller treats it as SUCCESS —
   * the desired end state already holds. Kept separate rather than folded into
   * `canJoin: true` so the join never re-runs the INSERT and the coach never
   * gets a duplicate "player joined" notification.
   */
  alreadyOnThisTeam?: boolean;
  reason?: string;
  currentTeam?: { id: string; name: string };
}

/**
 * A team already resolved via the SECURITY DEFINER `golf_team_by_join_code`.
 * Threaded into the join path because a player who is not yet a member cannot
 * read golf_teams directly — `golf_teams_select` gates on coach-or-member.
 */
export interface ResolvedTeamRef {
  id: string;
  name: string;
  organizationId?: string | null;
}

// ============================================================================
// HELPER FUNCTIONS
// ============================================================================

/**
 * Get team_id for a coach via organization lookup
 * Note: golf_coaches doesn't have team_id directly - we get it from golf_teams via organization_id
 */
async function getCoachTeamId(
  supabase: Awaited<ReturnType<typeof createClient>>,
  organizationId: string | null,
  coachId: string | null
): Promise<string | null> {
  // Cookie-aware: honours the program head's golf_active_team selection
  // (validated server-side) so coach WRITES target the toggled team.
  return resolveCoachTeamIdWithCookie(supabase, organizationId, coachId);
}

/**
 * Generate a readable 8-character team join code.
 *
 * Charset is 32 chars (A-Z minus I/O, digits 2-9), so 8 chars carries exactly
 * 40 bits of entropy — ~1.1e12 codes, not brute-forceable over a network.
 *
 * This docstring previously said "6-character" and claimed `L` was excluded;
 * the loop runs 8 times and `L` is in the charset. Only I, O, 0 and 1 are
 * dropped. That mattered: the code's strength is the ONLY thing standing
 * between a guessed code and a roster join, so a doc that understates its
 * length invites someone to "simplify" it back down. Must match the format
 * used in onboarding.ts.
 *
 * NOTE this is a PLAYER credential — it is handed to every athlete on the
 * roster. It must never be sufficient to grant staff access; staff come from
 * head-coach-minted signed invites (src/lib/golf/staff-invite.ts).
 */
function generateJoinCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let i = 0; i < 8; i++) {
    code += chars.charAt(randomInt(chars.length));
  }
  return code;
}

// ============================================================================
// TEAM VALIDATION
// ============================================================================

/**
 * Validates whether a golf player can join a team
 * Golf players can only be on ONE team at a time
 * Note: golf_players doesn't have team_id - we check golf_team_members
 */
async function validateGolfPlayerCanJoinTeamImpl(
  playerId: string,
  teamId: string,
  /**
   * The team as already resolved by the caller through the SECURITY DEFINER
   * `golf_team_by_join_code`. Required in practice for a prospective member —
   * see the existence check below for why a direct read cannot work.
   */
  resolvedTeam?: ResolvedTeamRef | null
): Promise<TeamValidationResult> {
  const supabase = await createClient();

  // Verify user is authenticated
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) {
    return {
      canJoin: false,
      reason: 'You must be logged in to join a team',
    };
  }

  // Get player and verify ownership
  const { data: player, error: playerError } = await supabase
    .from('golf_players')
    .select('id, user_id, onboarding_completed')
    .eq('id', playerId)
    .single();

  if (playerError || !player) {
    return {
      canJoin: false,
      reason: 'Player not found',
    };
  }

  // Verify the authenticated user owns this player profile
  if (player.user_id !== user.id) {
    return {
      canJoin: false,
      reason: 'You can only join teams with your own player profile',
    };
  }

  // Verify onboarding is completed
  if (!player.onboarding_completed) {
    return {
      canJoin: false,
      reason: 'Please complete your player profile before joining a team',
    };
  }

  // Confirm the team being joined exists.
  //
  // This CANNOT be a plain read of golf_teams. `golf_teams_select` is
  // `USING (is_golf_team_coach(id) OR is_golf_team_player(id))`, and a player
  // about to join is, by definition, neither yet — the read returns zero rows
  // for exactly the people this function exists to let through, and the join
  // died here with a misleading "Team not found".
  //
  // The caller has already resolved the team through the SECURITY DEFINER
  // `golf_team_by_join_code`, which is the only way to see a team you are not
  // on. It passes that resolution in. This does not widen anything: the actual
  // membership INSERT is performed by `golf_join_team_with_code`, which
  // re-resolves the team from the code server-side and ignores any id it is
  // handed. Validation is a pre-flight for error messaging; authorization
  // lives in the definer function.
  let targetTeam = resolvedTeam ?? null;

  if (!targetTeam) {
    const { data, error: teamError } = await supabase
      .from('golf_teams')
      .select('id, name')
      .eq('id', teamId)
      .single();

    // PGRST116 here is the expected outcome, not a fault: the RLS note above
    // says a prospective member reads zero rows. Any OTHER error is a failed
    // read, and telling someone with a valid join code "Team not found" sends
    // them to hunt for a typo in a code that is fine.
    if (teamError && teamError.code !== 'PGRST116') {
      await logServerError(
        `join validation team read failed: ${describeError(teamError)}`,
        { action: 'teams.validateGolfPlayerCanJoinTeam', featureArea: 'teams' },
        'warning'
      );
      return {
        canJoin: false,
        reason: "Couldn't look up that team just now. Please try again.",
      };
    }
    targetTeam = data;
  }

  if (!targetTeam || targetTeam.id !== teamId) {
    return {
      canJoin: false,
      reason: 'Team not found',
    };
  }

  // Check if already on any team via golf_team_members.
  //
  // NOT `.maybeSingle()`. There is no unique constraint on player_id alone, so
  // maybeSingle() raises PGRST116 the moment a player has two rows — and the
  // error was DISCARDED here (only `data` was destructured), leaving
  // `existingMembership` null and this guard silently passing. The one-team
  // rule is then enforced nowhere in this function, and the failure surfaces
  // later as a raw constraint error. Take the rows and reason about them.
  const { data: memberships, error: membershipError } = await supabase
    .from('golf_team_members')
    .select('team_id')
    .eq('player_id', playerId);

  if (membershipError) {
    // Never guess on a failed read here: guessing "no memberships" lets a
    // player join a second team, and guessing the opposite locks out a
    // legitimate first join.
    return {
      canJoin: false,
      reason: 'Could not verify your current team. Please try again.',
    };
  }

  const existingMembership = memberships?.find((m) => m.team_id === teamId) ?? memberships?.[0] ?? null;

  if (existingMembership) {
    // Already on the team being joined — the CALLER treats this as success and
    // sends the player to their dashboard. See the note in joinGolfTeamImpl.
    if (existingMembership.team_id === teamId) {
      return {
        canJoin: false,
        alreadyOnThisTeam: true,
        reason: 'You are already a member of this team',
      };
    }

    // Already on a different team. The name is decoration on a decision that
    // has already been made, so a failed read degrades to "another team" — but
    // it degrades LOUDLY. A player told "you are already on another team" with
    // no name has nothing to act on, and that reads as a bug to them.
    const { data: currentTeam, error: currentTeamError } = await supabase
      .from('golf_teams')
      .select('id, name')
      .eq('id', existingMembership.team_id)
      .single();

    if (currentTeamError) {
      await logServerError(
        `current-team name read failed, falling back to "another team": ${describeError(currentTeamError)}`,
        { action: 'teams.validateGolfPlayerCanJoinTeam', featureArea: 'teams' },
        'warning'
      );
    }

    return {
      canJoin: false,
      reason: `You are already on ${currentTeam?.name || 'another team'}. Golf players can only be on one team at a time.`,
      currentTeam: currentTeam || undefined,
    };
  }

  const inactive = await inactiveJoinRefusal(supabase, playerId, teamId);
  if (inactive) return { canJoin: false, reason: inactive };

  // Validation passed
  return {
    canJoin: true,
  };
}

/**
 * Why an inactive player can't join, or null. Their session can't see an inactive place, so without this the join ran,
 * the database refused it as "already on another team", and every page said they had no team (login-04). Only for the
 * caller's own player: these actions take the id from the browser. A read that failed says nothing here, because the
 * database still holds the one-team rule.
 */
async function inactiveJoinRefusal(supabase: Awaited<ReturnType<typeof createClient>>, playerId: string, teamId: string): Promise<string | null> {
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return null;
  const { data: own, error: ownError } = await supabase
    .from('golf_players')
    .select('id')
    .eq('id', playerId)
    .eq('user_id', user.id)
    .maybeSingle();
  if (ownError || !own) return null;
  const { data, error } = await ownInactiveTeam(playerId);
  if (error) {
    await logServerError(
      `inactive-team read failed before a join: ${describeError(error)}`,
      { action: 'teams.inactiveJoinRefusal', featureArea: 'teams' },
      'warning'
    );
  }
  return data ? inactiveRefusal(data.name, data.teamId === teamId) : null;
}

const observedValidateGolfPlayerCanJoinTeam = withAdminObserved(
  'validateGolfPlayerCanJoinTeam',
  { sport: 'golf', feature: 'join_team_flow' },
  validateGolfPlayerCanJoinTeamImpl,
);

export async function validateGolfPlayerCanJoinTeam(
  playerId: string,
  teamId: string,
  resolvedTeam?: ResolvedTeamRef | null
): Promise<TeamValidationResult> {
  return observedValidateGolfPlayerCanJoinTeam(playerId, teamId, resolvedTeam);
}

/**
 * The shape both join paths return.
 *
 * Stated explicitly rather than inferred. With inference, `alreadyMember`
 * exists on only one arm of a three-arm union, so every caller and test that
 * reads it after checking `success` is a type error — `expect(...)` narrows
 * nothing for the compiler. That broke `main`'s typecheck, and since
 * `next.config.mjs` sets `typescript: { ignoreBuildErrors: false }` and
 * tsconfig's `include` covers tests, it fails the PRODUCTION BUILD, not just
 * CI. All existing return shapes already satisfy this; no runtime change.
 */
export interface GolfJoinTeamResult {
  success: boolean;
  /** Already on this team — an idempotent no-op, not a failure. */
  alreadyMember?: boolean;
  error?: string;
}

/**
 * Add a golf player to a team via golf_team_members
 * Also notifies coaches when a player joins
 */
async function joinGolfTeamImpl(
  playerId: string,
  teamId: string,
  joinCode?: string,
  resolvedTeam?: ResolvedTeamRef | null
): Promise<GolfJoinTeamResult> {
  const supabase = await createClient();

  // Validate first
  const validation = await validateGolfPlayerCanJoinTeam(playerId, teamId, resolvedTeam);

  // ALREADY ON THIS TEAM IS SUCCESS, NOT FAILURE. Joining has to be idempotent.
  //
  // Measured on production 2026-08-06: three BRAND-NEW players hit
  // "You are already a member of this team" within minutes of signing up —
  // shcurry0621@ signed up 18:24:10 and saw it at 18:25:21, 67 seconds later.
  // The membership already exists by the time this runs (signup through a join
  // link creates it), so the join link's own confirmation step then reported
  // the correct end state as an error. The last thing a new paying customer saw
  // on their way in was a red failure, on a team they were already on.
  //
  // Anything that lands the player on the team they asked for is a success —
  // whether this call created the row or found it already there. Only a
  // DIFFERENT team is a real conflict, and that keeps its own message.
  if (validation.alreadyOnThisTeam) {
    return { success: true, alreadyMember: true };
  }

  if (!validation.canJoin) {
    return {
      success: false,
      error: validation.reason || 'Cannot join this team',
    };
  }

  // Get player details for notification.
  //
  // Every read between here and the notification insert is a gate on "a player
  // joined your team" reaching a coach — `if (player && team?.organization_id)`
  // below, then `if (coaches && coaches.length > 0)`. A failure in any of them
  // produced a null, skipped the notify block, and returned success. That is
  // how this notification went dark for six months before anyone noticed: the
  // join worked, so nothing looked wrong.
  //
  // The join must still succeed if these fail — a coach's notification is not
  // worth failing a player's join over. But the failure gets recorded now, so
  // the next silent stretch is visible in Bridge instead of being inferred
  // from a months-old last-sent date.
  const { data: player, error: playerError } = await supabase
    .from('golf_players')
    .select('id, first_name, last_name, user_id')
    .eq('id', playerId)
    .single();

  if (playerError) {
    await logServerError(
      `player read failed after join; coach notification will be skipped: ${describeError(playerError)}`,
      { action: 'teams.joinGolfTeam', featureArea: 'teams' },
      'warning'
    );
  }

  // Get team details including organization, for the coach notification below.
  //
  // Same RLS constraint as the validator, and it bites here too: this runs
  // BEFORE the membership INSERT, so a joining player still cannot read the
  // team and `team` came back null — which silently skipped the "a player
  // joined your team" notification on every invite. Prefer the team the caller
  // already resolved through the definer function.
  let team: { id: string; name: string; organization_id: string | null } | null =
    resolvedTeam
      ? {
          id: resolvedTeam.id,
          name: resolvedTeam.name,
          organization_id: resolvedTeam.organizationId ?? null,
        }
      : null;

  if (!team) {
    const { data, error: teamError } = await supabase
      .from('golf_teams')
      .select('id, name, organization_id')
      .eq('id', teamId)
      .single();

    // As above: zero rows is the documented RLS outcome for a player who is not
    // on the team yet, and the caller normally passes `resolvedTeam` so this
    // does not run at all. A different error means the read failed.
    if (teamError && teamError.code !== 'PGRST116') {
      await logServerError(
        `team read failed after join; coach notification will be skipped: ${describeError(teamError)}`,
        { action: 'teams.joinGolfTeam', featureArea: 'teams' },
        'warning'
      );
    }
    team = data;
  }

  // Create team membership record.
  //
  // #1257 — a player self-join now has to PROVE the join code. The old
  // `"Players can join teams"` INSERT policy only asserted that the target team
  // HAD a code; a WITH CHECK clause cannot see what the user typed, so any
  // authenticated player could insert themselves into any team. That policy is
  // gone, and the self-join goes through a SECURITY DEFINER RPC that resolves
  // the team from the code server-side.
  //
  // The coach-side path (approving a join request, teams.ts:942) is unchanged —
  // it is covered by `golf_team_members_insert_coach USING is_golf_team_coach()`.
  const { error } = joinCode
    ? await supabase.rpc('golf_join_team_with_code', { p_code: joinCode })
    : await supabase
        .from('golf_team_members')
        .insert({
          player_id: playerId,
          team_id: teamId,
          status: 'active',
        });

  if (error) {
    maybeCaptureRlsDenial(error, {
      table: 'golf_team_members',
      verb: 'insert',
      action: 'joinGolfTeam',
      feature: 'join_team_flow',
      sport: 'golf',
    });
    // The database's own refusals say what to do (one team per player, a coach login is not a player): the onboarding
    // and join screens read "already on" and the coach wording from here (join-reason.ts). Anything else is a retry.
    const msg = `${error.message ?? ''}`;
    if (/already on another team|one_current_team/i.test(msg)) {
      return { success: false, error: 'You’re already on another team' };
    }
    if (/coach accounts cannot join/i.test(msg)) {
      return { success: false, error: 'This account is set up as a coach, so it can’t join a team as a player' };
    }
    if (/invalid join code/i.test(msg)) {
      return { success: false, error: 'Invalid join code' };
    }
    return {
      success: false,
      error: 'Failed to join team. Please try again.',
    };
  }

  // Notify coaches about the new team member
  if (player && team) {
    try {
      // This team's own staff, read by the server: the player may not be allowed to see any coach yet, and the
      // school's other team has coaches of its own.
      const admin = createAdminClient();
      const { data: coaches, error: coachesError } = await coachUserIdsOf(admin, teamId);

      if (coachesError) {
        await logServerError(
          `coach lookup failed after join; nobody was notified: ${describeError(coachesError)}`,
          { action: 'teams.joinGolfTeam', featureArea: 'teams' },
          'warning'
        );
      }

      if (coaches && coaches.length > 0) {
        const playerName = `${player.first_name} ${player.last_name}`.trim();

        // The one notice also asks about the coming events this player isn't on (calendar-11). It only counts: the
        // coach's tap adds them. A count that can't be read leaves the plain notice.
        const events = await comingEventsWithoutPlayer(admin, { teamId, playerId });
        if (events.error) {
          await logServerError(
            `coming events unread after join; the coaches were told without them: ${describeError(events.error)}`,
            { action: 'teams.joinGolfTeam', featureArea: 'teams' },
            'warning'
          );
        }
        const missing = events.data?.length ?? 0;
        const joined = `${playerName} has joined ${team.name}`;

        // Create notifications for each coach
        const notifications = coaches.map((userId) => ({
          user_id: userId,
          type: 'team_join' as const,
          title: 'New Player Joined',
          body: missing > 0 ? `${joined}. Add them to ${missing} coming ${missing === 1 ? 'event' : 'events'}?` : joined,
          action_url: missing > 0 ? `/golf/dashboard/roster?newPlayer=${playerId}` : '/golf/dashboard/roster',
          data: {
            player_id: playerId,
            player_name: playerName,
            team_id: teamId,
            team_name: team.name,
          },
          read: false,
        }));

        // Written with the service-role client, not the caller's.
        //
        // `notifications_insert_own` is WITH CHECK (user_id = auth.uid()), so a
        // player literally cannot address a row to their coach — every "New
        // Player Joined" insert had been silently rejected since that policy
        // landed, and the join swallowed it as a best-effort failure. The last
        // notification this path produced was 2026-02-10.
        //
        // Elevating is safe here: the join itself was already authorized by
        // golf_join_team_with_code above, the recipients are exactly the
        // coaches on the joined team's staff, and the payload is
        // server-derived. Same pattern as the CoachHelm dispatcher's in-app
        // receipt (lib/coachhelm/v3/notifications/dispatch.ts).
        const { error: notifyError } = await fromUntyped(admin, 'notifications').insert(notifications);
        if (notifyError) {
          await logServerError(
            `join notification insert failed: ${describeError(notifyError)}`,
            { action: 'teams.joinGolfTeam', featureArea: 'teams' },
            'warning'
          );
        }
      }
    } catch (error) {
      // Don't fail the join if notification fails
      await logServerError(
        `Unexpected error: ${describeError(error)}`,
        { action: 'teams.joinGolfTeam', featureArea: 'teams' },
        'warning'
      );
    }
  }

  // Revalidate relevant paths
  revalidatePath('/golf/dashboard');
  revalidatePath('/golf/dashboard/roster');
  // Clubhouse addresses: the old Fairway ones only redirect now (GAP-R-14).
  revalidatePath('/golf/dashboard/settings');

  return {
    success: true,
  };
}

const observedJoinGolfTeam = withAdminObserved(
  'joinGolfTeam',
  { sport: 'golf', feature: 'join_team_flow' },
  joinGolfTeamImpl,
);

export async function joinGolfTeam(
  playerId: string,
  teamId: string,
  joinCode?: string,
  resolvedTeam?: ResolvedTeamRef | null
) {
  return observedJoinGolfTeam(playerId, teamId, joinCode, resolvedTeam);
}

/**
 * Process a golf team join code
 * Note: golf_teams uses join_code, not invite_code
 */
async function processGolfTeamInvitationImpl(joinCode: string, playerId: string): Promise<GolfJoinTeamResult> {
  const supabase = await createClient();

  // Normalize the code the way people write it: any case, and no spaces or dashes ("k7pq-x4mn" is K7PQX4MN).
  const normalizedCode = joinCode.toUpperCase().replace(/[^A-Z0-9]/g, '');

  // Find the team by join code.
  //
  // #1257 — resolving this with `.eq('join_code', …)` only worked because a
  // policy read `USING (join_code IS NOT NULL)`, which made every team and
  // every code readable by any signed-in user. The lookup is now a SECURITY
  // DEFINER function that returns just the matching team and never its code.
  const { data: teamRows, error: teamError } = await supabase
    .rpc('golf_team_by_join_code', { p_code: normalizedCode });

  const team = Array.isArray(teamRows) ? teamRows[0] : teamRows;

  if (teamError || !team) {
    return {
      success: false,
      error: 'Invalid join code',
    };
  }

  // Pass the code through: the membership INSERT is performed by
  // golf_join_team_with_code, which re-resolves the team from the code
  // server-side rather than trusting a team id from the client.
  //
  // `team` is also handed down so the pre-flight validator does not have to
  // re-read golf_teams under RLS — a read a prospective member can never
  // satisfy, which silently killed every join.
  return await joinGolfTeam(playerId, team.id, normalizedCode, {
    id: team.id,
    name: team.name,
    organizationId: team.organization_id ?? null,
  });
}

const observedProcessGolfTeamInvitation = withAdminObserved(
  'processGolfTeamInvitation',
  { sport: 'golf', feature: 'join_team_flow' },
  processGolfTeamInvitationImpl,
);

export async function processGolfTeamInvitation(joinCode: string, playerId: string) {
  return observedProcessGolfTeamInvitation(joinCode, playerId);
}

// ============================================================================
// TEAM CRUD OPERATIONS
// ============================================================================

/** What someone who isn't the head coach is told when the database refuses their change to the team. */
const HEAD_COACH_ONLY = 'Only the head coach can change this.';

/**
 * Remove the team a create step has just made, when its next step failed.
 *
 * As the service role: until the staff row exists the read rule hides the new team from its own coach, so a delete as the
 * coach matched no row and gave no error. The half-made team stayed, and the next try was told the program already has
 * that team. Only ever pass the id the same call has just created.
 */
async function undoNewTeam(teamId: string, action: string) {
  const { error } = await createAdminClient().from('golf_teams').delete().eq('id', teamId);
  if (error) await logServerError(`[${action}] could not remove the half-made team ${teamId}: ${describeError(error)}`, { action: `teams.${action}` });
}

/**
 * Create a new team and link it to the current coach's organization
 */
async function createTeamImpl(
  name: string,
  season: string,
  gender: 'mens' | 'womens' = 'mens'
): Promise<TeamActionResult<TeamData>> {
  const supabase = await createClient();

  // Verify user is authenticated
  const { data: { user }, error: userError } = await supabase.auth.getUser();
  if (userError || !user) {
    return { success: false, error: 'Not authenticated' };
  }

  // Get coach record — maybeSingle() to avoid PGRST116 if user is not a coach
  const { data: coach, error: coachError } = await supabase
    .from('golf_coaches')
    .select('id, organization_id')
    .eq('user_id', user.id)
    .maybeSingle();

  if (coachError || !coach) {
    return { success: false, error: 'Coach profile not found' };
  }

  // Check if coach already has a team via organization
  const existingTeamId = await getCoachTeamId(supabase, coach.organization_id, coach.id);
  if (existingTeamId) {
    return { success: false, error: 'You already have a team. Please update it instead.' };
  }

  const joinCode = generateJoinCode();

  // Create team linked to coach's organization. gender is written explicitly so
  // the legacy create path no longer silently defaults every team to 'mens'.
  // Same RLS shape as addSecondTeam below: RETURNING is filtered by
  // `golf_teams_select`, which needs a golf_team_coach_staff row that does not
  // exist for a team being created right now. Insert under the caller's RLS,
  // read back with admin, scoped to the unique join code.
  const { error: teamError } = await supabase
    .from('golf_teams')
    .insert({
      name: name.trim(),
      gender,
      season: season,
      join_code: joinCode,
      organization_id: coach.organization_id,
      created_by: coach.id,
    });

  const newTeam = teamError
    ? null
    : (
        await createAdminClient()
          .from('golf_teams')
          .select('id, name, season, join_code, created_at')
          .eq('join_code', joinCode)
          .maybeSingle()
      ).data ?? null;

  if (teamError) {
    // 23505 = golf_teams_org_gender_uidx: the program already has a team of this
    // gender (one men's + one women's per program).
    if (teamError.code === '23505') {
      const label = gender === 'mens' ? "Men's" : "Women's";
      return { success: false, error: `Your program already has a ${label} team.` };
    }
    return { success: false, error: 'Failed to create team. Please try again.' };
  }

  if (!newTeam) {
    // The row went in but could not be read back even with admin — treat as a
    // failure rather than pressing on with no team id to attach staff to.
    return { success: false, error: 'Failed to create team. Please try again.' };
  }

  // Add coach to team staff (required for RLS policies to grant access)
  const { error: staffError } = await supabase
    .from('golf_team_coach_staff')
    .insert({
      team_id: newTeam.id,
      coach_id: coach.id,
      role: 'head_coach',
      is_primary: true,
    });

  if (staffError) {
    // Clean up the team we just created since the coach can't manage it without staff record
    await undoNewTeam(newTeam.id, 'createTeam');
    return { success: false, error: 'Failed to create team. Please try again.' };
  }

  // Revalidate relevant paths
  revalidatePath('/golf/dashboard');
  // Clubhouse addresses: the old Fairway ones only redirect now (GAP-R-14).
  revalidatePath('/golf/dashboard/settings');
  revalidatePath('/golf/dashboard/roster');

  return {
    success: true,
    data: newTeam
  };
}

const observedCreateTeam = withAdminObserved(
  'createTeam',
  { demoSafe: true, sport: 'golf', feature: 'team_info' },
  createTeamImpl,
);

export async function createTeam(
  name: string,
  season: string,
  gender: 'mens' | 'womens' = 'mens'
): Promise<TeamActionResult<TeamData>> {
  return observedCreateTeam(name, season, gender);
}

/**
 * Update team details
 * Only the team owner (coach linked to team via organization) can update
 */
async function updateTeamImpl(
  teamId: string,
  updates: { name?: string; season?: string }
): Promise<TeamActionResult<TeamData>> {
  const supabase = await createClient();

  // Verify user is authenticated
  const { data: { user }, error: userError } = await supabase.auth.getUser();
  if (userError || !user) {
    return { success: false, error: 'Not authenticated' };
  }

  // Get coach and verify ownership — maybeSingle() to avoid PGRST116
  const { data: coach, error: coachError } = await supabase
    .from('golf_coaches')
    .select('id, organization_id')
    .eq('user_id', user.id)
    .maybeSingle();

  if (coachError || !coach) {
    return { success: false, error: 'Coach profile not found' };
  }

  const coachTeamId = await getCoachTeamId(supabase, coach.organization_id, coach.id);
  if (coachTeamId !== teamId) {
    return { success: false, error: 'You can only update your own team' };
  }

  // Verify team exists
  const { data: existingTeam, error: fetchError } = await supabase
    .from('golf_teams')
    .select('id')
    .eq('id', teamId)
    .single();

  if (fetchError || !existingTeam) {
    return { success: false, error: 'Team not found' };
  }

  // Build update object
  const updateData: Record<string, unknown> = {
    updated_at: new Date().toISOString()
  };
  if (updates.name !== undefined) {
    // Defense-in-depth (P359): reject empty/whitespace-only names so a cleared
    // field can never persist a blank team name (which renders verbatim app-wide).
    const trimmedName = updates.name.trim();
    if (!trimmedName) {
      return { success: false, error: 'Team name is required' };
    }
    updateData.name = trimmedName;
  }
  if (updates.season !== undefined) updateData.season = updates.season;

  // Update team
  // An update the rules filter to no row is not an error, so no row back is the refusal.
  const { data: updatedTeam, error: updateError } = await fromUntyped(supabase, 'golf_teams')
    .update(updateData)
    .eq('id', teamId)
    .select('id, name, season, join_code, created_at')
    .maybeSingle();

  if (updateError) {
    return { success: false, error: 'Failed to update team. Please try again.' };
  }
  if (!updatedTeam) return { success: false, error: HEAD_COACH_ONLY };

  // Revalidate relevant paths
  revalidatePath('/golf/dashboard');
  // Clubhouse addresses: the old Fairway ones only redirect now (GAP-R-14).
  revalidatePath('/golf/dashboard/settings');
  revalidatePath('/golf/dashboard/roster');

  return {
    success: true,
    data: updatedTeam
  };
}

const observedUpdateTeam = withAdminObserved(
  'updateTeam',
  { demoSafe: true, sport: 'golf', feature: 'team_info' },
  updateTeamImpl,
);

export async function updateTeam(
  teamId: string,
  updates: { name?: string; season?: string }
): Promise<TeamActionResult<TeamData>> {
  return observedUpdateTeam(teamId, updates);
}

/**
 * Regenerate team join code
 * Invalidates the old code immediately
 */
async function regenerateJoinCodeImpl(
  teamId: string
): Promise<TeamActionResult<{ joinCode: string }>> {
  const supabase = await createClient();

  // Verify user is authenticated
  const { data: { user }, error: userError } = await supabase.auth.getUser();
  if (userError || !user) {
    return { success: false, error: 'Not authenticated' };
  }

  // Get coach and verify ownership — maybeSingle() to avoid PGRST116
  const { data: coach, error: coachError } = await supabase
    .from('golf_coaches')
    .select('id, organization_id')
    .eq('user_id', user.id)
    .maybeSingle();

  if (coachError || !coach) {
    return { success: false, error: 'Coach profile not found' };
  }

  const coachTeamId = await getCoachTeamId(supabase, coach.organization_id, coach.id);
  if (coachTeamId !== teamId) {
    return { success: false, error: 'You can only regenerate join codes for your own team' };
  }

  const newJoinCode = generateJoinCode();

  // Update join code. An UPDATE that RLS filters to zero rows is not an error,
  // so the saved row is read back: without it the coach was shown a code that
  // was never stored, and players typing it were refused. RETURNING is
  // readable here: golf_teams_update_coach and golf_teams_select both rest on
  // is_golf_team_coach(id).
  const { data: updatedRows, error: updateError } = await supabase
    .from('golf_teams')
    .update({
      join_code: newJoinCode,
      updated_at: new Date().toISOString()
    })
    .eq('id', teamId)
    .select('id');

  if (updateError) {
    return { success: false, error: 'Failed to regenerate join code. Please try again.' };
  }

  if (updatedRows?.length !== 1) {
    await logServerError(
      `[regenerateJoinCode] update saved ${updatedRows?.length ?? 0} rows for team ${teamId}; new code not stored`,
      { action: 'teams.regenerateJoinCode', featureArea: 'teams' },
    );
    return { success: false, error: 'Failed to regenerate join code. Please try again.' };
  }

  // Revalidate relevant paths
  // Clubhouse addresses: the old Fairway ones only redirect now (GAP-R-14).
  revalidatePath('/golf/dashboard/settings');

  return {
    success: true,
    data: { joinCode: newJoinCode }
  };
}

const observedRegenerateJoinCode = withAdminObserved(
  'regenerateJoinCode',
  { demoSafe: true, sport: 'golf', feature: 'team_info' },
  regenerateJoinCodeImpl,
);

export async function regenerateJoinCode(
  teamId: string
): Promise<TeamActionResult<{ joinCode: string }>> {
  return observedRegenerateJoinCode(teamId);
}

// ============================================================================
// TEAM JOIN REQUEST OPERATIONS (Request-based flow)
// ============================================================================

export interface JoinRequestData {
  id: string;
  team_id: string;
  player_id: string;
  status: 'pending' | 'approved' | 'rejected';
  message: string | null;
  created_at: string;
  player?: {
    id: string;
    first_name: string;
    last_name: string;
    graduation_year: number | null;
    handicap: number | null;
    hometown: string | null;
    state: string | null;
  };
}

/**
 * Create a join request for a team
 * Player requests to join → Coach reviews → Accept/Reject
 */
async function createTeamJoinRequestImpl(
  joinCode: string,
  playerId: string,
  message?: string
): Promise<TeamActionResult<JoinRequestData>> {
  const supabase = await createClient();

  // Verify user is authenticated
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) {
    return { success: false, error: 'You must be logged in to request to join a team' };
  }

  // Get player and verify ownership
  const { data: player, error: playerError } = await supabase
    .from('golf_players')
    .select('id, user_id, first_name, last_name, onboarding_completed')
    .eq('id', playerId)
    .single();

  if (playerError || !player) {
    return { success: false, error: 'Player not found' };
  }

  if (player.user_id !== user.id) {
    return { success: false, error: 'You can only request to join teams with your own player profile' };
  }

  if (!player.onboarding_completed) {
    return { success: false, error: 'Please complete your player profile before requesting to join a team' };
  }

  // Find team by join code (case-insensitive), through the SECURITY DEFINER
  // RPC — NOT a direct read.
  //
  // A direct `.eq('join_code', …)` on golf_teams is unsatisfiable by
  // construction for the only population this feature serves. The sole
  // non-admin SELECT policy is
  // `golf_teams_select USING (is_golf_team_coach(id) OR is_golf_team_player(id))`,
  // and a prospective joiner is neither — RLS filters on which rows you already
  // belong to, not on the literal you searched for. So the read returned zero
  // rows, `.single()` raised PGRST116, and the player was told their correct
  // code was invalid. There was no code they could type that worked, and the
  // coach saw no request. Live since 2026-08-03, when migration
  // 20260803120200 dropped the permissive `golf_teams_select_by_join_code`
  // policy and moved resolution into this RPC; every sibling call site was
  // migrated (join/[code]/page.tsx, processGolfTeamInvitation) and this one
  // was missed. Verified by impersonation: as a prospective joiner the direct
  // read returns 0 rows and the RPC returns 1; as an existing member the same
  // direct read returns 1.
  const normalizedCode = joinCode.toUpperCase();
  const { data: teamRows, error: teamError } = await supabase
    .rpc('golf_team_by_join_code', { p_code: normalizedCode });

  if (teamError) {
    // A failed lookup is NOT a bad code. Telling the player to check their
    // typing when the query itself broke sends them into a loop that cannot
    // terminate, and leaves nothing in the incident queue.
    await logServerError(
      `[createTeamJoinRequest] golf_team_by_join_code failed: ${describeError(teamError)}`,
      { action: 'teams.createTeamJoinRequest' },
    );
    return { success: false, error: 'Could not verify that code right now. Please try again.' };
  }

  const team = Array.isArray(teamRows) ? teamRows[0] : teamRows;

  if (!team) {
    return { success: false, error: 'Invalid team code. Please check and try again.' };
  }

  // Check if already on any team.
  //
  // NOT `.maybeSingle()`: there is no unique constraint on player_id alone, so
  // it raises PGRST116 as soon as a player has two rows — and discarding the
  // error would silently disable this guard. Same defect that was fixed in
  // validateGolfPlayerCanJoinTeam.
  const { data: memberships, error: membershipError } = await supabase
    .from('golf_team_members')
    .select('team_id')
    .eq('player_id', playerId);

  if (membershipError) {
    return { success: false, error: 'Could not verify your current team. Please try again.' };
  }

  const existingMembership = memberships?.find((m) => m.team_id === team.id) ?? memberships?.[0] ?? null;

  if (existingMembership) {
    if (existingMembership.team_id === team.id) {
      return { success: false, error: 'You are already a member of this team' };
    }
    return { success: false, error: 'You are already on a team. Leave your current team before requesting to join another.' };
  }

  const inactive = await inactiveJoinRefusal(supabase, playerId, team.id);
  if (inactive) return { success: false, error: inactive };

  // Check for existing pending request to this team.
  //
  // The database keeps one row per team, player and status, so it refuses a
  // second pending row itself (23505, answered below). This read is what lets a
  // player hear that they already asked, and a failed read says so rather than
  // reading as "no request yet".
  const { data: existingRequest, error: existingRequestError } = await fromUntyped(
    supabase,
    'golf_team_join_requests'
  )
    .select('id, status')
    .eq('player_id', playerId)
    .eq('team_id', team.id)
    .eq('status', 'pending')
    .maybeSingle();

  if (existingRequestError) {
    await logServerError(
      `pending join-request check failed: ${describeError(existingRequestError)}`,
      { action: 'teams.createTeamJoinRequest', featureArea: 'teams' },
      'warning'
    );
    return {
      success: false,
      error: "Couldn't check your existing requests just now. Please try again.",
    };
  }

  if (existingRequest) {
    return { success: false, error: 'You already have a pending request to join this team' };
  }

  // Create the join request
  const { data: request, error: requestError } = await fromUntyped(supabase, 'golf_team_join_requests')
    .insert({
      team_id: team.id,
      player_id: playerId,
      status: 'pending',
      message: message?.trim() || null,
    })
    .select('id, team_id, player_id, status, message, created_at')
    .single();

  // Two taps at once: both read "no request yet", and the database keeps only the first.
  if (requestError?.code === '23505') {
    return { success: false, error: 'You already have a pending request to join this team' };
  }

  if (requestError) {
    maybeCaptureRlsDenial(requestError, {
      table: 'golf_team_join_requests',
      verb: 'insert',
      action: 'createTeamJoinRequest',
      feature: 'join_team_flow',
      sport: 'golf',
    });
    return { success: false, error: 'Failed to submit request. Please try again.' };
  }

  // Notify coaches about the join request
  try {
    // This team's own staff, read by the server, as joinGolfTeam does: someone with no team can't see any coach.
    const admin = createAdminClient();
    const { data: coaches, error: coachesError } = await coachUserIdsOf(admin, team.id);

    // The request itself stands; a failed read means we can't know who to tell.
    if (coachesError) {
      await logServerError(
        `coach lookup failed after a join request; nobody was notified: ${describeError(coachesError)}`,
        { action: 'teams.createTeamJoinRequest', featureArea: 'teams' },
        'warning'
      );
    }

    if (coaches && coaches.length > 0) {
      const playerName = `${player.first_name} ${player.last_name}`.trim();

      const notifications = coaches.map((userId) => ({
        user_id: userId,
        type: 'team_join_request' as const,
        title: 'New Join Request',
        body: `${playerName} has requested to join ${team.name}`,
        action_url: '/golf/dashboard/roster?tab=requests',
        data: {
          request_id: request.id,
          player_id: playerId,
          player_name: playerName,
          team_id: team.id,
          team_name: team.name,
        },
        read: false,
      }));

      // ADMIN client, and the error is READ.
      //
      // `notifications_insert_own` is WITH CHECK (user_id = auth.uid()), so
      // writing a row addressed to the COACH with the PLAYER's own client is
      // refused every single time — and this call discarded the result, so
      // the refusal was invisible. The player filed a request and was told it
      // was sent; the coach was never told anything. Notifying another user is
      // by definition a cross-user write and belongs on the service client.
      const { error: notifyError } = await fromUntyped(admin, 'notifications')
        .insert(notifications);

      if (notifyError) {
        // A request nobody is told about is functionally a request that was
        // never made — worth an incident, not silence.
        await logServerError(
          `[createTeamJoinRequest] coach notification insert failed: ${describeError(notifyError)}`,
          { action: 'teams.createTeamJoinRequest', featureArea: 'teams' },
        );
      }
    }
  } catch (error) {
    // Don't fail the request if notification fails
    await logServerError(
      `Unexpected error: ${describeError(error)}`,
      { action: 'teams.createTeamJoinRequest', featureArea: 'teams' },
      'warning'
    );
  }

  revalidatePath('/golf/dashboard');
  revalidatePath('/golf/dashboard/roster');
  revalidatePath('/golf/dashboard/settings');

  return {
    success: true,
    data: request,
  };
}

const observedCreateTeamJoinRequest = withAdminObserved(
  'createTeamJoinRequest',
  { sport: 'golf', feature: 'join_team_flow' },
  createTeamJoinRequestImpl,
);

export async function createTeamJoinRequest(
  joinCode: string,
  playerId: string,
  message?: string
): Promise<TeamActionResult<JoinRequestData>> {
  return observedCreateTeamJoinRequest(joinCode, playerId, message);
}

/** Whether a player's place on a team is gone, however it stands. Read past the player's own rules, which hide an inactive place; a read that failed is a no. */
async function hasLeft(playerId: string, teamId: string): Promise<boolean> {
  const { data, error } = await createAdminClient().from('golf_team_members').select('id').eq('player_id', playerId).eq('team_id', teamId).limit(1);
  if (error) await logServerError(`place unread after nothing was removed: ${describeError(error)}`, { action: 'teams.leaveGolfTeam', featureArea: 'teams' }, 'warning');
  return !error && data?.length === 0;
}

/**
 * A player leaves their team. The place comes off with the player's own access ("Players can leave teams"), and each
 * coach on that team's staff gets one line in the bell. A round still open keeps the player on the team: the answer
 * carries its id (none when only the database saw it), so the screen can open it.
 */
async function leaveGolfTeamImpl(teamId: string): Promise<TeamActionResult<{ roundId: string | null }>> {
  const supabase = await createClient();
  const { user } = await getUserResilient(supabase);
  if (!user) return { success: false, error: 'Not authenticated' };

  const { data: player, error: playerError } = await supabase
    .from('golf_players')
    .select('id, first_name, last_name')
    .eq('user_id', user.id)
    .maybeSingle();
  if (playerError) return { success: false, error: 'Couldn’t check your team. Try again.' };
  if (!player) return { success: false, error: 'You are not on that team.' };

  const { data: open, error: openError } = await supabase
    .from('golf_rounds')
    .select('id')
    .eq('player_id', player.id)
    .eq('team_id', teamId)
    .eq('status', 'in_progress')
    .order('updated_at', { ascending: false })
    .limit(1);
  // A failed look is not a refusal: the database checks the same thing below.
  if (openError) {
    await logServerError(`open round unread before leaving: ${describeError(openError)}`, { action: 'teams.leaveGolfTeam', featureArea: 'teams' }, 'warning');
  }
  if (open?.[0]) return { success: false, error: FINISH_ROUND_FIRST, data: { roundId: open[0].id } };

  // The team's name, while the player can still read it.
  const { data: team, error: teamError } = await supabase.from('golf_teams').select('name').eq('id', teamId).maybeSingle();
  // Unread, the coaches' line says "your team": no reason to keep the player on it.
  if (teamError) await logServerError(`team name unread before leaving: ${describeError(teamError)}`, { action: 'teams.leaveGolfTeam', featureArea: 'teams' }, 'warning');

  const { error, count } = await supabase.from('golf_team_members').delete({ count: 'exact' }).eq('player_id', player.id).eq('team_id', teamId);
  if (error) {
    if (isSavedRoundRefusal(error)) return { success: false, error: FINISH_ROUND_FIRST, data: { roundId: null } };
    maybeCaptureRlsDenial(error, { table: 'golf_team_members', verb: 'delete', action: 'leaveGolfTeam', feature: 'join_team_flow', sport: 'golf' });
    return { success: false, error: 'You’re still on the team. Try again.' };
  }
  // Nothing to take off: they left earlier (a second tap, or a first one whose answer never arrived), and the coaches were
  // told then. A place that is still there is one the database kept, so that is a failure.
  if (count === 0) return (await hasLeft(player.id, teamId)) ? { success: true } : { success: false, error: 'You’re still on the team. Try again.' };

  // The player has left whatever happens here: a notice that can't be sent is written down, never a failed leave.
  try {
    const admin = createAdminClient();
    const coaches = await coachUserIdsOf(admin, teamId);
    if (coaches.error) {
      await logServerError(`coach lookup failed after a player left; nobody was notified: ${describeError(coaches.error)}`, { action: 'teams.leaveGolfTeam', featureArea: 'teams' }, 'warning');
    } else if (coaches.data.length > 0) {
      const playerName = `${player.first_name} ${player.last_name}`.trim();
      // Written with the service role: a player can't address a row to a coach (as in the join above).
      const { error: notifyError } = await fromUntyped(admin, 'notifications').insert(
        coaches.data.map((userId) => ({
          user_id: userId,
          type: 'team_join' as const,
          title: 'Player left the team',
          // Clubhouse shows a coach the rounds of players on the team now, so this never says they can still open them.
          body: `${playerName} left ${team?.name ?? 'your team'}. Their rounds no longer show in that team’s Rounds.`,
          action_url: '/golf/dashboard/roster',
          data: { player_id: player.id, player_name: playerName, team_id: teamId, team_name: team?.name ?? null, left: true },
          read: false,
        })),
      );
      if (notifyError) await logServerError(`leave notification insert failed: ${describeError(notifyError)}`, { action: 'teams.leaveGolfTeam', featureArea: 'teams' });
    }
  } catch (err) {
    await logServerError(`Unexpected error: ${describeError(err)}`, { action: 'teams.leaveGolfTeam', featureArea: 'teams' }, 'warning');
  }

  revalidatePath('/golf/dashboard');
  revalidatePath('/golf/dashboard/roster');
  revalidatePath('/golf/dashboard/settings');
  return { success: true };
}

const observedLeaveGolfTeam = withAdminObserved('leaveGolfTeam', { sport: 'golf', feature: 'join_team_flow' }, leaveGolfTeamImpl);

export async function leaveGolfTeam(teamId: string): Promise<TeamActionResult<{ roundId: string | null }>> {
  return observedLeaveGolfTeam(teamId);
}

/** After a leave whose answer never arrived: whether the signed-in player's own place is gone. No session, or a failed read, is a no. */
async function haveILeftGolfTeamImpl(teamId: string): Promise<boolean> {
  const supabase = await createClient();
  const { user } = await getUserResilient(supabase);
  if (!user) return false;
  const { data: player, error } = await supabase.from('golf_players').select('id').eq('user_id', user.id).maybeSingle();
  if (error) await logServerError(`player unread after a leave with no answer: ${describeError(error)}`, { action: 'teams.haveILeftGolfTeam', featureArea: 'teams' }, 'warning');
  return !error && !!player && hasLeft(player.id, teamId);
}

const observedHaveILeftGolfTeam = withAdminObserved('haveILeftGolfTeam', { sport: 'golf', feature: 'join_team_flow' }, haveILeftGolfTeamImpl);

export async function haveILeftGolfTeam(teamId: string): Promise<boolean> {
  return observedHaveILeftGolfTeam(teamId);
}

/**
 * Get pending join requests for the coach's team
 */
async function getTeamJoinRequestsImpl(): Promise<TeamActionResult<JoinRequestData[]>> {
  const supabase = await createClient();

  // Resilient, not raw — fetched from a client component on mount, so a
  // transient GoTrue error here surfaces as a false "Not authenticated".
  const { user } = await getUserResilient(supabase);
  if (!user) {
    return { success: false, error: 'Not authenticated' };
  }

  // Get coach and their team — maybeSingle() to avoid PGRST116
  const { data: coach, error: coachError } = await supabase
    .from('golf_coaches')
    .select('id, organization_id')
    .eq('user_id', user.id)
    .maybeSingle();

  if (coachError || !coach) {
    return { success: false, error: 'Coach profile not found' };
  }

  const teamId = await getCoachTeamId(supabase, coach.organization_id, coach.id);
  if (!teamId) {
    return { success: false, error: 'No team found' };
  }

  // Get pending requests with player details
  const { data: requests, error: requestsError } = await fromUntyped(supabase, 'golf_team_join_requests')
    .select(`
      id,
      team_id,
      player_id,
      status,
      message,
      created_at,
      player:golf_players (
        id,
        first_name,
        last_name,
        graduation_year,
        handicap,
        hometown,
        state
      )
    `)
    .eq('team_id', teamId)
    .eq('status', 'pending')
    .order('created_at', { ascending: false });

  if (requestsError) {
    return { success: false, error: 'Failed to fetch requests' };
  }

  return {
    success: true,
    data: requests as unknown as JoinRequestData[],
  };
}

const observedGetTeamJoinRequests = withAdminObserved(
  'getTeamJoinRequests',
  { sport: 'golf', feature: 'join_team_flow' },
  getTeamJoinRequestsImpl,
);

export async function getTeamJoinRequests(): Promise<TeamActionResult<JoinRequestData[]>> {
  return observedGetTeamJoinRequests();
}

/**
 * Accept a join request - adds player to the team
 */
async function acceptJoinRequestImpl(
  requestId: string
): Promise<TeamActionResult<{ playerId: string }>> {
  const supabase = await createClient();

  // Verify user is authenticated
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) {
    return { success: false, error: 'Not authenticated' };
  }

  // Get coach — maybeSingle() to avoid PGRST116
  const { data: coach, error: coachError } = await supabase
    .from('golf_coaches')
    .select('id, organization_id')
    .eq('user_id', user.id)
    .maybeSingle();

  if (coachError || !coach) {
    return { success: false, error: 'Coach profile not found' };
  }

  // Get the request with player and team details
  const { data: request, error: requestError } = await fromUntyped(supabase, 'golf_team_join_requests')
    .select(`
      id,
      team_id,
      player_id,
      status,
      player:golf_players (
        id,
        first_name,
        last_name,
        user_id
      ),
      team:golf_teams (
        id,
        name,
        organization_id
      )
    `)
    .eq('id', requestId)
    .single();

  if (requestError || !request) {
    return { success: false, error: 'Request not found' };
  }

  // Verify coach owns this team
  const coachTeamId = await getCoachTeamId(supabase, coach.organization_id, coach.id);
  if (coachTeamId !== request.team_id) {
    return { success: false, error: 'You can only accept requests for your own team' };
  }

  if (request.status !== 'pending') {
    return { success: false, error: 'This request has already been processed' };
  }

  // Check if player is already on a team (race condition protection).
  //
  // This guard FAILED OPEN. Its error was discarded, so a read that failed
  // produced null — indistinguishable from "not on any team" — and the
  // approval sailed past the one-team rule into the insert below.
  //
  // Two ways that bites. .maybeSingle() reports MULTIPLE rows as an error, so
  // the very state this guard exists to catch is one of the errors being
  // thrown away. And a guard that cannot run must not be treated as a guard
  // that passed: the safe answer is to decline the approval and let the coach
  // retry, not to approve on the strength of a read that did not happen.
  //
  // ADMIN client, scoped to the request's player_id (read server-side above,
  // never from the caller). Under the coach's session RLS only shows the
  // coach their OWN team's golf_team_members rows, so a player rostered on
  // ANOTHER team read as "not on any team" and was approved onto a second
  // one (P003). Every row is read: a place that was taken away no longer
  // counts, and a player with two rows elsewhere gets the same refusal.
  let existingMemberships: Array<{ team_id: string; status: string | null }> | null = null;
  let existingMembershipError: unknown;
  try {
    const res = await createAdminClient()
      .from('golf_team_members')
      .select('team_id, status')
      .eq('player_id', request.player_id);
    existingMemberships = res.data;
    existingMembershipError = res.error;
  } catch (err) {
    // No service-role client (missing key) is a guard that cannot run.
    existingMembershipError = err;
  }
  const places = (existingMemberships ?? []).filter((m) => m.status !== 'removed');
  const elsewhere = places.find((m) => m.team_id !== request.team_id) ?? null;
  const here = places.find((m) => m.team_id === request.team_id) ?? null;

  if (existingMembershipError) {
    await logServerError(
      `[approveJoinRequest] one-team check failed — declining rather than approving on an unverified guard: ${describeError(existingMembershipError)}`,
      { action: 'teams.approveJoinRequest', featureArea: 'roster', playerId: request.player_id },
    );
    return { success: false, error: "Couldn't confirm this player isn't already on a team. Nothing was changed — please try again." };
  }

  // A tap on Accept never declines: the request stays waiting, and the coach is told what has to happen first
  // (roster-12). It used to be marked rejected here, so it vanished from the list with nothing said to the player.
  if (elsewhere) {
    return {
      success: false,
      error:
        elsewhere.status === 'inactive'
          ? 'This player is still on another team, marked inactive. That team’s coach has to remove them first. The request stays here.'
          : 'This player is on another team. They need to leave it, or that coach has to remove them, first. The request stays here.',
    };
  }
  if (here?.status === 'inactive') {
    return { success: false, error: 'This player is already on your roster, marked inactive. Make them active there. The request stays here.' };
  }

  // Add player to team, unless they already got here another way (the code, or the coach adding them)
  const { error: memberError } = here
    ? { error: null }
    : await supabase
        .from('golf_team_members')
        .insert({
          player_id: request.player_id,
          team_id: request.team_id,
          status: 'active',
        });

  if (memberError) {
    return { success: false, error: 'Failed to add player to team' };
  }

  // Update request status. `.select('id')` because an UPDATE that RLS or a
  // concurrent decision filters to zero rows is not an error: the request used
  // to stay 'pending' while the player was already on the roster, and the coach
  // was told the approval worked. By now the player IS on the team, so say that
  // instead of a bare failure the coach would answer by approving again.
  const { data: approvedRows, error: updateError } = await fromUntyped(supabase, 'golf_team_join_requests')
    .update({
      status: 'approved',
      reviewed_by: coach.id,
      reviewed_at: new Date().toISOString(),
    })
    .eq('id', requestId)
    .select('id');

  if (updateError || !Array.isArray(approvedRows) || approvedRows.length === 0) {
    await logServerError(
      `[acceptJoinRequest] player ${request.player_id} was added to team ${request.team_id} but request ${requestId} could not be marked approved: ${describeError(updateError ?? 'no row matched')}`,
      { action: 'teams.acceptJoinRequest', featureArea: 'teams' },
    );
    revalidatePath('/golf/dashboard/roster');
    return {
      success: false,
      error: "The player was added to the team, but the request couldn't be marked approved. Refresh to see the roster.",
    };
  }

  // Notify player of approval
  const player = request.player as unknown as { id: string; first_name: string; last_name: string; user_id: string } | null;
  const team = request.team as unknown as { id: string; name: string; organization_id: string } | null;

  if (player?.user_id && team) {
    try {
      // ADMIN client — this row is addressed to the PLAYER, written by the
      // COACH, and notifications_insert_own only permits user_id = auth.uid().
      // With the caller's client this was refused every time and the refusal
      // was discarded: the coach approved the request and the player was never
      // told.
      const { error: notifyError } = await fromUntyped(createAdminClient(), 'notifications').insert({
        user_id: player.user_id,
        type: 'team_join_approved',
        title: 'Request Approved!',
        body: `Your request to join ${team.name} has been approved. Welcome to the team!`,
        action_url: '/golf/dashboard',
        data: {
          team_id: team.id,
          team_name: team.name,
        },
        read: false,
      });

      if (notifyError) {
        await logServerError(
          `[acceptJoinRequest] player notification insert failed: ${describeError(notifyError)}`,
          { action: 'teams.acceptJoinRequest', featureArea: 'teams' },
        );
      }
      await sendTeamApproval(createAdminClient(), { userId: player.user_id, teamName: team.name, as: 'player', action: 'teams.acceptJoinRequest' });
    } catch (error) {
      // Don't fail the approval if notification fails
      await logServerError(
        `Unexpected error: ${describeError(error)}`,
        { action: 'teams.acceptJoinRequest', featureArea: 'teams' },
        'warning'
      );
    }
  }

  revalidatePath('/golf/dashboard');
  revalidatePath('/golf/dashboard/roster');

  // The roster asks about this player's coming events next (screens/roster/NewPlayerEvents).
  return { success: true, data: { playerId: request.player_id } };
}

const observedAcceptJoinRequest = withAdminObserved(
  'acceptJoinRequest',
  { demoSafe: true, sport: 'golf', feature: 'join_team_flow' },
  acceptJoinRequestImpl,
);

export async function acceptJoinRequest(
  requestId: string
): Promise<TeamActionResult<{ playerId: string }>> {
  return observedAcceptJoinRequest(requestId);
}

/**
 * Reject a join request
 */
async function rejectJoinRequestImpl(
  requestId: string,
  reason?: string
): Promise<TeamActionResult> {
  const supabase = await createClient();

  // Verify user is authenticated
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) {
    return { success: false, error: 'Not authenticated' };
  }

  // Get coach — maybeSingle() to avoid PGRST116
  const { data: coach, error: coachError } = await supabase
    .from('golf_coaches')
    .select('id, organization_id')
    .eq('user_id', user.id)
    .maybeSingle();

  if (coachError || !coach) {
    return { success: false, error: 'Coach profile not found' };
  }

  // Get the request
  const { data: request, error: requestError } = await fromUntyped(supabase, 'golf_team_join_requests')
    .select(`
      id,
      team_id,
      player_id,
      status,
      player:golf_players (
        id,
        first_name,
        last_name,
        user_id
      ),
      team:golf_teams (
        id,
        name
      )
    `)
    .eq('id', requestId)
    .single();

  if (requestError || !request) {
    return { success: false, error: 'Request not found' };
  }

  // Verify coach owns this team
  const coachTeamId = await getCoachTeamId(supabase, coach.organization_id, coach.id);
  if (coachTeamId !== request.team_id) {
    return { success: false, error: 'You can only reject requests for your own team' };
  }

  if (request.status !== 'pending') {
    return { success: false, error: 'This request has already been processed' };
  }

  // Update request status
  const { error: updateError } = await fromUntyped(supabase, 'golf_team_join_requests')
    .update({
      status: 'rejected',
      rejection_reason: reason?.trim() || null,
      reviewed_by: coach.id,
      reviewed_at: new Date().toISOString(),
    })
    .eq('id', requestId);

  if (updateError) {
    return { success: false, error: 'Failed to reject request' };
  }

  // Notify player of rejection
  const player = request.player as unknown as { id: string; first_name: string; last_name: string; user_id: string } | null;
  const team = request.team as unknown as { id: string; name: string } | null;

  if (player?.user_id && team) {
    try {
      // ADMIN client — see the note in acceptJoinRequest. Same cross-user
      // write, same silent RLS refusal, same outcome: the player waited on an
      // answer that had already been given.
      const { error: notifyError } = await fromUntyped(createAdminClient(), 'notifications').insert({
        user_id: player.user_id,
        type: 'team_join_rejected',
        title: 'Request Not Approved',
        body: reason
          ? `Your request to join ${team.name} was not approved: ${reason}`
          : `Your request to join ${team.name} was not approved at this time.`,
        action_url: '/golf/dashboard/settings',
        data: {
          team_id: team.id,
          team_name: team.name,
          reason: reason || null,
        },
        read: false,
      });

      if (notifyError) {
        await logServerError(
          `[rejectJoinRequest] player notification insert failed: ${describeError(notifyError)}`,
          { action: 'teams.rejectJoinRequest', featureArea: 'teams' },
        );
      }
    } catch (error) {
      // Don't fail the rejection if notification fails
      await logServerError(
        `Unexpected error: ${describeError(error)}`,
        { action: 'teams.rejectJoinRequest', featureArea: 'teams' },
        'warning'
      );
    }
  }

  revalidatePath('/golf/dashboard/roster');

  return { success: true };
}

const observedRejectJoinRequest = withAdminObserved(
  'rejectJoinRequest',
  { demoSafe: true, sport: 'golf', feature: 'join_team_flow' },
  rejectJoinRequestImpl,
);

export async function rejectJoinRequest(
  requestId: string,
  reason?: string
): Promise<TeamActionResult> {
  return observedRejectJoinRequest(requestId, reason);
}

/**
 * Cancel a pending join request (by the player)
 */
async function cancelJoinRequestImpl(
  requestId: string
): Promise<TeamActionResult> {
  const supabase = await createClient();

  // Verify user is authenticated
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) {
    return { success: false, error: 'Not authenticated' };
  }

  // Get the request
  const { data: request, error: requestError } = await fromUntyped(supabase, 'golf_team_join_requests')
    .select('id, player_id, status, player:golf_players(user_id)')
    .eq('id', requestId)
    .single();

  if (requestError || !request) {
    return { success: false, error: 'Request not found' };
  }

  // Verify user owns this request
  const player = request.player as unknown as { user_id: string } | null;
  if (player?.user_id !== user.id) {
    return { success: false, error: 'You can only cancel your own requests' };
  }

  if (request.status !== 'pending') {
    return { success: false, error: 'This request has already been processed' };
  }

  // Delete the request
  const { error: deleteError } = await fromUntyped(supabase, 'golf_team_join_requests')
    .delete()
    .eq('id', requestId);

  if (deleteError) {
    return { success: false, error: 'Failed to cancel request' };
  }

  revalidatePath('/golf/dashboard/settings');

  return { success: true };
}

const observedCancelJoinRequest = withAdminObserved(
  'cancelJoinRequest',
  { sport: 'golf', feature: 'join_team_flow' },
  cancelJoinRequestImpl,
);

export async function cancelJoinRequest(
  requestId: string
): Promise<TeamActionResult> {
  return observedCancelJoinRequest(requestId);
}

/**
 * Get player's pending join requests
 */
async function getPlayerJoinRequestsImpl(
  playerId: string
): Promise<TeamActionResult<Array<{
  id: string;
  status: string;
  message: string | null;
  created_at: string;
  // NULLABLE. This was declared non-null while the value was, in production,
  // always null — the embed that produced it could not be read under RLS by a
  // pending requester, and an `as unknown as` cast asserted otherwise. Callers
  // must handle the absence.
  team: {
    id: string;
    name: string;
    organization?: { name: string } | null;
  } | null;
}>>> {
  const supabase = await createClient();

  // Verify user is authenticated
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) {
    return { success: false, error: 'Not authenticated' };
  }

  // Verify ownership
  const { data: player, error: playerError } = await supabase
    .from('golf_players')
    .select('id, user_id')
    .eq('id', playerId)
    .single();

  if (playerError || !player || player.user_id !== user.id) {
    return { success: false, error: 'Player not found' };
  }

  // Get the pending requests. The team is resolved SEPARATELY, not embedded.
  //
  // This used to embed `team:golf_teams(id, name, organization:organizations(name))`,
  // which is RLS-blind in exactly the way the join-code read above was: a
  // player with a PENDING request is by definition not yet a member, so
  // golf_teams_select cannot see the row and the embed resolves to `team: null`.
  // The `as unknown as` cast below then asserted `team` was non-null, hiding
  // that from every later reader, and JoinTeamSection renders `request.team.name`
  // — so the moment a request could actually be filed, the whole Settings page
  // would have died with "Cannot read properties of null".
  // `golf_my_join_requests` resolves the team and organization names inside a
  // SECURITY DEFINER function, scoped internally to golf_players.user_id =
  // auth.uid(), so it answers for the caller and nobody else.
  const { data: requests, error: requestsError } = await supabase.rpc('golf_my_join_requests');

  if (requestsError) {
    return { success: false, error: 'Failed to fetch requests' };
  }

  const rows = (requests ?? []) as Array<{
    id: string;
    status: string;
    message: string | null;
    created_at: string;
    team_id: string;
    team_name: string | null;
    organization_name: string | null;
  }>;

  return {
    success: true,
    data: rows.map((r) => ({
      id: r.id,
      status: r.status,
      message: r.message,
      created_at: r.created_at,
      // Typed NULLABLE, deliberately. The previous shape asserted a non-null
      // team through an `as unknown as` cast while the value was in fact always
      // null here — the cast is what made the crash invisible.
      team: r.team_name
        ? {
            id: r.team_id,
            name: r.team_name,
            organization: r.organization_name ? { name: r.organization_name } : null,
          }
        : null,
    })),
  };
}

const observedGetPlayerJoinRequests = withAdminObserved(
  'getPlayerJoinRequests',
  { sport: 'golf', feature: 'join_team_flow' },
  getPlayerJoinRequestsImpl,
);

export async function getPlayerJoinRequests(
  playerId: string
): Promise<TeamActionResult<Array<{
  id: string;
  status: string;
  message: string | null;
  created_at: string;
  // NULLABLE — see the note on getPlayerJoinRequestsImpl.
  team: {
    id: string;
    name: string;
    organization?: { name: string } | null;
  } | null;
}>>> {
  return observedGetPlayerJoinRequests(playerId);
}

// ============================================================================
// PROGRAM HEAD: ADD SECOND TEAM
// ============================================================================

/**
 * Add a second (or additional) team to a head coach's existing organization.
 *
 * Only a coach who already has a primary team (is_primary=true staff row) may
 * call this. The new team is created under the SAME organization. The creating
 * coach is added to the new team's staff as head_coach with is_primary=false —
 * their original primary team is unchanged. A fresh join code is generated for
 * the new team, exactly as in onboarding.
 *
 * Uses the admin client for the staff insert (same bootstrap pattern as
 * onboarding) so the RLS "primary coach on the team" pre-condition is satisfied
 * for the new row without a chicken-and-egg problem.
 */
async function addSecondTeamImpl(
  name: string,
  gender: 'mens' | 'womens'
): Promise<TeamActionResult<TeamData & { gender: string }>> {
  const supabase = await createClient();

  // Auth check
  const { data: { user }, error: userError } = await supabase.auth.getUser();
  if (userError || !user) {
    return { success: false, error: 'Not authenticated' };
  }

  // Verify coach exists
  const { data: coach, error: coachError } = await supabase
    .from('golf_coaches')
    .select('id, organization_id')
    .eq('user_id', user.id)
    .maybeSingle();

  if (coachError || !coach) {
    return { success: false, error: 'Coach profile not found' };
  }

  if (!coach.organization_id) {
    return { success: false, error: 'No organization found. Complete onboarding first.' };
  }

  // Require the coach to already have a primary team — this action is for
  // program heads adding a SECOND team, not for the initial team creation.
  const { data: primaryStaffRow, error: primaryStaffError } = await supabase
    .from('golf_team_coach_staff')
    .select('id')
    .eq('coach_id', coach.id)
    .eq('is_primary', true)
    .maybeSingle();

  // "You must have a primary team before adding a second team" is a statement
  // about this coach's setup. A failed read produces the identical null, so a
  // program head with a primary team is told they do not have one.
  if (primaryStaffError) {
    await logServerError(
      `addSecondTeam: primary-team check failed for coach ${coach.id}: ${describeError(primaryStaffError)}`,
      { action: 'teams.addSecondTeam', featureArea: 'teams' },
      'warning',
    );
    return { success: false, error: "Couldn't verify your current team. Please try again." };
  }

  if (!primaryStaffRow) {
    return { success: false, error: 'You must have a primary team before adding a second team.' };
  }

  // ...and be a program head, which until now was only asserted in the comment
  // above. Holding ANY primary staff row was the whole gate, so an assistant
  // coach could call this, get a new team created in their org, and be written
  // into its staff as `role: 'head_coach'` by the insert further down — a
  // self-service promotion on a team of their own making.
  //
  // 'head_coach' on at least one staffed row is the same predicate the team
  // switcher already uses for program-head capability (see
  // getCoachTeamSwitchContext), so this adds no new notion of seniority; it
  // applies the existing one to the action that hands out the role.
  const { data: headCoachRow, error: headCoachError } = await supabase
    .from('golf_team_coach_staff')
    .select('id')
    .eq('coach_id', coach.id)
    .eq('role', 'head_coach')
    .limit(1)
    .maybeSingle();

  // Same fail-closed-but-honest split as the primary-team read above: a failed
  // read must not be reported to a real head coach as "you are not one".
  if (headCoachError) {
    await logServerError(
      `addSecondTeam: head-coach check failed for coach ${coach.id}: ${describeError(headCoachError)}`,
      { action: 'teams.addSecondTeam', featureArea: 'teams' },
      'warning',
    );
    return { success: false, error: "Couldn't verify your role. Please try again." };
  }

  if (!headCoachRow) {
    return { success: false, error: 'Only a head coach can add another team.' };
  }

  // Prevent exact-duplicate gender: a coach should not have two teams with the
  // same gender. Fetch all teams in the org this coach staffs, check genders.
  const { data: existingStaffTeams, error: existingStaffError } = await supabase
    .from('golf_team_coach_staff')
    .select('team_id')
    .eq('coach_id', coach.id);

  // THIS GUARD FAILED OPEN, and it is the only thing enforcing one men's and
  // one women's team per program. Both reads feed `genderConflict`, and both
  // degrade to `[]` — which reads as "no existing teams", so the conflict is
  // never detected and the coach creates a SECOND team of the same gender.
  //
  // Two men's teams in one program is not a cosmetic problem: every downstream
  // resolver picks a team by org and gender, and the roster, calendar and
  // stats then split across two rows that should be one, with no way to merge
  // them back from the UI.
  //
  // Refusing on a failed read is the right side to fail to — the coach can try
  // again in a moment; an accidental duplicate team cannot be undone.
  if (existingStaffError) {
    await logServerError(
      `addSecondTeam: staffed-teams read failed for coach ${coach.id}; refusing rather than risking a duplicate-gender team: ${describeError(existingStaffError)}`,
      { action: 'teams.addSecondTeam', featureArea: 'teams' },
      'warning',
    );
    return { success: false, error: "Couldn't check your existing teams. Please try again." };
  }

  let siblingTeamId: string | null = null;
  if (existingStaffTeams && existingStaffTeams.length > 0) {
    const staffTeamIds = existingStaffTeams.map((s) => s.team_id);
    const { data: existingTeams, error: existingTeamsError } = await supabase
      .from('golf_teams')
      .select('id, gender')
      .in('id', staffTeamIds)
      .eq('organization_id', coach.organization_id);

    if (existingTeamsError) {
      await logServerError(
        `addSecondTeam: existing-team gender read failed for coach ${coach.id}; refusing rather than risking a duplicate-gender team: ${describeError(existingTeamsError)}`,
        { action: 'teams.addSecondTeam', featureArea: 'teams' },
        'warning',
      );
      return { success: false, error: "Couldn't check your existing teams. Please try again." };
    }

    siblingTeamId = existingTeams?.[0]?.id ?? null;
    const genderConflict = (existingTeams ?? []).some((t) => t.gender === gender);
    if (genderConflict) {
      const label = gender === 'mens' ? "Men's" : "Women's";
      return {
        success: false,
        error: `You already have a ${label} team in this program. Each program can have one Men's and one Women's team.`,
      };
    }
  }

  // One school, one clock: the new team starts in the zone the program's other team keeps.
  let programZone: string | null = null;
  if (siblingTeamId) {
    const { data: siblingZone, error: siblingZoneError } = await readTeamTimezone(supabase, siblingTeamId);
    if (siblingZoneError) {
      await logServerError(
        `addSecondTeam: timezone read failed for team ${siblingTeamId}: ${describeError(siblingZoneError)}`,
        { action: 'teams.addSecondTeam', featureArea: 'teams' },
        'warning',
      );
      return { success: false, error: "Couldn't check your existing teams. Please try again." };
    }
    programZone = siblingZone?.timezone ?? null;
  }

  const joinCode = generateJoinCode();
  const season = (() => {
    const now = new Date();
    const year = now.getFullYear();
    const month = now.getMonth();
    return month >= 7 ? `${year}-${year + 1}` : `${year - 1}-${year}`;
  })();

  // INSERT without RETURNING, then read back with the admin client.
  //
  // `.insert().select()` asks Postgres for a RETURNING clause, and RETURNING is
  // filtered by the SELECT policy. `golf_teams_select` is
  // `USING (is_golf_team_coach(id) OR is_golf_team_player(id))`, and
  // `is_golf_team_coach` requires a golf_team_coach_staff row — which for a
  // brand-new team does not exist yet; it is created a few lines below. So the
  // creator could never read back the team they had just made, and the whole
  // statement failed 42501 "new row violates row-level security policy".
  //
  // Observed on production 2026-08-05: Shenandoah's head coach could not add
  // their Women's team at all, so the program had one team and the top-bar
  // team toggle (which needs two) never appeared.
  //
  // The INSERT itself still goes through the caller's client, so the RLS write
  // check still authorizes it. Only the read-back is elevated, scoped to the
  // join code generated above (unique), and the org is asserted below before
  // anything privileged happens.
  const { error: teamError } = await supabase
    .from('golf_teams')
    .insert({
      name: name.trim(),
      gender,
      season,
      join_code: joinCode,
      organization_id: coach.organization_id,
      created_by: coach.id,
    });

  const newTeam = teamError
    ? null
    : (
        await createAdminClient()
          .from('golf_teams')
          .select('id, name, season, join_code, created_at, organization_id')
          .eq('join_code', joinCode)
          .maybeSingle()
      ).data ?? null;

  if (teamError || !newTeam) {
    // 23505 = the golf_teams_org_gender_uidx partial-unique guard. This catches
    // the read-then-write race the app pre-check above cannot (two concurrent
    // addSecondTeam calls), so the DB is the real one-team-per-gender authority.
    if (teamError?.code === '23505') {
      const label = gender === 'mens' ? "Men's" : "Women's";
      return {
        success: false,
        error: `You already have a ${label} team in this program. Each program can have one Men's and one Women's team.`,
      };
    }
    await logServerError(
      `[addSecondTeam] Team creation failed: ${describeError(teamError)}`,
      { action: 'teams.addSecondTeam' }
    );
    return { success: false, error: 'Failed to create team. Please try again.' };
  }

  // Defense-in-depth: the privileged staff insert below uses the admin client,
  // so assert the team we are about to grant head-coach on really belongs to the
  // caller's own organization before crossing the RLS-bypass boundary.
  if (newTeam.organization_id !== coach.organization_id) {
    await undoNewTeam(newTeam.id, 'addSecondTeam');
    await logServerError(
      `[addSecondTeam] org mismatch: team ${newTeam.organization_id} vs coach ${coach.organization_id}`,
      { action: 'teams.addSecondTeam' }
    );
    return { success: false, error: 'Failed to add team. Please try again.' };
  }

  // Use admin client for the staff insert — mirrors onboarding bootstrap pattern.
  // is_primary = false because this is NOT the coach's primary team; the head
  // coach still manages it via is_golf_team_head_coach (role-based) RLS.
  const admin = createAdminClient();
  const { error: staffError } = await admin
    .from('golf_team_coach_staff')
    .insert({
      team_id: newTeam.id,
      coach_id: coach.id,
      role: 'head_coach',
      is_primary: false,
    });

  if (staffError) {
    await logServerError(
      `[addSecondTeam] Staff insert failed: ${describeError(staffError)}`,
      { action: 'teams.addSecondTeam' }
    );
    // Rollback the team we just created
    await undoNewTeam(newTeam.id, 'addSecondTeam');
    return { success: false, error: 'Failed to add team. Please try again.' };
  }

  if (programZone) {
    const { error: zoneError } = await admin
      .from('golf_team_settings')
      .upsert({ team_id: newTeam.id, timezone: programZone }, { onConflict: 'team_id' });
    if (zoneError) {
      await logServerError(`[addSecondTeam] Team timezone save failed: ${describeError(zoneError)}`, { action: 'teams.addSecondTeam' });
      await undoNewTeam(newTeam.id, 'addSecondTeam');
      return { success: false, error: 'Failed to add team. Please try again.' };
    }
  }

  revalidatePath('/golf/dashboard');
  // Clubhouse addresses: the old Fairway ones only redirect now (GAP-R-14).
  revalidatePath('/golf/dashboard/settings');
  revalidatePath('/golf/dashboard/roster');

  return {
    success: true,
    data: { ...newTeam, gender },
  };
}

const observedAddSecondTeam = withAdminObserved(
  'addSecondTeam',
  { sport: 'golf', feature: 'join_team_flow' },
  addSecondTeamImpl,
);

export async function addSecondTeam(
  name: string,
  gender: 'mens' | 'womens'
): Promise<TeamActionResult<TeamData & { gender: string }>> {
  return observedAddSecondTeam(name, gender);
}

// ============================================================================
// STAFF INVITATIONS — coach-issued, never code-redeemed
// ============================================================================
//
// A team's JOIN CODE is handed to every player, so it can never be what grants
// staff access. These two actions split the decision from the redemption: a
// head coach decides the role and mints a signed token; the recipient can only
// redeem what they were sent. Changing "coach" to "admin" breaks the signature.

export interface CreateStaffInviteResult {
  /** Short typed alias for the invite. Null when the alias could not be stored. */
  code?: string | null;
  success: boolean;
  error?: string;
  token?: string;
  role?: StaffInviteRole;
  expiresAt?: string;
}

async function createStaffInviteImpl(
  teamId: string,
  role: StaffInviteRole,
): Promise<CreateStaffInviteResult> {
  const supabase = await createClient();

  const { data: { user }, error: userError } = await supabase.auth.getUser();
  if (userError || !user) return { success: false, error: 'Not authenticated' };
  if (role !== 'coach' && role !== 'admin') return { success: false, error: 'Unknown role' };

  // THIS IS THE ESCALATION GATE, so all three of its reads deny on failure —
  // which is right, and unchanged. What was wrong is that each denial was
  // phrased as a finding: "Coach profile not found" to a coach who has one,
  // "Only a head coach of this team can invite staff" to the head coach, and
  // "That team is not part of your program" about their own team. A head coach
  // who cannot invite their assistant and is told they are not a head coach has
  // no reason to try again.
  const STAFF_INVITE_UNREADABLE =
    "Couldn't verify your access to invite staff. Please try again.";

  const { data: coach, error: coachError } = await supabase
    .from('golf_coaches')
    .select('id, organization_id')
    .eq('user_id', user.id)
    .maybeSingle();

  if (coachError) {
    await logServerError(
      `createStaffInvite: coach read failed: ${describeError(coachError)}`,
      { action: 'teams.createStaffInvite', featureArea: 'teams' },
      'warning',
    );
    return { success: false, error: STAFF_INVITE_UNREADABLE };
  }

  if (!coach?.organization_id) return { success: false, error: 'Coach profile not found' };

  // THE GATE. Only a HEAD COACH of this specific team may invite staff, and
  // therefore only a head coach can choose whether the invitee becomes another
  // head coach (program administrator). An assistant cannot escalate anyone —
  // including themselves, since they cannot mint a token at all.
  const { data: staffRow, error: staffRowError } = await supabase
    .from('golf_team_coach_staff')
    .select('id, role')
    .eq('team_id', teamId)
    .eq('coach_id', coach.id)
    .eq('role', 'head_coach')
    .maybeSingle();

  if (staffRowError) {
    await logServerError(
      `createStaffInvite: head-coach check failed for team ${teamId}: ${describeError(staffRowError)}`,
      { action: 'teams.createStaffInvite', featureArea: 'teams' },
      'warning',
    );
    return { success: false, error: STAFF_INVITE_UNREADABLE };
  }

  if (!staffRow) {
    return { success: false, error: 'Only a head coach of this team can invite staff.' };
  }

  // The team must belong to the caller's own organization — an admin invite
  // grants head_coach across the whole org, so this is what stops a head coach
  // of program A minting one for program B.
  const { data: team, error: teamError } = await supabase
    .from('golf_teams')
    .select('id, organization_id')
    .eq('id', teamId)
    .maybeSingle();

  if (teamError) {
    await logServerError(
      `createStaffInvite: team read failed for ${teamId}: ${describeError(teamError)}`,
      { action: 'teams.createStaffInvite', featureArea: 'teams' },
      'warning',
    );
    return { success: false, error: STAFF_INVITE_UNREADABLE };
  }

  if (!team || team.organization_id !== coach.organization_id) {
    return { success: false, error: 'That team is not part of your program.' };
  }

  const token = signStaffInvite(team.id, team.organization_id, role);
  if (!token) {
    await logServerError('[createStaffInvite] signing key unavailable', {
      action: 'teams.createStaffInvite',
    });
    return { success: false, error: 'Staff invites are unavailable right now.' };
  }

  const expiresAt = new Date(Date.now() + STAFF_INVITE_TTL_MS).toISOString();

  // Short typed alias for the link, so an assistant can join the way a player
  // does: click Sign Up, type a code. The code is a LOOKUP KEY ONLY — the role
  // is still read from the signed token at redemption, so a tampered row here
  // cannot forge a grant. Stored in a table players cannot read; the roster
  // join_code namespace is deliberately separate (see the migration).
  const admin = createAdminClient();
  let code: string | null = null;
  for (let attempt = 0; attempt < 5 && !code; attempt++) {
    const candidate = generateJoinCode();
    const { error: codeError } = await admin.from('golf_staff_invite_codes').insert({
      code: candidate,
      token,
      team_id: team.id,
      organization_id: team.organization_id,
      role,
      expires_at: expiresAt,
      created_by_coach_id: coach.id,
    });
    if (!codeError) {
      code = candidate;
    } else if (codeError.code !== '23505') {
      // Not a collision — the link still works, so degrade to link-only rather
      // than failing a mint the coach can still use.
      await logServerError(
        `[createStaffInvite] short code insert failed; returning link-only invite: ${describeError(codeError)}`,
        { action: 'teams.createStaffInvite', featureArea: 'teams' },
        'warning',
      );
      break;
    }
  }

  return {
    success: true,
    token,
    code,
    role,
    expiresAt,
  };
}

const observedCreateStaffInvite = withAdminObserved(
  'createStaffInvite',
  { sport: 'golf', feature: 'join_team_flow', demoSafe: true },
  createStaffInviteImpl,
);

export async function createStaffInvite(
  teamId: string,
  role: StaffInviteRole,
): Promise<CreateStaffInviteResult> {
  return observedCreateStaffInvite(teamId, role);
}

export interface RedeemStaffInviteResult {
  success: boolean;
  error?: string;
  teams?: { id: string; name: string; gender: string | null }[];
  multiTeam?: boolean;
}

async function redeemStaffInviteImpl(
  token: string,
  fullName?: string,
): Promise<RedeemStaffInviteResult> {
  const supabase = await createClient();

  const { data: { user }, error: userError } = await supabase.auth.getUser();
  if (userError || !user) return { success: false, error: 'Not authenticated' };

  // The role is read out of the SIGNED payload. It is never taken from the
  // caller, so there is nothing for a recipient to tamper with.
  const verified = verifyStaffInvite(token);
  if (!verified.ok) {
    const message =
      verified.reason === 'expired'
        ? 'That invitation has expired. Ask your head coach for a new one.'
        : verified.reason === 'unconfigured'
          ? 'Staff invites are unavailable right now.'
          : 'That invitation link is not valid.';
    return { success: false, error: message };
  }
  const { t: teamId, o: organizationId, r: role, n: nonce } = verified.payload;

  const admin = createAdminClient();

  // SINGLE USE. Claim the nonce BEFORE writing any staff row: the primary key
  // on golf_staff_invite_redemptions is the mutual exclusion, so two concurrent
  // redemptions of the same link cannot both win, and a replay after the fact
  // loses here rather than minting a second grant.
  //
  // This matters most for role='admin', which writes staff rows across the
  // whole organization, so each redemption widens access. A forwarded admin
  // link was previously repeatable for its whole 72h life.
  const { error: claimError } = await admin
    .from('golf_staff_invite_redemptions')
    .insert({
      nonce,
      team_id: teamId,
      organization_id: organizationId,
      role,
      redeemed_by: user.id,
    });

  if (claimError) {
    // 23505 = unique_violation: the invite was already spent. Anything else is
    // an infrastructure failure, and we refuse rather than fail open — granting
    // staff access when the replay guard is unavailable is the exact trade this
    // table exists to prevent.
    if (claimError.code === '23505') {
      return {
        success: false,
        error: 'That invitation has already been used or was cancelled. Ask your head coach for a new one.',
      };
    }
    await logServerError(
      `[redeemStaffInvite] could not claim invite nonce; refusing rather than granting staff without a replay guard: ${describeError(claimError)}`,
      { action: 'teams.redeemStaffInvite', featureArea: 'teams' },
    );
    return { success: false, error: 'Could not verify that invitation. Please try again.' };
  }

  // The claim above is released on every failure below. Otherwise a failure
  // that is not the recipient's fault (a read that errored, a program with no
  // teams yet) or one they can fix (signing in with the right account) spends
  // the invite, and the head coach has to mint a new one. The row is deleted
  // only if it is still this user's own claim, so a release can never free a
  // nonce someone else redeemed.
  const fail = async (error: string): Promise<RedeemStaffInviteResult> => {
    const { error: releaseError } = await admin
      .from('golf_staff_invite_redemptions')
      .delete()
      .eq('nonce', nonce)
      .eq('redeemed_by', user.id);
    if (releaseError) {
      await logServerError(
        `[redeemStaffInvite] could not release the invite claim after a failed redemption: ${describeError(releaseError)}`,
        { action: 'teams.redeemStaffInvite', featureArea: 'teams' },
        'warning',
      );
    }
    return { success: false, error };
  };

  // The `error` is READ. Discarded, a failed read looked like "this user has no
  // coach row", so the insert below minted a SECOND coach profile for someone
  // who already had one — a duplicate identity row, not a wrong message.
  const { data: existingCoach, error: existingCoachError } = await admin
    .from('golf_coaches')
    .select('id, organization_id, full_name')
    .eq('user_id', user.id)
    .maybeSingle();

  if (existingCoachError) {
    await logServerError(
      `[acceptStaffInvite] coach lookup failed for user ${user.id}; refusing rather than risk a duplicate coach profile: ${describeError(existingCoachError)}`,
      { action: 'teams.acceptStaffInvite', featureArea: 'teams' },
    );
    return fail('Could not verify your account. Please try again.');
  }

  let coachId = existingCoach?.id ?? null;

  if (!coachId) {
    const { data: created, error: coachError } = await admin
      .from('golf_coaches')
      .insert({
        user_id: user.id,
        organization_id: organizationId,
        full_name: fullName?.trim() || user.email || 'Coach',
        // The address they signed in with, so their Settings and the program's lists have one from the start (login-13).
        email: user.email ?? null,
        onboarding_completed: true,
      })
      .select('id')
      .single();
    if (coachError || !created) {
      await logServerError(
        `[redeemStaffInvite] coach create failed: ${describeError(coachError)}`,
        { action: 'teams.redeemStaffInvite' },
      );
      return fail('Could not set up your coach profile. Please try again.');
    }
    coachId = created.id;
  } else if (existingCoach?.organization_id == null) {
    // A coach row with no program (an assistant whose request was declined, which detaches them) is free to take this
    // invite: attach it to the inviting program instead of refusing it as "another program".
    const { error: attachError } = await admin
      .from('golf_coaches')
      .update({ organization_id: organizationId, onboarding_completed: true })
      .eq('id', coachId)
      .is('organization_id', null);
    if (attachError) {
      await logServerError(
        `[redeemStaffInvite] attaching a coach with no program failed: ${describeError(attachError)}`,
        { action: 'teams.redeemStaffInvite' },
      );
      return fail('Could not set up your coach profile. Please try again.');
    }
  } else if (existingCoach.organization_id !== organizationId) {
    // Refuse rather than move them: reassigning their organization would strip
    // access to the program they already staff.
    return fail('This account already belongs to another program. Use a different email to join this one.');
  }

  const { data: orgTeams, error: orgTeamsError } = await admin
    .from('golf_teams')
    .select('id, name, gender')
    .eq('organization_id', organizationId);
  // A failed read must not present as "that program has no teams" below.
  if (orgTeamsError) {
    return fail('Could not load the program\'s teams. Please try again.');
  }

  // coach → the invited team only. admin → the whole program, which is what
  // makes the Men's/Women's toggle appear (canSwitch needs head_coach on >1).
  const targetTeams = role === 'admin'
    ? (orgTeams ?? [])
    : (orgTeams ?? []).filter((t) => t.id === teamId);
  if (targetTeams.length === 0) {
    return fail('That program has no teams to join yet.');
  }

  const { data: alreadyStaffed, error: alreadyStaffedError } = await admin
    .from('golf_team_coach_staff')
    .select('team_id')
    .eq('coach_id', coachId);
  // Unchecked, a failed read looked like "staffed nowhere" and produced
  // duplicate staff rows on retry.
  if (alreadyStaffedError) {
    return fail('Could not check existing team access. Please try again.');
  }
  const staffedIds = new Set((alreadyStaffed ?? []).map((r) => r.team_id));

  const rows = targetTeams
    .filter((t) => !staffedIds.has(t.id))
    .map((t) => ({
      team_id: t.id,
      coach_id: coachId as string,
      role: role === 'admin' ? 'head_coach' : 'assistant_coach',
      is_primary: t.id === teamId && staffedIds.size === 0,
    }));

  if (rows.length > 0) {
    const { error: staffError } = await admin.from('golf_team_coach_staff').insert(rows);
    if (staffError) {
      await logServerError(
        `[redeemStaffInvite] staff insert failed: ${describeError(staffError)}`,
        { action: 'teams.redeemStaffInvite' },
      );
      return fail('Could not add you to the team. Please try again.');
    }
    // Everyone already coaching those teams hears about it, once per team (login-12).
    const joiner = existingCoach?.full_name?.trim() || fullName?.trim() || 'A new coach';
    const added = new Set(rows.map((row) => row.team_id));
    for (const team of targetTeams.filter((t) => added.has(t.id))) {
      await tellOtherCoaches(admin, {
        team,
        except: [user.id],
        title: 'New coach on staff',
        body: `${joiner} joined ${team.name} as ${role === 'admin' ? 'a head coach' : 'an assistant coach'}.`,
        action: 'teams.redeemStaffInvite',
      });
    }
  }

  revalidatePath('/golf/dashboard');
  // Clubhouse addresses: the old Fairway ones only redirect now (GAP-R-14).
  revalidatePath('/golf/dashboard/settings');
  revalidatePath('/golf/dashboard/roster');

  const finalTeams = targetTeams.map((t) => ({ id: t.id, name: t.name, gender: t.gender ?? null }));
  return { success: true, teams: finalTeams, multiTeam: role === 'admin' && finalTeams.length > 1 };
}

const observedRedeemStaffInvite = withAdminObserved(
  'redeemStaffInvite',
  { sport: 'golf', feature: 'join_team_flow', demoSafe: true },
  redeemStaffInviteImpl,
);

export async function redeemStaffInvite(
  token: string,
  fullName?: string,
): Promise<RedeemStaffInviteResult> {
  return observedRedeemStaffInvite(token, fullName);
}


// ---------------------------------------------------------------------------
// Staff invite — PREVIEW (unauthenticated)
// ---------------------------------------------------------------------------

export interface PreviewStaffInviteResult {
  valid: boolean;
  error?: string;
  /** 'coach' → assistant coach on one team. 'admin' → head coach across the program. */
  role?: StaffInviteRole;
  teamName?: string;
  organizationName?: string;
}

/**
 * Describe an invite WITHOUT redeeming it, for the accept screen.
 *
 * Deliberately callable while signed out: an invited assistant usually has no
 * account yet (GolfHelm self-serve signup is a PLAYER team-code gate), so the
 * accept screen has to render "You've been invited to X as an assistant coach"
 * before there is any session to authenticate.
 *
 * Safe to expose because the token is the capability: it is HMAC-signed and
 * expiry-bounded, so a caller can only preview an invite someone with
 * head_coach already minted for them. It returns names — never ids, rosters,
 * or anything else about the program — and the ROLE still travels in the
 * signed payload, so this cannot be used to shop for a better one.
 */
async function previewStaffInviteImpl(token: string): Promise<PreviewStaffInviteResult> {
  const verified = verifyStaffInvite(token);
  if (!verified.ok) {
    return {
      valid: false,
      error:
        verified.reason === 'expired'
          ? 'That invitation has expired. Ask your head coach for a new one.'
          : verified.reason === 'unconfigured'
            ? 'Staff invites are unavailable right now.'
            : 'That invitation link is not valid.',
    };
  }

  const { t: teamId, o: organizationId, r: role } = verified.payload;
  const admin = createAdminClient();

  // A used invite says so here, before anyone signs up or taps Accept for it. A failed read is not "used": the accept
  // path checks again and refuses a replay, so the screen still offers the invite.
  const { data: claimed, error: claimError } = await admin
    .from('golf_staff_invite_redemptions')
    .select('nonce')
    .eq('nonce', verified.payload.n)
    .maybeSingle();
  if (claimError) {
    await logServerError(
      `[previewStaffInvite] redemption read failed: ${describeError(claimError)}`,
      { action: 'teams.previewStaffInvite', featureArea: 'teams' },
      'warning',
    );
  } else if (claimed) {
    return { valid: false, error: 'That invitation has already been used or was cancelled. Ask your head coach for a new one.' };
  }

  const [teamResult, orgResult] = await Promise.all([
    admin.from('golf_teams').select('name').eq('id', teamId).maybeSingle(),
    admin.from('organizations').select('name').eq('id', organizationId).maybeSingle(),
  ]);

  // A read failure must NOT read as "invalid invite" — the token verified, so
  // the invite is genuine and the accept button must still work. Fall back to
  // generic copy rather than turning an outage into "your link is broken".
  if (teamResult.error) {
    await logServerError(
      `[previewStaffInvite] team read failed for ${teamId}: ${describeError(teamResult.error)}`,
      { action: 'teams.previewStaffInvite', featureArea: 'teams' },
      'warning',
    );
  }
  if (orgResult.error) {
    await logServerError(
      `[previewStaffInvite] organization read failed for ${organizationId}: ${describeError(orgResult.error)}`,
      { action: 'teams.previewStaffInvite', featureArea: 'teams' },
      'warning',
    );
  }

  return {
    valid: true,
    role,
    teamName: teamResult.data?.name ?? undefined,
    organizationName: orgResult.data?.name ?? undefined,
  };
}

const observedPreviewStaffInvite = withAdminObserved(
  'previewStaffInvite',
  { sport: 'golf', feature: 'join_team_flow', demoSafe: true },
  previewStaffInviteImpl,
);

export async function previewStaffInvite(token: string): Promise<PreviewStaffInviteResult> {
  return observedPreviewStaffInvite(token);
}


/* -------------------------------------------------------------------------- */
/* Coaching staff — who is on this team's staff                                */
/* -------------------------------------------------------------------------- */

export interface TeamCoachingStaffMember {
  coachId: string;
  fullName: string | null;
  title: string | null;
  role: 'head_coach' | 'assistant_coach' | string;
  isPrimary: boolean;
}

/**
 * List the coaching staff of a team, head coach first.
 *
 * WHY THIS EXISTS (2026-08-20): assistants now join with full access the
 * moment they sign up with the team code — and were then visible NOWHERE. The
 * Team page had no staff list at all, so a head coach whose assistant had just
 * joined ("will it upload him to the team?") had no surface that showed the
 * answer. The join notification told them once; this is the durable view.
 *
 * Caller must be STAFFED on the team — the same golf_team_coach_staff row that
 * is team access everywhere else. Reads with the admin client after that gate
 * so an assistant sees the full staff, not the RLS-visible slice of it.
 */
async function listTeamCoachingStaffImpl(
  teamId: string,
): Promise<{ success: boolean; error?: string; staff?: TeamCoachingStaffMember[] }> {
  const supabase = await createClient();
  const {
    data: { user },
    error: userError,
  } = await supabase.auth.getUser();
  if (userError || !user) {
    return { success: false, error: 'You need to be signed in.' };
  }

  const admin = createAdminClient();

  const { data: callerCoach, error: callerError } = await admin
    .from('golf_coaches')
    .select('id')
    .eq('user_id', user.id)
    .maybeSingle();
  if (callerError || !callerCoach) {
    return { success: false, error: 'Coach profile not found.' };
  }

  const { data: callerStaffRow, error: gateError } = await admin
    .from('golf_team_coach_staff')
    .select('coach_id')
    .eq('team_id', teamId)
    .eq('coach_id', callerCoach.id)
    .maybeSingle();
  // Fail CLOSED on error: a failed gate read must never widen visibility.
  if (gateError || !callerStaffRow) {
    return { success: false, error: 'You are not on this team\'s staff.' };
  }

  const { data: rows, error: staffError } = await admin
    .from('golf_team_coach_staff')
    .select('coach_id, role, is_primary, golf_coaches!inner(full_name, title)')
    .eq('team_id', teamId);
  if (staffError) {
    return { success: false, error: 'Could not load the coaching staff. Please try again.' };
  }

  const staff: TeamCoachingStaffMember[] = (rows ?? [])
    .map((row) => {
      const c = (row as unknown as { golf_coaches?: { full_name?: string | null; title?: string | null } }).golf_coaches;
      return {
        coachId: String((row as { coach_id: string }).coach_id),
        fullName: c?.full_name ?? null,
        title: c?.title ?? null,
        role: String((row as { role: string }).role),
        isPrimary: Boolean((row as { is_primary: boolean | null }).is_primary),
      };
    })
    .sort((a, b) =>
      // Head coach first, then alphabetical — a stable, legible order.
      a.role === b.role
        ? (a.fullName ?? '').localeCompare(b.fullName ?? '')
        : a.role === 'head_coach' ? -1 : 1,
    );

  return { success: true, staff };
}

const observedListTeamCoachingStaff = withAdminObserved(
  'listTeamCoachingStaff',
  { sport: 'golf', feature: 'join_team_flow', observeSoftFailures: false },
  listTeamCoachingStaffImpl,
);

export async function listTeamCoachingStaff(
  teamId: string,
): Promise<{ success: boolean; error?: string; staff?: TeamCoachingStaffMember[] }> {
  return observedListTeamCoachingStaff(teamId);
}

/* -------------------------------------------------------------------------- */
/* Assistant coaches — pending requests (legacy)                               */
/* -------------------------------------------------------------------------- */

// Assistants no longer join from a team code: a roster code signs up players
// only, enforced in signupActionImpl, and assistants use a staff invite code.
// The old service-role join helper is gone; a static test keeps it gone.

export interface PendingAssistantCoach {
  coachId: string;
  fullName: string | null;
  email: string | null;
  requestedAt: string | null;
}

/**
 * Resolve the caller to a HEAD COACH of `teamId`, or fail.
 *
 * Shared by the list/approve/decline actions below so the gate is written once
 * — an assistant must never be able to approve another assistant, which would
 * turn one approval into an unbounded chain.
 */
async function requireHeadCoachOfTeam(
  teamId: string,
): Promise<{ ok: true; userId: string; coachId: string; organizationId: string } | { ok: false; error: string }> {
  const supabase = await createClient();
  const { data: { user }, error: userError } = await supabase.auth.getUser();
  if (userError || !user) return { ok: false, error: 'Not authenticated' };

  const { data: coach, error: coachError } = await supabase
    .from('golf_coaches')
    .select('id, organization_id')
    .eq('user_id', user.id)
    .maybeSingle();

  if (coachError || !coach?.organization_id) {
    return { ok: false, error: 'Coach profile not found' };
  }

  const { data: staffRow, error: staffRowError } = await supabase
    .from('golf_team_coach_staff')
    .select('id')
    .eq('team_id', teamId)
    .eq('coach_id', coach.id)
    .eq('role', 'head_coach')
    .maybeSingle();

  if (staffRowError) {
    await logServerError(
      `[requireHeadCoachOfTeam] head-coach check failed for team ${teamId}: ${describeError(staffRowError)}`,
      { action: 'teams.requireHeadCoachOfTeam', featureArea: 'teams' },
      'warning',
    );
    return { ok: false, error: 'We could not verify your access just now.' };
  }
  if (!staffRow) return { ok: false, error: 'Only a head coach of this team can do that.' };

  return { ok: true, userId: user.id, coachId: coach.id, organizationId: coach.organization_id };
}

async function listPendingAssistantCoachesImpl(
  teamId: string,
): Promise<{ success: boolean; error?: string; pending?: PendingAssistantCoach[] }> {
  const gate = await requireHeadCoachOfTeam(teamId);
  if (!gate.ok) return { success: false, error: gate.error };

  const admin = createAdminClient();

  // Everyone who asked to join this program…
  const { data: candidates, error: candidatesError } = await admin
    .from('golf_coaches')
    .select('id, full_name, email, created_at')
    .eq('organization_id', gate.organizationId)
    .eq('onboarding_completed', false)
    .order('created_at', { ascending: true });

  if (candidatesError) {
    await logServerError(
      `[listPendingAssistantCoaches] candidate read failed: ${describeError(candidatesError)}`,
      { action: 'teams.listPendingAssistantCoaches', featureArea: 'teams' },
      'warning',
    );
    return { success: false, error: 'We could not load pending requests.' };
  }

  const ids = (candidates ?? []).map((c) => c.id);
  if (ids.length === 0) return { success: true, pending: [] };

  // …minus anyone who already holds staff anywhere. Holding a staff row is the
  // definition of "already in", so this is the same predicate the access
  // helpers use rather than a parallel notion of pending that could drift.
  const { data: staffed, error: staffedError } = await admin
    .from('golf_team_coach_staff')
    .select('coach_id')
    .in('coach_id', ids);

  if (staffedError) {
    await logServerError(
      `[listPendingAssistantCoaches] staff read failed: ${describeError(staffedError)}`,
      { action: 'teams.listPendingAssistantCoaches', featureArea: 'teams' },
      'warning',
    );
    return { success: false, error: 'We could not load pending requests.' };
  }

  const attached = new Set((staffed ?? []).map((row) => row.coach_id));

  return {
    success: true,
    pending: (candidates ?? [])
      .filter((c) => !attached.has(c.id) && c.id !== gate.coachId)
      .map((c) => ({
        coachId: c.id,
        fullName: c.full_name,
        email: c.email,
        requestedAt: c.created_at,
      })),
  };
}

const observedListPendingAssistantCoaches = withAdminObserved(
  'listPendingAssistantCoaches',
  { sport: 'golf', feature: 'join_team_flow', demoSafe: true },
  listPendingAssistantCoachesImpl,
);

export async function listPendingAssistantCoaches(
  teamId: string,
): Promise<{ success: boolean; error?: string; pending?: PendingAssistantCoach[] }> {
  return observedListPendingAssistantCoaches(teamId);
}

/**
 * A coach id is a PENDING request only when it is in the head coach's program,
 * is not the head coach, has not finished onboarding, and holds no staff row
 * anywhere: the same predicate listPendingAssistantCoaches shows. Approve and
 * decline both take a bare coach id from the browser, so without this an
 * approve could rewrite an existing head coach's staff row down to
 * assistant_coach, and a decline could detach any coach in the program.
 */
async function loadPendingCandidate(
  admin: ReturnType<typeof createAdminClient>,
  coachId: string,
  gate: { coachId: string; organizationId: string },
  action: string,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const { data: candidate, error: candidateError } = await admin
    .from('golf_coaches')
    .select('id, organization_id, onboarding_completed')
    .eq('id', coachId)
    .maybeSingle();

  if (candidateError || !candidate) return { ok: false, error: 'That request no longer exists.' };
  if (candidate.organization_id !== gate.organizationId) {
    return { ok: false, error: 'That request is not part of your program.' };
  }
  if (candidate.id === gate.coachId || candidate.onboarding_completed) {
    return { ok: false, error: 'That request no longer exists.' };
  }

  const { data: staffed, error: staffedError } = await admin
    .from('golf_team_coach_staff')
    .select('coach_id')
    .eq('coach_id', coachId)
    .limit(1);

  if (staffedError) {
    await logServerError(
      `[${action}] staff read failed: ${describeError(staffedError)}`,
      { action: `teams.${action}`, featureArea: 'teams' },
      'warning',
    );
    return { ok: false, error: 'We could not verify that request just now.' };
  }
  if ((staffed ?? []).length > 0) return { ok: false, error: 'That coach is already on staff.' };

  return { ok: true };
}

async function approvePendingAssistantCoachImpl(
  coachId: string,
  teamId: string,
): Promise<{ success: boolean; error?: string }> {
  const gate = await requireHeadCoachOfTeam(teamId);
  if (!gate.ok) return { success: false, error: gate.error };

  const admin = createAdminClient();

  // Re-check the request belongs to this head coach's own program and is still
  // pending. Without it, a head coach could pass any coach id and attach a
  // stranger, or rewrite a co-head coach's staff row down to assistant.
  const pending = await loadPendingCandidate(admin, coachId, gate, 'approvePendingAssistantCoach');
  if (!pending.ok) return { success: false, error: pending.error };

  // ALWAYS 'assistant_coach'. This action cannot mint a head coach — promoting
  // someone to head coach stays with createStaffInvite's admin role, which
  // requires deliberately choosing "Program admin".
  const { error: staffError } = await admin
    .from('golf_team_coach_staff')
    .upsert(
      { team_id: teamId, coach_id: coachId, role: 'assistant_coach', is_primary: false },
      { onConflict: 'team_id,coach_id' },
    );

  if (staffError) {
    await logServerError(
      `[approvePendingAssistantCoach] staff insert failed: ${describeError(staffError)}`,
      { action: 'teams.approvePendingAssistantCoach', featureArea: 'teams' },
      'warning',
    );
    return { success: false, error: 'We could not approve that request.' };
  }

  // APPROVAL IS THEIR ONBOARDING — say so in the row.
  //
  // This step did not exist, and its absence made approval actively harmful.
  // `createPendingAssistantCoach` writes `onboarding_completed: false`; five
  // separate entry points then read `!onboarding_completed` and sent the
  // account to '/golf/coach', which is NEW-PROGRAM onboarding. So the moment a
  // head coach approved an assistant, that assistant's next login walked them
  // into the school-details wizard, and finishing it overwrote their
  // organization_id and detached them from the program that had just accepted
  // them. Being approved was worse than being ignored.
  //
  // Those entry points now key on the staff row instead (see
  // lib/golf/coach-entry-path.ts), so this write is no longer load-bearing for
  // routing. It is still correct: the flag means "this account needs no
  // further setup", and after approval that is true. Both layers agree, and
  // neither depends on the other being right.
  //
  // Logged rather than failed: the staff row above is the grant, and it landed.
  // Refusing the approval now would leave access granted and the caller told it
  // was refused, which is the worse of the two outcomes.
  const { error: flagError } = await admin
    .from('golf_coaches')
    .update({ onboarding_completed: true })
    .eq('id', coachId);

  if (flagError) {
    await logServerError(
      `[approvePendingAssistantCoach] approved coach ${coachId} but could not clear onboarding_completed: ${describeError(flagError)}`,
      { action: 'teams.approvePendingAssistantCoach', featureArea: 'teams' },
      'warning',
    );
  }

  // Tell them they're in. They have been sitting on a page that says "reload to
  // check"; a notification is the difference between joining the team and
  // discovering later that they had.
  try {
    const { data: approved, error: approvedError } = await admin
      .from('golf_coaches')
      .select('user_id, full_name')
      .eq('id', coachId)
      .maybeSingle();
    const { data: team, error: teamReadError } = await admin
      .from('golf_teams')
      .select('name')
      .eq('id', teamId)
      .maybeSingle();

    // Best-effort notification — on a failed read, skip rather than address
    // a notification from partial data.
    if (!approvedError && !teamReadError && approved?.user_id) {
      const { error: notifyError } = await fromUntyped(admin, 'notifications').insert({
        user_id: approved.user_id,
        // Same enum constraint as the request notification above.
        type: 'team_join_approved' as const,
        title: "You're on the team",
        body: `You were approved as an assistant coach for ${team?.name ?? 'your team'}.`,
        action_url: '/golf/dashboard',
        data: { team_id: teamId, team_name: team?.name ?? null },
        read: false,
      });
      if (notifyError) {
        await logServerError(
          `[approvePendingAssistantCoach] approval notification insert failed: ${describeError(notifyError)}`,
          { action: 'teams.approvePendingAssistantCoach', featureArea: 'teams' },
          'warning',
        );
      }
      const teamName = team?.name ?? 'your team';
      await sendTeamApproval(admin, { userId: approved.user_id, teamName, as: 'coach', action: 'teams.approvePendingAssistantCoach' });
      await tellOtherCoaches(admin, {
        team: { id: teamId, name: teamName },
        except: [approved.user_id, gate.userId],
        title: 'New coach on staff',
        body: `${approved.full_name?.trim() || 'A new coach'} joined ${teamName} as an assistant coach.`,
        action: 'teams.approvePendingAssistantCoach',
      });
    }
  } catch (error) {
    await logServerError(
      `[approvePendingAssistantCoach] approval notification step threw: ${describeError(error)}`,
      { action: 'teams.approvePendingAssistantCoach', featureArea: 'teams' },
      'warning',
    );
  }

  // Clubhouse addresses: the old Fairway ones only redirect now (GAP-R-14).
  revalidatePath('/golf/dashboard/settings');
  revalidatePath('/golf/dashboard');
  revalidatePath('/golf/coach/pending');
  return { success: true };
}

const observedApprovePendingAssistantCoach = withAdminObserved(
  'approvePendingAssistantCoach',
  { sport: 'golf', feature: 'join_team_flow' },
  approvePendingAssistantCoachImpl,
);

export async function approvePendingAssistantCoach(
  coachId: string,
  teamId: string,
): Promise<{ success: boolean; error?: string }> {
  return observedApprovePendingAssistantCoach(coachId, teamId);
}

async function declinePendingAssistantCoachImpl(
  coachId: string,
  teamId: string,
): Promise<{ success: boolean; error?: string }> {
  const gate = await requireHeadCoachOfTeam(teamId);
  if (!gate.ok) return { success: false, error: gate.error };

  const admin = createAdminClient();

  // Only a still-pending request can be declined: never a coach who is already
  // on staff, and never the head coach themselves.
  const pending = await loadPendingCandidate(admin, coachId, gate, 'declinePendingAssistantCoach');
  if (!pending.ok) return { success: false, error: pending.error };

  // Detach rather than delete. The person still has working credentials — they
  // simply are not attached to this program — so declining never destroys an
  // account, and a mistaken decline costs one re-request instead of a support
  // ticket.
  const { error: detachError } = await admin
    .from('golf_coaches')
    .update({ organization_id: null })
    .eq('id', coachId);

  if (detachError) {
    await logServerError(
      `[declinePendingAssistantCoach] detach failed: ${describeError(detachError)}`,
      { action: 'teams.declinePendingAssistantCoach', featureArea: 'teams' },
      'warning',
    );
    return { success: false, error: 'We could not decline that request.' };
  }

  // Clubhouse addresses: the old Fairway ones only redirect now (GAP-R-14).
  revalidatePath('/golf/dashboard/settings');
  return { success: true };
}

const observedDeclinePendingAssistantCoach = withAdminObserved(
  'declinePendingAssistantCoach',
  { sport: 'golf', feature: 'join_team_flow' },
  declinePendingAssistantCoachImpl,
);

export async function declinePendingAssistantCoach(
  coachId: string,
  teamId: string,
): Promise<{ success: boolean; error?: string }> {
  return observedDeclinePendingAssistantCoach(coachId, teamId);
}

/* -------------------------------------------------------------------------- */
/* Changing the staff: a coach's role, taking one off, and open invites        */
/* -------------------------------------------------------------------------- */

const STAFF_CHANGE_NOT_READY = "Changing the staff isn't ready yet. Nothing was changed.";

/** What the database says when it refuses a staff change (20261223235000_golf_staff_changes.sql), in the coach's words. */
function staffChangeRefusal(error: { code?: string; message?: string }): string | null {
  if (error.code === 'PGRST202' || error.code === '42883') return STAFF_CHANGE_NOT_READY;
  if (error.message?.includes('staff_change_self')) return "You can't change your own place on the staff. Another head coach can.";
  if (error.message?.includes('staff_change_forbidden')) return 'Only a head coach of this team can do that.';
  if (error.message?.includes('staff_change_not_on_staff')) return "They're no longer on this team's staff.";
  return null;
}

/**
 * Both changes run as the signed-in coach: the database checks who they are, after waiting its turn, so two head coaches
 * who remove each other at once can't leave a team with none. The team's other coaches are told once it has happened.
 */
async function changeStaff(
  teamId: string,
  coachId: string,
  change: { fn: 'golf_team_set_coach_role'; role: 'head_coach' | 'assistant_coach' } | { fn: 'golf_team_remove_coach' },
  action: string,
): Promise<{ success: boolean; error?: string }> {
  const gate = await requireHeadCoachOfTeam(teamId);
  if (!gate.ok) return { success: false, error: gate.error };

  const where = { action, featureArea: 'teams' };
  const admin = createAdminClient();
  // Read first: once off the staff, nothing ties them to this team.
  const [who, team] = await Promise.all([
    admin.from('golf_coaches').select('user_id, full_name').eq('id', coachId).maybeSingle(),
    admin.from('golf_teams').select('name').eq('id', teamId).maybeSingle(),
  ]);
  const nameError = who.error ?? team.error;
  if (nameError) await logServerError(`staff change: name read failed: ${describeError(nameError)}`, where, 'warning');

  const supabase = await createClient();
  // Not in the generated types until 20261223235000 is applied.
  const call = supabase as unknown as {
    rpc: (name: string, args: Record<string, string>) => PromiseLike<{ error: { code?: string; message?: string } | null }>;
  };
  const { error } = await call.rpc(change.fn, {
    p_team_id: teamId,
    p_coach_id: coachId,
    ...(change.fn === 'golf_team_set_coach_role' ? { p_role: change.role } : {}),
  });
  if (error) {
    const refusal = staffChangeRefusal(error);
    if (refusal) return { success: false, error: refusal };
    await logServerError(`staff change failed: ${describeError(error)}`, where);
    return { success: false, error: 'That didn’t go through. Check the staff list, then try again.' };
  }

  const name = who.data?.full_name?.trim() || 'A coach';
  const teamName = team.data?.name ?? 'your team';
  const removed = change.fn === 'golf_team_remove_coach';
  await tellOtherCoaches(admin, {
    team: { id: teamId, name: teamName },
    except: [gate.userId, ...(removed && who.data?.user_id ? [who.data.user_id] : [])],
    title: removed ? 'A coach left the staff' : 'Staff role changed',
    body: removed
      ? `${name} is no longer on the staff of ${teamName}.`
      : `${name} is now ${change.role === 'head_coach' ? 'a head coach' : 'an assistant coach'} of ${teamName}.`,
    action,
  });

  revalidatePath('/golf/dashboard/settings');
  revalidatePath('/golf/dashboard');
  return { success: true };
}

async function setTeamCoachRoleImpl(
  coachId: string,
  teamId: string,
  role: 'head_coach' | 'assistant_coach',
): Promise<{ success: boolean; error?: string }> {
  if (role !== 'head_coach' && role !== 'assistant_coach') return { success: false, error: 'Unknown role' };
  return changeStaff(teamId, coachId, { fn: 'golf_team_set_coach_role', role }, 'teams.setTeamCoachRole');
}

const observedSetTeamCoachRole = withAdminObserved(
  'setTeamCoachRole',
  { sport: 'golf', feature: 'join_team_flow', demoSafe: true },
  setTeamCoachRoleImpl,
);

/** A head coach makes another coach of the team a head coach or an assistant. */
export async function setTeamCoachRole(
  coachId: string,
  teamId: string,
  role: 'head_coach' | 'assistant_coach',
): Promise<{ success: boolean; error?: string }> {
  return observedSetTeamCoachRole(coachId, teamId, role);
}

async function removeTeamCoachImpl(coachId: string, teamId: string): Promise<{ success: boolean; error?: string }> {
  return changeStaff(teamId, coachId, { fn: 'golf_team_remove_coach' }, 'teams.removeTeamCoach');
}

const observedRemoveTeamCoach = withAdminObserved(
  'removeTeamCoach',
  { sport: 'golf', feature: 'join_team_flow', demoSafe: true },
  removeTeamCoachImpl,
);

/** A head coach takes another coach off the team's staff. Nothing that coach added is deleted. */
export async function removeTeamCoach(coachId: string, teamId: string): Promise<{ success: boolean; error?: string }> {
  return observedRemoveTeamCoach(coachId, teamId);
}

export interface OpenStaffInvite {
  code: string;
  role: StaffInviteRole;
  expiresAt: string;
}

async function listOpenStaffInvitesImpl(
  teamId: string,
): Promise<{ success: boolean; error?: string; invites?: OpenStaffInvite[] }> {
  const gate = await requireHeadCoachOfTeam(teamId);
  if (!gate.ok) return { success: false, error: gate.error };

  const where = { action: 'teams.listOpenStaffInvites', featureArea: 'teams' };
  const failed = { success: false, error: 'Could not load the open invites. Please try again.' };
  const admin = createAdminClient();
  const { data: rows, error } = await admin
    .from('golf_staff_invite_codes')
    .select('code, token, role, expires_at')
    .eq('team_id', teamId)
    .gt('expires_at', new Date().toISOString())
    .order('created_at', { ascending: false });
  if (error) {
    await logServerError(`open staff invites read failed: ${describeError(error)}`, where, 'warning');
    return failed;
  }

  // The token stays here: the code is all a coach needs to tell their invites apart.
  const open = (rows ?? []).flatMap((row) => {
    const verified = verifyStaffInvite(row.token);
    return verified.ok ? [{ nonce: verified.payload.n, invite: { code: row.code, role: verified.payload.r, expiresAt: row.expires_at } }] : [];
  });
  if (open.length === 0) return { success: true, invites: [] };

  const { data: spent, error: spentError } = await admin
    .from('golf_staff_invite_redemptions')
    .select('nonce')
    .in('nonce', open.map((o) => o.nonce));
  if (spentError) {
    await logServerError(`staff invite redemptions read failed: ${describeError(spentError)}`, where, 'warning');
    return failed;
  }
  const used = new Set((spent ?? []).map((r) => r.nonce));
  return { success: true, invites: open.filter((o) => !used.has(o.nonce)).map((o) => o.invite) };
}

const observedListOpenStaffInvites = withAdminObserved(
  'listOpenStaffInvites',
  { sport: 'golf', feature: 'join_team_flow', observeSoftFailures: false },
  listOpenStaffInvitesImpl,
);

/** The team's staff invites that still work: not used, not cancelled, not run out. Head coach only. */
export async function listOpenStaffInvites(
  teamId: string,
): Promise<{ success: boolean; error?: string; invites?: OpenStaffInvite[] }> {
  return observedListOpenStaffInvites(teamId);
}

async function cancelStaffInviteImpl(code: string, teamId: string): Promise<{ success: boolean; error?: string }> {
  const gate = await requireHeadCoachOfTeam(teamId);
  if (!gate.ok) return { success: false, error: gate.error };

  const where = { action: 'teams.cancelStaffInvite', featureArea: 'teams' };
  const admin = createAdminClient();
  const { data: row, error } = await admin
    .from('golf_staff_invite_codes')
    .select('token')
    .eq('code', code)
    .eq('team_id', teamId)
    .maybeSingle();
  if (error) {
    await logServerError(`cancel staff invite: read failed: ${describeError(error)}`, where, 'warning');
    return { success: false, error: 'The invite still works. Please try again.' };
  }
  if (!row) return { success: false, error: 'That invite is not one of this team\'s.' };

  const verified = verifyStaffInvite(row.token);
  // Run out already: there is nothing left to stop.
  if (!verified.ok && verified.reason === 'expired') return { success: true };
  if (!verified.ok) return { success: false, error: 'Staff invites are unavailable right now.' };

  // Spent, with nobody written down as having used it: the code and the link both check this before they let anyone in.
  const { error: spendError } = await admin.from('golf_staff_invite_redemptions').insert({
    nonce: verified.payload.n,
    team_id: verified.payload.t,
    organization_id: verified.payload.o,
    role: verified.payload.r,
  });
  if (spendError?.code === '23505') {
    const { data: spent, error: spentError } = await admin
      .from('golf_staff_invite_redemptions')
      .select('redeemed_by')
      .eq('nonce', verified.payload.n)
      .maybeSingle();
    if (spentError) await logServerError(`cancel staff invite: redemption read failed: ${describeError(spentError)}`, where, 'warning');
    // Cancelled twice is cancelled; used is not, and the head coach has to know someone got in.
    if (spent && !spent.redeemed_by) return { success: true };
    return { success: false, error: 'Someone already joined with it. Check your coaching staff.' };
  }
  if (spendError) {
    await logServerError(`cancel staff invite failed: ${describeError(spendError)}`, where);
    return { success: false, error: 'The invite still works. Please try again.' };
  }
  revalidatePath('/golf/dashboard/settings');
  return { success: true };
}

const observedCancelStaffInvite = withAdminObserved(
  'cancelStaffInvite',
  { sport: 'golf', feature: 'join_team_flow', demoSafe: true },
  cancelStaffInviteImpl,
);

/** A head coach stops one of the team's open staff invites: its code and its link stop working. */
export async function cancelStaffInvite(code: string, teamId: string): Promise<{ success: boolean; error?: string }> {
  return observedCancelStaffInvite(code, teamId);
}
