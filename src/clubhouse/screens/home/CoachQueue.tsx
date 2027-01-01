import type { ChCoachQueue } from '../../data/home';
import { rebuiltHref } from '../../shell/nav';
import { weekdayMonthDay } from '../../lib/dates';
import { CALENDAR } from './event-links';

/** One part of the row: its words, where it opens, and (replies across events) what the link's title says. */
export interface ChQueuePart {
  key: 'joins' | 'replies' | 'tasks' | 'posts' | `close-${string}`;
  text: string;
  href: string;
  title?: string;
  /**
   * HOME-10: the capsule's quiet second part, in words a finger and VoiceOver both get: how many events the replies are
   * spread over ("3 events"), or the one event's name.
   */
  sub?: string;
  /** The events the replies are spread over, each opening itself; only with more than one. */
  events?: Array<{ id: string; title: string; when: string; missing: number; href: string }>;
  /** The count alone, and the words after it, for the desk's count cards (premium plan §3.1). */
  count: number;
  label: string;
}

const n = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`;
const words = (count: number, one: string, many: string) => (count === 1 ? one : many);

/**
 * "1 join request · 3 replies missing · 2 tasks overdue · 1 post awaiting acknowledgement" (spec B §2): only the parts
 * above zero, in that order, each opening the screen that holds it. After them, one "Close Fall Qualifier" for each
 * qualifier still open past its last day, opening its page (QUAL-C13). A part that didn't load (null) is left out and
 * `failed` says so; it is never counted as 0. A screen not rebuilt for coaches drops its part.
 */
export function queueParts(queue: ChCoachQueue | null | undefined): { parts: ChQueuePart[]; failed: boolean } {
  if (!queue) return { parts: [], failed: false };
  const parts: ChQueuePart[] = [];
  const add = (part: Omit<ChQueuePart, 'href' | 'label'> & { href: string | null; one: string; many: string }) => {
    const { one, many, ...rest } = part;
    if (rest.href) parts.push({ ...rest, href: rest.href, label: words(rest.count, one, many) });
  };
  if (queue.joinRequests) add({ key: 'joins', count: queue.joinRequests, one: 'join request', many: 'join requests', text: n(queue.joinRequests, 'join request', 'join requests'), href: rebuiltHref('/golf/dashboard/roster?tab=requests', 'coach') });
  if (queue.replies?.missing) {
    const events = queue.replies.events;
    const one = events.length === 1 ? events[0]! : null;
    add({
      key: 'replies',
      count: queue.replies.missing,
      // Owner, 3 Dec 2026: an event is accepted or not; never "reply" or "RSVP" on Home.
      one: 'not accepted',
      many: 'not accepted',
      text: `${queue.replies.missing} not accepted`,
      // One event holds them: that event; more: the calendar. The capsule says which, or how many (HOME-10).
      href: rebuiltHref(one ? `${CALENDAR}?date=${one.date}&event=${one.id}` : CALENDAR, 'coach'),
      title: one ? undefined : `across ${events.length} events`,
      ...(one ? {} : { events: events.flatMap((e) => { const href = rebuiltHref(`${CALENDAR}?date=${e.date}&event=${e.id}`, 'coach'); return href ? [{ id: e.id, title: e.title?.trim() || 'Event', when: weekdayMonthDay(e.date), missing: e.missing, href }] : []; }) }),
      sub: one ? (one.title?.trim() || undefined) : events.length > 1 ? `${events.length} events` : undefined,
    });
  }
  if (queue.overdueTasks) add({ key: 'tasks', count: queue.overdueTasks, one: 'task overdue', many: 'tasks overdue', text: n(queue.overdueTasks, 'task overdue', 'tasks overdue'), href: rebuiltHref('/golf/dashboard/team-hub?tab=tasks', 'coach') });
  if (queue.unackedPosts) add({ key: 'posts', count: queue.unackedPosts, one: 'post awaiting acknowledgement', many: 'posts awaiting acknowledgement', text: n(queue.unackedPosts, 'post awaiting acknowledgement', 'posts awaiting acknowledgement'), href: rebuiltHref('/golf/dashboard/team-hub?tab=ann', 'coach') });
  for (const q of queue.endedQualifiers ?? []) {
    const text = `Close ${q.name}`;
    add({ key: `close-${q.id}`, count: 1, one: text, many: text, text, href: rebuiltHref(`/golf/dashboard/qualifiers/${q.id}`, 'coach') });
  }
  const failed = queue.joinRequests == null || queue.replies == null || queue.overdueTasks == null || queue.unackedPosts == null || queue.endedQualifiers === null;
  return { parts, failed };
}
