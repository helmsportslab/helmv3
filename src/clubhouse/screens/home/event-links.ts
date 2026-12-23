import type { ChHomeEvent } from '../../data/home';
import { getValidTimezone } from '@/lib/calendar/timezone';
import { formatClock, isoDay } from '../../lib/dates';
import { dayMonth } from '../../data/home-trips';

/** Home's event links and when-labels: a leaf module, so HomePhone and DayCard share them without an import cycle. */
export const CALENDAR = '/golf/dashboard/calendar';
/** Calendar with its new-event form open: where New event goes when the form can't open over Home. */
export const NEW_EVENT_HREF = `${CALENDAR}?new=1`;
/** An event opens on Calendar; a trip (F-0001) has no event there, so it opens on Team Hub's Travel, as Calendar's own trip link does. */
export const eventHref = (e: ChHomeEvent) =>
  e.trip ? `/golf/dashboard/team-hub?tab=travel&trip=${encodeURIComponent(e.trip.id)}` : `${CALENDAR}?date=${e.date}&event=${e.id}`;

/**
 * "In 50 min", "In 2 h", "Happening now", "Tomorrow · 3:30 PM", "Thu · 8:42 AM", "Fri, Jan 15 · 10:00 AM" past this week, "Day 2
 * of 3" while a longer event is on. Before the clock is known, the date and time. One that has ended on a page left open reads
 * as when it was, "Today · 3:30 PM", never a countdown.
 */
export function whenLabel(e: ChHomeEvent, now: Date | null): { text: string; soon: boolean } {
  if (e.trip) return tripWhen(e, e.trip, now);
  const running = dayOfSpan(e, now);
  if (running) return { text: running, soon: false };
  const day = dayWord(e.date, now, e.timezone);
  if (e.allDay) return { text: `${day ?? 'Today'} · all day`, soon: false };
  if (day || !now) return { text: `${day} · ${e.startLabel}`, soon: false };
  const mins = Math.round((Date.parse(e.startIso) - now.getTime()) / 60000);
  if (mins <= 0) return now.getTime() < eventEnd(e) ? { text: 'Happening now', soon: true } : { text: `Today · ${e.startLabel}`, soon: false };
  if (mins < 60) return { text: `In ${mins} min`, soon: true };
  return { text: `In ${hoursMinutes(mins)}`, soon: false };
}

/**
 * The one way Home names an event's day (HOME-C3): nothing today, "Tomorrow", the weekday alone for the next six days, and the
 * weekday with its date past that or before the clock is known, so "Fri" is always this coming Friday.
 */
export function dayWord(date: string, now: Date | null, timezone?: string): string | null {
  const days = now ? dayDiff(date, now, timezone) : null;
  if (days === 0) return null;
  if (days === 1) return 'Tomorrow';
  return days !== null && days > 1 && days < 7 ? weekday(date) : dayMonth(date);
}

const DAY_MS = 86_400_000;

/** "Day 2 of 3" while an event of more than a day is on; null for any other (one that only runs past midnight included). */
export function dayOfSpan(e: ChHomeEvent, now: Date | null): string | null {
  if (!now || e.trip || !e.lastDate || e.lastDate === e.date) return null;
  if (!e.allDay && !(e.endIso && Date.parse(e.endIso) - Date.parse(e.startIso) >= DAY_MS)) return null;
  const into = -dayDiff(e.date, now, e.timezone);
  const days = Math.round((Date.parse(`${e.lastDate}T12:00:00Z`) - Date.parse(`${e.date}T12:00:00Z`)) / DAY_MS) + 1;
  return into >= 0 && into < days ? `Day ${into + 1} of ${days}` : null;
}

/** "Now, ends 1:06 PM" while a timed event is on ("Now" with no end saved); null before and after. */
export function onNow(e: ChHomeEvent, now: Date | null): string | null {
  if (!now || e.allDay || e.trip) return null;
  const t = now.getTime();
  if (t < Date.parse(e.startIso) || t >= eventEnd(e)) return null;
  return e.endIso ? `Now, ends ${clockAt(e.endIso, e.timezone)}` : 'Now';
}

const HOUR_MS = 3_600_000;

/**
 * When a timed event is over, the one rule Up next's label, its move to what's next (HOME-3) and Today's past and Now marks
 * share: its saved end, or an hour from its start when none is saved, as Calendar draws it (data/calendar.ts).
 */
export const eventEnd = (e: Pick<ChHomeEvent, 'startIso' | 'endIso'>): number => (e.endIso ? Date.parse(e.endIso) : Date.parse(e.startIso) + HOUR_MS);

/**
 * HOME-3: what Up next shows on a page left open. The server chose `next` at load (the first event not over); once that
 * event ends, the card takes the next timed event still ahead today from the list the page already holds (an all-day
 * event and a trip keep their own rules, as Today's Next mark does). With none left today, `ask` is set: the page asks the
 * server once (tomorrow, a trip, or nothing else this week), and until it answers the card keeps the event that ended,
 * which reads as when it was ("Today · 3:30 PM"). Before the clock is known, the server's choice stands.
 */
