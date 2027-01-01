import { freeCheck, type ChClassTerms } from './free-check';
import { addDays, busyFor, coachBlocksOn, inBand, isMajor, isPastEvent, overlaps, weekDates, type ChCalEvent, type ChCalPerson, type ChDaylight } from './model';

/*
 * What the page already knows of the week, as figures: the next event, the hours on the calendar, the road to the next
 * competition and the times still open for everyone. Pure, and read from the loaded events alone.
 */

interface Now {
  date: string;
  hour: number;
}

/** The team's own events: never a class, busy time, a cancelled one, or (for a player) one they were left off. */
export const isTeamEvent = (e: ChCalEvent): boolean => e.type !== 'class' && e.type !== 'busy' && !e.cancelled && !e.notInvited && !e.prospect;
const byStart = (a: ChCalEvent, b: ChCalEvent) => (a.start ?? -1) - (b.start ?? -1);

/** #2855: the next event across the loaded range, not only today. A later day of a run already under way isn't next. */
export function nextEvent(events: ChCalEvent[], now: Now): ChCalEvent | undefined {
  return events
    .filter((e) => isTeamEvent(e) && !(e.span && e.span.from <= now.date) && (e.date === now.date ? !e.allDay && (e.start ?? 0) > now.hour : e.date > now.date))
    .sort((a, b) => a.date.localeCompare(b.date) || byStart(a, b))[0];
}

/** "in 56 min", "in 2 h 5 min": how far off an hour of today is. */
export function untilWords(from: number, to: number): string {
  const mins = Math.max(0, Math.round((to - from) * 60));
  if (mins < 60) return `in ${mins} min`;
  return `in ${Math.floor(mins / 60)} h${mins % 60 ? ` ${mins % 60} min` : ''}`;
}

/** "6 h 30 min", "45 min", "0 h". */
export function hoursWords(h: number): string {
  const mins = Math.round(h * 60);
  const [hr, min] = [Math.floor(mins / 60), mins % 60];
  return hr && min ? `${hr} h ${min} min` : min ? `${min} min` : `${hr} h`;
}

export type LoadKind = 'practice' | 'competition' | 'travel' | 'other';
export const LOAD_KINDS: readonly LoadKind[] = ['competition', 'practice', 'travel', 'other'];
export const LOAD_LABEL: Record<LoadKind, string> = { competition: 'Competition', practice: 'Practice', travel: 'Travel', other: 'Meetings and other' };
const kindOf = (e: ChCalEvent): LoadKind => (e.type === 'practice' ? 'practice' : isMajor(e.type) ? 'competition' : e.type === 'travel' ? 'travel' : 'other');

export interface DayLoad {
  date: string;
  hours: Record<LoadKind, number>;
  total: number;
  /** Events with no hours of their own to count: all day, over several days, or with no end saved. */
  untimed: ChCalEvent[];
}

/** One day's hours by kind. Two events at once are one stretch of the day, counted for the first kind in LOAD_KINDS. */
export function dayLoad(events: ChCalEvent[], date: string): DayLoad {
  const on = events.filter((e) => e.date === date && isTeamEvent(e));
  const timed = (e: ChCalEvent) => !inBand(e) && !e.span && !e.noEnd && e.start != null && e.end != null && e.end > e.start;
  const hours: Record<LoadKind, number> = { competition: 0, practice: 0, travel: 0, other: 0 };
  const taken: Array<[number, number]> = [];
  for (const k of LOAD_KINDS) {
    for (const e of on.filter((x) => timed(x) && kindOf(x) === k).sort(byStart)) {
      let parts: Array<[number, number]> = [[e.start!, e.end!]];
      for (const [a, b] of taken) parts = parts.flatMap(([s, t]) => (b <= s || a >= t ? [[s, t]] : [[s, a], [b, t]]).filter(([x, y]) => y! > x!) as Array<[number, number]>);
      hours[k] += parts.reduce((n, [s, t]) => n + t - s, 0);
      taken.push(...parts);
    }
  }
  return { date, hours, total: LOAD_KINDS.reduce((n, k) => n + hours[k], 0), untimed: on.filter((e) => !timed(e)) };
}

export interface WeekLoad {
  days: DayLoad[];
  total: number;
  kinds: LoadKind[];
  /** The week before's hours; null when those days weren't read. */
  before: number | null;
}

/** The week that holds `date`, with the one before it to compare. */
export function weekLoad(events: ChCalEvent[], date: string, range: { from: string; to: string }): WeekLoad {
  const sum = (ds: DayLoad[]) => ds.reduce((n, d) => n + d.total, 0);
  const days = weekDates(date).map((d) => dayLoad(events, d));
  const prev = weekDates(addDays(days[0]!.date, -7));
  return {
    days,
    total: sum(days),
    kinds: LOAD_KINDS.filter((k) => days.some((d) => d.hours[k] > 0)),
    before: range.from <= prev[0]! ? sum(prev.map((d) => dayLoad(events, d))) : null,
  };
}

/** The top of the hours axis: even, so its middle is a whole hour, and never under 4. */
export const axisTop = (days: DayLoad[]): number => Math.max(4, Math.ceil(Math.max(0, ...days.map((d) => d.total)) / 2) * 2);

