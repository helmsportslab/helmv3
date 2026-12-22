/**
 * Turns the raw activity items for a coach (or a school) into what a person
 * reads: one row per email, with its deliveries and opens folded into it, and
 * the totals at the top. Pure, so the counting is testable.
 */
import type { TimelineItem } from '../../types/foundations';

export interface EmailOutcome {
  opens: number;
  /** Follow-links are not here: mail filters open every link. */
  delivered: boolean;
  bounced: boolean;
  complained: boolean;
  unsubscribed: boolean;
}

export interface HistoryEntry {
  item: TimelineItem;
  outcome: EmailOutcome | null;
}

export interface HistorySummary {
  emails: number;
  /** Calls, demos, meetings and texts someone logged. */
  conversations: number;
  replies: number;
  demoVisits: number;
  lastContactAt: string | null;
  lastReplyAt: string | null;
}

const NOTHING: EmailOutcome = { opens: 0, delivered: false, bounced: false, complained: false, unsubscribed: false };

function withEvent(outcome: EmailOutcome, type: string): EmailOutcome {
  switch (type) {
    case 'email.opened': return { ...outcome, delivered: true, opens: outcome.opens + 1 };
    case 'email.delivered': return { ...outcome, delivered: true };
    case 'email.bounced': return { ...outcome, bounced: true };
    case 'email.complained': return { ...outcome, complained: true };
    case 'email.unsubscribed': return { ...outcome, unsubscribed: true };
    default: return outcome;
  }
}

export function buildHistory(items: readonly TimelineItem[]): HistoryEntry[] {
  const emailIds = new Set(
    items.filter((i) => i.source === 'contact_log').map((i) => i.metadata.contact_log_id as string),
  );
  const outcomes = new Map<string, EmailOutcome>();
  for (const item of items) {
    const parent = item.metadata.contact_log_id as string | null;
    if (item.source !== 'email_event' || !parent || !emailIds.has(parent)) continue;
    outcomes.set(parent, withEvent(outcomes.get(parent) ?? NOTHING, item.type));
  }
  return items
    .filter((i) => i.source !== 'email_event' || !emailIds.has(i.metadata.contact_log_id as string))
    .map((item) => ({
      item,
      outcome: item.source === 'contact_log' ? outcomes.get(item.metadata.contact_log_id as string) ?? null : null,
    }));
}

export function summarizeHistory(items: readonly TimelineItem[], now = Date.now()): HistorySummary {
  const contacts = items.filter(
    (i) => i.source === 'contact_log' && i.type !== 'note' && Date.parse(i.occurred_at) <= now,
  );
  const replies = items.filter((i) => i.source === 'reply');
  const newest = (list: readonly TimelineItem[]) =>
    list.reduce<string | null>((best, i) => (!best || Date.parse(i.occurred_at) > Date.parse(best) ? i.occurred_at : best), null);
  return {
    emails: contacts.filter((i) => i.type === 'email').length,
    conversations: contacts.filter((i) => i.type !== 'email').length,
    replies: replies.length,
    demoVisits: items.filter((i) => i.source === 'demo_session').length,
    lastContactAt: newest(contacts),
    lastReplyAt: newest(replies),
  };
}

export function outcomeLabel(outcome: EmailOutcome): string | null {
  if (outcome.bounced) return 'Bounced, never arrived';
  if (outcome.complained) return 'Marked as spam';
  if (outcome.unsubscribed) return 'Unsubscribed';
  if (outcome.opens > 0) return outcome.opens === 1 ? 'Opened' : `Opened ${outcome.opens} times`;
  return outcome.delivered ? 'Delivered, not opened' : null;
}
