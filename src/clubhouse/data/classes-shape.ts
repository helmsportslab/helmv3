import { isClassEvent } from '@/lib/calendar/class-events';
import { inferTermForImport, parseSemesterDates, termInProgress } from '@/lib/golf/semester';
import { classWindow, inBreak, type TeamBreakDates, type TeamTermDates } from '@/lib/golf/class-calendar';
import type { ParsedClass } from '@/lib/utils/schedule-parser';
import type { ChClock } from '../lib/clock-cookie';
import { clockFromMinutes } from '../lib/clock-format';

/**
 * The Classes page's data shapes and the pure steps that build them, kept apart
 * from the server loader (data/classes.ts) so the screen, the preview and the
 * tests run the same code the page does. Nothing here reads a clock or a
 * database: "today" is always passed in, resolved in the team's time zone.
 */

/** Day tokens as `golf_player_classes.days` stores them (the importer and the form write the same five, and Sa and Su from an import). */
export const CH_DAYS = ['M', 'T', 'W', 'Th', 'F', 'Sa', 'Su'] as const;
/** The days the form offers. A class saved on Sa or Su from an import keeps them. */
export const CH_WEEKDAYS = ['M', 'T', 'W', 'Th', 'F'] as const;
export const DAY_SHORT: Record<string, string> = { M: 'Mon', T: 'Tue', W: 'Wed', Th: 'Thu', F: 'Fri', Sa: 'Sat', Su: 'Sun' };
export const DAY_LONG: Record<string, string> = { M: 'Monday', T: 'Tuesday', W: 'Wednesday', Th: 'Thursday', F: 'Friday', Sa: 'Saturday', Su: 'Sunday' };
/** The one-letter mark on the week strip. */
export const DAY_LETTER: Record<string, string> = { M: 'M', T: 'T', W: 'W', Th: 'T', F: 'F', Sa: 'S', Su: 'S' };
/** getUTCDay() (0 is Sunday) to a day token. */
const TOKEN_OF_DOW = ['Su', 'M', 'T', 'W', 'Th', 'F', 'Sa'] as const;

/** The five muted class tones of the board (`.t-mist` and the rest); a stored `color` is a free hex, so it is never drawn. */
export type ChTone = 'mist' | 'clay' | 'sand' | 'stone' | 'sage';
export const CH_TONES: readonly ChTone[] = ['mist', 'clay', 'sand', 'stone', 'sage'];

export interface ChClassRow {
  id: string;
  class_name: string;
  instructor: string | null;
  days: string[] | null;
  start_time: string | null;
  end_time: string | null;
  building: string | null;
  room: string | null;
  credits: number | null;
  color: string | null;
  notes: string | null;
  semester: string | null;
  created_at: string | null;
  /** P-10: `golf_player_classes.status_enabled`. Absent when the column is missing and the read fell back without it. */
  status_enabled?: boolean | null;
}

export interface ChClass {
  id: string;
  /** "STAT 201"; empty when the stored name carries no course code. */
  code: string;
  name: string;
  instructor: string | null;
  /** Stored day tokens, in week order. Unknown tokens are kept as they are. */
  days: string[];
  /** "HH:MM" wall-clock, or null when no time is set. */
  start: string | null;
  end: string | null;
  building: string | null;
  room: string | null;
  /** "Hanes Hall 120", or null. */
  location: string | null;
  credits: number | null;
  /** Academic term ("Fall 2026"), or null on a row saved before the column was filled. */
  semester: string | null;
  /** The stored hex. Kept only so an edit writes it back; the screen draws `tone`. */
  color: string | null;
  notes: string | null;
  tone: ChTone;
  /** Newest last; the tone follows this order. */
  createdAt: string | null;
  /** The term as stored, when the page draws it under another name (`inOwnTerm`). */
  storedTerm?: string;
  /** P-10: the class counts for class status. Absent reads as on. */
  statusEnabled?: boolean;
}

// ---------------------------------------------------------------------------
// Names, days and times
// ---------------------------------------------------------------------------

import { parseClassName } from '@/lib/golf/class-name';

export { parseClassName };

/** What is stored: "CODE - Name", or the name alone. */
export const classNameOf = (code: string, name: string) => (code.trim() ? `${code.trim()} - ${name.trim()}` : name.trim());

/** The tab's two lines: the department and the number ("STAT" over "201"), or the name's first letters. */
export function tabParts(c: Pick<ChClass, 'code' | 'name'>): { top: string; bottom: string } {
  const m = /^([A-Za-z&]+)[\s.-]*(.*)$/.exec(c.code.trim());
  if (m) return { top: m[1]!, bottom: m[2]! };
  return { top: c.name.trim().slice(0, 4), bottom: '' };
}

/** Days in week order, unknown tokens last. */
export const sortDays = (days: readonly string[]) =>
  [...new Set(days)].sort((a, b) => {
    const ia = CH_DAYS.indexOf(a as (typeof CH_DAYS)[number]);
    const ib = CH_DAYS.indexOf(b as (typeof CH_DAYS)[number]);
    return (ia === -1 ? 99 : ia) - (ib === -1 ? 99 : ib);
  });

/** "09:00", "9:00" or "09:00:00" to minutes after midnight; null for anything else. */
export function toMinutes(t: string | null | undefined): number | null {
  if (!t) return null;
  const m = /^(\d{1,2}):(\d{2})(?::\d{2})?$/.exec(t.trim());
  if (!m) return null;
  const h = Number(m[1]);
  const min = Number(m[2]);
  return h > 23 || min > 59 ? null : h * 60 + min;
}

