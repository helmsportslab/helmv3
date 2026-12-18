import { QualifierDetailSkeleton } from '@/clubhouse/screens/qualifiers/QualifiersSkeleton';

export default function Loading() {
  // Zones + Race (docs/clubhouse/qualifier-leaderboard, STATES.md): the phone waits on the new board's shape.
  return <QualifierDetailSkeleton boardV2 />;
}
