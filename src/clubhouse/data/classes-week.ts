import { addDays, conflictsOf, dateOf, dayToken, eventLabel, eventWindowOn, hasNoDays, hasTime, inTerm, meetsOn, toMinutes, type ChClass, type ChClassesPage, type ChTeamEvent, type ChTerm } from './classes-shape';
import { tripBack, tripTitle, type ChHomeTripRow } from './home-trips';

/**
 * What a player's classes and the team's events say together (Classes, P012): the week as a timetable, the next place to be, the time left
 * open, and the trips still ahead with the classes that meet while the team is away. Pure, and every figure is counted from rows the page read.
 */

type Terms = ChClassesPage['teamTerms'];
type Exam = { id: string; on: string; start: string; end: string; label: string };

export interface ChTrip extends ChTeamEvent {
  /** Where it opens: its event on Calendar, or a trip with no event in Team Hub. */
  href: string;
}
export interface ChAhead {
  trips: ChTrip[];
  error: boolean;
}

export const eventHref = (e: Pick<ChTeamEvent, 'id' | 'startDate'>) => `/golf/dashboard/calendar?date=${e.startDate}&event=${encodeURIComponent(e.id)}`;
export const dayHref = (iso: string) => `/golf/dashboard/calendar?date=${iso}`;
export const daysBetween = (a: string, b: string) => Math.round((dateOf(b).getTime() - dateOf(a).getTime()) / 86_400_000);

/** The classes that meet on a day at a known time, in order. */
export const classesOn = (classes: readonly ChClass[], iso: string, term: ChTerm, teamTerms?: Terms): ChClass[] =>
  classes
    .filter((c) => inTerm(c, term) && !hasNoDays(c) && hasTime(c) && meetsOn(c, iso, term, teamTerms))
    .sort((a, b) => toMinutes(a.start)! - toMinutes(b.start)! || a.id.localeCompare(b.id));

// ── Trips ahead ──────────────────────────────────────────────────────────────

/**
 * The trips from the team's events and Team Hub's own trips, each once. A trip linked to an event is that event, for all the days the team
 * is gone; one whose event this page doesn't have (cancelled, or not the player's to see) is left out with it.
 */
export function tripsFrom(events: readonly ChTeamEvent[], rows: readonly ChHomeTripRow[], todayIso: string): ChTrip[] {
  const byId = new Map<string, ChTrip>(events.map((e) => [e.id, { ...e, href: eventHref(e) }]));
  for (const r of rows) {
    const back = tripBack(r);
    if (!r.departure_date || !back || r.is_test) continue;
    const leaves = toMinutes(r.departure_time) ?? 0;
    const home = toMinutes(r.return_time) ?? 1440;
    const own = r.event_id ? byId.get(r.event_id) : undefined;
    if (r.event_id && !own) continue;
    if (own) {
      const first = r.departure_date < own.startDate;
      const last = back > own.endDate;
      byId.set(own.id, {
        ...own,
        startDate: first ? r.departure_date : own.startDate,
        startMin: first ? leaves : own.startMin,
        endDate: last ? back : own.endDate,
        endMin: last ? home : own.endMin,
        allDay: own.allDay && !first && !last,
      });
    } else
      byId.set(`trip:${r.id}`, {
        id: `trip:${r.id}`,
        title: tripTitle(r),
        type: 'travel',
        startDate: r.departure_date,
        startMin: leaves,
        endDate: back,
        endMin: home,
        allDay: leaves === 0 && home === 1440,
        where: r.destination,
        href: `/golf/dashboard/team-hub?tab=travel&trip=${encodeURIComponent(r.id)}`,
      });
  }
  return [...byId.values()].filter((e) => e.endDate >= todayIso).sort((a, b) => a.startDate.localeCompare(b.startDate) || a.startMin - b.startMin || a.id.localeCompare(b.id));
}

export interface ChTripClasses {
  key: string;
  trip: ChTrip;
  from: string;
  to: string;
  /** Each class that meets while the team is away, and on which days. */
  hits: Array<{ c: ChClass; dates: string[] }>;
  /** How many meetings that is. */
  meetings: number;
}

/** Each stretch away, with the classes that meet during it. A bus and the tournament it goes to are one stretch, so no meeting counts twice. */
export function tripClasses(trips: readonly ChTrip[], classes: readonly ChClass[], term: ChTerm, todayIso: string, teamTerms?: Terms): ChTripClasses[] {
  const spans: Array<{ parts: ChTrip[]; from: string; to: string }> = [];
  for (const t of trips) {
    const open = spans.at(-1);
    if (open && t.startDate <= open.to) {
      open.parts.push(t);
      if (t.endDate > open.to) open.to = t.endDate;
    } else spans.push({ parts: [t], from: t.startDate, to: t.endDate });
  }
  return spans.map(({ parts, from, to }) => {
    const dates: string[] = [];
    for (let d = from < todayIso ? todayIso : from; d <= to && d <= term.end; d = addDays(d, 1)) dates.push(d);
    const own = classes.filter((c) => inTerm(c, term));
    const met = new Set(conflictsOf(own, parts, dates, (c, d) => meetsOn(c, d, term, teamTerms)).map((x) => `${x.classId}|${x.date}`));
    const hits = own.map((c) => ({ c, dates: dates.filter((d) => met.has(`${c.id}|${d}`)) })).filter((h) => h.dates.length > 0);
    // The competition names the stretch, not the bus to it.
    const trip = parts.find((p) => p.type !== 'travel') ?? parts[0]!;
    return { key: trip.id, trip, from, to, hits, meetings: met.size };
  });
}

