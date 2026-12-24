import type { ChClock } from './clock-cookie';
import { clockFromMinutes, restyleClock } from './clock-format';
import { plural } from './plural';
import { zoneFormat } from './zone-format';

/**
 * CONS-16: dates, the clock and relative time, from one place. The date locale is en-US, the month first ("Tuesday, October 14"):
 * the owner, on "2 July" (2026-12-22): "The second of July?".
 */

const ISO_DAY = new Map<string, Intl.DateTimeFormat>();

/** The calendar day of an instant as `YYYY-MM-DD`, in `timeZone` (the runtime's own when absent). A key, not a label. */
export function isoDay(at: Date | number | string, timeZone?: string): string {
  const key = timeZone ?? '';
  let fmt = ISO_DAY.get(key);
  if (!fmt) {
    // en-CA orders the parts year-month-day.
    fmt = new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' });
    ISO_DAY.set(key, fmt);
  }
  return fmt.format(at instanceof Date ? at : new Date(at));
}

const WALL = new Map<string, Intl.DateTimeFormat>();

/** The wall clock of an instant in a zone (24-hour), as numbers; null when the zone does not resolve. Class status reads this for its day and minute maths. */
export function zoneWallParts(at: number, timeZone: string): { year: number; month: number; day: number; hour: number; minute: number } | null {
  try {
    let fmt = WALL.get(timeZone);
    if (!fmt) {
      fmt = new Intl.DateTimeFormat('en-US', { timeZone, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' });
      WALL.set(timeZone, fmt);
    }
    const out: Record<string, number> = {};
    for (const p of fmt.formatToParts(at)) if (p.type !== 'literal') out[p.type] = Number(p.value);
    const { year, month, day, hour, minute } = out as { year: number; month: number; day: number; hour: number; minute: number };
    if (![year, month, day, hour, minute].every(Number.isFinite)) return null;
    return { year, month, day, hour: hour % 24, minute };
  } catch {
    // A zone this engine does not know: the caller's null path, not a failure to report.
    return null;
  }
}

/**
 * The first instant of a calendar day (YYYY-MM-DD) in `timeZone`, as epoch ms: the end of an all-day span when given the day
 * after it. Midnight UTC back when the zone does not resolve.
 */
export function zoneDayStart(day: string, timeZone: string): number {
  const guess = Date.parse(`${day}T00:00:00Z`);
  // Two passes: the zone's offset at the guess, then at the first answer (a daylight change between the two moves it).
  let at = guess;
  for (let i = 0; i < 2; i++) {
    const w = zoneWallParts(at, timeZone);
    if (!w) return guess;
    at = guess - (Date.UTC(w.year, w.month - 1, w.day, w.hour, w.minute) - at);
  }
  return at;
}

/** "CT" for America/Chicago: the generic short zone name (so a daylight change never flips the suffix), else the specific one; null when the zone does not resolve. */
export function zoneShortName(timeZone: string, at: number): string | null {
  try {
    for (const style of ['shortGeneric', 'short'] as const) {
      const part = zoneFormat('en-US', timeZone, `short-name:${style}`, { timeZoneName: style }).formatToParts(at).find((p) => p.type === 'timeZoneName');
      if (part?.value) return part.value;
    }
  } catch {
    /* fall through */
  }
  return null;
}

/** "Tue": the short weekday of a calendar day held as an instant, read in UTC (the noon-UTC convention of a YYYY-MM-DD). */
export function weekdayShortUtc(at: Date | number | string): string {
  return new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', weekday: 'short' }).format(at instanceof Date ? at : new Date(at));
}

/** "Mon, Aug 24" from YYYY-MM-DD; the input back when it is not a date. */
export function weekdayMonthDay(iso: string): string {
  const d = new Date(`${iso}T12:00:00Z`);
  return Number.isNaN(d.getTime()) ? iso : new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', weekday: 'short', month: 'short', day: 'numeric' }).format(d);
}

/** The wall-clock day and decimal hour of an instant in `timeZone`, as the calendar loader reads it: a key, not a label. */
export function zonedWallTime(at: Date | number | string, timeZone: string): { date: string; hour: number } {
  const p: Record<string, string> = {};
  for (const x of zoneFormat('en-US', timeZone, 'wall', { hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }).formatToParts(at instanceof Date ? at : new Date(at))) p[x.type] = x.value;
  return { date: `${p.year}-${p.month}-${p.day}`, hour: (Number(p.hour) % 24) + Number(p.minute) / 60 };
}

/**
 * The one clock: "3:30 PM", or "15:30" for a person who reads times in 24 hours (Settings › Time format). A component passes
 * `useChClock()`, or draws the words through `useChClockText()`; a server label stays in 12 hours and the component that draws it
 * restyles it. `time-of-day-follows-the-clock.test.ts` finds a screen that does neither.
 */
export function formatClock(at: Date | number | string, timeZone?: string, clock: ChClock = '12'): string {
  return restyleClock(new Date(at).toLocaleTimeString('en-US', { timeZone, hour: 'numeric', minute: '2-digit' }), clock);
}

/** A local "HH:MM" wall time on the same clock, with the minutes dropped on the hour: "7 AM", "7:30 PM"; "07:00", "19:30" in 24 hours. */
export function formatWallClock(hhmm: string, clock: ChClock = '12'): string {
  const [hs = '0', m = '00'] = hhmm.split(':');
  const h = Number(hs);
  if (clock === '24') return clockFromMinutes(h * 60 + Number(m), clock);
  return `${h % 12 || 12}${m === '00' ? '' : `:${m}`} ${h < 12 ? 'AM' : 'PM'}`;
}

const shortDate = (t: number) => new Date(t).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });

/**
 * How long ago, in one of two lengths:
 * - `short`, for dense lists: Now, 9m, 2h, 3d, then the date (Oct 14).
 * - `long`, for a sentence: Just now, 5 minutes ago, 2 hours ago, Yesterday, then the date.
 * Empty for a time that doesn't parse.
 */
export function relativeTime(at: Date | number | string, style: 'short' | 'long', now: number = Date.now()): string {
  const t = at instanceof Date ? at.getTime() : typeof at === 'number' ? at : Date.parse(at);
  if (Number.isNaN(t)) return '';
  const mins = Math.max(0, Math.round((now - t) / 60000));
  const hrs = Math.round(mins / 60);
  const days = Math.round(hrs / 24);
  if (style === 'short') {
    if (mins < 1) return 'Now';
    if (mins < 60) return `${mins}m`;
    if (hrs < 24) return `${hrs}h`;
    if (days < 7) return `${days}d`;
    return shortDate(t);
  }
  if (mins < 1) return 'Just now';
  if (mins < 60) return `${plural(mins, 'minute')} ago`;
  if (hrs < 24) return `${plural(hrs, 'hour')} ago`;
  if (days <= 1) return 'Yesterday';
  return shortDate(t);
}

/** A date formatted with explicit options, for a surface whose page draws its own shape. The one place these are built (CONS-16). */
export function formatWith(at: Date | number, options: Intl.DateTimeFormatOptions): string {
  return new Intl.DateTimeFormat('en-US', options).format(at);
}

export function partsWith(at: Date | number, options: Intl.DateTimeFormatOptions): Intl.DateTimeFormatPart[] {
  return new Intl.DateTimeFormat('en-US', options).formatToParts(at);
}