export const daysBetween = (a: string, b: string): number => Math.round((Date.parse(`${b}T12:00:00Z`) - Date.parse(`${a}T12:00:00Z`)) / 86_400_000);

export interface Road {
  event: ChCalEvent;
  /** 0 while it is on. */
  days: number;
  /** Which day of a run today is, while it is on. */
  dayOf: { n: number; of: number } | null;
  /** The days from today that hold a practice before it starts. */
  practices: ChCalEvent[];
  /** The team's way there: the first travel event in the three days up to it. */
  leaves: ChCalEvent | null;
}

/** The qualifier or tournament that is on today, else the next one, and what stands between today and it. */
export function roadTo(events: ChCalEvent[], now: Now): Road | null {
  const team = events.filter(isTeamEvent);
  const event = team
    .filter((e) => isMajor(e.type) && e.date >= now.date && !isPastEvent(e, now) && (!e.span || e.date === (e.span.from > now.date ? e.span.from : now.date)))
    .sort((a, b) => a.date.localeCompare(b.date) || byStart(a, b))[0];
  if (!event) return null;
  const before = (e: ChCalEvent) => e.date < event.date || (e.date === event.date && (event.start == null || (e.start ?? 0) < event.start));
  const practices = team.filter((e) => e.type === 'practice' && e.date >= now.date && !isPastEvent(e, now) && before(e)).sort((a, b) => a.date.localeCompare(b.date) || byStart(a, b));
  const leaves =
    team
      .filter((e) => e.type === 'travel' && e.date >= now.date && !isPastEvent(e, now) && (!e.span || e.date === e.span.from) && !(e.trip?.dates && e.trip.dates.from < e.date) && e.date >= addDays(event.date, -3) && (e.date < event.date || (e.date === event.date && (e.allDay || event.start == null || (e.start ?? 0) <= event.start))))
      .sort((a, b) => a.date.localeCompare(b.date) || byStart(a, b))[0] ?? null;
  const dayOf = event.span && event.date === now.date ? { n: daysBetween(event.span.from, now.date) + 1, of: daysBetween(event.span.from, event.span.to) + 1 } : null;
  return { event, days: daysBetween(now.date, event.date), dayOf, practices, leaves };
}

export interface OpenTime {
  date: string;
  win: [number, number];
}

const OPEN_LEN = 2;

/**
 * The next two-hour times in daylight when no player has a class or an event, on days with no practice yet. One a day,
 * the closest to mid-afternoon. Only what was read is checked; `unknown` is how many players have no classes saved.
 */
export function openForAll(o: { events: ChCalEvent[]; people: ReadonlyMap<string, ChCalPerson>; terms: ChClassTerms | null; now: Now; to: string; light?: (d: string) => ChDaylight; max?: number }): { times: OpenTime[]; unknown: number } {
  const ids = [...o.people.keys()];
  const times: OpenTime[] = [];
  // Whose classes were never seen is the roster's to say, whether or not a time was found.
  const unknown = ids.filter((p) => !o.terms?.[p] && !o.events.some((e) => e.type === 'class' && e.owner === p)).length;
  for (let i = 0; i < 7 && ids.length; i++) {
    const date = addDays(o.now.date, i);
    if (date > o.to) break;
    const team = o.events.filter((e) => e.date === date && isTeamEvent(e));
    if (team.some((e) => e.allDay || e.type === 'practice' || isMajor(e.type) || e.type === 'travel')) continue;
    const light = o.light?.(date);
    const first = Math.max(7, light?.rise ?? 7, i === 0 ? o.now.hour : 0);
    const last = Math.min(20, light?.set ?? 20);
    const busy = [...ids.flatMap((p) => busyFor(o.events, p, date).filter((e) => !e.allDay)), ...coachBlocksOn(o.events, date), ...team].filter((e) => e.start != null && e.end != null).map((e) => [e.start!, e.end!] as [number, number]);
    let win: [number, number] | null = null;
    for (let s = Math.ceil(first * 4) / 4; s + OPEN_LEN <= last; s += 0.25) {
      const w: [number, number] = [s, s + OPEN_LEN];
      if (!busy.some((b) => overlaps(w, b)) && (!win || Math.abs(s - 15) < Math.abs(win[0] - 15))) win = w;
    }
    if (!win || coachBlocksOn(o.events, date).some((b) => b.allDay)) continue;
    const check = freeCheck({ events: o.events, terms: o.terms, invited: ids, date, win });
    if (check.busy.length || check.away.length || check.trips.length) continue;
    times.push({ date, win });
    if (times.length >= (o.max ?? 3)) break;
  }
  return { times, unknown };
}

/** Where an hour stands across the day line, 0 to 1: the light takes the middle, the dark hours the ends. */
export function dayLineAt(h: number, rise: number, set: number): number {
  const END = 0.12;
  if (h <= rise) return rise <= 0 ? END : (Math.max(0, h) / rise) * END;
  if (h >= set) return 1 - END + (set >= 24 ? 0 : ((Math.min(24, h) - set) / (24 - set)) * END);
  return END + ((h - rise) / (set - rise)) * (1 - 2 * END);
}
