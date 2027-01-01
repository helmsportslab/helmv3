import { plural } from '../../lib/plural';
import { freeCheck, type ChClassTerms } from './free-check';
import { addDays, overlaps, type ChCalEvent, type ChCalPerson } from './model';

/*
 * What the event panel's widgets say, worked out from the days the calendar has already read. Pure: no widget makes a read
 * of its own, and none claims what the loaded days can't show.
 */

type Now = { date: string; hour: number };
const daysBetween = (from: string, to: string) => Math.round((Date.parse(`${to}T12:00:00Z`) - Date.parse(`${from}T12:00:00Z`)) / 86_400_000);

/** "50 min", "1 h 30 min", "2 h". */
export function lengthWords(hours: number): string {
  const min = Math.round(hours * 60);
  const h = Math.floor(min / 60);
  const m = min % 60;
  return h && m ? `${h} h ${m} min` : h ? `${h} h` : `${m} min`;
}

export interface HowSoon {
  /** The figure on the plate: "In 50 min", "Tomorrow", "In 5 days", "On now". */
  lead: string;
  /** Beside it: "40 min left", "Day 2 of 3". */
  rest?: string;
  /** How much of it has gone, 0 to 1, while it is on. */
  part?: number;
}

/** How soon it starts, or how much of it is left. Null once it is over, and for a cancelled one: there is nothing to wait for. */
export function howSoon(e: Pick<ChCalEvent, 'date' | 'start' | 'end' | 'allDay' | 'noEnd' | 'span' | 'cancelled' | 'busy'>, now: Now): HowSoon | null {
  if (e.cancelled) return null;
  // Busy time over whole days keeps its own first and last day; one with hours has those hours on each of them.
  const block = e.allDay && e.busy && !e.busy.rule ? e.busy : null;
  const from = e.span?.from ?? block?.from ?? e.date;
  const to = e.span?.to ?? block?.to ?? e.date;
  const start = e.allDay ? null : e.span ? (e.span.start ?? null) : e.start;
  const end = e.allDay ? null : e.span ? (e.span.end ?? null) : e.noEnd ? null : e.end;
  const out = daysBetween(now.date, from);
  const begun = out < 0 || (out === 0 && (start == null || now.hour >= start));
  if (!begun) {
    if (out > 1) return { lead: `In ${out} days` };
    if (out === 1) return { lead: 'Tomorrow' };
    return { lead: `In ${lengthWords(Math.max(1 / 60, start! - now.hour))}` };
  }
  const days = daysBetween(from, to) + 1;
  const left = daysBetween(now.date, to);
  if (left < 0 || (left === 0 && end != null && now.hour >= end)) return null;
  // An evening that runs past midnight is hours long, not two days.
  const ran = start != null && end != null ? out * 24 + start : null;
  const ends = end != null ? left * 24 + end : null;
  if (days > 1 && ran != null && ends != null && ends - ran <= 24) return { lead: 'On now', rest: `${lengthWords(ends - now.hour)} left`, part: (now.hour - ran) / (ends - ran) };
  if (days > 1) return { lead: 'On now', rest: `Day ${days - left} of ${days}`, part: (days - left) / days };
  // No end saved: it has begun, and nobody can say how much is left.
  if (start != null && end == null) return now.hour - start < 1 ? { lead: 'On now' } : null;
  if (start == null || end == null) return { lead: 'Today' };
  return { lead: 'On now', rest: `${lengthWords(end - now.hour)} left`, part: (now.hour - start) / (end - start) };
}

export interface DayBlock {
  id: string;
  title: string;
  start: number;
  end: number;
  kind: 'this' | 'event' | 'class' | 'busy';
}
export interface DayAround {
  from: number;
  to: number;
  blocks: DayBlock[];
  before: { e: ChCalEvent; gap: number } | null;
  after: { e: ChCalEvent; gap: number } | null;
  /** What takes the whole of that day, and so stands over this one too. */
  allDay: ChCalEvent[];
}

/**
 * The day this event sits in: what comes before and after it, and how long between. A player's calendar holds only their own
 * classes and events; a coach's holds every player's classes, which are not the coach's day, so they are left out, except
 * that a class is drawn among its own player's commitments.
 */
