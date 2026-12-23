/**
 * Turns the raw activity items for a coach (or a school) into what a person
 * reads: one row per email, with its deliveries and opens folded into it, and
 * the totals at the top. Pure, so the counting is testable.
 */
import type { StageHistoryRow } from '@/app/golf/actions/crm-stage-history';
import { isAutoReply } from '@/lib/crm/activity-model';
import { isLook, peopleEvents } from '@/lib/crm/people-events';
import type { TimelineItem } from '../../types/foundations';

/** What came of an email. Opens and clicks are people's: a mail scanner's are left out. */
export interface EmailOutcome {
  opens: number;
  clicked: boolean;
  /** Somebody or something opened it, so opens are reported for this email. */
  tracked: boolean;
  delivered: boolean;
  bounced: boolean;
  complained: boolean;
  unsubscribed: boolean;
}

export interface HistoryEntry {
  item: TimelineItem;
  outcome: EmailOutcome | null;
  /** What they did next, for something we sent: "Toured the demo 2 days later". */
  led: string | null;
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

const NOTHING: EmailOutcome = { opens: 0, clicked: false, tracked: false, delivered: false, bounced: false, complained: false, unsubscribed: false };

function withEvent(outcome: EmailOutcome, type: string): EmailOutcome {
  switch (type) {
    case 'email.opened': return { ...outcome, delivered: true, opens: outcome.opens + 1 };
    case 'email.clicked': return { ...outcome, delivered: true, clicked: true };
    case 'email.delivered': return { ...outcome, delivered: true };
    case 'email.bounced': return { ...outcome, bounced: true };
    case 'email.complained': return { ...outcome, complained: true };
    case 'email.unsubscribed': return { ...outcome, unsubscribed: true };
    default: return outcome;
  }
}

const DAY = 86_400_000;
/** An answer belongs to the last thing sent before it, if that was within three weeks. The same rule as get_crm_email_results. */
const ANSWERS_WITHIN = 21 * DAY;

const isOurs = (i: TimelineItem) => i.source === 'contact_log' && i.type !== 'note';
/** They wrote, asked for a demo, toured it or looked at our times. An out-of-office message is nobody's answer. */
export const isTheirs = (i: TimelineItem) => i.source === 'demo_session' || i.source === 'demo_request' || i.source === 'booking_open' || (i.source === 'reply' && !isAutoReply(i.metadata.subject as string | null));
const DID: Partial<Record<TimelineItem['source'], string>> = { reply: 'Wrote back', demo_session: 'Toured the demo', demo_request: 'Asked for a demo', booking_open: 'Looked at your times', demo_open: 'Opened the demo link' };

function daysBetween(from: string, to: string): number {
  const day = (iso: string) => { const d = new Date(iso); return Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()); };
  return Math.round((day(to) - day(from)) / DAY);
}

/**
 * The first thing they did after each thing we sent, by the id of what we sent. `after` goes in front of its name. Opening
 * the demo link only counts until they do something with it: going in, a minute later, is what the email led to.
 */
export function whatItLedTo(items: readonly TimelineItem[]): Map<string, { words: string; after: string }> {
  const led = new Map<string, { words: string; after: string }>();
  // A school's history has several people in it, and one coach's answer isn't another's.
  const last = new Map<string, TimelineItem>();
  const onlyLooked = new Set<string>();
  for (const item of [...items].sort((a, b) => Date.parse(a.occurred_at) - Date.parse(b.occurred_at))) {
    const who = item.coach_id ?? '';
    if (isOurs(item)) { last.set(who, item); continue; }
    const before = last.get(who);
    const looked = item.source === 'demo_open';
    if (!before || !(looked || isTheirs(item)) || (led.has(before.id) && (looked || !onlyLooked.has(before.id)))) continue;
    if (Date.parse(item.occurred_at) - Date.parse(before.occurred_at) > ANSWERS_WITHIN) continue;
    if (looked) onlyLooked.add(before.id); else onlyLooked.delete(before.id);
    const days = daysBetween(before.occurred_at, item.occurred_at);
    led.set(before.id, {
      words: `${DID[item.source]} ${days === 0 ? 'the same day' : days === 1 ? 'the next day' : `${days} days later`}`,
      after: `${DID[item.source]} ${days === 0 ? 'the same day as' : days === 1 ? 'the day after' : `${days} days after`}`,
    });
  }
  return led;
}

