import { parseSemesterDates, termInProgress } from '@/lib/golf/semester';
import { plural, pluralWord } from '../../lib/plural';
import { busyFor, dayNum, dowOf, monthName, overlaps, type ChCalEvent, type ChCalPerson } from './model';

/*
 * Who is free (CAL-C07 to CAL-C09). "Everyone invited is free" was printed whenever no overlap was found on one date: a
 * player with no classes saved, a player away for the day and every later date of a repeating event all read as free. This
 * asks each date, and says what it could not check. Pure, so the editor and the server read for later dates share it.
 */

/** The terms of each player's saved classes; a class with no term is null, read as the term that is on. */
export type ChClassTerms = Record<string, Array<string | null>>;

const MAIN_TERM = /^(spring|fall)\b/i;

/**
 * This player has no classes saved for the term `date` is in. Between terms and in summer there is nothing to miss, so
 * only a player who has never saved a class counts then.
 */
export function noScheduleOn(terms: ReadonlyArray<string | null> | undefined, date: string): boolean {
  if (!terms?.length) return true;
  const label = termInProgress(date);
  const window = parseSemesterDates(label);
  if (!label || !MAIN_TERM.test(label) || !window || date < window.start || date > window.end) return false;
  return !terms.some((t) => {
    const w = t == null ? window : parseSemesterDates(t);
    // A term that can't be read is not evidence that the classes are missing.
    return !w || (date >= w.start && date <= w.end);
  });
}

export interface ChFreeCheck {
  date: string;
  /** Players with a class or a timed event in the window. */
  busy: string[];
  /** Players on an all-day event: gone for the day, whatever the time. */
  away: Array<{ id: string; title: string; travel: boolean }>;
  /** Players whose classes were never saved, so "free" is not known. */
  unscheduled: string[];
  /** Trips that day with no event of their own: who travels isn't saved, so nobody can be ruled out. */
  trips: string[];
}

/** One date. `terms` is null when the classes didn't load. */
export function freeCheck(o: { events: ChCalEvent[]; terms: ChClassTerms | null; invited: readonly string[]; date: string; win: [number, number]; ignoreId?: string }): ChFreeCheck {
  const out: ChFreeCheck = { date: o.date, busy: [], away: [], unscheduled: [], trips: [] };
  for (const id of o.invited) {
    const held = busyFor(o.events, id, o.date, o.ignoreId);
    const day = held.find((b) => b.allDay);
    if (day) out.away.push({ id, title: day.title, travel: day.type === 'tournament' || day.type === 'travel' });
    else if (held.some((b) => overlaps(o.win, [b.start!, b.end!]))) out.busy.push(id);
    else if (o.terms && !held.some((b) => b.type === 'class') && noScheduleOn(o.terms[id], o.date)) out.unscheduled.push(id);
  }
  out.trips = [...new Set(o.events.filter((e) => e.trip && e.date === o.date).map((e) => e.title))];
  return out;
}

const first = (people: ReadonlyMap<string, ChCalPerson>, id: string) => people.get(id)?.name.split(' ')[0] ?? 'A player';
const list = (names: string[]) => (names.length <= 3 ? names.join(', ') : `${names.slice(0, 2).join(', ')} and ${names.length - 2} more`);
const are = (n: number) => (n === 1 ? 'is' : 'are');
const day = (d: string) => `${dowOf(d)}, ${monthName(d).slice(0, 3)} ${dayNum(d)}`;

export interface ChFreeWords {
  tone: 'ok' | 'warn' | 'quiet';
  text: string;
}

