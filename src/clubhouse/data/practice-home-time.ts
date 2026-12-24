import { eventDaySpan } from '@/lib/calendar/timezone';
import { formatWith, isoDay } from '../lib/dates';

/**
 * Practice's clock words, in the team's zone. One place for them, so Home, the week and New plan say a time the same way:
 * "3:00 PM", and a range "3:00 to 5:00 PM", with the start's AM or PM said only when it differs from the end's:
 * "11:00 AM to 1:00 PM", "11:00 PM to 1:00 AM" (audit 1 Dec 2026: a range across noon or midnight dropped it).
 */
export const clockAt = (d: Date, zone: string): string => formatWith(d, { hour: 'numeric', minute: '2-digit', timeZone: zone });

const MERIDIEM = /\s?([AP]M)$/;

/** The clock without its AM or PM ("2:00"): a schedule's rows, whose card already says the range. */
export const clockBare = (d: Date, zone: string): string => clockAt(d, zone).replace(MERIDIEM, '');

/** "3:00 to 5:00 PM", "11:00 AM to 1:00 PM"; with no end, the start alone. */
export function clockRange(start: Date, end: Date | null, zone: string): string {
  const from = clockAt(start, zone);
  if (!end) return from;
  const to = clockAt(end, zone);
  const a = MERIDIEM.exec(from)?.[1];
  const b = MERIDIEM.exec(to)?.[1];
  return `${a && a === b ? from.replace(MERIDIEM, '') : from} to ${to}`;
}

/**
 * Whether a timed practice is over (PRAC-C18). With no end on the calendar it ends when its plan does, and with no plan either it
 * runs to the end of its day in the team's zone: nobody said when it stops, so it is not called over the minute it begins.
 */
export function practiceOver(start: Date, end: Date | null, planMinutes: number | null, now: Date, zone: string): boolean {
  if (end) return end < now;
  if (planMinutes) return start.getTime() + planMinutes * 60_000 < now.getTime();
  return isoDay(start, zone) < isoDay(now, zone);
}

/** When a practice is: its event's window, or its plan's own (`planWindow`). */
export interface PracticeWindow {
  start_time: string;
  end_time: string | null;
  all_day?: boolean | null;
}

export const ymd = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
/**
 * The team-zone date a practice is on. An all-day practice is stored as a UTC-midnight date (or the team's own day edges), so it is
 * read by `eventDaySpan`, the calendar's helper, and never zoned: zoned, a Friday all-day practice sat on Thursday west of UTC (DF-C-09).
 */
export const eventDay = (e: PracticeWindow, zone: string): string => {
  if (!e.all_day) return isoDay(new Date(e.start_time), zone);
  const days = eventDaySpan({ start_time: e.start_time, end_time: e.end_time, all_day: true }, zone);
  return days ? ymd(days.first) : e.start_time.slice(0, 10);
};
/** Noon UTC on a practice's date: a stable instant for printing that date in any zone's words. */
export const dayAt = (e: PracticeWindow, zone: string) => new Date(`${eventDay(e, zone)}T12:00:00Z`);
/** The date in words: a timed practice in the team's zone, an all-day one as the date it was written for. */
export const dayWords = (e: PracticeWindow, zone: string, words: (d: Date, zone: string) => string) => (e.all_day ? words(dayAt(e, zone), 'UTC') : words(new Date(e.start_time), zone));
/** "3:00 to 5:00 PM", "11:00 AM to 1:00 PM", or "All day". */
export const span = (e: PracticeWindow, zone: string) => (e.all_day ? 'All day' : clockRange(new Date(e.start_time), e.end_time ? new Date(e.end_time) : null, zone));

/** "Thu, Nov 5". */
export const dayShort = (d: Date, zone: string): string => formatWith(d, { weekday: 'short', month: 'short', day: 'numeric', timeZone: zone });

/**
 * PRAC-C9: one of a practice's two times said beside the other: "Wed, Nov 18 · 3:00 to 5:00 PM", or the time alone when both are
 * on the same day.
 */
export const windowBeside = (shown: PracticeWindow, beside: PracticeWindow, zone: string): string =>
  [eventDay(shown, zone) === eventDay(beside, zone) ? '' : dayWords(shown, zone, dayShort), span(shown, zone)].filter(Boolean).join(' · ');
