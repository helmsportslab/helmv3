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

/** The classes that meet on a day at a known time, in order, each once: a doubled import is two rows with one name and start (L-071, as Today has it). */
export function classesOn(classes: readonly ChClass[], iso: string, term: ChTerm, teamTerms?: Terms): ChClass[] {
  const seen = new Set<string>();
  return classes
    .filter((c) => inTerm(c, term) && !hasNoDays(c) && hasTime(c) && meetsOn(c, iso, term, teamTerms))
    .sort((a, b) => toMinutes(a.start)! - toMinutes(b.start)! || a.id.localeCompare(b.id))
    .filter((c) => {
      const key = `${(c.code || c.name).toLowerCase()}|${c.start}`;
      return !seen.has(key) && !!seen.add(key);
    });
}

/** The events that take the team away. */
export const AWAY_TYPES = ['travel', 'tournament', 'qualifier'];
/** The team is away for it: one of those, or a trip Team Hub holds. Any other all-day entry ("Dues deadline") takes no one anywhere. */
export const isAway = (e: ChTeamEvent) => 'href' in e || AWAY_TYPES.includes(e.type);

// ── Trips ahead ──────────────────────────────────────────────────────────────

/**
 * The trips from the team's events and Team Hub's own trips, each once. A trip linked to an event is that event, for all the days the team
 * is gone; one whose event isn't given (cancelled, or not the player's to see) is left out with it. `since`: trips over before it are gone.
 */
export function tripsFrom(events: readonly ChTeamEvent[], rows: readonly ChHomeTripRow[], since: string): ChTrip[] {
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
        ...(last && { noEnd: false }),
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
  return [...byId.values()].filter((e) => e.endDate >= since).sort((a, b) => a.startDate.localeCompare(b.startDate) || a.startMin - b.startMin || a.id.localeCompare(b.id));
}

export interface ChTripClasses {
  key: string;
  trip: ChTrip;
  from: string;
  to: string;
  /** Each class that meets while the team is away, and on which days. */
  hits: Array<{ c: ChClass; dates: string[] }>;
}

/** How many meetings a list of stretches meets, each once: a practice round inside a longer qualifier is the same missed class. */
export const meetingsHit = (list: readonly ChTripClasses[]) => new Set(list.flatMap((t) => t.hits.flatMap((h) => h.dates.map((d) => `${h.c.id}|${d}`)))).size;

/**
 * Each stretch away that isn't over and starts by the term's last day, with the classes that meet during it. A bus and the competition it
 * goes to are one stretch; two competitions are always two, however close.
 */
