import type { ActivityWindow } from '@/app/golf/actions/resend-activity';

export type EmailDates = '30d' | '90d' | '365d' | 'all';
export const EMAIL_DATES: ReadonlyArray<{ id: EmailDates; label: string }> = [
  { id: '30d', label: 'Last 30 days' },
  { id: '90d', label: 'Last 90 days' },
  { id: '365d', label: 'Last 12 months' },
  { id: 'all', label: 'All time' },
];
const DAYS: Record<EmailDates, number | null> = { '30d': 30, '90d': 90, '365d': 365, all: null };

/** When these dates begin, or null for all time. */
export const startOf = (dates: EmailDates, now = Date.now()): string | null => (DAYS[dates] === null ? null : new Date(now - DAYS[dates] * 86_400_000).toISOString());

// What its database functions understand. An id they don't know falls back to another range without saying so.
export const DELIVERY_DATES: ReadonlyArray<{ id: ActivityWindow; label: string }> = [
  { id: '24h', label: 'Last 24 hours' },
  { id: '7d', label: 'Last 7 days' },
  { id: '30d', label: 'Last 30 days' },
  { id: 'all', label: 'All time' },
];
