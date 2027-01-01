import type { NotificationDetail, NotificationReply } from '@/app/golf/actions/unified-notifications-model';
import { formatClock, formatWith, isoDay } from '../lib/dates';
import type { ChClock } from '../lib/clock-cookie';
import { formatHcp, formatSigned } from '../lib/format';

/**
 * The words on a bell card's ticket (BellTicket.tsx) and the facts a list row draws (BellRow.tsx), from what the server read about the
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

/** The one figure a row leads with on its seat: the month over the day, or a round's score over its figure to par. */
export function rowSeat(d: NotificationDetail): { figure: string; word: string; wordFirst: boolean; off: boolean } | null {
  const leaf = (date: string, off = false) => {
    const t = ticketDay(date);
    return { figure: t.day, word: t.month, wordFirst: true, off };
  };
  switch (d.t) {
    case 'event':
      return leaf(d.firstDay, d.cancelled);
    case 'task':
      return d.dueOn ? leaf(d.dueOn) : null;
    case 'dates':
      return leaf(d.firstDay);
    case 'round':
      return { figure: String(d.score), word: d.toPar === null ? 'score' : toParFigure(d.toPar), wordFirst: false, off: false };
    default:
      return null;
  }
}

export interface RowFactSet {
  /** The seat's figure in words, for a screen reader: the seat itself is a picture. */
  said: string | null;
  when: string | null;
  late: boolean;
  place: string | null;
  pairs: Array<[string, string]>;
  /** How many of the team, and what they did. */
  share: { n: number; of: number; did: string } | null;
  /** The reader's own answer; `ask`: it is still theirs to give. */
  chip: { text: string; ask: boolean } | null;
  /** A round's best and worst part against the Tour. */
  gained: Array<[string, number]>;
}

/**
 * What a list row says under its words, from the same read as the card's ticket. `seated`: the row leads with the day or the
 * score on a seat (`rowSeat`), so the line doesn't draw it again. Null when the detail says nothing a title doesn't.
 */
export function rowFacts(d: NotificationDetail, clock: ChClock, seated: boolean): RowFactSet | null {
  const none: RowFactSet = { said: null, when: null, late: false, place: null, pairs: [], share: null, chip: null, gained: [] };
  const day = (date: string) => ticketDay(date);
  switch (d.t) {
    case 'event': {
      const t = day(d.firstDay);
      const start = seated ? t.weekday : dayWords(t);
      const last = d.lastDay && d.lastDay > d.firstDay ? dayWords(day(d.lastDay)) : null;
      const time = last && !d.allDay ? formatClock(d.startsAt, d.zone, clock) : timeWords(d, clock);
      const when = last
        ? d.allDay
          ? `${start} to ${last}`
          : `${start}, ${time} to ${last}`
        : `${start}, ${time.replace(/^(All|From) /, (w) => w.toLowerCase())}`;
      return {
        ...none,
        said: seated ? `${t.month} ${t.day}` : null,
        when,
        place: d.place,
        share: !d.cancelled && d.replies ? { n: d.replies.going, of: d.replies.invited, did: 'going' } : null,
        chip: d.cancelled ? { text: 'Cancelled', ask: true } : d.own ? REPLY_WORDS[d.own] : null,
      };
    }
    case 'task': {
      if (!d.dueOn && d.of === null && !d.own) return null;
      const due = d.dueOn ? dueWords(d) : null;
      return {
        ...none,
        said: seated && d.dueOn ? dayWords(day(d.dueOn)) : null,
        when: due && !seated ? `${due} (${dayWords(day(d.dueOn!))})` : due,
        late: d.late,
        share: d.of !== null ? { n: d.done ?? 0, of: d.of, did: 'done' } : null,
        chip: d.of === null && d.own ? (d.own === 'done' ? { text: 'You’ve done it', ask: false } : { text: 'Still to do', ask: true }) : null,
      };
    }
    case 'post':
      if (d.of !== null) return { ...none, share: { n: d.acknowledged ?? 0, of: d.of, did: 'acknowledged' } };
      return d.own ? { ...none, chip: d.own === 'owed' ? { text: 'Needs your acknowledgement', ask: true } : { text: 'You acknowledged it', ask: false } } : null;
    case 'joiner': {
      const pairs: Array<[string, string]> = [];
      if (d.gradYear !== null) pairs.push(['Class of', String(d.gradYear)]);
      if (d.handicap !== null) pairs.push(['Handicap', formatHcp(d.handicap)]);
      return pairs.length || d.from ? { ...none, pairs, place: d.from } : null;
    }
    case 'dates': {
      const t = day(d.firstDay);
      const span = lengthWords(d.firstDay, d.lastDay);
      return { ...none, said: seated ? `${t.month} ${t.day}` : null, when: seated ? (span ?? t.weekday) : (spanWords(d.firstDay, d.lastDay) ?? dayWords(t)), place: d.place, pairs: d.facts.slice(0, 2) };
    }
    case 'round': {
      const sorted = [...d.gained].sort((a, b) => b[1] - a[1]);
      const score = d.toPar === null ? String(d.score) : `${d.score} (${toParFigure(d.toPar)})`;
      return { ...none, said: seated ? score : null, pairs: seated ? [] : [['Score', score]], when: `${dayWords(day(d.day))}${d.holes === 18 ? '' : `, ${d.holes} holes`}`, place: d.course, gained: sorted.length > 1 ? [sorted[0]!, sorted[sorted.length - 1]!] : [] };
    }
  }
}