// ── The week ─────────────────────────────────────────────────────────────────

export interface ChGridDay {
  iso: string;
  token: string;
  /** Minutes in class. */
  inClass: number;
  classes: Array<{ c: ChClass; from: number; to: number; lane: number; lanes: number; clash: boolean }>;
  events: Array<{ e: ChTeamEvent; from: number; to: number }>;
  /** On all day, or the whole of what the timetable shows. */
  allDay: ChTeamEvent[];
  exams: Array<{ x: Exam; from: number; to: number }>;
}
export interface ChGrid {
  days: ChGridDay[];
  from: number;
  to: number;
  inClass: number;
}

const DAY_FROM = 8 * 60;
const DAY_TO = 18 * 60;

/** The week's days and hours. The weekend shows only when something is on it, and the hours open to whatever starts early or runs late. */
export function weekGrid(input: { classes: readonly ChClass[]; events: readonly ChTeamEvent[]; dates: readonly string[]; term: ChTerm; teamTerms?: Terms; exams?: readonly Exam[] }): ChGrid {
  const { classes, events, dates, term, teamTerms, exams = [] } = input;
  const days = dates.map((iso): ChGridDay => {
    const held = events.flatMap((e) => {
      const w = eventWindowOn(e, iso);
      return w ? [{ e, from: w[0], to: w[1] }] : [];
    });
    const on = classesOn(classes, iso, term, teamTerms).flatMap((c) => {
      const from = toMinutes(c.start)!;
      const to = toMinutes(c.end)!;
      return to > from ? [{ c, from, to }] : [];
    });
    return {
      iso,
      token: dayToken(iso),
      // Two classes at once are one stretch of time, not two.
      inClass: merge(on).reduce((s, x) => s + x.to - x.from, 0),
      classes: lanesOf(on).map((b) => ({ ...b, clash: held.some((h) => h.from < b.to && b.from < h.to) })),
      events: held.filter((h) => h.to - h.from < 1440),
      allDay: held.filter((h) => h.to - h.from >= 1440).map((h) => h.e),
      exams: exams
        .filter((x) => x.on === iso)
        .flatMap((x) => {
          const from = toMinutes(x.start);
          const to = toMinutes(x.end);
          return from != null && to != null && to > from ? [{ x, from, to }] : [];
        }),
    };
  });
  const busy = (d: ChGridDay) => d.classes.length + d.events.length + d.allDay.length + d.exams.length > 0;
  const shown = days.filter((d, i) => i < 5 || busy(d) || (i === 5 && busy(days[6]!)));
  const timed = shown.flatMap((d) => [...d.classes, ...d.exams, ...d.events.filter((e) => e.from > 0 && e.to < 1440)]);
  return {
    days: shown,
    from: Math.floor(Math.min(DAY_FROM, ...timed.map((t) => t.from)) / 60) * 60,
    to: Math.ceil(Math.max(DAY_TO, ...timed.map((t) => t.to)) / 60) * 60,
    inClass: shown.reduce((s, d) => s + d.inClass, 0),
  };
}

type Span = { from: number; to: number };

function merge(list: readonly Span[]): Span[] {
  const out: Span[] = [];
  for (const s of [...list].sort((a, b) => a.from - b.from)) {
    const last = out.at(-1);
    if (last && s.from <= last.to) last.to = Math.max(last.to, s.to);
    else out.push({ from: s.from, to: s.to });
  }
  return out;
}

/** Classes at the same time stand side by side. */
function lanesOf<T extends Span>(list: readonly T[]): Array<T & { lane: number; lanes: number }> {
  const out: Array<T & { lane: number; lanes: number }> = [];
  let group: typeof out = [];
  let ends: number[] = [];
  const close = () => {
    for (const b of group) b.lanes = ends.length;
    group = [];
    ends = [];
  };
  for (const b of list) {
    if (group.length && b.from >= Math.max(...ends)) close();
    const free = ends.findIndex((e) => e <= b.from);
    const lane = free < 0 ? ends.length : free;
    ends[lane] = b.to;
    const placed = { ...b, lane, lanes: 1 };
    group.push(placed);
    out.push(placed);
  }
  close();
  return out;
}

// ── Open time ────────────────────────────────────────────────────────────────

export const OPEN_FROM = 7 * 60;
export const OPEN_TO = 19 * 60;

