import { daysAgo } from '../coaches/coach-words';

// ---------------------------------------------------------------------------
// Status derivation from email row
// ---------------------------------------------------------------------------
export type EmailStatus =
  | 'pending'
  | 'delivered'
  | 'opened'
  | 'clicked'
  | 'bounced'
  | 'complained'
  | 'delayed';

export interface EmailStatusSource {
  sent_at: string | null;
  delivered_at: string | null;
  delivery_delayed_at: string | null;
  opened_at: string | null;
  clicked_at: string | null;
  bounced_at: string | null;
  complained_at: string | null;
}

/** Worst-outcome-wins status derivation — mirrors the Resend dashboard. */
export function deriveStatus(e: EmailStatusSource): EmailStatus {
  if (e.complained_at) return 'complained';
  if (e.bounced_at) return 'bounced';
  if (e.clicked_at) return 'clicked';
  if (e.opened_at) return 'opened';
  if (e.delivered_at) return 'delivered';
  if (e.delivery_delayed_at) return 'delayed';
  return 'pending';
}

/** How a result reads. */
export const STATUS_WORDS: Record<EmailStatus, string> = {
  pending: 'On the way',
  delayed: 'Delayed',
  delivered: 'Delivered',
  opened: 'Opened',
  clicked: 'Clicked',
  bounced: 'Bounced',
  complained: 'Marked as spam',
};

export const EVENT_WORDS: Record<string, string> = {
  'email.sent': 'Sent',
  'email.delivered': 'Delivered',
  'email.delivery_delayed': 'Delayed',
  'email.opened': 'Opened',
  'email.clicked': 'Clicked',
  'email.bounced': 'Bounced',
  'email.complained': 'Marked as spam',
};

// ---------------------------------------------------------------------------
// Formatters
// ---------------------------------------------------------------------------
export function formatRelative(dateStr: string | null | undefined): string {
  if (!dateStr) return 'No date';
  const diff = Date.now() - new Date(dateStr).getTime();
  if (diff < 0) return 'just now';
  const secs = Math.floor(diff / 1000);
  if (secs < 60) return 'just now';
  const mins = Math.floor(secs / 60);
  if (mins < 60) return `${mins} min ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return hours === 1 ? '1 hour ago' : `${hours} hours ago`;
  return daysAgo(dateStr).toLowerCase();
}

export function formatFullTimestamp(dateStr: string | null | undefined): string {
  if (!dateStr) return 'No date';
  return new Date(dateStr).toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    second: '2-digit',
    hour12: true,
  });
}