/** What the check of one date says, in the editor's line under the time. */
export function freeWords(c: ChFreeCheck, invited: number, people: ReadonlyMap<string, ChCalPerson>, classesRead: boolean): ChFreeWords {
  const said: string[] = [];
  if (c.busy.length) said.push(`${list(c.busy.map((id) => first(people, id)))} ${are(c.busy.length)} busy at this time.`);
  const byEvent = new Map<string, { ids: string[]; travel: boolean }>();
  for (const a of c.away) byEvent.set(a.title, { ids: [...(byEvent.get(a.title)?.ids ?? []), a.id], travel: a.travel });
  for (const [title, a] of byEvent) said.push(`${list(a.ids.map((id) => first(people, id)))} ${are(a.ids.length)} ${a.travel ? 'away' : 'busy all day'}: ${title}.`);
  const clash = said.length > 0;
  const unknown = c.unscheduled.length;
  const free = invited - c.busy.length - c.away.length - (classesRead ? unknown : 0);
  if (!classesRead) said.push(clash ? 'Class schedules didn’t load, so only team events were checked.' : 'No clash with team events. Class schedules didn’t load, so classes weren’t checked.');
  else if (unknown) {
    if (!clash && free > 0) said.push(`${free} free.`);
    said.push(unknown === invited ? 'No class schedules saved, so only team events were checked.' : `No class schedule for ${unknown}.`);
  }
  if (c.trips.length) said.push(`${list(c.trips)} ${are(c.trips.length)} on this day. Who travels isn’t saved, so it wasn’t checked.`);
  if (said.length) return { tone: clash ? 'warn' : 'quiet', text: said.join(' ') };
  return { tone: 'ok', text: 'Everyone invited is free. Checked against classes and team events.' };
}

/** What a repeating event's dates say: how many clash and the first of them, or that they are still being checked. */
export function seriesWords(checks: readonly ChFreeCheck[], total: number, o: { invited: number; classesRead: boolean; pending: boolean; failed: boolean }): ChFreeWords {
  const hit = checks.filter((c) => c.busy.length + c.away.length > 0).sort((a, b) => a.date.localeCompare(b.date));
  const said: string[] = [];
  if (hit.length) {
    const next = hit.slice(0, 2).map((c) => day(c.date));
    said.push(`${hit.length} of ${total} dates ${pluralWord(hit.length, 'clashes', 'clash')}: ${next.join(' and ')}${hit.length > 2 ? ` and ${hit.length - 2} more` : ''}.`);
  }
  const left = total - checks.length;
  if (left > 0 && o.pending) said.push(`Checking ${plural(left, 'later date')}.`);
  else if (left > 0 && o.failed) said.push(`${plural(left, 'later date')} couldn’t be checked.`);
  const unknown = new Set(checks.flatMap((c) => c.unscheduled)).size;
  if (!o.classesRead) said.push('Class schedules didn’t load, so classes weren’t checked.');
  else if (unknown) said.push(unknown === o.invited ? 'No class schedules saved, so only team events were checked.' : `No class schedule for ${unknown}.`);
  const trips = [...new Set(checks.flatMap((c) => c.trips))];
  if (trips.length) said.push(`Who travels on ${list(trips)} isn’t saved, so it wasn’t checked.`);
  if (hit.length) return { tone: 'warn', text: said.join(' ') };
  if (said.length) return { tone: 'quiet', text: said.join(' ') };
  return { tone: 'ok', text: `Everyone invited is free on all ${total} dates. Checked against classes and team events.` };
}

/** The dates loaded in the calendar, and those a server read has to answer. */
export function splitDates(dates: readonly string[], range: { from: string; to: string } | null): { here: string[]; later: string[] } {
  const inside = (d: string) => !range || (d >= range.from && d <= range.to);
  return { here: dates.filter(inside), later: dates.filter((d) => !inside(d)) };
}

/** The word beside a player in the invite list: what the check found for them, or nothing. */
export function playerWord(checks: readonly ChFreeCheck[], id: string, dates: number): string | null {
  const hit = checks.filter((c) => c.busy.includes(id) || c.away.some((a) => a.id === id)).length;
  if (hit) {
    if (dates > 1) return `Busy on ${hit} of ${dates} dates`;
    const away = checks[0]!.away.find((a) => a.id === id);
    return !away ? 'Busy at this time' : away.travel ? `Away: ${away.title}` : `Busy all day: ${away.title}`;
  }
  return checks.some((c) => c.unscheduled.includes(id)) ? 'No class schedule' : null;
}
