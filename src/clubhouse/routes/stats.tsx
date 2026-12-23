import 'server-only';
import { UserX } from 'lucide-react';
import { getGolfSessionProfile } from '@/lib/auth/session';
import { isUuid } from '@/lib/utils/uuid';
import { isFlagEnabled } from '@/lib/flags';
import { loadTeamStats } from '../data/stats-team';
import { loadPlayerProfile } from '../data/stats-player';
import { loadCoachPlayerScope } from '../data/coachhelm-player';
import { loadStatsReads, readsForScope, type ChStatsReads } from '../data/stats-reads';
import { chLogServer } from '../lib/track-server';
import { parseFilter, type ChFilterQuery } from '../data/stats-filter';
import { StatsTeam } from '../screens/stats/StatsTeam';
import { StatsPlayer } from '../screens/stats/StatsPlayer';
import { EmptyState } from '../ui/States';
import { Button } from '../ui/Button';
import { resolveClubhouseTeam, resolveOwnStatsTeam } from './team';
import { pickGolfDashboardRole } from '@/lib/auth/golf-dashboard-role';
import { NoTeam } from '../ui/NoTeam';
import '../styles/stats.css';
import '../styles/stats-redesign.css';
import '../styles/stats-ledger.css';

/**
 * /golf/dashboard/stats in Clubhouse.
 *   coach  - team stats, or ?player=<id> for any player on their team
 *   player - always their own profile; ?player= is ignored, never trusted
 * The team is always the caller's own (resolveClubhouseTeam), never one named in the address.
 * `?tab=` opens a profile tab (overview, game, rounds, dev). `?area=` is production's stats-board address (scoring, driving, approach, short-game,
 * putting, standing, rounds for a player; scoring, game, players for the team): on the phone it opens that area's detail, so a saved production link lands. The round filter (window, type, from, to, course, only, skip) is
 * read from `query` by `parseFilter`, which drops anything unusable; `window` alone is the older, narrower way in.
 */
export async function ClubhouseStatsRoute({ player, window, tab, area, query }: { player?: string; window?: string; tab?: string; area?: string; query?: ChFilterQuery }) {
  const session = await getGolfSessionProfile();
  if (!session) return null;
  const team = await resolveClubhouseTeam(session);
  const filter = parseFilter({ ...query, ...(window !== undefined ? { window } : {}) });
  const win = filter.window;
  if (!team) {
    // S6 (stats audit 2026-12-02): an inactive player keeps their own stats page. Only their own, from the session's player id.
    const own = pickGolfDashboardRole(session) === 'player' ? await resolveOwnStatsTeam(session) : null;
    if (!own) return <StatsNoTeam coach={!!session.coach} />;
    const [profile, reads] = await Promise.all([
      loadPlayerProfile({ viewer: 'player', teamId: own.teamId, playerId: own.playerId, window: win, filter, ownMembership: { status: 'inactive' } }),
      loadStatsReads({ role: 'player', playerId: own.playerId }),
    ]);
    return profile ? <StatsPlayer data={profile} coachId={null} initialTab={tab} initialArea={area} reads={reads} /> : <StatsNoTeam coach={false} />;
  }

  if (team.role === 'player') {
    // Game detail's "CoachHelm sees…" reads beside the profile, for the session's own player id (never the address's).
    const [profile, reads] = await Promise.all([
      loadPlayerProfile({ viewer: 'player', teamId: team.teamId, playerId: team.playerId, window: win, filter }),
      loadStatsReads({ role: 'player', playerId: team.playerId }),
    ]);
    return profile ? <StatsPlayer data={profile} coachId={null} initialTab={tab} initialArea={area} reads={reads} /> : <NotOnTeam coach={false} />;
  }

  if (player) {
    // An id that is not shaped like one is not on any team; it never reaches the database (which would answer 22P02).
    if (!isUuid(player)) return <NotOnTeam coach />;
    // The coach's reads wait for the scope check (this coach's own team, CoachHelm on for both). They start beside the profile
    // and stream in behind it (C2): the page paints from the profile, and each "CoachHelm sees" line lands when the reads do.
    // The promise never rejects: a failed scope check or read is `{ status: 'failed' }`.
    const reads: Promise<ChStatsReads> = loadCoachPlayerScope({ coachId: team.coachId, teamId: team.teamId, playerId: player })
      .then(readsForScope)
      // Both calls log the failures they catch; this only meets a throw neither caught (the CoachHelm gate's own read).
      .catch((err: unknown): ChStatsReads => {
        chLogServer('stats', 'coachReads', err);
        return { status: 'failed' };
      });
    const profile = await loadPlayerProfile({ viewer: 'coach', teamId: team.teamId, playerId: player, window: win, filter, ...(query?.from === 'roster' ? { fromRoster: true } : {}) });
    return profile ? <StatsPlayer data={profile} coachId={team.coachId} initialTab={tab} initialArea={area} reads={reads} /> : <NotOnTeam coach />;
  }
  // The Strokes ledger (docs/clubhouse/team-stats-ledger) replaces the team body only while clubhouse_team_stats_ledger is on; off, the page is today's.
  const ledger = isFlagEnabled('clubhouse_team_stats_ledger');
  return <StatsTeam data={await loadTeamStats({ teamId: team.teamId, window: win, filter, ledger })} initialArea={area} ledger={ledger} />;
}

export function StatsNoTeam({ coach }: { coach: boolean }) {
  return (
    <main className="ch-st">
      <NoTeam code="CH-4309" coach={coach} body={coach ? 'Stats fill in once your team is set up and players post rounds.' : 'Your stats show here once a coach adds you to a team roster.'} />
    </main>
  );
}

export function NotOnTeam({ coach }: { coach: boolean }) {
  return (
    <main className="ch-st">
      <EmptyState
        size="page"
        code={coach ? 'CH-5306' : 'CH-5307'}
        icon={UserX}
        title={coach ? 'That player isn’t on your team' : 'Your stats aren’t available'}
        body={coach ? 'They may have been removed, or the link is from another team.' : 'You aren’t on an active team roster right now.'}
        action={
          coach ? (
            // The roster is where a coach sees who is on the team now, which is the question this page leaves open.
            <Button data-ctl="CTL-P004-001" size="sm" href="/golf/dashboard/roster">
              Back to roster
            </Button>
          ) : undefined
        }
      />
    </main>
  );
}
