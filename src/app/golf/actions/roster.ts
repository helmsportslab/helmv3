'use server';

import { createClient } from '@/lib/supabase/server';
import { revalidatePath } from 'next/cache';
import { updateTag } from '@/lib/cache/safe-update-tag';
import { CACHE_TAGS } from '@/lib/cache/tags';
import { logServerError, logServerEvent } from '@/lib/server-error-logger';
import { resolveCoachTeamIdWithCookie } from '@/lib/golf/resolve-team-server';
import { withAdminObserved } from '@/lib/admin/observed-action';
import { withGolfAction } from '@/lib/golf/with-golf-action';
import { describeError } from '@/lib/utils/describe-error';
import { tellPlayerOffTeam } from '@/lib/golf/team-removal-notice';
import { readPlayerPrivateFields } from '@/lib/golf/player-private-fields';

// ============================================================================
// TYPES
// ============================================================================

interface RosterActionResult {
  success: boolean;
  error?: string;
  code?: string;
}

// ============================================================================
// HELPER FUNCTIONS
// ============================================================================

/**
 * Get team_id for a coach via organization lookup.
 * Note: golf_coaches doesn't have team_id directly - we get it from golf_teams via organization_id.
 * Delegates to the shared deterministic resolver (never throws on orgs with >1 team).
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

// ============================================================================
// ROSTER OPERATIONS
// ============================================================================

/**
 * Removes a player from the team by deleting their golf_team_members record.
 * Does NOT delete the player account, just removes them from the team.
 *
 * Authorization:
 * - Must be authenticated
 * - Must be a coach
 * - Coach must have a team
 * - Player must be on coach's team
 */
