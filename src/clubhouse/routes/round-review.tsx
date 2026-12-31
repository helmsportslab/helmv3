import 'server-only';
import { redirect } from 'next/navigation';
import { Flag } from 'lucide-react';
import { pickGolfDashboardRole } from '@/lib/auth/golf-dashboard-role';
import { getGolfSessionProfile } from '@/lib/auth/session';
import { loadRoundReview, type ChReviewViewer } from '../data/round-review';
import { loadReviewHistory } from '../data/round-history';
import { RoundReview } from '../screens/rounds/RoundReview';
import { RoundPlainHead } from '../screens/rounds/CarriedRoundHero';
import { ReviewLoadFailed } from '../screens/rounds/ReviewLoadFailed';
import { Button } from '../ui/Button';
import { EmptyState } from '../ui/States';
import { LIVE_ROUTE } from '../live/copy';
import { resolveClubhouseTeam } from './team';
import '../styles/rounds.css';

/**
 * /golf/dashboard/rounds/[id] in Clubhouse: one round's review, for the
 * player who played it or a coach of their team. A round still being played
 * goes to be continued, as on the legacy page. Anyone else, and a round that
 * doesn't exist, get the same "not here" page, so the page never confirms
 * that someone else's round exists.
 */
export async function ClubhouseRoundReviewRoute({ id, hole = null, fromRounds = false, fromHome = false }: { id: string; hole?: number | null; fromRounds?: boolean; fromHome?: boolean }) {
  const session = await getGolfSessionProfile();
  if (!session) return null;
  // The round is read while the team resolves (the team only says who is looking, not which round), so the review pays one read, not two in a row.
  // Who is looking follows the resolved dashboard role, not "has no coach row" (RR-1, as Roster since 2026-10-17): a user with
  // a coach row and a player row, acting as the player, reads their own round, not "This round isn't here".
  const viewerRead = resolveClubhouseTeam(session).then((team): ChReviewViewer | null => {
    if (team?.role === 'coach') return { role: 'coach', teamId: team.teamId };
    if (team?.role === 'player') return { role: 'player', playerId: team.playerId, teamId: team.teamId };
    // A player not on a team yet still has their own rounds.
    return session.player && pickGolfDashboardRole(session) === 'player' ? { role: 'player', playerId: session.player.id, teamId: null } : null;
  });
  const [viewer, result] = await Promise.all([viewerRead, loadRoundReview(id, viewerRead)]);

  if (result.kind === 'inProgress') {
    // Continuing a round is the player's own page; a coach would be bounced Home from it. A coach follows it on Live,
    // narrowed to that player (the loader has already checked the player is on the coach's team).
    if (viewer?.role === 'coach') redirect(`${LIVE_ROUTE}?player=${encodeURIComponent(result.playerId)}`);
    redirect(`/golf/dashboard/rounds/continue/${id}`);
  }
  if (result.kind === 'error') return <ReviewLoadFailed coach={viewer?.role === 'coach'} fromRounds={fromRounds} fromHome={fromHome} />;
  if (result.kind === 'notFound') return <RoundNotFound coach={viewer?.role === 'coach'} fromRounds={fromRounds} fromHome={fromHome} />;
  // P-7 stage 3 and the debrief stream in after the review (neither promise rejects), so the review is not held for their reads.
  // Only the player's own view has a debrief to wait for.
  return <RoundReview review={result.review} history={loadReviewHistory(result.historyFrom)} debrief={viewer?.role === 'player' ? result.debrief() : undefined} typeEdit={result.typeEdit} initialHole={hole} fromRounds={fromRounds} fromHome={fromHome} />;
}

/** CH-11307: a round that answered with nothing (deleted, or a wrong link). Exported for the preview (GAP-S-29). */
export function RoundNotFound({ coach, fromRounds = false, fromHome = false }: { coach: boolean; fromRounds?: boolean; fromHome?: boolean }) {
  return (
    <main className="ch-rv" aria-labelledby="ch-rv-nf">
      <RoundPlainHead titleId="ch-rv-nf" coach={coach} fromRounds={fromRounds} fromHome={fromHome} />
      <EmptyState
        size="page"
        code="CH-11307"
        icon={Flag}
        title="This round isn’t here"
        body="It may have been deleted, or the link is wrong. Everything else is where you left it."
        action={
          <Button data-ctl="CTL-P011-005" variant="primary" href={coach ? '/golf/dashboard/stats' : '/golf/dashboard/rounds'}>
            {coach ? 'Go to Stats' : 'Go to your rounds'}
          </Button>
        }
      />
    </main>
  );
}
