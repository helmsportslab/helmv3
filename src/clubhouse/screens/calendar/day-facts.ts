// What a day, a week and the weeks ahead add up to, from the events the calendar already holds. Pure: both of the
// Calendar's pages can say the same figures from it.
import { isOut } from '../../data/availability';
import { addDays, busyFor, coachBlocksOn, inBand, isMajor, isPastEvent, openTimes, rsvpCounts, weekDates, type ChCalEvent, type ChCalPerson, type ChDaylight } from './model';

type Span = [number, number];

/** A team event that counts: on, and the viewer's own. A cancelled one, a class and blocked time are not the team's hours. */
export const counts = (e: ChCalEvent) => e.type !== 'class' && e.type !== 'busy' && !e.cancelled && !e.notInvited;
/** An event with hours of its own on one day. A run, an all-day event and one with no stated end have none to add up. */
const timed = (e: ChCalEvent) => !e.allDay && !e.span && !e.noEnd && e.start != null && e.end != null && e.end > e.start;

/** Hours covered, each once however many events lie over them. */
export function hoursOf(spans: Span[]): number {
  let to = -Infinity;
  let sum = 0;
  for (const [a, b] of [...spans].sort((x, y) => x[0] - y[0])) {
    sum += Math.max(0, b - Math.max(a, to));
    to = Math.max(to, b);
  }
  return sum;
}

/** "45 min", "2 h", "2 h 15 min". */
export function hoursWords(h: number): string {
  const m = Math.round(h * 60);
  const [hh, mm] = [Math.floor(m / 60), m % 60];
  return hh ? `${hh} h${mm ? ` ${mm} min` : ''}` : `${mm} min`;
}

export interface ChDayLoad {
  date: string;
  hours: number;
  /** Team events that day, a run's every day included. */
  n: number;
  /** Something holds the whole day, so its hours say nothing. */
  whole: boolean;
  /** A competition is on. */
  major: boolean;
  /** A player's own classes that day. */
  classes: number;
}
export interface ChWeekLoad {
  days: ChDayLoad[];
  hours: number;
  /** Events, a run of days once. */
  n: number;
  /** How many of them last all day or have no end to count. */
  untimed: number;
  classes: number;
}

/** The week round a date: the hours the team is together, day by day. */
export function weekLoad(events: ChCalEvent[], date: string): ChWeekLoad {
  const dates = weekDates(date);
  const ids = new Set<string>();
  const untimed = new Set<string>();
  const days = dates.map((d) => {
    const team = events.filter((e) => e.date === d && counts(e));
    for (const e of team) {
      ids.add(e.id);
      if (!timed(e)) untimed.add(e.id);
    }
    const spans = (list: ChCalEvent[]) => hoursOf(list.filter(timed).map((e) => [e.start!, e.end!]));
    return { date: d, n: team.length, whole: team.some(inBand), major: team.some((e) => isMajor(e.type)), hours: spans(team), classes: spans(events.filter((e) => e.date === d && e.type === 'class' && !e.cancelled)) };
  });
  const sum = (k: 'hours' | 'classes') => days.reduce((s, d) => s + d[k], 0);
  return { days, hours: sum('hours'), n: ids.size, untimed: untimed.size, classes: sum('classes') };
}

export interface ChNextComp {
  e: ChCalEvent;
  name: string;
  /** Days from today; 0 once it has begun. */
  days: number;
  live: boolean;
  /** Rounds, when the tournament is tracked. */
  rounds: number | null;
  /** Practices still to come before it starts. */
  practices: number;
}

/** The next tournament or qualifier, or the one under way, and the practices left before it. */
export function nextCompetition(events: ChCalEvent[], now: { date: string; hour: number }): ChNextComp | null {
  const e = events
    .filter((x) => isMajor(x.type) && counts(x) && x.date >= now.date && !isPastEvent(x, now))
    .sort((a, b) => a.date.localeCompare(b.date) || (a.start ?? 0) - (b.start ?? 0))[0];
  if (!e) return null;
  // A tournament's rounds are events of their own: its second morning is not a new competition.
  const first = e.round ? (events.filter((x) => x.round?.tournamentId === e.round!.tournamentId && !x.cancelled).map((x) => x.date).sort()[0] ?? e.date) : (e.span?.from ?? e.date);
  const begun = first < now.date || (e.date === now.date && (e.allDay || (e.start ?? 0) <= now.hour));
  const before = (x: ChCalEvent) => x.date < e.date || (x.date === e.date && (x.start ?? 0) < (e.start ?? 0));
  return {
    e,
    name: e.round?.name ?? e.title,
    days: Math.round((Date.parse(`${e.date}T12:00:00Z`) - Date.parse(`${now.date}T12:00:00Z`)) / 86_400_000),
    live: begun,
    rounds: e.round?.roundsCount ?? null,
    practices: begun ? 0 : events.filter((x) => x.type === 'practice' && counts(x) && before(x) && (x.date > now.date || (x.date === now.date && (x.end ?? x.start ?? 24) > now.hour))).length,
  };
}

