import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { getUserResilient } from '@/lib/auth/resilient-get-user';
import { getGolfAuthUser, getGolfSessionProfile } from '@/lib/auth/session';
import { isDemoMetadataUser } from '@/lib/demo/gate-probe';
import { isDemoCoachEmail } from '@/lib/demo/config.server';
import { declaredGolfRole, onboardedGolfRole, pickGolfDashboardRole } from '@/lib/auth/golf-dashboard-role';
import { getCoachTeamSwitchContext } from '@/lib/golf/resolve-team';
import { resolveCoachActiveTeamIdForRequest, getActivePlayerTeamMembership } from '@/lib/golf/dashboard-request-cache';
import { resolveAdminPostLoginPath } from '@/lib/golf/admin-redirect';
import { isSuperAdminUserId } from '@/lib/admin/super-admin-shared';
import type { GolfUserData } from '@/contexts/golf-user-context';
import { logServerError } from '@/lib/server-error-logger';
import { describeError } from '@/lib/utils/describe-error';
import { resolveGolfCoachEntry } from '@/lib/golf/coach-entry-path';
import { tagClubhouseRequest } from '@/clubhouse/gate';
import { ClubhouseShell } from '@/clubhouse/shell/ClubhouseShell';
import { SplashHide } from '@/clubhouse/shell/SplashHide';
import { loadClubhouseShell } from '@/clubhouse/data/shell';
import { aiConsentState } from '@/lib/coachhelm/ai-consent';
import { clockHint, phoneHint, railHint } from '@/clubhouse/lib/phone-hint';
import { chLogServer } from '@/clubhouse/lib/track-server';
import { isFlagEnabled } from '@/lib/flags';

/**
 * Golf Dashboard Layout — SERVER COMPONENT
 *
 * Resolves auth, user role, and team data on the server during SSR.
 * This eliminates the client-side loading spinner and multi-stage
 * data-fetching waterfall that previously added 1.5–3s of latency.
 *
 * All interactive UI (sidebar, providers, nav) lives in ClubhouseShell, a
 * client component receiving the resolved userData as props.
 *
 * Auth strategy:
 * - Uses React.cache()-backed getGolfSessionProfile() so child pages that also
 *   call it get a full cache hit (0 extra DB queries for auth per page load).
 * - The onboarding retry path (rare post-signup edge case) falls back to direct
 *   Supabase queries so fresh data is fetched correctly.
 */