export function dayAround(events: ChCalEvent[], e: ChCalEvent, role: 'coach' | 'player'): DayAround | null {
  if (e.allDay || e.span || e.start == null || e.end == null) return null;
  const mine = (x: ChCalEvent) => {
    if (x.date !== e.date || x.cancelled || x.prospect || x.id === e.id) return false;
    if (role === 'player') return !x.notInvited;
    // A trip with no event saves no travellers, so it is shown rather than ruled out.
    return e.type === 'class' ? !!e.owner && (x.type === 'class' ? x.owner === e.owner : !!x.trip || x.people.includes(e.owner)) : x.type !== 'class';
  };
  const timed = (x: ChCalEvent) => !x.allDay && x.start != null && x.end != null;
  const day = events.filter(mine);
  const others = day.filter(timed).sort((a, b) => a.start! - b.start! || a.end! - b.end!);
  const before = others.filter((x) => x.start! < e.start!).sort((a, b) => b.end! - a.end!)[0];
  const after = others.find((x) => x.start! >= e.start! && x !== before);
  const all = [e, ...others];
  const from = Math.max(0, Math.min(8, Math.floor(Math.min(...all.map((x) => x.start!)))));
  const to = Math.min(24, Math.max(18, Math.ceil(Math.max(...all.map((x) => x.end!)))));
  return {
    from,
    to,
    blocks: all.map((x) => ({ id: x.id, title: x.title, start: x.start!, end: x.end!, kind: x === e ? 'this' : x.type === 'class' ? 'class' : x.type === 'busy' ? 'busy' : 'event' })),
    before: before ? { e: before, gap: before.noEnd ? NaN : e.start - before.end! } : null,
    after: after ? { e: after, gap: e.noEnd ? NaN : after.start! - e.end } : null,
    allDay: day.filter((x) => !timed(x)),
  };
}

/** The gap to a neighbour in words; an event with no end saved leaves the gap after it unsaid. */
export function gapWords(gap: number): string {
  if (Number.isNaN(gap)) return '';
  const min = Math.round(gap * 60);
  return min < 0 ? 'Overlaps' : min === 0 ? 'No gap' : `${lengthWords(gap)} gap`;
}

export interface ClearCheck {
  clear: number;
  of: number;
  busy: string[];
  away: Array<{ id: string; title: string }>;
  /** No classes saved, so not known. */
  unknown: string[];
  /** Marked injured or away on the roster today: they may still come. */
  out: string[];
  /** Trips that day with no event: who travels isn't saved, so nobody can be ruled out. */
  trips: string[];
}

/** Who on the list has nothing else at this event's time. Only where the whole day was read and the event has hours. */
export function clearToCome(o: { events: ChCalEvent[]; e: ChCalEvent; people: ReadonlyMap<string, ChCalPerson>; terms: ChClassTerms | null }): ClearCheck | null {
  const { e } = o;
  if (e.allDay || e.span || e.cancelled || e.start == null || e.end == null || !e.people.length) return null;
  const invited = e.people.filter((p) => o.people.has(p));
  if (!invited.length) return null;
  const c = freeCheck({ events: o.events, terms: o.terms, invited, date: e.date, win: [e.start, e.end], ignoreId: e.id });
  return {
    of: invited.length,
    clear: invited.length - c.busy.length - c.away.length - c.unscheduled.length,
    busy: c.busy,
    away: c.away.map(({ id, title }) => ({ id, title })),
    unknown: c.unscheduled,
    out: invited.filter((p) => (o.people.get(p)?.availability ?? 'available') !== 'available'),
    trips: c.trips,
  };
}

export interface MissedClasses {
  total: number;
  /** One entry a player, most classes first; `id` is the player. */
  rows: Array<{ id: string; classes: ChCalEvent[] }>;
}

/**
 * The classes under an event that takes whole days: a tournament, a trip, an all-day qualifier. Nothing else checks these
 * (the overlap check reads timed events only). `who` null is everyone: a trip with no event saves no travellers.
 * Null where it can't be answered: a day outside what was read.
 */
