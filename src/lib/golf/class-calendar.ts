/**
 * Which days a class meets, and the team dates that decide it.
 *
 * The coach confirms the term (`golf_team_terms`) and marks breaks (`golf_class_exceptions`, `player_id` null, `kind` off). The
 * calendar was written from the fixed windows in `semester.ts` alone, so classes showed in a break week and after the last day of
 * classes (CAL-C04, classes-02). The team's own dates come first here; the fixed window is what is left when the team has none.
 *
 * Pure, so the screens say the same last day the calendar uses. Reading the dates and writing the meetings is `class-calendar-rebuild.ts`.
 */
import { parseSemesterDates, type SemesterWindow } from '@/lib/golf/semester';

export interface TeamTermDates extends SemesterWindow {
  label: string;
  timeZone: string | null;
}
/** Inclusive days with no class for the whole team. */
export interface TeamBreakDates {
  startsOn: string;
  endsOn: string;
}
export interface TeamClassDates {
  /** Newest first. */
  terms: TeamTermDates[];
  breaks: TeamBreakDates[];
}
export const NO_TEAM_DATES: TeamClassDates = { terms: [], breaks: [] };

const DAY_MS = 86_400_000;
const utc = (iso: string) => Date.parse(`${iso}T00:00:00Z`);
const iso = (ms: number) => new Date(ms).toISOString().slice(0, 10);
const plain = (label: string) => label.trim().replace(/\s+/g, ' ').toLowerCase();

/** The saved term this window is: the one with its name, or, since a coach names a term freely, the one it mostly covers. */
function teamTermFor(label: string, window: SemesterWindow, terms: readonly TeamTermDates[]): TeamTermDates | null {
  const named = terms.find((t) => plain(t.label) === plain(label));
  if (named) return named;
  let best: TeamTermDates | null = null;
  let most = 0;
  for (const t of terms) {
    const shared = Math.min(utc(t.end), utc(window.end)) - Math.max(utc(t.start), utc(window.start));
    if (shared > most && shared >= (utc(t.end) - utc(t.start)) / 2) {
      best = t;
      most = shared;
    }
  }
  return best;
}

/**
 * The first and last day a class meets: the team's saved dates for its term, or the usual window. `customStart` is a later day to
 * start from (a schedule imported mid-term); `parseSemesterDates` decides whether it is one for this term.
 */
export function classWindow(semester: string | null | undefined, dates: TeamClassDates, customStart?: string): SemesterWindow | null {
  const asked = parseSemesterDates(semester, customStart);
  const own = parseSemesterDates(semester);
  if (!asked || !semester) return asked;
  // A start that belongs to another term moved the window there, so the class's own label no longer names it.
  const moved = !own || own.end !== asked.end;
  const term = teamTermFor(moved ? '' : semester, moved ? asked : own, dates.terms);
  if (!term) return asked;
  const startsLater = moved || asked.start !== own.start;
  return { start: startsLater && asked.start > term.start ? asked.start : term.start, end: term.end };
}

export const inBreak = (day: string, breaks: readonly TeamBreakDates[]) => breaks.some((b) => day >= b.startsOn && day <= b.endsOn);

/**
 * The most meetings one class gets: a year of daily ones, far above a real term, while a crafted range can't fill the calendar
 * through the service role. Audit DS-B4.
 */
export const MAX_MEETINGS = 400;

/** Every date (YYYY-MM-DD) in the window on those weekdays (0 is Sunday) with no break over it. Null when the range is too large to be a term. */
export function meetingDates(weekdays: ReadonlySet<number>, window: SemesterWindow, breaks: readonly TeamBreakDates[]): string[] | null {
  const out: string[] = [];
  if (weekdays.size === 0) return out;
  for (let at = utc(window.start), end = utc(window.end); at <= end; at += DAY_MS) {
    if (!weekdays.has(new Date(at).getUTCDay())) continue;
    const day = iso(at);
    if (inBreak(day, breaks)) continue;
    if (out.length === MAX_MEETINGS) return null;
    out.push(day);
  }
  return out;
}

const SHORT_DAYS: Record<string, number> = { M: 1, T: 2, W: 3, Th: 4, F: 5, Sa: 6, Su: 0 };
const FULL_DAYS: Record<string, number> = { sunday: 0, monday: 1, tuesday: 2, wednesday: 3, thursday: 4, friday: 5, saturday: 6 };

/** A day code as the class form stores it ("Th") or a full name, as a weekday number. An unknown one reads as Monday, as it always has. */
export const weekdayOf = (day: string): number => SHORT_DAYS[day] ?? FULL_DAYS[day.toLowerCase()] ?? 1;

/**
 * Normalize a wall-clock time to strict `HH:MM:SS`.
 *
 * `golf_player_classes.start_time` is a Postgres `time`, so it reads back as "10:50:00" while the class form sends "10:50". Accept
 * either, and refuse anything else rather than hand Postgres a string it will reject (three real saves failed on 2026-08-06).
 */
export function normalizeTimeOfDay(value: string | null | undefined): string | null {
  const match = (value ?? '').trim().match(/^(\d{1,2}):(\d{2})(?::(\d{2}))?$/);
  if (!match) return null;
  const [hours, minutes, seconds] = [Number(match[1]), Number(match[2]), Number(match[3] ?? '0')];
  if (hours > 23 || minutes > 59 || seconds > 59) return null;
  return [hours, minutes, seconds].map((n) => String(n).padStart(2, '0')).join(':');
}

/**
 * The offset, in minutes west of UTC (`getTimezoneOffset()`'s sign), that `timeZone` is at on that date and time. Evaluated per
 * meeting, which is what keeps a class at the same time of day across a daylight-saving change. Null for a zone Intl doesn't know.
 */
export function offsetMinutesFor(date: string, time: string, timeZone: string): number | null {
  try {
    // Read the wall clock as if it were UTC, then ask what that instant looks like in the zone: the difference is the offset.
    const asUtc = new Date(`${date}T${time}Z`);
    if (Number.isNaN(asUtc.getTime())) return null;
    const p: Record<string, string> = {};
    for (const part of new Intl.DateTimeFormat('en-US', {
      timeZone, hour12: false, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit',
    }).formatToParts(asUtc)) p[part.type] = part.value;
    // Intl renders midnight as hour 24 in some locales and zones.
    const local = Date.UTC(Number(p.year), Number(p.month) - 1, Number(p.day), Number(p.hour === '24' ? '00' : p.hour), Number(p.minute), Number(p.second));
    return Number.isNaN(local) ? null : Math.round((asUtc.getTime() - local) / 60_000);
  } catch {
    return null;
  }
}

/** Date, time and an explicit offset (minutes west of UTC; UTC when there is none). */
export function buildDateTimeString(date: string, time: string, offsetMinutes?: number): string {
  if (offsetMinutes === undefined) return `${date}T${time}+00:00`;
  const abs = Math.abs(offsetMinutes);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date}T${time}${offsetMinutes <= 0 ? '+' : '-'}${pad(Math.floor(abs / 60))}:${pad(abs % 60)}`;
}
