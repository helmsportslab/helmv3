import { BootSkeleton } from '@/clubhouse/shell/BootSkeleton';

/**
 * Covers Home, and every route under the dashboard with no closer loading file. BootSkeleton draws Home's skeleton at
 * Home's own address only, so another tab never opens on Home's cards (STAT-C23).
 */
export default function Loading() {
  return <BootSkeleton />;
}
