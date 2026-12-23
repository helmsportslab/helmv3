import { Suspense, type ReactElement } from 'react';
import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { getGolfSessionProfile } from '@/lib/auth/session';
import { getGolfDashboardRole } from '@/lib/auth/get-golf-dashboard-role';
import { resolveCoachActiveTeamForRequest } from '@/lib/golf/dashboard-request-cache';
import { chLogServer } from '@/clubhouse/lib/track-server';
import { loadCoachHome } from '@/clubhouse/data/home';
import { startHome, type ChHomeFirst } from '@/clubhouse/data/home-first';
import { loadLiveRounds, loadPlayerLive } from '@/clubhouse/data/live-rounds';
import { CoachHome, CoachHomeNoTeam } from '@/clubhouse/screens/home/CoachHome';
import { NewEventHost } from '@/clubhouse/screens/home/NewEventHost';
import { HomeFirst } from '@/clubhouse/screens/home/HomeFirst';
import { HomeSkeleton } from '@/clubhouse/screens/home/HomeSkeleton';
import { loadPlayerHome } from '@/clubhouse/data/player-home';
import { loadCoachPracticeHome, loadPlayerPracticeHome } from '@/clubhouse/data/practice-home';
import { PlayerHome, PlayerHomeNoTeam } from '@/clubhouse/screens/home/PlayerHome';
import { resolveClubhouseTeam } from '@/clubhouse/routes/team';
import { marksHint } from '@/clubhouse/lib/phone-hint';
import { formWindowSpan, parseFormWindow } from '@/clubhouse/data/span';

export const metadata: Metadata = { title: 'Home' };

export const dynamic = 'force-dynamic';

export default async function GolfDashboardPage({
    searchParams,
}: {
    searchParams: Promise<{ range?: string }>;
}) {
    const params = await searchParams;
    // Home's Team scoring switch (Last 10, Season, All time; prod audit 2026-11-15, HOME-P-10). It changes the coach's
    // Team scoring card and nothing else on Home, and a player's Home doesn't read it (HOME-C6).
    const formWindow = parseFormWindow(params.range);
    const span = formWindowSpan(formWindow);

    // React.cache() dedupes getUser() + profile queries across the render tree.
    const session = await getGolfSessionProfile();
    if (!session) redirect('/golf/login');

    const { userId, coach, player } = session;

    // Home follows the dashboard layout's role (getGolfDashboardRole): an unfinished coach profile beside an onboarded
    // player one is a player here.
    const role = await getGolfDashboardRole();

    // ── Coach Home ──
    if (coach && role !== 'player') {
        // Request-scoped: the dashboard layout already resolved this exact team for this request
        // (dashboard-request-cache.ts). A failed team read throws to the route error.tsx with Try again (P002/P426); only
        // a coach with truly no team gets the no-team Home (CH-2307).
        let teamId: string | undefined;
        if (coach.organization_id) {
            const team = await resolveCoachActiveTeamForRequest(coach.organization_id, coach.id);
            if (team.status === 'failed') {
                chLogServer('route', 'coachTeam', new Error('team resolution read failed'), 'teams');
                throw new Error('Clubhouse: the coach team resolution read failed');
            }
            if (team.status === 'ok') teamId = team.teamId;
        }
        if (!teamId) return <CoachHomeNoTeam />;
        // Who is on the course rides beside Home's own reads and never fails them (loadLiveRounds catches its own).
        // The marks hint feeds Home's loader only: the live read starts beside it rather than after it (F-0032).
        // Today's plan reads the loaders Practice already uses (RD-002); a failed or switched-off read is that card's own state.
        const at = new Date();
        const { first, full } = startHome((onFirst) =>
            marksHint().then((marks) => loadCoachHome({ teamId, coachName: coach.full_name || 'Coach', userId, coachId: coach.id, marks, span, formWindow, onFirst })),
        );
        const board = Promise.all([full, loadLiveRounds({ teamId, viewer: { role: 'coach', playerId: null } }), loadCoachPracticeHome(teamId, at)]).then(([home, live, practice]) => (
            <CoachHome data={home} live={live} practice={practice} practiceAt={at.getTime()} />
        ));
        return (
            <NewEventHost>
                <HomeInTwo first={first} board={board} who="coach" at={at.getTime()} />
            </NewEventHost>
        );
    }

    // ── Player Home ──
    if (player) {
        const team = await resolveClubhouseTeam(session);
        if (!team || team.role !== 'player') return <PlayerHomeNoTeam />;
        const at = new Date();
        const { first, full } = startHome((onFirst) =>
            marksHint().then((marks) => loadPlayerHome({ teamId: team.teamId, playerId: team.playerId, firstName: player.first_name?.trim() || 'there', marks, onFirst })),
        );
        const board = Promise.all([full, loadPlayerLive({ teamId: team.teamId, playerId: team.playerId }), loadPlayerPracticeHome(team.teamId, team.playerId, at)]).then(([home, live, practice]) => (
            <PlayerHome data={home} live={live} playerId={team.playerId} practice={practice} practiceAt={at.getTime()} />
        ));
        return <HomeInTwo first={first} board={board} who="player" at={at.getTime()} />;
    }

    // No role found — redirect to onboarding
    redirect('/golf/signup');
}

/**
 * Home in two steps (HOME-C2): the date, the greeting, what's up next and this week go out as soon as their own reads answer, and the
 * whole board takes their place when the rounds and the rest have. A read that fails outright still reaches the route's error page.
 */
async function HomeInTwo({ first, board, who, at }: { first: Promise<ChHomeFirst | null>; board: Promise<ReactElement>; who: 'coach' | 'player'; at: number }) {
    // The board is awaited inside its own boundary; until then a failure of it is not an unhandled rejection.
    board.catch(() => {});
    const top = await first;
    return <Suspense fallback={top ? <HomeFirst first={top} who={who} at={at} /> : <HomeSkeleton />}>{board}</Suspense>;
}
