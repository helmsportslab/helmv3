import { formatWith } from '../lib/dates';
import { eventHref } from '../screens/home/event-links';
import type { ChHomeEvent } from './home';
import type { ChLibraryRound } from './rounds-shape';

/**
 * What is waiting for the person who just signed in, beside the greeting (`/golf/welcome`): the next thing on the team
 * calendar for both, then a player's own last round or a coach's last seven days. Pure: `data/arrival.ts` reads, this
 * shapes, and each part says on its own whether it loaded, so one failed read never blanks the other or claims "nothing".
 */
export type ChArrivalNext =
  | {
      status: 'event';
      id: string;
      title: string;
      kind: string;
      /** The day to print on the calendar leaf, team-local YYYY-MM-DD: the first day, or today while a longer event runs. */
      date: string;
      /** "Today", "Tomorrow", "Friday", "Sat, Oct 24", or "Under way". */
      when: string;
      /** "3:30 PM", or null for an all-day event and for a trip, whose days are what this says (its departure is on Team Hub, which it opens). */
      time: string | null;
      place: string | null;
      /** A player's own reply on an event that asks for one. */
      reply: 'needed' | 'going' | null;
      href: string;
    }
  | { status: 'none' }
  | { status: 'failed' };

export type ChArrivalRound =
  | { status: 'round'; href: string; score: number; toPar: number | null; holes: number; course: string; /** "Sun, Oct 11" */ day: string; /** Strokes against par, this round less the one before of the same length: negative is better. */ change: number | null }
  /** Finished rounds, none with a score: not "no rounds". */
  | { status: 'unscored' }
  | { status: 'none' }
  | { status: 'failed' };

export interface ChArrivalDay {
  /** Team-local YYYY-MM-DD. */
  date: string;
  /** "M", "T"… */
  letter: string;
  rounds: number;
  today: boolean;
}

export type ChArrivalWeek = { status: 'week'; days: ChArrivalDay[]; rounds: number; posted: number; roster: number; href: string } | { status: 'failed' };

export type ChArrival = { role: 'player'; next: ChArrivalNext; round: ChArrivalRound } | { role: 'coach'; next: ChArrivalNext; week: ChArrivalWeek };

const KIND: Record<ChHomeEvent['type'], string> = { practice: 'Practice', qualifier: 'Qualifier', tournament: 'Tournament', meeting: 'Meeting', travel: 'Travel', other: 'Team event' };
const MS_DAY = 86_400_000;
const utc = (day: string) => Date.parse(`${day}T00:00:00Z`);

/** A date `n` days on, both team-local YYYY-MM-DD. */
export const shiftDay = (day: string, n: number) => new Date(utc(day) + n * MS_DAY).toISOString().slice(0, 10);

const wordsOf = (day: string, options: Intl.DateTimeFormatOptions) => formatWith(utc(day), { ...options, timeZone: 'UTC' });

/** "Today", "Tomorrow", the weekday inside the next six days, then "Sat, Oct 24": a bare weekday past that could be read as this week's. */
export function dayWords(day: string, today: string): string {
  const away = Math.round((utc(day) - utc(today)) / MS_DAY);
  if (away === 0) return 'Today';
  if (away === 1) return 'Tomorrow';
  if (away === -1) return 'Yesterday';
  if (away > 1 && away < 7) return wordsOf(day, { weekday: 'long' });
  return wordsOf(day, { weekday: 'short', month: 'short', day: 'numeric' });
}

/** The leaf's two lines: "OCT" is set by the style, so this is "Oct" and "24". */
export const leafOf = (day: string) => ({ month: wordsOf(day, { month: 'short' }), day: String(Number(day.slice(8, 10))) });

export function shapeNext(week: { today: string; week: { error: boolean }; next: ChHomeEvent | null; after: ChHomeEvent | null; afterError: boolean } | null): ChArrivalNext {
  if (!week || week.week.error) return { status: 'failed' };
  const e = week.next ?? week.after;
  // Nothing left this week and what follows didn't load: unknown, never "nothing on the calendar".
  if (!e) return { status: week.afterError ? 'failed' : 'none' };
  const running = e.date < week.today;
  const date = running ? week.today : e.date;
  return {
    status: 'event',
    id: e.id,
    title: e.title,
    kind: KIND[e.type],
    date,
    when: running ? 'Under way' : dayWords(date, week.today),
    time: e.allDay || running ? null : e.startLabel,
    place: e.location,
    reply: e.mine ?? null,
    href: eventHref(e),
  };
}

/** `rounds` newest first. The change compares against par and only with a round of the same length, so nine holes never read as a record 18. */
export function shapeRound(rounds: readonly Pick<ChLibraryRound, 'id' | 'score' | 'toPar' | 'holes' | 'course' | 'date'>[] | null, unscored = false): ChArrivalRound {
  if (!rounds) return { status: 'failed' };
  const last = rounds[0];
  if (!last) return unscored ? { status: 'unscored' } : { status: 'none' };
  const before = rounds.slice(1).find((r) => r.holes === last.holes && r.toPar !== null);
  return {
    status: 'round',
    href: `/golf/dashboard/rounds/${last.id}`,
    score: last.score,
    toPar: last.toPar,
    holes: last.holes,
    course: last.course,
    day: wordsOf(last.date, { weekday: 'short', month: 'short', day: 'numeric' }),
    change: last.toPar !== null && before && before.toPar !== null ? last.toPar - before.toPar : null,
  };
}

/** "3 better to par than your last 18 holes": it names the length, because a nine between the two is skipped. Nothing to compare says nothing. */
export function changeWords(change: number | null, holes: number): string | null {
  if (change === null) return null;
  const before = `your last ${holes} holes`;
  if (change === 0) return `Level to par with ${before}`;
  return `${Math.abs(change)} ${change < 0 ? 'better' : 'worse'} to par than ${before}`;
}

/** The last seven days to today, every day drawn (a day with no round is a real zero once the read has answered). */
export function shapeWeek(rows: readonly { player_id: string; round_date: string }[] | null, roster: number | null, today: string): ChArrivalWeek {
  if (!rows || roster === null) return { status: 'failed' };
  const from = shiftDay(today, -6);
  const inWeek = rows.map((r) => ({ who: r.player_id, day: r.round_date.slice(0, 10) })).filter((r) => r.day >= from && r.day <= today);
  const days = Array.from({ length: 7 }, (_, i): ChArrivalDay => {
    const date = shiftDay(from, i);
    return { date, letter: wordsOf(date, { weekday: 'narrow' }), rounds: inWeek.filter((r) => r.day === date).length, today: date === today };
  });
  return { status: 'week', days, rounds: inWeek.length, posted: new Set(inWeek.map((r) => r.who)).size, roster, href: '/golf/dashboard/rounds' };
}