export function buildHistory(items: readonly TimelineItem[]): HistoryEntry[] {
  const emailIds = new Set(
    items.filter((i) => i.source === 'contact_log').map((i) => i.metadata.contact_log_id as string),
  );
  const events = new Map<string, Array<{ event_type: string; occurred_at: string }>>();
  for (const { source, type, occurred_at, metadata } of items) {
    const parent = metadata.contact_log_id as string | null;
    if (source !== 'email_event' || !parent || !emailIds.has(parent)) continue;
    events.set(parent, [...(events.get(parent) ?? []), { event_type: type, occurred_at }]);
  }
  const outcomeOf = (id: string): EmailOutcome | null => {
    const all = events.get(id);
    if (!all) return null;
    return peopleEvents(all).reduce((outcome, e) => withEvent(outcome, e.event_type), { ...NOTHING, tracked: all.some((e) => e.event_type === 'email.opened'), delivered: all.some((e) => isLook(e.event_type)) });
  };
  const led = whatItLedTo(items);
  return items
    .filter((i) => i.source !== 'email_event' || !emailIds.has(i.metadata.contact_log_id as string))
    .map((item) => ({
      item,
      outcome: item.source === 'contact_log' ? outcomeOf(item.metadata.contact_log_id as string) : null,
      led: led.get(item.id)?.words ?? null,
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
  if (outcome.opens > 0) return `${outcome.opens === 1 ? 'Opened' : `Opened ${outcome.opens} times`}${outcome.clicked ? ', clicked a link' : ''}`;
  if (outcome.clicked) return 'Clicked a link';
  // Many emails go out without open tracking, and those can't say that nobody opened them.
  return outcome.delivered ? (outcome.tracked ? 'Delivered, not opened' : 'Delivered') : null;
}

export type HistoryFilter = 'all' | 'contact' | 'notes' | 'tasks' | 'app';
export const HISTORY_FILTERS: ReadonlyArray<{ id: HistoryFilter; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'contact', label: 'Contact' },
  { id: 'notes', label: 'Notes' },
  { id: 'tasks', label: 'Tasks' },
];
/** For a coach who uses Helm: what the app itself emailed them. */
export const APP_FILTER = { id: 'app', label: 'App mail' } as const;

function kindOf(item: TimelineItem): HistoryFilter {
  if (item.source === 'note' || (item.source === 'contact_log' && item.type === 'note')) return 'notes';
  if (item.source === 'task') return 'tasks';
  if (item.source === 'app_mail') return 'app';
  return item.source === 'stage' ? 'all' : 'contact';
}

/** The rows a filter shows, pinned notes first. A task still to do is left out: it has its own list above. */
export function pickHistory(entries: readonly HistoryEntry[], filter: HistoryFilter): HistoryEntry[] {
  const shown = entries.filter(({ item }) => {
    if (item.source === 'task' && ['pending', 'in_progress'].includes(String(item.metadata.status))) return false;
    // The app writes to a customer every day, which would bury what people said.
    return (filter === 'all' && item.source !== 'app_mail') || kindOf(item) === filter;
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

/** "June 2026" over the first row of each month. A pinned note is out of order, so it gets none. */
export function monthsOf(entries: readonly HistoryEntry[], word: (at: Date) => string): Array<string | null> {
  let last: string | null = null;
  return entries.map(({ item }) => {
    if (item.metadata.is_pinned === true) return null;
    const month = word(new Date(item.occurred_at));
    if (month === last) return null;
    last = month;
    return month;
  });
}

/** Mail text for a preview: the blank lines between paragraphs would use up the few lines it has. */
export const oneParagraph = (text: string) => text.replace(/\s*\n\s*\n\s*/g, '\n').trim();
