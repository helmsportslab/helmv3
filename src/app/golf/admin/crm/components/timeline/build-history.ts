/**
 * Turns the raw activity items for a coach (or a school) into what a person
 * reads: one row per email, with its deliveries and opens folded into it, and
 * the totals at the top. Pure, so the counting is testable.
 */
import type { StageHistoryRow } from '@/app/golf/actions/crm-stage-history';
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

export type HistoryFilter = 'all' | 'contact' | 'notes' | 'tasks';
export const HISTORY_FILTERS: ReadonlyArray<{ id: HistoryFilter; label: string }> = [
  { id: 'all', label: 'Everything' },
  { id: 'contact', label: 'Contact' },
  { id: 'notes', label: 'Notes' },
  { id: 'tasks', label: 'Tasks' },
];

function kindOf(item: TimelineItem): HistoryFilter {
  if (item.source === 'note' || (item.source === 'contact_log' && item.type === 'note')) return 'notes';
  if (item.source === 'task') return 'tasks';
  return item.source === 'stage' ? 'all' : 'contact';
}

/** The rows a filter shows, pinned notes first. A task still to do is left out: it has its own list above. */
export function pickHistory(entries: readonly HistoryEntry[], filter: HistoryFilter): HistoryEntry[] {
  const shown = entries.filter(({ item }) => {
    if (item.source === 'task' && ['pending', 'in_progress'].includes(String(item.metadata.status))) return false;
    return filter === 'all' || kindOf(item) === filter;
  });
  const pinned = (e: HistoryEntry) => e.item.metadata.is_pinned === true;
  return [...shown.filter(pinned), ...shown.filter((e) => !pinned(e))];
}

/** Moves between stages, as history rows. The row that only marks when tracking began says nothing, so it is left out. */
export function stageItems(rows: readonly StageHistoryRow[], label: (stage: string) => string): TimelineItem[] {
  return rows.filter((r) => r.from_status).map((r) => ({
    id: `stage-${r.changed_at}-${r.to_status}`,
    source: 'stage' as const,
    type: r.source,
    occurred_at: r.changed_at,
    title: `Moved from ${label(r.from_status!)} to ${label(r.to_status)}`,
    body: null,
    actor_id: null,
    metadata: {},
  }));
}

/** "12 emails, 2 calls or meetings, 1 reply". */
export function totals(s: HistorySummary): string | undefined {
  const count = (n: number, one: string, many: string) => (n > 0 ? `${n} ${n === 1 ? one : many}` : null);
  return [
    count(s.emails, 'email', 'emails'),
    count(s.conversations, 'call or meeting', 'calls or meetings'),
    count(s.replies, 'reply', 'replies'),
    count(s.demoVisits, 'demo visit', 'demo visits'),
  ].filter(Boolean).join(', ') || undefined;
}

/** Mail text for a preview: the blank lines between paragraphs would use up the few lines it has. */
export const oneParagraph = (text: string) => text.replace(/\s*\n\s*\n\s*/g, '\n').trim();
