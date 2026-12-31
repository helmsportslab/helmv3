import { notFound } from 'next/navigation';
import { ClubhouseFrame } from '@/clubhouse/shell/ClubhouseFrame';
import { PREVIEW_COACH, PREVIEW_PLAYER, PREVIEW_SHELL } from '@/clubhouse/preview/fixtures';
import { PreviewRoundPieces } from '@/clubhouse/preview/PreviewRoundPieces';

/**
 * The pieces inside round detail and the correction sheets: ?view= charts | note | corrections | fix | penalty, with role=player|coach
 * and state= (PreviewRoundPieces lists each view's). Made-up numbers, no reads.
 */
export default async function RoundsPiecesPage({ searchParams }: { searchParams: Promise<{ view?: string; state?: string; role?: string }> }) {
  if (process.env.NODE_ENV === 'production') notFound();
  const { view, state, role } = await searchParams;
  const player = role === 'player';
  return (
    <ClubhouseFrame userData={player ? PREVIEW_PLAYER : PREVIEW_COACH} shell={PREVIEW_SHELL} pathname="/golf/dashboard/rounds" forceRebuilt>
      <PreviewRoundPieces view={view} state={state} player={player} />
    </ClubhouseFrame>
  );
}
