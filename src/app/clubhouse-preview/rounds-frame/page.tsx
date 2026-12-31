import { notFound } from 'next/navigation';
import { ClubhouseFrame } from '@/clubhouse/shell/ClubhouseFrame';
import { PREVIEW_COACH, PREVIEW_PLAYER, PREVIEW_SHELL } from '@/clubhouse/preview/fixtures';
import { PreviewRoundsFrame } from '@/clubhouse/preview/PreviewRoundsFrame';

/** The Rounds frame: ?view= coach-list | coach-player | player-list | player-idle | round | round-player | course | course-coach | plain | failed, with loading=1 and long=1. Made-up numbers, no reads. */
export default async function RoundsFramePage({ searchParams }: { searchParams: Promise<{ view?: string; loading?: string; long?: string }> }) {
  if (process.env.NODE_ENV === 'production') notFound();
  const { view, loading, long } = await searchParams;
  const player = view !== undefined && ['player-list', 'player-idle', 'round-player', 'course'].includes(view);
  return (
    <ClubhouseFrame userData={player ? PREVIEW_PLAYER : PREVIEW_COACH} shell={PREVIEW_SHELL} pathname="/golf/dashboard/rounds" forceRebuilt>
      <PreviewRoundsFrame view={view} loading={loading === '1'} long={long === '1'} />
    </ClubhouseFrame>
  );
}
