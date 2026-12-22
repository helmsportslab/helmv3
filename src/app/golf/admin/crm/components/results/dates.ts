import type { InsightsWindow } from '@/app/golf/actions/crm-insights';
import type { ActivityWindow } from '@/app/golf/actions/resend-activity';

// Each list is what its database functions understand. An id they don't know falls back to another range without saying so.
export const EMAIL_DATES: ReadonlyArray<{ id: InsightsWindow; label: string }> = [
  { id: '7d', label: 'Last 7 days' },
  { id: '30d', label: 'Last 30 days' },
  { id: '90d', label: 'Last 90 days' },
];

export const DELIVERY_DATES: ReadonlyArray<{ id: ActivityWindow; label: string }> = [
  { id: '24h', label: 'Last 24 hours' },
  { id: '7d', label: 'Last 7 days' },
  { id: '30d', label: 'Last 30 days' },
  { id: 'all', label: 'All time' },
];