async function removePlayerFromTeamImpl(playerId: string): Promise<RosterActionResult> {
  const supabase = await createClient();

  // 1. Verify user is authenticated
  const { data: { user }, error: userError } = await supabase.auth.getUser();
  if (userError || !user) {
    return { success: false, error: 'Not authenticated' };
  }

  // 2. Verify user is a coach and get team_id via organization
  const { data: coach, error: coachError } = await supabase
    .from('golf_coaches')
    .select('id, organization_id')
    .eq('user_id', user.id)
    .maybeSingle();

  if (coachError || !coach) {
    return { success: false, error: 'Only coaches can remove players' };
  }

  const teamId = await getCoachTeamId(supabase, coach.organization_id, coach.id);
  if (!teamId) {
    return { success: false, error: 'You must have a team to remove players' };
  }

  // 3. Verify player is on coach's team via golf_team_members
  const { data: membership, error: memberError } = await supabase
    .from('golf_team_members')
    .select('id')
    .eq('player_id', playerId)
    .eq('team_id', teamId)
    .maybeSingle();

  if (memberError || !membership) {
    return { success: false, error: 'Player is not on your team' };
  }

  // Read the names BEFORE the delete — afterwards the membership row is gone
  // and the log could only name ids.
  const { data: removedPlayer } = await supabase
    .from('golf_players')
    .select('first_name, last_name, user_id')
    .eq('id', playerId)
    .maybeSingle();
  const { data: fromTeam } = await supabase
    .from('golf_teams')
    .select('name')
    .eq('id', teamId)
    .maybeSingle();

  // 4. Remove player from team (delete team membership). The removed row is read back: a delete that takes nothing off
  // (another coach just did it, or the database refused quietly) returns no error, and must not be logged or announced.
  const { data: removed, error: deleteError } = await supabase
    .from('golf_team_members')
    .delete()
    .eq('player_id', playerId)
    .eq('team_id', teamId)
    .select('id');

  if (deleteError) {
    // A database lifecycle guard deliberately blocks this delete while the
    // player has a recoverable in-progress round.  Returning the generic
    // retry copy hid that safety outcome behind a "Server trace error" and
    // encouraged coaches to keep retrying a request that must not succeed.
    if (
      deleteError.code === '55000' &&
      /saved (qualifier )?round/i.test(deleteError.message ?? '')
    ) {
      await logServerError(
        `Roster removal protected an in-progress round: ${describeError(deleteError)}`,
        { action: 'roster.removePlayerFromTeam' },
        'warning',
      );
      return {
        success: false,
        error: 'This player has a saved in-progress round. Have them finish or discard it before removing them from the team.',
        code: 'active_round_in_progress',
      };
    }

    await logServerError(`Failed to remove player from team: ${describeError(deleteError)}`, { action: 'roster.removePlayerFromTeam' });
    return { success: false, error: 'Failed to remove player. Please try again.' };
  }

  if (!removed?.length) {
    const { data: still, error: stillError } = await supabase
      .from('golf_team_members')
      .select('id')
      .eq('player_id', playerId)
      .eq('team_id', teamId)
      .maybeSingle();
    if (still || stillError) {
      await logServerError('Removing a player from a team took nothing off', { action: 'roster.removePlayerFromTeam' });
      return { success: false, error: 'Failed to remove player. Please try again.' };
    }
    // Another coach took them off a moment ago: their removal was logged and the player told then.
    revalidatePath('/golf/dashboard');
    revalidatePath('/golf/dashboard/roster');
    updateTag(CACHE_TAGS.DASHBOARD);
    updateTag(CACHE_TAGS.ROSTER);
    return { success: true };
  }

  // 5. Record WHO removed WHOM, and from where.
  //
  // Only FAILED actions were logged, so a successful removal left no trace at
  // all. On 2026-08-05 two real Shenandoah players vanished from a roster and
  // neither the coach nor the founder could tell from admin_events who had
  // done it or when — there was simply nothing to read. A destructive action
  // that succeeds silently is the one you most need a record of.
  //
  // logServerEvent (info), not logServerError: this is an audit trail of a
  // legitimate coach action, not an incident. It must not page anyone.
  const removedName = removedPlayer
    ? `${removedPlayer.first_name ?? ''} ${removedPlayer.last_name ?? ''}`.trim() || playerId
    : playerId;
  await logServerEvent(
    `Coach ${user.email ?? coach.id} removed ${removedName} (${playerId}) from ${fromTeam?.name ?? teamId}`,
    { action: 'roster.removePlayerFromTeam', featureArea: 'roster' },
  ).catch(() => {});

  // 6. Tell the player, once, now that it is saved (MSG-C20). A failure is logged inside and never undoes the removal.
  await tellPlayerOffTeam({ userId: removedPlayer?.user_id ?? null, teamId, teamName: fromTeam?.name ?? null });

  // 7. Revalidate relevant paths
  revalidatePath('/golf/dashboard');
  revalidatePath('/golf/dashboard/roster');
  updateTag(CACHE_TAGS.DASHBOARD);
  updateTag(CACHE_TAGS.ROSTER);

  return { success: true };
}

// withGolfAction is the centralized classify -> RLS-denial-capture ->
// log sequence (see src/lib/golf/with-golf-action.ts). It has no
// auth/demo-context layer of its own, so it is nested INSIDE
// withAdminObserved rather than replacing it: withAdminObserved still runs
// the demoSafe gate (assertGolfDemoWritable) and the request-context scope
// BEFORE this ever runs, and its own catch already excludes
// GolfDemoReadOnlyError from logging — nesting in this order means that
// error class never reaches withGolfAction's classifier at all, so it can
// never be misclassified as an unexpected 'error' or paged to Sentry.
// `observeSoftFailures: false` on the outer wrapper hands the
// `{ success: false }` soft-failure observation to withGolfAction instead,
// so a single failure is recorded once, not twice.
const golfActionRemovePlayerFromTeam = withGolfAction(
  'removePlayerFromTeam',
  {
    featureArea: 'golf-roster',
    feature: 'roster_management',
    rlsContext: { table: 'golf_team_members', verb: 'delete' },
    contextFrom: (playerId: string) => ({ playerId }),
    // removePlayerFromTeamImpl never throws in normal operation (every
    // failure path already returns a RosterActionResult) — toErrorResult is
    // defense in depth for a genuinely unexpected exception, so a bug can no
    // longer propagate a raw/unsanitized error out of this action.
    toErrorResult: (message, code) => ({ success: false, error: message, code: code ?? undefined }),
  },
  removePlayerFromTeamImpl,
);

