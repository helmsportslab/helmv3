import { format } from 'date-fns';
import { StatusWord } from './coaches/StatusWord';

export interface EmailStatusFields {
  email_status?: string | null;
  last_email_event_type?: string | null;
  last_email_event_at?: string | null;
}

/** These stop every later email, so they win over whatever happened last. */
const BLOCKED: Record<string, { label: string; dot: string }> = {
  bounced: { label: 'Bounced', dot: 'bg-fw-danger' },
  complained: { label: 'Marked as spam', dot: 'bg-fw-danger' },
  unsubscribed: { label: 'Unsubscribed', dot: 'bg-text-tertiary' },
  blocked: { label: 'Do not email', dot: 'bg-text-tertiary' },
};
const LAST: Record<string, { label: string; dot: string }> = {
  ...BLOCKED,
  clicked: { label: 'Clicked', dot: 'bg-accent-700' },
  opened: { label: 'Opened', dot: 'bg-accent-700' },
  delivered: { label: 'Delivered', dot: 'bg-accent-400' },
  delivery_delayed: { label: 'Delayed', dot: 'bg-fw-warning' },
  sent: { label: 'Sent', dot: 'bg-border-strong' },
};

/** What became of the last email to a coach, or why they can't be emailed. */
export function EmailStatusBadge({ email_status, last_email_event_type, last_email_event_at }: EmailStatusFields & { compact?: boolean }) {
  const state = BLOCKED[email_status ?? ''] ?? LAST[last_email_event_type ?? ''];
  if (!state) return <span className="sr-only">No email activity</span>;
  return (
    <StatusWord dot={state.dot} title={last_email_event_at ? format(new Date(last_email_event_at), 'MMM d, yyyy') : undefined}>{state.label}</StatusWord>
  );
}