/** "HH:MM" from stored time, or null. */
export const toHHMM = (t: string | null | undefined): string | null => {
  const m = toMinutes(t);
  return m == null ? null : `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
};

const meridiem = (min: number) => (min < 720 ? 'AM' : 'PM');
const clock = (min: number) => `${((Math.floor(min / 60) + 11) % 12) + 1}:${String(min % 60).padStart(2, '0')}`;

/** "9:00", the clock without AM or PM (the week strip's start under a day); "09:00" on a 24-hour device. */
export const clockLabel = (t: string | null | undefined, hours: ChClock = '12'): string | null => {
  const m = toMinutes(t);
  return m == null ? null : hours === '24' ? clockFromMinutes(m, '24') : clock(m);
};

/** "9:00 AM", or "09:00". */
export const timeLabel = (t: string | null | undefined, hours: ChClock = '12'): string | null => {
  const m = toMinutes(t);
  return m == null ? null : hours === '24' ? clockFromMinutes(m, '24') : `${clock(m)} ${meridiem(m)}`;
};

/** "9:00–10:15 AM", or "11:30 AM–12:45 PM" when the two sit either side of noon; a lone start is "9:00 AM". On a 24-hour device "09:00–10:15". */
export function timeRange(start: string | null | undefined, end: string | null | undefined, hours: ChClock = '12'): string | null {
  const s = toMinutes(start);
  const e = toMinutes(end);
  if (s == null) return null;
  if (hours === '24') return e == null ? clockFromMinutes(s, '24') : `${clockFromMinutes(s, '24')}–${clockFromMinutes(e, '24')}`;
  if (e == null) return `${clock(s)} ${meridiem(s)}`;
  return meridiem(s) === meridiem(e) ? `${clock(s)}–${clock(e)} ${meridiem(e)}` : `${clock(s)} ${meridiem(s)}–${clock(e)} ${meridiem(e)}`;
}

/** "Tue, Thu" (in week order). */
export const daysLabel = (days: readonly string[]) =>
  sortDays(days)
    .map((d) => DAY_SHORT[d] ?? d)
    .join(', ');

/** A calendar date (yyyy-mm-dd) as a Date at noon UTC, so no zone moves it a day. */
export const dateOf = (iso: string) => new Date(`${iso.slice(0, 10)}T12:00:00Z`);
export const addDays = (iso: string, n: number) => new Date(dateOf(iso).getTime() + n * 86_400_000).toISOString().slice(0, 10);
export const dayToken = (iso: string): string => TOKEN_OF_DOW[dateOf(iso).getUTCDay()]!;
const fmtDate = (o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', ...o });
/** "Oct 14". */
export const shortDay = (iso: string) => fmtDate({ month: 'short', day: 'numeric' }).format(dateOf(iso));
/** "Tue, Oct 14". */
export const longDay = (iso: string) => fmtDate({ weekday: 'short', month: 'short', day: 'numeric' }).format(dateOf(iso));

// ---------------------------------------------------------------------------
// Rows to classes
// ---------------------------------------------------------------------------

/** Order of the week: first meeting of the week, then name; classes with no fixed meeting last. */
function meetingKey(c: Pick<ChClass, 'days' | 'start'>): number {
  const start = toMinutes(c.start);
  if (!c.days.length || start == null) return Number.MAX_SAFE_INTEGER;
  const day = Math.min(...c.days.map((d) => (CH_DAYS.indexOf(d as (typeof CH_DAYS)[number]) === -1 ? CH_DAYS.length : CH_DAYS.indexOf(d as (typeof CH_DAYS)[number]))));
  return day * 1440 + start;
}

const REGISTRAR_BLANK = /^(no specified instructor|no instructor|instructor tba|staff|tba|tbd|to be announced|n\/a|none|unassigned)$/i;

/** A registrar's filler ("TBA", "Staff") is no answer: blank, so the row leaves it out. */
export function cleanRegistrarField(raw: string | null | undefined): string {
  const t = (raw ?? '').replace(/\s+/g, ' ').trim();
  return REGISTRAR_BLANK.test(t) ? '' : t;
}

/**
 * A registrar's place as a person reads it: "Guilford Building King Hall Room" and "B26" is King Hall and B26; "Duke Memorial Room LEAK"
 * is Duke Memorial and LEAK. The campus prefix goes when a building's own name follows it.
 */
export function cleanPlace(building: string | null | undefined, room: string | null | undefined): { building: string; room: string } {
  let b = cleanRegistrarField(building).replace(/^\S+ Building (?=\S+ \S)/, '').replace(/\b(?:Cntr|Ctr)\b/g, 'Center');
  let r = cleanRegistrarField(room);
  const m = /^(.*\S) Room(?: (\S+))?$/.exec(b);
  if (m) {
    b = m[1]!;
    r = r || m[2] || '';
  }
  return { building: b, room: r };
}

/**
 * An instructor as a person reads it, from a registrar's "Daniels, Wess (Primary); Williams, LaKeisha": "Wess Daniels and LaKeisha
 * Williams". Filler goes, a role in brackets goes, "Last, First" turns round, and past two names the rest are counted.
 */
export function cleanInstructor(raw: string | null | undefined): string {
  const names = (raw ?? '')
    .split(';')
    .map((part) => cleanRegistrarField(part.replace(/\([^)]*\)/g, ' ')))
    .filter(Boolean)
    .map((n) => (/^[^,]+,[^,]+$/.test(n) ? n.split(',').map((x) => x.trim()).reverse().join(' ') : n));
  if (names.length <= 2) return names.join(' and ');
  return `${names[0]} and ${names.length - 1} others`;
}

/** Two classes in one term that meet at once: on which days, and when they overlap. */
export interface ChClassClash {
  key: string;
  a: ChClass;
  b: ChClass;
  days: string[];
  start: string;
  end: string;
}

/** Each pair of classes in the same term that meet at the same time on a shared day (a registrar can't always stop these, and a player can import them). */
export function classClashes(classes: readonly ChClass[], currentTerm = ''): ChClassClash[] {
  const out: ChClassClash[] = [];
  classes.forEach((a, i) => {
    const as = toMinutes(a.start);
    const ae = toMinutes(a.end);
    if (as == null || ae == null || ae <= as) return;
    for (const b of classes.slice(i + 1)) {
      // A class with no term on it sits in the current one, as `inTerm` draws it.
      if (!sameTerm(a.semester || currentTerm, b.semester || currentTerm)) continue;
      const bs = toMinutes(b.start);
      const be = toMinutes(b.end);
      if (bs == null || be == null || be <= bs || !(as < be && bs < ae)) continue;
      const days = a.days.filter((d) => b.days.includes(d));
      if (!days.length) continue;
      const hh = (m: number) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
      out.push({ key: `${a.id}:${b.id}`, a, b, days, start: hh(Math.max(as, bs)), end: hh(Math.min(ae, be)) });
    }
  });
  return out;
}

/** The clashes as the card reads them, each once: a doubled import makes the same line twice (L-071). Its length is the count, wherever one is shown. */
export function clashLines(clashes: readonly ChClassClash[]): ChClassClash[] {
  const seen = new Set<string>();
  return clashes.filter((x) => {
    const key = [[x.a.code || x.a.name, x.b.code || x.b.name].sort().join('+'), x.days.join(','), x.start, x.end].join('|');
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

export function toChClass(row: ChClassRow, tone: ChTone): ChClass {
  const { code, name } = parseClassName(row.class_name);
  const place = cleanPlace(row.building, row.room);
  const building = place.building || null;
  const room = place.room || null;
  return {
    id: row.id,
    code,
    name,
    instructor: cleanInstructor(row.instructor) || null,
    days: sortDays(Array.isArray(row.days) ? row.days : []),
    start: toHHMM(row.start_time),
    end: toHHMM(row.end_time),
    building,
    room,
    location: [building, room].filter(Boolean).join(' ') || null,
    credits: row.credits,
    semester: row.semester?.trim() || null,
    color: row.color,
    notes: row.notes?.trim() || null,
    tone,
    createdAt: row.created_at,
    ...(row.status_enabled === false ? { statusEnabled: false } : {}),
  };
}

/**
 * Every class, in the order the week unfolds. The tone follows the order the
 * classes were added, so it is the same on every visit and never repeats among
 * neighbours until a sixth class.
 */
export function orderClasses(list: ChClass[]): ChClass[] {
  const byAdded = [...list].sort((a, b) => (a.createdAt ?? '').localeCompare(b.createdAt ?? '') || a.id.localeCompare(b.id));
  const tone = new Map(byAdded.map((c, i) => [c.id, CH_TONES[i % CH_TONES.length]!]));
  return list.map((c) => ({ ...c, tone: tone.get(c.id)! })).sort((a, b) => meetingKey(a) - meetingKey(b) || `${a.code} ${a.name}`.localeCompare(`${b.code} ${b.name}`));
}

export const toChClasses = (rows: ChClassRow[]): ChClass[] => orderClasses(rows.map((r) => toChClass(r, 'mist')));

/** A class with times but no days never reaches the calendar (legacy roster note). */
export const hasNoDays = (c: Pick<ChClass, 'days' | 'start'>) => c.days.length === 0 && c.start != null;
/** A start and an end time, both readable. */
export const hasTime = (c: Pick<ChClass, 'start' | 'end'>) => toMinutes(c.start) != null && toMinutes(c.end) != null;
/** Days but no start or no end. The server would fill in 08:00 to 09:00, so such a class is kept off the calendar instead (writes.ts). */
export const hasNoTime = (c: Pick<ChClass, 'days' | 'start' | 'end'>) => c.days.length > 0 && !hasTime(c);
/** No fixed meeting: online, arranged, or not set, and so a class with days but no start or no end. */
export const isFlexible = (c: Pick<ChClass, 'days' | 'start' | 'end'>) => c.days.length === 0 || !hasTime(c);

/** Why a class has nothing to put on the calendar, when it is not a failed sync: no meeting days, or days but no time. */
export type ChCalendarGap = 'days' | 'time';
export function calendarGap(c: Pick<ChClass, 'days' | 'start' | 'end'>): ChCalendarGap | null {
  if (c.days.length === 0) return 'days';
  return hasTime(c) ? null : 'time';
}
/** The gap in words, for "PHIL 150 (no meeting days)". */
export const gapReason = (g: ChCalendarGap) => (g === 'days' ? 'no meeting days' : 'no time set');
/** "A, B and C". */
export const joinList = (items: readonly string[]) => new Intl.ListFormat('en-US', { style: 'long', type: 'conjunction' }).format(items);

// ---------------------------------------------------------------------------
// The term
// ---------------------------------------------------------------------------

export interface ChTerm {
  /** "Fall 2026". */
  label: string;
  /** Inclusive first and last day of the term window: the team's saved dates or the usual ones, as the calendar sync uses. */
  start: string;
  end: string;
  /** The week of the term today falls in (1-based), or null before it starts. */
  week: number | null;
  weeks: number;
  /** Days until the term starts, when it hasn't. */
  startsIn: number | null;
  /** How far through the term today is, 0 to 1. */
  progress: number;
  /** The term a new class goes in: this one, or the coming one once this has under 21 days left (classes-01). */
  forNew: string;
  /** The team's no-class days from this week on, as the coach saved them. No class meets on one, here or on the calendar. */
  breaks?: ChTermBreak[];
}
export type ChTermBreak = TeamBreakDates & { label: string | null };

const DAY_MS = 86_400_000;

const SEASONS = ['Spring', 'Summer', 'Fall', 'Winter'] as const;
/**
 * The season name ("Fall 2026") a class in this saved term carries, since a coach can call the term anything: the coach's name when it is one
 * the calendar reads as this term, else one the player's own classes carry, else the season this term mostly covers. Null when none is.
 */
export function seasonOf(saved: Pick<TeamTermDates, 'label' | 'start' | 'end'>, teamTerms: readonly TeamTermDates[], tagged: ReadonlyArray<string | null> = []): string | null {
  const holds = (name: string) => {
    const w = classWindow(name, { terms: [...teamTerms], breaks: [] });
    return !!w && w.start === saved.start && w.end === saved.end;
  };
  // The coach's own name first, so the page is not renamed by what one class happens to carry.
  const named = [saved.label, ...tagged].find((t): t is string => !!t && holds(t));
  if (named) return named.trim();
  const year = Number(saved.start.slice(0, 4));
  const shared = (name: string) => {
    const w = parseSemesterDates(name)!;
    return Math.min(dateOf(w.end).getTime(), dateOf(saved.end).getTime()) - Math.max(dateOf(w.start).getTime(), dateOf(saved.start).getTime());
  };
  return [year - 1, year].flatMap((y) => SEASONS.map((s) => `${s} ${y}`)).filter(holds).sort((a, b) => shared(b) - shared(a))[0] ?? null;
}

/** Days a term must have left for a new class to go in it, as `inferTermForImport` has it. */
const ROOM_LEFT = 21;
const hasRoom = (end: string, todayIso: string) => dateOf(end).getTime() - dateOf(todayIso).getTime() >= ROOM_LEFT * DAY_MS;

/** The academic term in progress on `todayIso`, or the next one to begin. `tagged`: the player's classes' own terms (a winter one counts only then). */
export function termOn(todayIso: string, tagged: ReadonlyArray<string | null> = [], teamTerms: readonly TeamTermDates[] = [], breaks?: readonly ChTermBreak[]): ChTerm | null {
  // The coach's saved term that covers today is the term, whatever the usual dates say (RD-024 I-5). They decide only when none does.
  const covering = teamTerms.find((t) => t.start <= todayIso && todayIso <= t.end);
  const own = covering ? seasonOf(covering, teamTerms, tagged) : null;
  const usual = own ?? termInProgress(todayIso, tagged);
  const window = classWindow(usual, { terms: [...teamTerms], breaks: [] });
  if (!usual || !window) return null;
  // Before a saved term starts, or once its last day has gone, the calendar still reads the usual name as that term: it keeps the coach's name then too.
  const its = own ? undefined : teamTerms.find((t) => t.start === window.start && t.end === window.end);
  const label = (its && seasonOf(its, teamTerms, tagged)) ?? usual;
  const span = dateOf(window.end).getTime() - dateOf(window.start).getTime();
  const guess = inferTermForImport(todayIso);
  const room = hasRoom(window.end, todayIso);
  const sinceStart = Math.round((dateOf(todayIso).getTime() - dateOf(window.start).getTime()) / DAY_MS);
  const weeks = Math.ceil((span / DAY_MS + 1) / 7);
  return {
    label,
    forNew: own && room ? own : ((guess && room ? termNamer({ label, start: window.start, end: window.end }, teamTerms)(guess) : guess) ?? label),
    start: window.start,
    end: window.end,
    week: sinceStart < 0 ? null : Math.min(weeks, Math.floor(sinceStart / 7) + 1),
    weeks,
    startsIn: sinceStart < 0 ? -sinceStart : null,
    progress: span <= 0 ? 0 : Math.max(0, Math.min(1, (dateOf(todayIso).getTime() - dateOf(window.start).getTime()) / span)),
    ...(breaks ? { breaks: [...breaks] } : {}),
  };
}

export const sameTerm = (a: string, b: string) => a.trim().replace(/\s+/g, ' ').toLowerCase() === b.trim().replace(/\s+/g, ' ').toLowerCase();

/**
 * One name for the current term. A college's winter quarter is "Winter 2027" to its coach and "Spring 2027" to a schedule reader, and the
 * calendar gives both the coach's dates (`classWindow`), so they are one term here too: a name the calendar reads as the coach's saved term
 * comes back as the page's own. Any other name, and any name when the coach saved no dates, comes back as it was.
 */
export function termNamer(term: Pick<ChTerm, 'label' | 'start' | 'end'>, teamTerms: readonly TeamTermDates[] = []): (name: string) => string {
  const saved = teamTerms.some((t) => t.start === term.start && t.end === term.end);
  return (name) => {
    if (!saved || !name.trim() || sameTerm(name, term.label)) return name;
    const w = termWindow(name, teamTerms);
    return w && w.start === term.start && w.end === term.end ? term.label : name;
  };
}

/**
 * The name to save a new class's term under. The page's own while the term has room for one. In its last weeks another name most likely means
 * the term to come, whose dates the coach hasn't saved yet, so it is kept: the class moves into that term once they are.
 */
export const termToSave = (term: Pick<ChTerm, 'label' | 'start' | 'end'>, todayIso: string, teamTerms: readonly TeamTermDates[] = []): ((name: string) => string) =>
  hasRoom(term.end, todayIso) ? termNamer(term, teamTerms) : (name) => name;

/** The class under the page's name for its term. What is stored is kept beside it, since the database compares names (`importKey`). */
export function inOwnTerm(c: ChClass, name: (semester: string) => string): ChClass {
  const own = c.semester ? name(c.semester) : null;
  return own === c.semester ? c : { ...c, semester: own, storedTerm: c.semester! };
}

/** In the term named `label`. A class saved with no term is in `current`, the legacy rows read as the current term as the calendar sync does. */
export const inTermLabel = (c: Pick<ChClass, 'semester'>, label: string, current: string) => sameTerm(c.semester || current, label);

/** In this term, or saved with no term. */
export const inTerm = (c: Pick<ChClass, 'semester'>, term: Pick<ChTerm, 'label'>) => inTermLabel(c, term.label, term.label);

/** The classes of this term, of terms that are over, and of the rest: a term still to come, or one whose name can't be read. */
export function splitByTerm<T extends Pick<ChClass, 'semester'>>(classes: readonly T[], term: Pick<ChTerm, 'label' | 'start'>, teamTerms: readonly TeamTermDates[] = []): { now: T[]; past: T[]; later: T[] } {
  const out = { now: [] as T[], past: [] as T[], later: [] as T[] };
  for (const c of classes) {
    if (inTerm(c, term)) out.now.push(c);
    // By its first day: a term with no saved dates has the usual ones, and those can run on past the day the coach's next term starts.
    else if ((termWindow(c.semester ?? '', teamTerms)?.start ?? '9999') < term.start) out.past.push(c);
    else out.later.push(c);
  }
  return out;
}

/** The last day of a class's own term (the calendar sync's window for it), or the current term's end when its label can't be read. */
export const termEnd = (semester: string | null, term: Pick<ChTerm, 'label' | 'end'>, teamTerms: readonly TeamTermDates[] = []) =>
  classWindow(semester || term.label, { terms: [...teamTerms], breaks: [] })?.end ?? term.end;

/** The days a term runs, the team's own when the coach saved them, or null when its name can't be read. */
export const termWindow = (semester: string, teamTerms: readonly TeamTermDates[] = []) => classWindow(semester, { terms: [...teamTerms], breaks: [] });

/**
 * The class meets on that date: one of its weekdays, inside its own term, on no no-class day. The calendar sync's own rule
 * (class-calendar `meetingDates`), so the page never lists a meeting the calendar and the coach don't have.
 */
export function meetsOn(c: Pick<ChClass, 'days' | 'semester'>, iso: string, term: Pick<ChTerm, 'label' | 'start' | 'end' | 'breaks'>, teamTerms: readonly TeamTermDates[] = []): boolean {
  if (!c.days.includes(dayToken(iso)) || inBreak(iso, term.breaks ?? [])) return false;
  const own = inTerm(c, term) ? term : termWindow(c.semester ?? '', teamTerms);
  return !!own && own.start <= iso && iso <= own.end;
}

/** The class's term has begun and isn't over: some of its meetings may already have been held, so a change has a day it starts (CAL-C77). */
export function termUnderWay(semester: string | null, term: Pick<ChTerm, 'label'>, todayIso: string, teamTerms: readonly TeamTermDates[] = []): boolean {
  const own = termWindow(semester || term.label, teamTerms);
  return !!own && own.start < todayIso && todayIso <= own.end;
}

/** Why these times can't be saved, in words that name the class, or null. Every save goes through it: the form's, and the import's. */
export function timesFault(c: Pick<ChClassInput, 'code' | 'name' | 'start' | 'end'>): string | null {
  const s = toMinutes(c.start);
  const e = toMinutes(c.end);
  const label = c.code.trim() || c.name.trim() || 'This class';
  if (s != null && e != null && e <= s) return `${label} ends before it starts. Change its times and save again.`;
  if ((s == null) !== (e == null)) return `${label} needs both a start and an end time.`;
  return null;
}

/**
 * The first day to put a class on the calendar from, or undefined for the term's whole window. Like the current importer it is the Monday
 * after today, so a schedule read mid-term doesn't fill the calendar with meetings already held. But the sync takes a start only inside
 * the class's own term, and re-derives another term when the start leaves the label under 21 days (semester.ts), so it is offered only when
 * the window it gives is the class's own: a class in next term, one imported before its term begins, or one in the last weeks of a term
 * gets no start, and the sync uses the term's window.
 */
export function syncStartFor(semester: string | null, current: string, todayIso: string): string | undefined {
  const label = semester || current;
  const own = parseSemesterDates(label);
  if (!own) return undefined;
  const start = nextMonday(todayIso);
  if (start < own.start || start > own.end) return undefined;
  const used = parseSemesterDates(label, start);
  return used && used.start === start && used.end === own.end ? start : undefined;
}

const TERM_NAMES = ['Spring', 'Summer', 'Fall', 'Winter'] as const;

/**
 * The term picker: the one before the current term, the current one and the next three, plus the class's own if it is none of them. In the
 * order they run, by the coach's dates where saved: a winter quarter from January comes before that spring, not a year after it.
 */
export function termOptions(current: string, keep?: string | null, teamTerms: readonly TeamTermDates[] = [], todayIso?: string): string[] {
  const label = current.trim();
  // A coach's name can hold more than its season ("Spring 2027 Semester"), as `parseSemesterDates` reads it.
  const m = /(Spring|Summer|Fall|Winter)\s+(\d{4})/i.exec(label);
  const out: string[] = [];
  const window = m && termWindow(label, teamTerms);
  if (m && window) {
    const name = termToSave({ label, ...window }, todayIso ?? window.start, teamTerms);
    const year = Number(m[2]);
    const all = [year - 1, year, year + 1, year + 2]
      .flatMap((y) => TERM_NAMES.map((t) => `${t} ${y}`))
      .filter((t) => sameTerm(name(t), t) && !sameTerm(t, label))
      .concat(label)
      .map((t) => ({ t, start: termWindow(t, teamTerms)?.start ?? '' }))
      .sort((a, b) => a.start.localeCompare(b.start))
      .map((x) => x.t);
    const at = all.indexOf(label);
    out.push(...all.slice(Math.max(0, at - 1), at + 4));
  } else if (label) out.push(label);
  const own = keep?.trim();
  if (own && !out.some((t) => sameTerm(t, own))) out.push(own);
  return out;
}

// ---------------------------------------------------------------------------
// Overlaps with the team's week
// ---------------------------------------------------------------------------

/** A team event (never a class) as wall-clock date and minutes in the team's zone. */
export interface ChTeamEvent {
  id: string;
  title: string;
  /** practice, travel, qualifier, tournament, meeting or other. */
  type: string;
  startDate: string;
  startMin: number;
  endDate: string;
  endMin: number;
  allDay: boolean;
  where: string | null;
  /** Saved with no end: it is drawn an hour long, and no end is ever said. */
  noEnd?: boolean;
}

export interface ChWeek {
  /** Monday to Sunday of the week that holds today. */
  dates: string[];
  /** The team's events that touch those days and the two weeks after, cancelled ones and classes left out. */
  events: ChTeamEvent[];
  /** The events didn't load: overlaps are unknown, never "none". */
  error: boolean;
  /** The last day `events` covers, when it was read past this week. */
  through?: string;
}

export interface ChConflict {
  classId: string;
  date: string;
  event: ChTeamEvent;
}

export type ChEventRow = {
  id: string;
  title: string;
  event_type: string;
  start_time: string;
  end_time: string | null;
  all_day: boolean | null;
  status: string | null;
  location: string | null;
  description: string | null;
};

/** Wall-clock date and minutes of an instant in a zone. */
export function zonedParts(iso: string, timeZone: string): { date: string; minutes: number } {
  const p: Record<string, string> = {};
  for (const x of new Intl.DateTimeFormat('en-US', { timeZone, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }).formatToParts(new Date(iso)))
    p[x.type] = x.value;
  return { date: `${p.year}-${p.month}-${p.day}`, minutes: (Number(p.hour) % 24) * 60 + Number(p.minute) };
}

/**
 * A `golf_events` row as a team event, or null when it isn't one a class can
 * overlap: a class meeting (never the player's own schedule against itself) or
 * a cancelled event. All-day rows are stored as UTC-midnight dates, so their
 * date part is read as it is and never zoned (the calendar does the same).
 */
export function toTeamEvent(r: ChEventRow, timeZone: string): ChTeamEvent | null {
  if (isClassEvent(r) || r.status === 'cancelled') return null;
  const base = { id: r.id, title: r.title, type: r.event_type, where: r.location?.trim() || null };
  if (r.all_day) {
    const s = r.start_time.slice(0, 10);
    return { ...base, startDate: s, startMin: 0, endDate: (r.end_time ?? r.start_time).slice(0, 10), endMin: 1440, allDay: true };
  }
  const a = zonedParts(r.start_time, timeZone);
  const b = r.end_time ? zonedParts(r.end_time, timeZone) : a;
  const noEnd = b.date < a.date || (b.date === a.date && b.minutes <= a.minutes);
  // One that ends at midnight exactly holds nothing of the next day, as Calendar has it.
  const midnight = b.minutes === 0 && b.date > a.date;
  return { ...base, startDate: a.date, startMin: a.minutes, endDate: midnight ? addDays(b.date, -1) : b.date, endMin: midnight ? 1440 : b.minutes, allDay: false, ...(noEnd && { noEnd }) };
}

/** Monday to Sunday of the week that holds `todayIso`. */
export function weekDates(todayIso: string): string[] {
  const back = (dateOf(todayIso).getUTCDay() + 6) % 7;
  const monday = addDays(todayIso, -back);
  return Array.from({ length: 7 }, (_, i) => addDays(monday, i));
}

/** The minutes an event occupies on one day, or null when it doesn't touch it. A multi-day trip fills the days between its ends. */
export function eventWindowOn(e: ChTeamEvent, date: string): [number, number] | null {
  if (date < e.startDate || date > e.endDate) return null;
  if (e.allDay) return [0, 1440];
  const s = date === e.startDate ? e.startMin : 0;
  const en = date === e.endDate ? e.endMin : 1440;
  // No end (or one at the start): an hour, the shortest event the calendar draws.
  return en > s ? [s, en] : [s, Math.min(1440, s + 60)];
}

const hhmm = (min: number) => `${String(Math.floor(min / 60)).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`;

/** When an event occupies `date`: "3:30–5:30 PM", "All day", or "From 6:15 AM" for a trip that carries on past midnight. */
export function eventWhen(e: ChTeamEvent, date: string, hours: ChClock = '12'): string {
  const w = eventWindowOn(e, date);
  if (!w) return '';
  if (w[0] === 0 && w[1] === 1440) return 'All day';
  if (w[1] === 1440) return `From ${timeLabel(hhmm(w[0]), hours)}`;
  return timeRange(hhmm(w[0]), hhmm(w[1]), hours) ?? '';
}

type Meeting = Pick<ChClass, 'id' | 'days' | 'start' | 'end'>;

/** Each time a class meets during `dates` that a team event overlaps. Classes with no days or no times can't overlap anything. `meets` rules out the days outside a class's term and in a break (`meetsOn`). */
export function conflictsOf<T extends Meeting>(classes: readonly T[], events: readonly ChTeamEvent[], dates: readonly string[], meets?: (c: T, date: string) => boolean): ChConflict[] {
  const out: ChConflict[] = [];
  for (const c of classes) {
    const s = toMinutes(c.start);
    const e = toMinutes(c.end);
    if (s == null || e == null || e <= s) continue;
    for (const date of dates) {
      if (!c.days.includes(dayToken(date)) || (meets && !meets(c, date))) continue;
      for (const ev of events) {
        const w = eventWindowOn(ev, date);
        if (w && w[0] < e && s < w[1]) out.push({ classId: c.id, date, event: ev });
      }
    }
  }
  return out.sort((a, b) => a.date.localeCompare(b.date) || a.event.startMin - b.event.startMin || a.classId.localeCompare(b.classId));
}

export interface ChConflictGroup {
  key: string;
  date: string;
  event: ChTeamEvent;
  classes: ChClass[];
}

/** The overlaps grouped by team event and day, for the side card: "Practice on Mon overlaps STAT 201 and ECON 310". */
export function groupConflicts(conflicts: readonly ChConflict[], classes: readonly ChClass[]): ChConflictGroup[] {
  const byId = new Map(classes.map((c) => [c.id, c]));
  const groups = new Map<string, ChConflictGroup>();
  for (const x of conflicts) {
    const c = byId.get(x.classId);
    if (!c) continue;
    const key = `${x.event.id}|${x.date}`;
    const g = groups.get(key) ?? { key, date: x.date, event: x.event, classes: [] };
    g.classes.push(c);
    groups.set(key, g);
  }
  return [...groups.values()].sort((a, b) => a.date.localeCompare(b.date) || a.event.startMin - b.event.startMin);
}

/** "Practice", "Pinehurst qualifier": the title, which already says what it is. */
export const eventLabel = (e: ChTeamEvent) => e.title.trim() || (e.type ? e.type.charAt(0).toUpperCase() + e.type.slice(1) : 'Team event');

/** What the class card's flag says about this week: "Overlaps Practice Mon", or a count when there are several. */
export function conflictFlag(mine: readonly ChConflict[]): string | null {
  if (!mine.length) return null;
  const first = mine[0]!;
  return mine.length === 1 ? `Overlaps ${eventLabel(first.event)} ${DAY_SHORT[dayToken(first.date)]}` : `Overlaps ${mine.length} team events`;
}

/** Classes that meet at overlapping times on a shared day: the form's "This overlaps STAT 201". */
export function overlapsAmong(draft: Meeting, others: readonly ChClass[]): Array<{ other: ChClass; days: string[]; exact: boolean }> {
  const s = toMinutes(draft.start);
  const e = toMinutes(draft.end);
  if (s == null || e == null || e <= s || !draft.days.length) return [];
  const out: Array<{ other: ChClass; days: string[]; exact: boolean }> = [];
  for (const o of others) {
    if (o.id === draft.id) continue;
    const os = toMinutes(o.start);
    const oe = toMinutes(o.end);
    if (os == null || oe == null) continue;
    const shared = draft.days.filter((d) => o.days.includes(d));
    if (!shared.length || !(s < oe && os < e)) continue;
    const exact = os === s && oe === e && sortDays(draft.days).join() === sortDays(o.days).join();
    out.push({ other: o, days: sortDays(shared), exact });
  }
  return out;
}

/** The Monday after `todayIso` (a Monday is the next one, a week on): the importer's default first day, offered per class by `syncStartFor`. */
export function nextMonday(todayIso: string): string {
  const dow = dateOf(todayIso).getUTCDay();
  return addDays(todayIso, (1 + 7 - dow) % 7 || 7);
}

// ---------------------------------------------------------------------------
// The form and the importer
// ---------------------------------------------------------------------------

/** What the add and edit form hands to a save. Text is trimmed at the save, times are "" or "HH:MM". */
export interface ChClassInput {
  code: string;
  name: string;
  instructor: string;
  /** Every day the class meets, Sa and Su included. */
  days: string[];
  start: string;
  end: string;
  building: string;
  room: string;
  credits: number | null;
  semester: string;
  notes: string;
}

export function inputOf(c: ChClass): ChClassInput {
  return {
    code: c.code,
    name: c.name,
    instructor: c.instructor ?? '',
    days: c.days,
    start: c.start ?? '',
    end: c.end ?? '',
    building: c.building ?? '',
    room: c.room ?? '',
    credits: c.credits,
    semester: c.semester ?? '',
    notes: c.notes ?? '',
  };
}

/** The form's state: what was typed. Credits stay text until it is checked. */
export type ChClassDraft = Omit<ChClassInput, 'credits'> & { credits: string };

/** A class row saved before the term column was filled is edited in the current term, as the current page does and as the calendar sync reads it. */
export const draftOf = (c: ChClass | null, term: string): ChClassDraft =>
  c
    ? { ...inputOf(c), semester: c.semester || term, credits: c.credits == null ? '' : String(c.credits) }
    : { code: '', name: '', instructor: '', days: [], start: '', end: '', building: '', room: '', credits: '', semester: term, notes: '' };

/** Credits is a whole number (the column is an integer); blank means not set. */
export function parseCredits(text: string): { ok: true; value: number | null } | { ok: false } {
  const t = text.trim();
  if (!t) return { ok: true, value: null };
  return /^\d{1,2}$/.test(t) && Number(t) <= 12 ? { ok: true, value: Number(t) } : { ok: false };
}

export const inputFromDraft = (d: ChClassDraft): ChClassInput => {
  const credits = parseCredits(d.credits);
  return {
    ...d,
    code: d.code.trim(),
    name: d.name.trim(),
    instructor: d.instructor.trim(),
    building: d.building.trim(),
    room: d.room.trim(),
    semester: d.semester.trim(),
    notes: d.notes.trim(),
    days: sortDays(d.days),
    credits: credits.ok ? credits.value : null,
  };
};

export type ChFormField = 'code' | 'name' | 'semester' | 'time' | 'credits' | 'duplicate';
export interface ChFormIssue {
  field: ChFormField;
  /** Catalog number (docs/clubhouse/catalog/classes.md). */
  code: string;
  message: string;
}

/**
 * What stops a save, in the order the form reads. The current form required a
 * code, a name and a term, and blocked a class that meets at exactly the same
 * days and times as another; the rest keep a bad time from reaching the calendar
 * sync. Only a class in the draft's own term counts as the same (a class from
 * last spring meets no one this fall); `currentTerm` is the term a class saved with
 * no term is read as, and when it is left out those classes count as in the
 * draft's term.
 */
export function checkDraft(d: ChClassDraft, others: readonly ChClass[], editingId: string | null, currentTerm?: string): ChFormIssue[] {
  const issues: ChFormIssue[] = [];
  if (!d.code.trim()) issues.push({ field: 'code', code: 'CH-12101', message: 'Add the course code, for example STAT 201.' });
  if (!d.name.trim()) issues.push({ field: 'name', code: 'CH-12102', message: 'Add the course name.' });
  if (!d.semester.trim()) issues.push({ field: 'semester', code: 'CH-12103', message: 'Choose the term this class is in.' });
  const s = toMinutes(d.start);
  const e = toMinutes(d.end);
  const hasStart = d.start.trim() !== '';
  const hasEnd = d.end.trim() !== '';
  if (hasStart !== hasEnd || (hasStart && s == null) || (hasEnd && e == null)) issues.push({ field: 'time', code: 'CH-12105', message: 'Add both a start and an end time, or leave both empty.' });
  else if (s != null && e != null && e <= s) issues.push({ field: 'time', code: 'CH-12104', message: 'Ends must be after it starts.' });
  if (!parseCredits(d.credits).ok) issues.push({ field: 'credits', code: 'CH-12106', message: 'Credits is a whole number from 0 to 12.' });
  if (s != null && e != null && e > s) {
    const same = overlapsAmong(
      { id: editingId ?? 'new', days: d.days, start: d.start, end: d.end },
      others.filter((o) => o.id !== editingId && inTermLabel(o, d.semester, currentTerm ?? d.semester)),
    ).find((x) => x.exact);
    if (same) issues.push({ field: 'duplicate', code: 'CH-12107', message: `${same.other.code || same.other.name} already meets at exactly this time. Change the days or times, or edit that class.` });
  }
  return issues;
}

/** One class in the importer's review. */
export interface ChImportRow extends ChClassInput {
  key: string;
  color: string | null;
  /** The player said it has no set days or times (online or arranged), so what is missing is an answer and not a gap. */
  arranged?: boolean;
  /** The schedule's end read as a morning time before the start, so it was moved twelve hours on (6:00 to 8:45 is 8:45 PM). Cleared once the row is edited. */
  endMoved?: boolean;
  /** The pasted line or lines it was read from, shown beside what was read. A picture has none. */
  source?: string;
}

/** What to check on a row before it is imported. One that `holds` keeps the import back until it is fixed, answered or removed. */
export interface ChRowCheck {
  text: string;
  holds: boolean;
  /** The same class is saved already, so the import leaves this row out. */
  there?: true;
}

const LONG_CLASS_MIN = 4 * 60;
const EARLY_CLASS_MIN = 7 * 60;

/** What a class can't be saved without, in plain words: its days, its times in order, a name. Null when nothing is missing. */
export function lookAt(p: Pick<ChImportRow, 'code' | 'name' | 'days' | 'start' | 'end' | 'arranged'>): string | null {
  const days = p.days.length > 0;
  const s = toMinutes(p.start);
  const e = toMinutes(p.end);
  if (!p.code.trim() && !p.name.trim()) return 'No course name found';
  if (s != null && e != null && e <= s) return 'Ends before it starts';
  if (s != null && e == null) return 'No end time found';
  if (s == null && e != null) return 'No start time found';
  if (p.arranged) return null;
  if (days && s != null) return null;
  if (!days && s != null) return 'No meeting days found';
  return days ? 'No time found' : 'No days or time found';
}

/** What the review says about each row, by key, beside the others it would be imported with. A row that reads as it should is not in it. */
export function checkRows(rows: readonly ChImportRow[], hours: ChClock = '12', saved: readonly ChClass[] = [], currentTerm = ''): Map<string, ChRowCheck> {
  const out = new Map<string, ChRowCheck>();
  const nameOf = (c: Pick<ChClass, 'code' | 'name'>) => classNameOf(c.code, c.name);
  const whenOf = (c: Pick<ChClass, 'days' | 'start' | 'end'>) => importKey('', '', c);
  /** What this row would do beside the classes already saved: nothing, or a second one of the same name. */
  const already = (r: ChClass): ChRowCheck | null => {
    const same = saved.filter((c) => nameOf(c) === nameOf(r) && [c.semester || currentTerm, c.storedTerm].some((t) => t && sameTerm(t, r.semester ?? '')));
    if (!same.length) return null;
    return same.some((c) => whenOf(c) === whenOf(r))
      ? { text: 'Already on your schedule. It won’t be added again', holds: false, there: true }
      : { text: 'Already on your schedule at another time. Remove this one if it’s the same class', holds: false };
  };
  const classes = rows.map(rowAsClass);
  rows.forEach((r, i) => {
    const missing = lookAt(r);
    if (missing) {
      out.set(r.key, { text: missing, holds: true });
      return;
    }
    const kept = already(classes[i]!);
    if (kept) {
      out.set(r.key, kept);
      return;
    }
    const s = toMinutes(r.start);
    const e = toMinutes(r.end);
    if (s == null || e == null) return;
    const same = overlapsAmong(classes[i]!, classes.filter((c) => sameTerm(c.semester ?? '', r.semester)))[0];
    const text = r.endMoved
      ? `Ends at ${timeLabel(r.end, hours)}? The schedule didn’t say AM or PM`
      : e - s > LONG_CLASS_MIN
        ? 'Longer than 4 hours. Check the times'
        : s < EARLY_CLASS_MIN
          ? 'Starts before 7 AM. Check the time'
          : same
            ? `Same time as ${same.other.code || same.other.name}`
            : null;
    if (text) out.set(r.key, { text, holds: false });
  });
  return out;
}

/** The review's order: what holds the import, then what is worth a look, then the rest, each as the schedule had them. Set once, as the read lands, so a fixed row stays where it is. */
export function reviewOrder(rows: readonly ChImportRow[], saved: readonly ChClass[] = [], currentTerm = ''): ChImportRow[] {
  const checks = checkRows(rows, '12', saved, currentTerm);
  const rank = (r: ChImportRow) => (checks.get(r.key)?.holds ? 0 : checks.has(r.key) ? 1 : 2);
  return [...rows].sort((a, b) => rank(a) - rank(b));
}

/** A review row as the class form reads one. Its key stands in for the id it gets when it is saved. */
export const rowAsClass = (r: ChImportRow): ChClass => ({
  id: r.key,
  code: r.code,
  name: r.name,
  instructor: r.instructor || null,
  days: r.days,
  start: r.start || null,
  end: r.end || null,
  building: r.building || null,
  room: r.room || null,
  location: null,
  credits: r.credits,
  semester: r.semester || null,
  color: r.color,
  notes: r.notes || null,
  tone: 'mist',
  createdAt: null,
});

/** The one term every row is in, or null when they differ. */
export function rowsTerm(rows: readonly ChImportRow[]): string | null {
  const first = rows[0]?.semester;
  return first && rows.every((r) => sameTerm(r.semester, first)) ? first : null;
}

export function toImportRow(p: ParsedClass): ChImportRow {
  const code = p.course_code.trim();
  const location = cleanRegistrarField(p.location);
  const place = cleanPlace(p.building, p.room);
  const building = place.building || (!place.room ? cleanPlace(location, '').building : '');
  const start = toHHMM(p.start_time) ?? '';
  const end = toHHMM(p.end_time) ?? '';
  const s = toMinutes(start);
  const e = toMinutes(end);
  // "6:00-8:45" reads as 18:00 to 08:45: the start is taken for an evening and the end for a morning. An evening class ends in the evening.
  const endMoved = s != null && e != null && e <= s && e < 12 * 60 && e + 12 * 60 > s;
  return {
    key: p.id,
    code,
    name: p.course_name.trim() || code,
    instructor: cleanInstructor(p.instructor),
    days: sortDays(p.days),
    start,
    end: endMoved ? toHHMM(`${Math.floor(e / 60) + 12}:${String(e % 60).padStart(2, '0')}`)! : end,
    building,
    room: place.room,
    credits: p.credits,
    semester: p.semester.trim(),
    notes: '',
    color: p.color ?? null,
    ...(endMoved ? { endMoved } : {}),
    ...(p.source ? { source: p.source } : {}),
  };
}

/**
 * The importer's own duplicate check: the stored name plus the term, and when it meets. A lecture and its lab, or two sections, share a name
 * and are two classes (RD-024 I-1). `golf_import_player_classes` keys the same way.
 */
export const importKey = (className: string, semester: string | null, meets?: { days: readonly string[] | null; start: string | null; end: string | null }) =>
  `${className}|||${(semester ?? '').trim().replace(/\s+/g, ' ').toLowerCase()}` + (meets ? `|||${sortDays(meets.days ?? []).join(',')}|||${toHHMM(meets.start) ?? ''}|||${toHHMM(meets.end) ?? ''}` : '');

// ---------------------------------------------------------------------------
// The page
// ---------------------------------------------------------------------------

/**
 * This term's classes that should be on the calendar and have no meeting there: they have days and times, a day of theirs
 * is still to come before the term ends, and none of the term's class meetings carries their tag. A class added after its
 * last meeting has nothing to put on the calendar, so it is never called missing.
 */
export function classesOffCalendar(classes: readonly ChClass[], onCalendar: ReadonlySet<string>, term: Pick<ChTerm, 'label' | 'start' | 'end' | 'breaks'>, todayIso: string): string[] {
  const first = todayIso < term.start ? term.start : addDays(todayIso, 1);
  const left = new Set<string>();
  for (let day = first; day <= term.end && left.size < 7; day = addDays(day, 1)) if (!inBreak(day, term.breaks ?? [])) left.add(dayToken(day));
  return classes.filter((c) => inTerm(c, term) && !calendarGap(c) && c.days.some((d) => left.has(d)) && !onCalendar.has(c.id)).map((c) => c.id);
}

export interface ChClassesPage {
  /** Today in the team's zone, yyyy-mm-dd. */
  todayIso: string;
  term: ChTerm;
  classes: { list: ChClass[]; error: boolean };
  /** This term's classes with no meeting on the calendar (`classesOffCalendar`). Absent when that couldn't be read: nothing is claimed. */
  offCalendar?: string[];
  week: ChWeek;
  /** The team's saved terms or no-class days didn't load, so the days here may be off. Said on the page, never read as "none saved". */
  datesError?: boolean;
  /** The terms the coach has saved: a class ends with its own (classes-02). None saved, or not read: the usual dates. */
  teamTerms?: TeamTermDates[];
  /** The team's zone and day, so a page left open reads again at the team's midnight. Used behind the lane's flag. */
  clock?: { tz: string; day: string; /** Minutes after midnight there when this was read, so the server and the first paint name the same next class. */ minute?: number };
  /** The trips, tournaments and qualifiers from today to the term's last day. Absent in a page built without the read. */
  ahead?: import('./classes-week').ChAhead;
}