const observedRemovePlayerFromTeam = withAdminObserved(
  'removePlayerFromTeam',
  { demoSafe: true, sport: 'golf', feature: 'roster_management', observeSoftFailures: false },
  golfActionRemovePlayerFromTeam,
);

export async function removePlayerFromTeam(playerId: string): Promise<RosterActionResult> {
  return observedRemovePlayerFromTeam(playerId);
}

/**
 * Get all players on the coach's team
 *
 * Authorization:
 * - Must be authenticated
 * - Must be a coach with a team
 */
async function getTeamPlayersImpl(): Promise<{
  success: boolean;
  data?: Array<{
    id: string;
    first_name: string | null;
    last_name: string | null;
    email: string | null;
    status: string | null;
    handicap: number | null;
    avatar_url: string | null;
  }>;
  error?: string;
}> {
  const supabase = await createClient();

  // 1. Verify user is authenticated
  const { data: { user }, error: userError } = await supabase.auth.getUser();
  if (userError || !user) {
    return { success: false, error: 'Not authenticated' };
  }

  // 2. Verify user is a coach and get team_id via organization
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
    return { success: true, data: [] };
  }

  // 3. Get all players on the team via golf_team_members
  const { data: teamMembers, error: membersError } = await supabase
    .from('golf_team_members')
    .select('player_id, status')
    .eq('team_id', teamId);

  if (membersError) {
    await logServerError(`Failed to fetch team members: ${describeError(membersError)}`, { action: 'roster.getTeamPlayers' });
    return { success: false, error: 'Failed to load roster' };
  }

  if (!teamMembers || teamMembers.length === 0) {
    return { success: true, data: [] };
  }

  // 4. Get player details
  const playerIds = teamMembers.map(m => m.player_id);
  const { data: players, error: playersError } = await supabase
    .from('golf_players')
    .select('id, first_name, last_name, handicap, avatar_url')
    .in('id', playerIds)
    .order('last_name', { ascending: true });

  if (playersError) {
    await logServerError(`Failed to fetch team players: ${describeError(playersError)}`, { action: 'roster.getTeamPlayers' });
    return { success: false, error: 'Failed to load roster' };
  }

  // 5. Merge player data with membership status
  // E-mail through golf_player_private_fields: not readable from the table by a signed-in session (security review 2026-11-11,
  // finding 1). A failed read leaves it blank rather than failing the roster.
  const contacts = await readPlayerPrivateFields(supabase, playerIds);
  if (contacts.error) {
    await logServerError(`getTeamPlayers: contact read failed: ${contacts.error.message}`, { action: 'roster.getTeamPlayers.contacts' }, 'warning');
  }
  const memberStatusMap = new Map(teamMembers.map(m => [m.player_id, m.status]));
  const result = (players || []).map(player => ({
    ...player,
    email: contacts.data.get(player.id)?.email ?? null,
    status: memberStatusMap.get(player.id) ?? null,
  }));

  return { success: true, data: result };
}

const observedGetTeamPlayers = withAdminObserved(
  'getTeamPlayers',
  { sport: 'golf', feature: 'roster_management' },
  getTeamPlayersImpl,
);

export async function getTeamPlayers(): Promise<{
  success: boolean;
  data?: Array<{
    id: string;
    first_name: string | null;
    last_name: string | null;
    email: string | null;
    status: string | null;
    handicap: number | null;
    avatar_url: string | null;
  }>;
  error?: string;
}> {
  return observedGetTeamPlayers();
}

// NOTE: updatePlayerStatus is in golf.ts
// import { updatePlayerStatus } from '@/app/golf/actions/team-management';
