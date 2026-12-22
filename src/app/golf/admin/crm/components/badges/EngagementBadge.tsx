import type { CoachEngagement } from '@/app/golf/admin/crm/types/foundations';
import { daysAgo } from '../coaches/coach-words';
import { StatusWord } from '../coaches/StatusWord';

const TIER = {
  hot: { label: 'Hot', dot: 'bg-accent-700', strong: true },
  warm: { label: 'Warm', dot: 'bg-accent-400', strong: false },
} as const;

/** How interested a coach looks, from their opens, replies and demo visits. */
export function EngagementBadge({ engagement }: { coachId?: string; engagement?: CoachEngagement; size?: 'sm' | 'md' }) {
  // Cold is most of the list, so it is left blank: a word on every row would hide the few that matter.
  if (!engagement || engagement.temperature === 'cold') return <span className="sr-only">No interest yet</span>;
  const tier = TIER[engagement.temperature];
  const last = engagement.last_event_at ? `, last ${daysAgo(engagement.last_event_at).toLowerCase()}` : '';
  return (
    <StatusWord dot={tier.dot} strong={tier.strong} title={`${engagement.opens_90d} opens in the last 90 days${last}`}>{tier.label}</StatusWord>
  );
}
