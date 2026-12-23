import { ClubhouseJoinInvalidRoute, ClubhouseJoinTeamRoute, ClubhouseJoinUncheckedRoute } from '@/clubhouse/routes/auth';
import { createClient } from '@/lib/supabase/server';
import { logServerError } from '@/lib/server-error-logger';
import { describeError } from '@/lib/utils/describe-error';
import { isAuthSessionMissingError } from '@supabase/supabase-js';
import { isRefreshDiscardedError, isTransientAuthError } from '@/lib/auth/resilient-get-user';
import { redirect } from 'next/navigation';
import { resolveGolfCoachEntry } from '@/lib/golf/coach-entry-path';
import { cleanCode } from '@/clubhouse/screens/onboard/logic';
import { currentSeasonLabel } from '@/clubhouse/data/season';

function safeDecode(s: string): string {
  try {
    return decodeURIComponent(s);
  } catch {
    return s;
  }
}

export const metadata = {
  title: 'Join a team',
  description: 'Join a golf team',
};

interface PageProps {
  params: Promise<{ code: string }>;
}

export default async function GolfJoinTeamPage({ params }: PageProps) {
  const { code: rawCode } = await params;
  // The address is whatever was pasted: any case, spaces and dashes, even a stray "&" or "?". The code is its letters and
  // numbers, so it can never add a parameter to the redirects below or reach the lookup as anything but a code.
  const code = cleanCode(safeDecode(rawCode));
  const supabase = await createClient();

  // Check if user is authenticated
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  // No session at all is a signed-out visitor. Any other auth error is read and logged: an auth server that is down or
  // slow is a check that could not run (CH-15291), not a sign-out that sends a signed-in player to make a new account.
  // A session the auth server ruled invalid is signed out, as before, but no longer silently.
  if (authError && !isAuthSessionMissingError(authError)) {
    const outage = isTransientAuthError(authError) || isRefreshDiscardedError(authError);
    await logServerError(
      `[golf join] the session check failed${outage ? '' : '; treated as signed out'}: ${describeError(authError)}`,
      { action: 'golf.join.auth', featureArea: 'auth' },
      outage ? 'error' : 'warning',
    );
    if (outage) return <ClubhouseJoinUncheckedRoute />;
  }
  if (!user) {
    // Redirect to signup with return URL
    redirect(`/golf/signup?returnTo=${encodeURIComponent(`/golf/join/${code}`)}`);
  }

  // A coach can't "join" a team as a player. If this user is a coach, do NOT
  // push them through player onboarding — that path calls ensurePlayerRecord()
  // and would create a stray golf_players row. Send coaches to their own home
  // instead (dashboard if onboarded, coach onboarding otherwise).
  const { data: coach, error: coachError } = await supabase
    .from('golf_coaches')
    .select('id, onboarding_completed')
    .eq('user_id', user.id)
    .maybeSingle();

  // The `error` is READ, and this one fails CLOSED. Discarded, a failed read
  // left `coach` null, so the guard the comment above describes silently did
  // not fire: a coach clicking a team invite was walked through PLAYER
  // onboarding, which calls ensurePlayerRecord() and writes a golf_players row
  // for someone who is not a player. That is a row written on the strength of a
  // read that never succeeded, and it is not self-correcting.
  //
  // `.maybeSingle()` reports "this user has no coach row" as
  // { data: null, error: null }, so a genuine non-coach is unaffected.
  if (coachError) {
    await logServerError(
      `[golf join] coach identity read failed for user ${user.id}; refusing to route rather than risk creating a stray player record: ${describeError(coachError)}`,
      { action: 'golf.join.resolveIdentity', featureArea: 'teams' },
    );
    throw new Error('Failed to resolve your account');
  }

  if (coach) {
    // `onboarding_completed ? dashboard : '/golf/coach'` was wrong for the two
    // account shapes that carry the flag false while already belonging to a
    // program — a pending assistant and an approved one. '/golf/coach' is
    // new-program onboarding, and completing it detaches them from that
    // program. An assistant clicking the same team link their players use is
    // exactly how this got hit. See lib/golf/coach-entry-path.ts.
    const entry = await resolveGolfCoachEntry(user.id);
    redirect(entry.path);
  }

  // Resolve the code BEFORE deciding where to send anyone.
  //
  // This lookup used to sit BELOW the not-yet-onboarded redirect, which made
  // the "Invalid Invite Code" screen further down dead code for every new
  // player: they were bounced to onboarding at the redirect and the code was
  // never checked. They then completed four onboarding steps, the auto-join
  // quietly failed on the bad code, and they were shown a celebration screen
  // telling them to go see their team. Checking first is both cheaper and
  // kinder — a mistyped or expired link now fails immediately, while the person
  // still has the coach's message open, instead of twenty screens later.
  //
  // #1257 — this used to be a direct `.eq('join_code', …)` against golf_teams,
  // which only worked because a policy read `USING (join_code IS NOT NULL)`.
  // Policies are OR'd, so that made EVERY team row and EVERY join code readable
  // by any signed-in user. A USING clause cannot express "the one team matching
  // the code I typed" — it can only widen visibility — so the lookup moved into
  // a SECURITY DEFINER function that resolves the single match and, by design,
  // does not return join_code at all.
  const normalizedCode = code;
  const { data: teamRows, error: teamError } = await supabase
    .rpc('golf_team_by_join_code', { p_code: normalizedCode });

  const team = Array.isArray(teamRows) ? teamRows[0] : teamRows;

  // Get golf player record
  const { data: player, error: playerError } = await supabase
    .from('golf_players')
    .select('id, first_name, last_name, graduation_year, onboarding_completed')
    .eq('user_id', user.id)
    .maybeSingle();

  // Same class: a failed read made an EXISTING player look brand new and sent
  // them back through onboarding. A genuine first-timer still arrives here with
  // { data: null, error: null } and takes that path correctly.
  if (playerError) {
    await logServerError(
      `[golf join] player identity read failed for user ${user.id}; refusing to route rather than send an existing player back through onboarding: ${describeError(playerError)}`,
      { action: 'golf.join.resolveIdentity', featureArea: 'teams' },
    );
    throw new Error('Failed to resolve your account');
  }

  // A lookup that failed is not a code that names no team (CH-15291): "That code doesn't match a team" would send a
  // player with a good code back to their coach. It is logged and the page says it couldn't check, with Try again.
  // A code too short to be one is wrong whatever the lookup did.
  if (teamError && code.length >= 4) {
    await logServerError(`[golf join] the team code lookup failed for user ${user.id}: ${describeError(teamError)}`, {
      action: 'golf.join.lookup',
      featureArea: 'teams',
    });
    return <ClubhouseJoinUncheckedRoute />;
  }

  if (!team || code.length < 4) {
    // Everything above, and what is decided, is read before anything is drawn.
    return <ClubhouseJoinInvalidRoute />;
  }

  // The code is now known to resolve, so it is safe to carry into onboarding.
  // This redirect used to sit ABOVE the lookup, which is what made the
  // "Invalid Invite Code" screen unreachable for anyone who was not already
  // onboarded — the exact population an invite link is for.
  if (!player || !player.onboarding_completed) {
    // User is logged in but hasn't completed player onboarding
    // Store the join code so they can auto-join after onboarding
    redirect(`/golf/player?joinCode=${encodeURIComponent(code)}`);
  }

  // Only a player on another team is told to leave it first (login-14). A read that failed says nothing here: the join
  // itself still checks, and answers in its own words.
  const { data: place, error: placeError } = await supabase
    .from('golf_team_members')
    .select('team_id, team:golf_teams(name)')
    .eq('player_id', player.id)
    .eq('status', 'active')
    .limit(1)
    .maybeSingle();
  if (placeError) {
    await logServerError(`[golf join] the current team read failed for user ${user.id}: ${describeError(placeError)}`, { action: 'golf.join.currentTeam', featureArea: 'teams' }, 'warning');
  }
  const currentTeam = place && place.team_id !== team.id ? (place.team?.name ?? null) : null;

  // The RPC returns the organization fields flattened alongside the team,
  // rather than as an embedded PostgREST relation.
  const organization = team.organization_name
    ? {
        name: team.organization_name,
        location_city: team.organization_city,
        location_state: team.organization_state,
        logo_url: team.organization_logo_url,
      }
    : undefined;

  return (
    <ClubhouseJoinTeamRoute
      code={code}
      playerId={player.id}
      playerName={`${player.first_name} ${player.last_name}`}
      playerYear={player.graduation_year ? String(player.graduation_year) : 'freshman'}
      email={user.email ?? null}
      currentTeam={currentTeam}
      team={{
        id: team.id,
        name: team.name,
        // #2865: the season every tab shows, computed from 1 August; never the free-text column a coach typed once. The team's zone is
        // not read here, so it turns on the product default zone, at most hours apart on 1 August.
        season: currentSeasonLabel(),
        organization: organization
          ? { name: organization.name, city: organization.location_city, state: organization.location_state, logoUrl: organization.logo_url }
          : undefined,
      }}
    />
  );
}
