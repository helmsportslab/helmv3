import type { NotificationDetail, NotificationReply } from '@/app/golf/actions/unified-notifications-model';
import { formatClock, formatWith, isoDay } from '../lib/dates';
import type { ChClock } from '../lib/clock-cookie';
import { formatHcp, formatSigned } from '../lib/format';

/**
 * The words on a bell card's ticket (BellTicket.tsx) and the one line a list row says, from what the server read about the
 * item (`NotificationDetail`). Days and times are told in the team's zone, as Calendar tells them. Pure.
 */

export type EventDetail = Extract<NotificationDetail, { t: 'event' }>;

/** The day on a ticket's stub: "Thu", "12", "Mar". A plain date (YYYY-MM-DD) is that day everywhere. */
export interface TicketDay {
  weekday: string;
  day: string;
  month: string;
}

const noon = (day: string) => new Date(`${day.slice(0, 10)}T12:00:00Z`);

export function ticketDay(day: string): TicketDay {
  const d = noon(day);
  return {
    weekday: formatWith(d, { timeZone: 'UTC', weekday: 'short' }),
    day: formatWith(d, { timeZone: 'UTC', day: 'numeric' }),
    month: formatWith(d, { timeZone: 'UTC', month: 'short' }),
  };
}

/** "Thu, Mar 12". */
export const dayWords = (d: TicketDay): string => `${d.weekday}, ${d.month} ${d.day}`;

/** "9:00 AM to 11:00 AM", "From 9:00 AM" when it ends on another day, "All day". */
export function timeWords(e: Pick<EventDetail, 'startsAt' | 'endsAt' | 'allDay' | 'firstDay' | 'lastDay' | 'zone'>, clock: ChClock): string {
  if (e.allDay) return lengthWords(e.firstDay, e.lastDay) ?? 'All day';
  const from = formatClock(e.startsAt, e.zone, clock);
  if (!e.endsAt || e.endsAt === e.startsAt) return from;
  return isoDay(e.endsAt, e.zone) === isoDay(e.startsAt, e.zone) ? `${from} to ${formatClock(e.endsAt, e.zone, clock)}` : `From ${from}`;
}

/** "3 days, to Sat, Mar 14" beside a stub that says the first; nothing for one day. */
export function lengthWords(firstDay: string, lastDay: string | null): string | null {
  const days = lastDay ? Math.round((noon(lastDay).getTime() - noon(firstDay).getTime()) / 86_400_000) + 1 : 1;
  return lastDay && days > 1 ? `${days} days, to ${dayWords(ticketDay(lastDay))}` : null;
}

/** "Mar 12 to Mar 14", or nothing for one day (the stub already says it). */
export function spanWords(firstDay: string, lastDay: string | null): string | null {
  if (!lastDay || lastDay.slice(0, 10) <= firstDay.slice(0, 10)) return null;
  const a = ticketDay(firstDay);
  const b = ticketDay(lastDay);
  return `${a.month} ${a.day} to ${b.month} ${b.day}`;
}

/** A player's own answer, in Calendar's words; `ask`: it is still theirs to give. */
export const REPLY_WORDS: Record<NotificationReply, { text: string; ask: boolean }> = {
  accepted: { text: 'You accepted', ask: false },
  maybe: { text: 'You said maybe', ask: false },
  declined: { text: 'You declined', ask: false },
  pending: { text: 'Needs your answer', ask: true },
};

/** "3 haven’t answered", "Everyone has answered". */
export function waitingWords(waiting: number): string {
  if (waiting === 0) return 'Everyone has answered';
  return waiting === 1 ? '1 hasn’t answered' : `${waiting} haven’t answered`;
}

/** "Due tomorrow", "Due in 3 days", "3 days past due", "Was due yesterday". Done late is only the day it was due. */
export function dueWords(d: Extract<NotificationDetail, { t: 'task' }>): string {
  const n = d.inDays;
  if (n === null) return 'No due day';
  if (n === 0) return 'Due today';
  if (n === 1) return 'Due tomorrow';
  if (n > 1) return `Due in ${n} days`;
  if (!d.late) return 'Was due';
  return n === -1 ? '1 day past due' : `${-n} days past due`;
}

export const toParFigure = (toPar: number): string => (toPar === 0 ? 'E' : formatSigned(toPar, 0));

/** The list row's line: the facts that decide whether to open it. Null when the detail says nothing a title doesn't. */
export function detailLine(d: NotificationDetail, clock: ChClock): string | null {
  const join = (...parts: Array<string | null | undefined | false>) => parts.filter(Boolean).join(' · ') || null;
  switch (d.t) {
    case 'event': {
      const span = d.allDay ? spanWords(d.firstDay, d.lastDay) : null;
      const when = span ?? `${dayWords(ticketDay(d.firstDay))}, ${d.allDay ? 'all day' : formatClock(d.startsAt, d.zone, clock)}`;
      return join(when, d.cancelled ? 'Cancelled' : d.replies ? `${d.replies.going} of ${d.replies.invited} going` : d.own ? REPLY_WORDS[d.own].text : d.place);
    }
    case 'task':
      return join(d.dueOn && `Due ${dayWords(ticketDay(d.dueOn))}`, d.of !== null ? `${d.done} of ${d.of} done` : d.own === 'done' ? 'You’ve done it' : d.late && 'Past due');
    case 'post':
      return d.of !== null ? `${d.acknowledged} of ${d.of} acknowledged` : d.own === 'owed' ? 'Needs your acknowledgement' : d.own ? 'You acknowledged it' : null;
    case 'joiner':
      return join(d.gradYear !== null && `Class of ${d.gradYear}`, d.handicap !== null && `Handicap ${formatHcp(d.handicap)}`, d.from);
    case 'dates':
      return join(spanWords(d.firstDay, d.lastDay) ?? dayWords(ticketDay(d.firstDay)), d.place);
    case 'round':
      return join(d.toPar === null ? String(d.score) : `${d.score} (${toParFigure(d.toPar)})`, d.course);
  }
}