export function liveNext(next: ChHomeEvent | null, today: readonly ChHomeEvent[], now: Date | null): { e: ChHomeEvent | null; ask: boolean } {
  if (!next || !now || next.allDay || next.trip) return { e: next, ask: false };
  const t = now.getTime();
  if (eventEnd(next) > t) return { e: next, ask: false };
  const after = today.find((x) => !x.allDay && !x.trip && x.id !== next.id && eventEnd(x) > t);
  return after ? { e: after, ask: false } : { e: next, ask: true };
}

/** "2 h 10 min", or "2 h" on the hour (never "2 h 0 min"). */
export const hoursMinutes = (mins: number) => `${Math.floor(mins / 60)} h${mins % 60 ? ` ${mins % 60} min` : ''}`;

/** Whole days on the same team clock that produced the event's calendar date. */
function dayDiff(date: string, now: Date, timezone?: string): number {
  const local = isoDay(now, getValidTimezone(timezone));
  return Math.round((Date.parse(`${date}T12:00:00Z`) - Date.parse(`${local}T12:00:00Z`)) / 86400000);
}
const WD = new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', weekday: 'short' });
const weekday = (date: string) => WD.format(new Date(`${date}T12:00:00Z`));
/** What a countdown runs to: a timed event's start, a trip's departure time (F-0001); null for an all-day event or a trip with no time. */
export const countdownTo = (e: ChHomeEvent): string | null => (e.trip ? e.trip.leaves : e.allDay ? null : e.startIso);

/**
 * The next thing after this week, in words (F-0006): its day, "Tue, Nov 17", and its time, "2:00 PM", "all day", or a trip's
 * "leaves 7:30 AM" (null with no time saved). The day is past this week, so it is named in full, not as a weekday.
 */
export function afterWhen(e: ChHomeEvent): { day: string; time: string | null } {
  const day = dayMonth(e.date);
  if (e.trip) return { day, time: e.trip.leaves ? `leaves ${clockAt(e.trip.leaves, e.timezone)}` : null };
  return { day, time: e.allDay ? 'all day' : e.startLabel };
}

/** "7:30 AM" on the team's clock. */
const clockAt = (iso: string, timezone?: string) => formatClock(iso, getValidTimezone(timezone));

/**
 * A trip's when (F-0001): before it leaves, when it leaves, counting down to its departure time on the day ("Leaves in 2 h 10
 * min", "Leaves tomorrow · 7:30 AM", "Leaves Mon" with no time saved); once gone, "On the road" and when the team is back,
 * through the return day. Before the clock is known, its days ("Fri – Sun"), which are true either way.
 */
function tripWhen(e: ChHomeEvent, trip: NonNullable<ChHomeEvent['trip']>, now: Date | null): { text: string; soon: boolean } {
  const leavesAt = trip.leaves ? ` · ${clockAt(trip.leaves, e.timezone)}` : '';
  // Before the clock is known (the server and the first paint) the team may already be away: the days only, no verb.
  if (!now) return { text: trip.back === e.date ? weekday(e.date) : `${weekday(e.date)} – ${weekday(trip.back)}`, soon: false };
  const toLeave = dayDiff(e.date, now, e.timezone);
  const gone = trip.leaves ? Date.parse(trip.leaves) <= now.getTime() : toLeave <= 0;
  if (gone) {
    const toBack = dayDiff(trip.back, now, e.timezone);
    return { text: `On the road · back ${toBack <= 0 ? 'today' : toBack === 1 ? 'tomorrow' : dayWord(trip.back, now, e.timezone)}`, soon: false };
  }
  if (trip.leaves && toLeave <= 0) {
    const mins = Math.max(1, Math.round((Date.parse(trip.leaves) - now.getTime()) / 60000));
    return mins < 60 ? { text: `Leaves in ${mins} min`, soon: true } : { text: `Leaves in ${hoursMinutes(mins)}`, soon: false };
  }
  return { text: `Leaves ${toLeave === 1 ? 'tomorrow' : dayWord(e.date, now, e.timezone)}${leavesAt}`, soon: false };
}

/**
 * The line under the player's greeting (stats-home S-HOMEGAME, `.who`): what is next and where, "Practice at 3:30 PM · Lonnie
 * Poole range", or with the day when it is not today, "Qualifier Fri at 8:42 AM · Pinehurst No. 2". An all-day event has no time.
 * `clock` writes the start in the viewer's 12 or 24 hour choice.
 */
export function nextLine(e: ChHomeEvent, now: Date | null, label: string, clock: (text: string) => string = (t) => t): string {
  const named = now ? dayWord(e.date, now, e.timezone) : null;
  const day = named ? ` ${named}` : '';
  const when = e.allDay ? `${day || ' Today'} all day` : `${day} at ${clock(e.startLabel)}`;
  return `${label}${when}${e.location ? ` · ${e.location}` : ''}`;
}
