import { isFlagEnabled } from '@/lib/flags';
import { StatsRouteSkeleton } from '@/clubhouse/screens/stats/StatsRouteSkeleton';

export default function Loading() {
  // The ledger's shape while it loads, only where the page will draw the ledger (clubhouse_team_stats_ledger, off everywhere).
  return <StatsRouteSkeleton ledger={isFlagEnabled('clubhouse_team_stats_ledger')} />;
}