export function missedClasses(events: ChCalEvent[], e: ChCalEvent, who: readonly string[] | null, range: { from: string; to: string }, away: { from: string; to: string; leaves: number | null; returns: number | null } | null = null): MissedClasses | null {
  // The event's own days and its trip's together: a trip that covers only the Saturday doesn't take the Friday out.
  const own = { from: e.trip?.dates?.from ?? e.span?.from ?? e.date, to: e.trip?.dates?.to ?? e.span?.to ?? e.date, leaves: e.trip ? e.trip.leaves : e.allDay ? null : (e.span ? (e.span.start ?? null) : e.start), returns: e.trip ? e.trip.returns : e.allDay ? null : (e.span ? (e.span.end ?? null) : e.noEnd ? null : e.end) };
  const parts = away ? [own, away] : [own];
  const from = parts.map((p) => p.from).sort()[0]!;
  const to = parts.map((p) => p.to).sort().at(-1)!;
  if (e.cancelled || (!e.allDay && !e.span && !e.trip && !away) || from < range.from || to > range.to) return null;
  // No hour saved takes the whole of that day.
  const start = Math.min(...parts.filter((p) => p.from === from).map((p) => p.leaves ?? (p === own && away?.from === from ? away.leaves : null) ?? 0));
  const end = Math.max(...parts.filter((p) => p.to === to).map((p) => p.returns ?? (p === own && away?.to === to ? away.returns : null) ?? 24));
  const by = new Map<string, ChCalEvent[]>();
  for (const c of events) {
    if (c.type !== 'class' || c.cancelled || !c.owner || c.date < from || c.date > to || (who && !who.includes(c.owner))) continue;
    const day: [number, number] = [c.date === from ? start : 0, c.date === to ? end : 24];
    if (c.start != null && c.end != null && !overlaps([c.start, c.end], day)) continue;
    by.set(c.owner, [...(by.get(c.owner) ?? []), c]);
  }
  const rows = [...by].map(([id, classes]) => ({ id, classes: classes.sort((a, b) => a.date.localeCompare(b.date) || (a.start ?? 0) - (b.start ?? 0)) })).sort((a, b) => b.classes.length - a.classes.length);
  return { total: rows.reduce((n, r) => n + r.classes.length, 0), rows };
}

/** The rest of a repeating event still to come, soonest first; only the loaded days. */
export function seriesNext(events: ChCalEvent[], e: ChCalEvent, today: string, max = 4): ChCalEvent[] {
  if (!e.seriesId) return [];
  return events
    .filter((x) => x.seriesId === e.seriesId && x.date > e.date && x.date >= today && x.id !== e.id)
    .sort((a, b) => a.date.localeCompare(b.date))
    .slice(0, max);
}

/** Every round of this round's tournament that the calendar has read, in order. One alone says nothing new. */
export function roundsOf(events: ChCalEvent[], e: ChCalEvent): ChCalEvent[] {
  if (!e.round) return [];
  const seen = new Map<number, ChCalEvent>();
  for (const x of events) if (x.round?.tournamentId === e.round.tournamentId && !seen.has(x.round.roundNo)) seen.set(x.round.roundNo, x);
  const all = [...seen.values()].sort((a, b) => a.round!.roundNo - b.round!.roundNo);
  return all.length > 1 ? all : [];
}

/** Other prospects' dated steps in the fortnight from this one's day. */
export function otherSteps(events: ChCalEvent[], e: ChCalEvent, max = 3): ChCalEvent[] {
  const last = addDays(e.date, 14);
  return events
    .filter((x) => x.prospect && x.id !== e.id && x.date >= e.date && x.date <= last)
    .sort((a, b) => a.date.localeCompare(b.date) || a.title.localeCompare(b.title))
    .slice(0, max);
}

export interface LoadDay {
  date: string;
  /** What is on it, in order, without classes. */
  events: ChCalEvent[];
}
/** What each day already holds, for the strips in the forms. Cancelled events and classes are not the team's load. */
export function loadOf(events: ChCalEvent[], dates: readonly string[], ignoreId?: string): LoadDay[] {
  return dates.map((date) => ({
    date,
    events: events
      .filter((x) => x.date === date && !x.cancelled && x.type !== 'class' && !x.prospect && x.id !== ignoreId)
      .sort((a, b) => (a.start ?? -1) - (b.start ?? -1)),
  }));
}
export const loadWords = (d: LoadDay): string => (d.events.length ? plural(d.events.length, 'event') : 'Nothing on');