/** The longest stretch of a day, 7 AM to 7 PM, with no class, exam or team event. `after` starts today at now. Null when none is half an hour long. */
export function longestOpen(d: ChGridDay, after = OPEN_FROM): Span | null {
  if (d.allDay.length) return null;
  const busy = merge([...d.classes, ...d.events, ...d.exams]);
  let at = Math.max(OPEN_FROM, after);
  let best: Span | null = null;
  for (const b of [...busy, { from: OPEN_TO, to: OPEN_TO }]) {
    const to = Math.min(b.from, OPEN_TO);
    if (to - at >= 30 && (!best || to - at > best.to - best.from)) best = { from: at, to };
    at = Math.max(at, b.to);
  }
  return best;
}

/** "2 h 15 min", "45 min". */
export const spanWords = (minutes: number) => [Math.floor(minutes / 60) ? `${Math.floor(minutes / 60)} h` : null, minutes % 60 ? `${minutes % 60} min` : null].filter(Boolean).join(' ') || '0 min';

// ── Next up ──────────────────────────────────────────────────────────────────

export type ChNextUp = { iso: string; from: number; to: number; now: boolean } & ({ kind: 'class'; c: ChClass } | { kind: 'event'; e: ChTeamEvent });

/**
 * Where the player has to be: what is on now, else the next class or team event up to the term's last day. A class comes before an event at
 * the same minute. An event that is on all day has no time to be anywhere, so it isn't one. `minute` is now on the team's clock.
 */
export const nextUp = (input: UpInput): ChNextUp | null => comingUp(input, 1)[0] ?? null;

type UpInput = { classes: readonly ChClass[]; events: readonly ChTeamEvent[]; term: ChTerm; teamTerms?: Terms; todayIso: string; minute: number };

/** `nextUp` and what follows it, `count` in all, in the order they happen. */
export function comingUp(input: UpInput, count: number): ChNextUp[] {
  const out: ChNextUp[] = [];
  const { classes, events, term, teamTerms, todayIso, minute } = input;
  for (let iso = todayIso; iso <= term.end && out.length < count; iso = addDays(iso, 1)) {
    const at = iso === todayIso ? minute : -1;
    const list: ChNextUp[] = [
      ...classesOn(classes, iso, term, teamTerms).map((c) => ({ kind: 'class' as const, c, iso, from: toMinutes(c.start)!, to: toMinutes(c.end)!, now: false })),
      ...events.flatMap((e) => {
        const w = eventWindowOn(e, iso);
        // The second day of a trip isn't a new place to be.
        return w && !e.allDay && iso === e.startDate ? [{ kind: 'event' as const, e, iso, from: w[0], to: w[1], now: false }] : [];
      }),
    ];
    const left = list.filter((x) => x.to > at).map((x) => ({ ...x, now: x.from <= at }));
    const eventLast = (a: ChNextUp, b: ChNextUp) => Number(a.kind === 'event') - Number(b.kind === 'event');
    left.sort((a, b) => Number(b.now) - Number(a.now) || (a.now ? eventLast(a, b) || a.from - b.from : a.from - b.from || eventLast(a, b)));
    out.push(...left);
  }
  return out.slice(0, count);
}

export const nextUpName = (n: ChNextUp) => (n.kind === 'class' ? n.c.name : eventLabel(n.e));

// ── The term ─────────────────────────────────────────────────────────────────

export interface ChTermWeek {
  n: number;
  state: 'past' | 'now' | 'ahead';
  /** Every weekday of it is a no-class day. Known from this week on, as the breaks are. */
  off: boolean;
  trip: boolean;
  exam: boolean;
}

export function termWeeks(term: ChTerm, trips: readonly Pick<ChTeamEvent, 'startDate' | 'endDate'>[], exams: readonly Pick<Exam, 'on'>[]): ChTermWeek[] {
  return Array.from({ length: term.weeks }, (_, i) => {
    const days = Array.from({ length: 7 }, (_x, d) => addDays(term.start, i * 7 + d)).filter((d) => d <= term.end);
    const first = days[0] ?? term.end;
    const last = days.at(-1) ?? term.end;
    const school = days.filter((d) => dateOf(d).getUTCDay() % 6 !== 0);
    const now = term.week ?? 0;
    return {
      n: i + 1,
      state: i + 1 < now ? 'past' : i + 1 === now ? 'now' : 'ahead',
      off: school.length > 0 && school.every((d) => (term.breaks ?? []).some((b) => b.startsOn <= d && d <= b.endsOn)),
      trip: trips.some((t) => t.startDate <= last && first <= t.endDate),
      exam: exams.some((x) => first <= x.on && x.on <= last),
    };
  });
}

/** A class's meetings still to come in its term, today's included until it ends, and the day of the next. No past count: no-class days are only read from this week on. */
export function meetingsLeft(c: ChClass, term: ChTerm, todayIso: string, minute: number): { left: number; next: string | null } {
  const end = toMinutes(c.end);
  let left = 0;
  let next: string | null = null;
  if (!inTerm(c, term) || !hasTime(c)) return { left, next };
  for (let iso = todayIso < term.start ? term.start : todayIso; iso <= term.end; iso = addDays(iso, 1)) {
    if (!meetsOn(c, iso, term) || (iso === todayIso && end != null && end <= minute)) continue;
    left += 1;
    next ??= iso;
  }
  return { left, next };
}
