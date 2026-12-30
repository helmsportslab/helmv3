import { eventEndMs } from './change-mark';
import { getValidTimezone } from './timezone';

/**
 * When an event stops taking replies, in ms: a timed one as it starts; an all-day one at midnight in the team's zone after
 * its last day. All-day dates are stored at UTC midnight, so "a day after the stored start" is 7 PM Eastern on the day itself.
 * An end before its start reads as no end. Null when the start can't be read: nothing to close on.
 */
export function repliesCloseAt(
  e: { start_time: string | null; end_time?: string | null; all_day: boolean | null },
  timeZone: string | null | undefined,
): number | null {
  const start = e.start_time ? Date.parse(e.start_time) : NaN;
  if (!e.start_time || !Number.isFinite(start)) return null;
  if (!e.all_day) return start;
  const startIso = new Date(start).toISOString();
  const end = e.end_time ? Date.parse(e.end_time) : NaN;
  const endIso = Number.isFinite(end) && end > start ? new Date(end).toISOString() : null;
  return eventEndMs({ startIso, endIso, allDay: true }, getValidTimezone(timeZone));
}
