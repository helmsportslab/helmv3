import { isFlagEnabled } from '@/lib/flags';
import { QualifierDetailSkeleton } from '@/clubhouse/screens/qualifiers/QualifiersSkeleton';

export default function Loading() {
  // Zones + Race (docs/clubhouse/qualifier-leaderboard, STATES.md): the coach's phone waits on the new board's shape while the flag is on.
  return <QualifierDetailSkeleton boardV2={isFlagEnabled('clubhouse_qualifier_board_v2')} />;
}