export default async function GolfDashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  // 1. Fast-path auth via React.cache() — deduplicates with all child pages
  //    that also call getGolfSessionProfile() in this render tree.
  const session = await getGolfSessionProfile();
  if (!session) redirect('/golf/login');

  let { coach, player } = session;
  let declaredRole: 'coach' | 'player' | null;
  // A failed users.role read on the slow path: an unknown account then gets a retry, not a guess.
  let roleReadFailed = false;

  if (coach?.onboarding_completed || player?.onboarding_completed) {
    // Fast path (>99% of requests) — onboarded user, derive role from profiles.
    // Saves 1 users.role query; role is unambiguous from profile presence + onboarding state.
    declaredRole = onboardedGolfRole(coach, player);
  } else {
    // Slow path — post-onboarding eventual consistency edge case.
    // Re-fetch directly (bypassing React.cache) to get fresh data after the
    // brief propagation delay, then also query users.role for disambiguation.
    const supabase = await createClient();
    const { data: userData, error: roleError } = await supabase
      .from('users')
      .select('role')
      .eq('id', session.userId)
      .maybeSingle();

    // An admin has NO golf profile, so an admin reaching any golf dashboard URL
    // always lands on this slow path — this one read is the entire basis for
    // sending them where they belong. Discarding its error made a failed read
    // look identical to "not an admin", and the admin fell through to the
    // onboarding redirect below: signed in, bounced, and asked to complete a
    // golf profile they do not have and cannot finish.
    //
    // Logged, not thrown, for the same reason as the player-team read further
    // down: this layout wraps EVERY dashboard route, so throwing would turn a
    // transient blip into a whole-product outage. The read failing is not
    // evidence about this user, so it must not be recorded as evidence that
    // they are not an admin.
    if (roleError) {
      void logServerError(
        `[golf dashboard layout] role lookup failed; an admin on this path is sent to onboarding instead of the admin dashboard: ${describeError(roleError)}`,
        { action: 'golf.dashboardLayout.resolveRole', featureArea: 'auth' },
        'error'
      );
    }

    // Admin users don't have golf profiles — send them to the admin dashboard
    if (userData?.role === 'admin') {
      // /admin lets in only the allowlisted admin, and never inside the iOS app; the middleware sends anyone else back
      // here, which looped. Anyone /admin would refuse gets this route's error screen instead of the loop.
      const ua = (await headers()).get('user-agent') ?? '';
      if (isSuperAdminUserId(session.userId, process.env.SUPER_ADMIN_USER_IDS) && !ua.includes('HelmSportsLabsApp')) {
        redirect(resolveAdminPostLoginPath(true));
      }
      throw new Error('This is an admin account with no golf profile. Open Helm admin in a web browser.');
    }

    declaredRole = (userData?.role === 'coach' || userData?.role === 'player')
      ? userData.role
      : null;
    // No role on the users row (or no row yet): the account's own sign-up metadata says which, as loginAction already
    // reads it. Without this the unknown branch below sent a signed-in account to /golf/signup, which bounces signed-in
    // visitors back here: a redirect loop.
    if (!declaredRole && !roleError) {
      const { user: authUser } = await getUserResilient(supabase);
      declaredRole = declaredGolfRole(null, authUser?.user_metadata?.role);
    }
    roleReadFailed = !!roleError;

    // Re-read the profiles, waiting for eventual consistency ONLY if needed.
    //
    // This used to `await setTimeout(300)` unconditionally before reading. The
    // wait is real protection — a just-completed onboarding write may not be
    // visible yet — but it was paid by every request that reaches this branch,
    // including the ones where the row was already there. Reading FIRST and
    // sleeping only on a miss keeps the protection and skips the 300ms whenever
    // the data has already landed, which is the common case even here.
    //
    // This is strictly no less tolerant than the old shape: when the row really
    // is late, the deciding read now happens at ~300ms PLUS the first read's
    // duration, i.e. marginally later than the old fixed 300ms — never earlier.
    // The cost is one extra query on the genuine-miss path, which is the rare
    // case inside an already-rare branch.
    const readProfiles = () => Promise.all([
      supabase
        .from('golf_coaches')
        .select('id, user_id, full_name, avatar_url, organization_id, onboarding_completed')
        .eq('user_id', session.userId)
        .maybeSingle(),
      supabase
        .from('golf_players')
        .select('id, user_id, first_name, last_name, avatar_url, handicap, onboarding_completed')
        .eq('user_id', session.userId)
        .maybeSingle(),
    ]);

    let [retryCoachResult, retryPlayerResult] = await readProfiles();

    if (!retryCoachResult.data && !retryPlayerResult.data) {
      await new Promise(resolve => setTimeout(resolve, 300));
      [retryCoachResult, retryPlayerResult] = await readProfiles();
    }

    // A failed re-read looks like a missing profile and sends the person to onboarding: logged so it can be told apart.
    if (retryCoachResult.error) chLogServer('shell', 'coachProfile', retryCoachResult.error, 'auth');
    if (retryPlayerResult.error) chLogServer('shell', 'playerProfile', retryPlayerResult.error, 'auth');
    if (retryCoachResult.data) coach = { ...coach, ...retryCoachResult.data } as typeof coach;
    if (retryPlayerResult.data) player = { ...player, ...retryPlayerResult.data } as typeof player;
  }

  // 2. Resolve final role — the one rule pages and the Clubhouse gate also use
  //    (getGolfDashboardRole), so the shell and the page never disagree.
  const resolvedRole = pickGolfDashboardRole({ coach, player }, declaredRole);

  // 3. Build userData based on resolved role, or redirect to onboarding.
  //    Team data queries are unique to the layout (not in getGolfSessionProfile),
  //    so they still run here.
  let userData: GolfUserData;

  if (resolvedRole === 'coach') {
    // An ASSISTANT COACH — pending OR approved — must not be sent to
    // '/golf/coach'. That path is new-program onboarding: the school-details
    // form that mints a fresh organization and team, and completing it
    // overwrites organization_id and detaches them from the program that
    // invited them (UNCW 2026-08-18, Shenandoah 2026-08-19).
    //
    // This block used to check the staff row only when
    // `!onboarding_completed && organization_id`, then fall through to
    // `if (!coach.onboarding_completed) redirect('/golf/coach')`. Approval
    // inserted the staff row and never touched the flag, so an APPROVED
    // assistant passed the staff check, fell through, and was redirected into
    // new-program onboarding anyway — they could not reach the dashboard at
    // all. Routing now lives in one place for every entry point; see
    // lib/golf/coach-entry-path.ts.
    //
    // PERF (2026-09-23): the entry check (two service-role reads) used to run
    // to completion BEFORE the team reads below were even dispatched. The team
    // reads depend only on the session's coach row, so both now start in the
    // same tick; the entry verdict is still awaited — and still redirects —
    // before any team data is used or rendered. A redirected request simply
    // discards its (RLS-scoped, read-only) team reads.
    const entryPromise = resolveGolfCoachEntry(session.userId);

    // Fetch coach's active team with cookie-awareness:
    //   1. Read the golf_active_team cookie (if set).
    //   2. Validate it via golf_team_coach_staff before trusting it.
    //   3. Fall back to the coach's staffed team, then the org resolver.
    // Also fetch the switch context (teams + head-coach gate) so the
    // TeamSwitcher renders only for multi-team head coaches (program heads).
    //
    // The active-team resolution goes through the request-scoped cache
    // (dashboard-request-cache.ts) so a page under this layout that resolves
    // the same team (e.g. the dashboard home) reuses this result instead of
    // repeating the cookie validation + staff reads.
    const supabase = await createClient();
    const teamReads = coach
      ? Promise.all([
          resolveCoachActiveTeamIdForRequest(coach.organization_id ?? null, coach.id),
          getCoachTeamSwitchContext(supabase, coach.id, coach.organization_id),
        ])
      : null;
    // Observed below; this only avoids an unhandled rejection when the entry
    // check redirects first.
    teamReads?.catch(() => {});

    const entry = await entryPromise;
    if (entry.path !== '/golf/dashboard') redirect(entry.path);

    // The resolver only answers '/golf/dashboard' when a coach row AND a staff
    // row exist, so `coach` is non-null by the time we get here. That reasoning
    // lives in another module though, so it is stated for the compiler — and
    // the fallback is the WAITING page, not the wizard: if the layout's own
    // RLS-scoped read came back empty while the service-role resolver saw a
    // staffed coach, that is a transient read disagreement, and
    // /golf/coach/pending redirects straight through to the dashboard the
    // moment the staff row is readable. Guessing '/golf/coach' instead would
    // offer new-program onboarding to a coach who demonstrably has a program.
    if (!coach || !teamReads) redirect('/golf/coach/pending');

    let teamId: string | undefined;
    let teamName: string | undefined;
    const [resolvedTeamId, switchContext] = await teamReads;
    const coachTeams = switchContext.teams;

    if (resolvedTeamId) {
      // Find name from coachTeams list first (already fetched); avoids a third query.
      const teamFromList = coachTeams.find((t) => t.id === resolvedTeamId);
      if (teamFromList) {
        teamId = teamFromList.id;
        teamName = teamFromList.name;
      } else {
        const { data: team, error: teamError } = await supabase
          .from('golf_teams')
          .select('id, name')
          .eq('id', resolvedTeamId)
          .maybeSingle();
        // Logged, not thrown (this layout wraps every route): the shell draws without the team, as before.
        if (teamError) chLogServer('shell', 'coachTeam', teamError, 'teams');
        teamId = team?.id;
        teamName = team?.name;
      }
    }

    userData = {
      role: 'coach',
      userId: session.userId,
      name: coach.full_name || 'Coach',
      teamName,
      avatarUrl: coach.avatar_url || undefined,
      coachId: coach.id,
      teamId,
      organizationId: coach.organization_id || undefined,
      coachTeams,
      canSwitchTeams: switchContext.canSwitch,
    };
  } else if (resolvedRole === 'player') {
    if (!player || !player.onboarding_completed) {
      redirect('/golf/player');
    }

    // Fetch player's team via team membership
    let teamId: string | undefined;
    let teamName: string | undefined;
    // The `error` is READ — logged, not thrown.
    //
    // Same swallow the calendar page had: only `data` was destructured, so a
    // failed read was indistinguishable from "this player is on no team", and
    // the shell rendered the not-on-a-team affordance to a rostered player with
    // nothing recorded anywhere. Deliberately NOT a throw: this layout wraps
    // EVERY dashboard route, so throwing here would turn a transient blip into
    // a whole-product outage. Logging makes the failure visible without that
    // blast radius; the calendar page, which can fail alone, does throw.
    //
    // Request-scoped (dashboard-request-cache.ts): the dashboard home reads
    // the same membership, and now shares this one query.
    const { data: teamMember, error: teamMemberError } = await getActivePlayerTeamMembership(player.id);

    if (teamMemberError) {
      void logServerError(
        `[golf dashboard layout] player team read failed: ${describeError(teamMemberError)}`,
        { action: 'golf.dashboardLayout.resolvePlayerTeam', featureArea: 'teams' },
      );
    }

    if (teamMember) {
      const teamData = teamMember.golf_teams as { id: string; name: string } | null;
      teamId = teamData?.id || teamMember.team_id;
      teamName = teamData?.name;
    }

    userData = {
      role: 'player',
      userId: session.userId,
      name: `${player.first_name} ${player.last_name}`,
      teamName,
      avatarUrl: player.avatar_url || undefined,
      playerId: player.id,
      teamId,
    };
  } else {
    // Unknown state — redirect to onboarding
    if (declaredRole === 'coach') {
      redirect('/golf/coach');
    } else if (declaredRole === 'player') {
      redirect('/golf/player');
    } else if (roleReadFailed) {
      // Who this is could not be read: the route's error screen offers Try again, where a guess could send an admin or a
      // coach into the wrong onboarding.
      throw new Error('The account’s role could not be read. Try again.');
    } else {
      // Signed in with no role anywhere and no profile: never /golf/signup (it bounces signed-in visitors straight back
      // here). Player setup is the one onboarding a signed-in account with nothing yet can finish.
      redirect('/golf/player');
    }
    // TypeScript: redirect() throws, but TS doesn't know that — this is unreachable
    return null;
  }

  // 4. Render the Clubhouse shell with resolved data — no loading spinner needed. Clubhouse is the only coach and
  //    player UI (Fairway retired, owner 2026-11-14). The request's server events are tagged ui=clubhouse.
  tagClubhouseRequest();
  // getGolfAuthUser is the request's one auth read (getGolfSessionProfile above made it), so asking again costs nothing.
  const [shell, phone, folded, clock, { user: shellUser }] = await Promise.all([loadClubhouseShell(userData.teamId, userData.role === 'player' ? userData.playerId : null, userData.role === 'coach' ? userData.coachId : null), phoneHint(), railHint(), clockHint(), getGolfAuthUser()]);
  // The shared golf demo coach, as the middleware tells it (the demo gate's user_metadata.is_demo, else the demo email):
  // only this session gets the demo's pricing nudge. A real account that opened a demo link earlier in the tab is not one.
  const demo = isDemoMetadataUser(shellUser) || isDemoCoachEmail(shellUser?.email);
  // CoachHelm's consent (App Store 5.1.2(i)): where the shell's consent gate starts. The chat route re-reads it on every request.
  const aiConsent = aiConsentState(shellUser?.user_metadata);
  return (
    <>
      {/* A15: the app's splash comes down on the first painted frame, not after hydration. */}
      <SplashHide />
      {/* The demo session rides in the shell's data: the frame is drawn on the client, the session is read here. */}
      {/* The top bar package's parts (docs/clubhouse/top-bar), each off until its flag is on: read here, isFlagEnabled is server-only. */}
      <ClubhouseShell userData={userData} shell={{ ...shell, aiConsent, ...(demo ? { demo: true } : {}), topBar: { teamSwitcher: isFlagEnabled('clubhouse_topbar_team_switcher'), phoneGroups: isFlagEnabled('clubhouse_topbar_phone_groups'), glassSearch: isFlagEnabled('clubhouse_glass_search'), glassBell: isFlagEnabled('clubhouse_glass_bell') } }} phone={phone} folded={folded} clock={clock}>
        {children}
      </ClubhouseShell>
    </>
  );
}