export function tripClasses(trips: readonly ChTrip[], classes: readonly ChClass[], term: ChTerm, todayIso: string, teamTerms?: Terms): ChTripClasses[] {
  const ahead = trips.filter((t) => t.endDate >= todayIso && t.startDate <= term.end);
  const spans = ahead.filter((t) => t.type !== 'travel').map((t) => ({ trip: t, parts: [t] }));
  for (const bus of ahead.filter((t) => t.type === 'travel')) {
    const to = spans.find((s) => s.trip.type !== 'travel' && bus.startDate <= s.trip.endDate && s.trip.startDate <= bus.endDate);
    if (to) to.parts.push(bus);
    else spans.push({ trip: bus, parts: [bus] });
  }
  return spans
    .map(({ trip, parts }) => {
      const from = parts.reduce((m, p) => (p.startDate < m ? p.startDate : m), trip.startDate);
      const to = parts.reduce((m, p) => (p.endDate > m ? p.endDate : m), trip.endDate);
      const hits = new Map<string, { c: ChClass; dates: string[] }>();
      for (let d = from < todayIso ? todayIso : from; d <= to && d <= term.end; d = addDays(d, 1)) {
        const on = classesOn(classes, d, term, teamTerms);
        const met = new Set(conflictsOf(on, parts, [d]).map((x) => x.classId));
        for (const c of on) if (met.has(c.id)) hits.set(c.id, { c, dates: [...(hits.get(c.id)?.dates ?? []), d] });
      }
      const order = new Map(classes.map((c, i) => [c.id, i]));
      return { key: trip.id, trip, from, to, hits: [...hits.values()].sort((a, b) => order.get(a.c.id)! - order.get(b.c.id)!) };
    })
    .sort((a, b) => a.from.localeCompare(b.from) || a.trip.startMin - b.trip.startMin || a.key.localeCompare(b.key));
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

// The timetable always covers the middle of a school day, and opens to whatever starts before or runs after.
const DAY_FROM = 9 * 60;
const DAY_TO = 15 * 60;

interface GridInput {
  classes: readonly ChClass[];
  events: readonly ChTeamEvent[];
  dates: readonly string[];
  term: ChTerm;
  teamTerms?: Terms;
  exams?: readonly Exam[];
}

function gridDay(iso: string, { classes, events, term, teamTerms, exams = [] }: Omit<GridInput, 'dates'>): ChGridDay {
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
}

const busy = (d: ChGridDay) => d.classes.length + d.events.length + d.allDay.length + d.exams.length > 0;

/** The week's days and hours. The weekend shows only when something is on it, and the hours open to whatever starts early or runs late. */
export function weekGrid(input: GridInput): ChGrid {
  const days = input.dates.map((iso) => gridDay(iso, input));
  const shown = days.filter((d, i) => i < 5 || busy(d) || (i === 5 && busy(days[6]!)));
  // A trip that leaves late or gets back early has one real end a day: the hours reach it, with an hour to draw it in.
  const timed = shown.flatMap((d) => [...d.classes, ...d.exams, ...d.events.map((e) => ({ from: e.from > 0 ? e.from : Math.max(0, e.to - 60), to: e.to < 1440 ? e.to : Math.min(1440, e.from + 60) }))]);
  return {
    days: shown,
    from: Math.floor(Math.min(DAY_FROM, ...timed.map((t) => t.from)) / 60) * 60,
    to: Math.ceil(Math.max(DAY_TO, ...timed.map((t) => t.to)) / 60) * 60,
    inClass: shown.reduce((s, d) => s + d.inClass, 0),
  };
}

/** The next week's dates once nothing is left of this one, so a Saturday isn't spent looking at a finished week. This week while the next has nothing either. */
export function weekShown(input: GridInput, todayIso: string, minute: number): readonly string[] {
  const left = input.dates.some((iso) => {
    if (iso < todayIso) return false;
    const d = gridDay(iso, input);
    return iso === todayIso ? d.allDay.length > 0 || [...d.classes, ...d.events, ...d.exams].some((x) => x.to > minute) : busy(d);
  });
  if (left || !input.dates.includes(todayIso)) return input.dates;
  const after = input.dates.map((d) => addDays(d, 7));
  return after.some((iso) => busy(gridDay(iso, input))) ? after : input.dates;
}

/** The next five weekdays, today among them. */
export function daysAhead(input: Omit<GridInput, 'dates'>, todayIso: string): ChGridDay[] {
  return Array.from({ length: 7 }, (_, i) => addDays(todayIso, i))
    .filter((iso) => dateOf(iso).getUTCDay() % 6 !== 0)
    .map((iso) => gridDay(iso, input));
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
  if (d.allDay.some(isAway)) return null;
  const held = merge([...d.classes, ...d.events, ...d.exams]);
  let at = Math.max(OPEN_FROM, after);
  let best: Span | null = null;
  for (const b of [...held, { from: OPEN_TO, to: OPEN_TO }]) {
    const to = Math.min(b.from, OPEN_TO);
    if (to - at >= 30 && (!best || to - at > best.to - best.from)) best = { from: at, to };
    at = Math.max(at, b.to);
  }
  return best;
}

/** "2 h 15 min", "45 min". */
export const spanWords = (minutes: number) => [Math.floor(minutes / 60) ? `${Math.floor(minutes / 60)} h` : null, minutes % 60 ? `${minutes % 60} min` : null].filter(Boolean).join(' ') || '0 min';

// ── Next up ──────────────────────────────────────────────────────────────────

export type ChNextUp = { iso: string; from: number; now: boolean; /** When it ends, or null when no end is saved. */ until: { iso: string; minute: number } | null } & ({ kind: 'class'; c: ChClass } | { kind: 'event'; e: ChTeamEvent });

type UpInput = { classes: readonly ChClass[]; events: readonly ChTeamEvent[]; term: ChTerm; teamTerms?: Terms; todayIso: string; minute: number; /** The last day the events were read for: past it a practice could be missing, so nothing is called next. */ through?: string };

/** `comingUp`'s first. */
export const nextUp = (input: UpInput): ChNextUp | null => comingUp(input, 1)[0] ?? null;

/**
 * Where the player has to be: what is on now, then each class and team event up to the term's last day, `count` in all, in the order they
 * happen. A class comes before an event at the same minute. A trip is one place to be, from when it leaves to when it is back, and one that
 * is on all day has no time to be anywhere. `minute` is now on the team's clock.
 */
export function comingUp(input: UpInput, count: number): ChNextUp[] {
  const out: ChNextUp[] = [];
  const { classes, events, term, teamTerms, todayIso, minute, through = term.end } = input;
  const last = through < term.end ? through : term.end;
  for (let iso = todayIso; iso <= last && out.length < count; iso = addDays(iso, 1)) {
    const at = iso === todayIso ? minute : -1;
    const list: ChNextUp[] = [
      ...classesOn(classes, iso, term, teamTerms).map((c) => ({ kind: 'class' as const, c, iso, from: toMinutes(c.start)!, until: { iso, minute: toMinutes(c.end)! }, now: false })),
      ...events.flatMap((e): ChNextUp[] => {
        const w = eventWindowOn(e, iso);
        const begun = iso === todayIso && e.startDate < iso;
        if (!w || e.allDay || (iso !== e.startDate && !begun)) return [];
        return [{ kind: 'event' as const, e, iso: e.startDate, from: e.startMin, until: e.noEnd || (e.endDate === e.startDate && e.endMin <= e.startMin) ? null : { iso: e.endDate, minute: e.endMin }, now: false }];
      }),
    ];
    const ends = (x: ChNextUp) => (x.until ? (x.until.iso > iso ? 1441 : x.until.minute) : x.from + 60);
    const left = list.filter((x) => ends(x) > at).map((x) => ({ ...x, now: x.iso < iso || x.from <= at }));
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
  /** Most of its weekdays are no-class days: a break, which can start mid-week when the term did. Known from this week on, as the breaks are. */
  off: boolean;
  trip: boolean;
  exam: boolean;
  /** The first of a month, when it falls in this week. */
  month: string | null;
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
      off: school.filter((d) => (term.breaks ?? []).some((b) => b.startsOn <= d && d <= b.endsOn)).length > school.length / 2,
      // The month that begins in it, for the bar's scale: the 1st falls on one of its days.
      month: days.find((d) => d.endsWith('-01')) ?? null,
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