/** How long a new event starts out, and the hour a free time is looked for nearest to: mid afternoon. */
const FREE_LEN = 2;
const FREE_NEAR = 15;

/** The next two hours, tomorrow or later in the coming week, when nobody on the team has anything on. */
export function nextFree(events: ChCalEvent[], people: string[], today: string, lightOn?: (d: string) => ChDaylight): { date: string; from: number; to: number } | null {
  if (!people.length) return null;
  // An event that names nobody is the whole team's.
  const held = events.map((e) => (counts(e) && !e.people.length ? { ...e, people } : e));
  for (let i = 1; i <= 7; i++) {
    const date = addDays(today, i);
    // Away at a tournament all day is not free, and the coach's own day off is not a day to plan.
    if (people.some((p) => busyFor(held, p, date).some((b) => b.end! - b.start! >= 24)) || coachBlocksOn(events, date).some((b) => b.allDay)) continue;
    // Who travels on a trip isn't saved, so nobody can be called free that day.
    if (events.some((e) => e.trip && e.date === date)) continue;
    const day = lightOn?.(date);
    const [rise, set] = [day?.rise ?? 0, day?.set ?? 24];
    const open = openTimes(held, people, date, FREE_LEN, undefined, FREE_NEAR, 3).sort((a, b) => Math.abs(a[0] - FREE_NEAR) - Math.abs(b[0] - FREE_NEAR));
    const w = open.find((x) => x[1] <= set && x[0] >= rise);
    if (w) return { date, from: w[0], to: w[1] };
  }
  return null;
}

/** Who said yes, of everyone asked; null for an event that doesn't ask. */
export function acceptedOf(e: ChCalEvent): { yes: number; of: number } | null {
  if (!e.rsvpRequired || !e.people.length || !counts(e)) return null;
  return { yes: rsvpCounts(e).accepted, of: e.people.length };
}

export interface ChLightDay {
  from: number;
  to: number;
  /** Team and own events on the day's line, with the row each stands on when two lie over each other. */
  blocks: Array<{ e: ChCalEvent; a: number; b: number; lane: 0 | 1 }>;
  /** The first event that is still on when the sun has set, and for how long. */
  dark: { e: ChCalEvent; by: number } | null;
}

/** Golf that is still on when the sun has set, and for how long; a meeting indoors doesn't need the light. */
export function pastSunset(e: ChCalEvent, light: ChDaylight | null | undefined): number | null {
  if (light?.set == null || (e.type !== 'practice' && !isMajor(e.type)) || !counts(e) || e.allDay || e.noEnd || e.span || e.start == null || e.end == null || e.start >= light.set) return null;
  const by = e.end - light.set;
  return by >= 0.25 ? by : null;
}

/** The light is drawn over the day itself: half an hour round the sun's own hours and the events. */
export function lightDay(events: ChCalEvent[], date: string, light: ChDaylight): ChLightDay {
  const list = events
    .filter((e) => e.date === date && !e.cancelled && !e.notInvited && !inBand(e) && e.start != null && e.end != null && e.end > e.start)
    .sort((a, b) => a.start! - b.start! || b.end! - a.end!);
  const ends = [-1, -1];
  const blocks = list.map((e) => {
    const lane = (e.start! >= ends[0]! ? 0 : 1) as 0 | 1;
    ends[lane] = Math.max(ends[lane]!, e.end!);
    return { e, a: e.start!, b: e.end!, lane };
  });
  const late = list.find((e) => pastSunset(e, light) != null);
  return {
    from: Math.max(0, Math.min(light.rise ?? 7, ...list.map((e) => e.start!)) - 0.5),
    to: Math.min(24, Math.max(light.set ?? 19, ...list.map((e) => e.end!)) + 0.5),
    blocks,
    dark: late ? { e: late, by: pastSunset(late, light)! } : null,
  };
}

/** Players invited who are injured or away (only a coach's data carries it). */
export function outOf(e: ChCalEvent, people: ReadonlyMap<string, ChCalPerson>): number {
  return e.people.filter((id) => isOut(people.get(id)?.availability)).length;
}
