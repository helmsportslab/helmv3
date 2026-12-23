import { repliesCloseAt } from '@/lib/calendar/reply-lock';
import { sunTimes, type LatLng } from '../../lib/sun';
import { plural } from '../../lib/plural';
import { zoneFormat } from '../../lib/zone-format';
import { zonedWallTime } from '../../lib/dates';
import type { ChNow } from './views';
import type { ChClock } from '../../lib/clock-cookie';
import { clockFromHour, clockHourLabel } from '../../lib/clock-format';
import type { ChAvailability } from '../../data/availability';
import type { ChCalChange } from './change-view';
import { addDays, weekStart } from '@/lib/calendar/span-dates';

export { addDays, expandBusyDates, spanDaysInWindow, weekStart } from '@/lib/calendar/span-dates';

/**
 * Calendar view model. The loader resolves every time into the team's
 * timezone on the server, so the client only works with calendar dates
 * (YYYY-MM-DD) and decimal hours: no Date math in the browser's zone.
 */

export type ChCalType = 'practice' | 'qualifier' | 'tournament' | 'meeting' | 'travel' | 'class' | 'other' | 'busy';
export type ChCalView = 'day' | 'week' | 'month' | 'agenda';
export type ChRsvp = 'accepted' | 'maybe' | 'declined' | 'pending';

export interface ChCalPerson {
  id: string;
  name: string;
  year: string | null;
  /** Injured or away, for the coach's lists only (the loader leaves it off for a player). Display only; replies still count. */
  availability?: ChAvailability;
}

/**
 * A practice's plan (N-00 4.17). Left out with Practice off; `none` is a practice with no plan yet. `runs`: the plan's own time in
 * words, only when it isn't the calendar's (PRAC-C9): the calendar keeps the event's time and says the plan's beside it.
 */
export type ChCalPlan = { state: 'none' } | { state: 'draft' | 'published' | 'edited'; id: string; runs?: string };

export interface ChCalEvent {
  plan?: ChCalPlan;
  /** A practice whose plan read failed (GAP-S-28): the sheet says so where the plan shows (CH-6290), never "no plan". */
  planFailed?: true;
  id: string;
  type: ChCalType;
  title: string;
  /** Team-timezone calendar date. */
  date: string;
  /** Decimal hours in the team timezone; null when all day. */
  start: number | null;
  end: number | null;
  /** The stored event has no end: `end` is only the hour it is drawn as, never printed or counted (CAL-C56). */
  noEnd?: true;
  allDay: boolean;
  location: string | null;
  notes: string | null;
  recurring: string | null;
  /** Invited player ids. Empty means "no invitees" (for example a coach call). */
  people: string[];
  /** Per-player reply, keyed by player id. */
  rsvp: Record<string, ChRsvp>;
  /**
   * The coach asked for replies (`golf_events.requires_rsvp`, null read as off). Off is the default (owner, 2026-10-08):
   * an event without it shows no reply controls, counts or "no reply" nudges. Invitees still make up who is on it.
   */
  rsvpRequired: boolean;
  /** `golf_events.rsvp_deadline`: replies lock after it, as the server enforces (Fairway's editor can set one). */
  rsvpDeadline?: string | null;
  /**
   * A player's data only: the event asks for replies and the coach invited no one, so it is the team's and any player
   * may reply (as production allows, golf_event_attendance_insert_self). Their reply puts them on it.
   */
  openReply?: boolean;
  /** A player's data only: the coach invited a list and they are not on it. Still shown, but it isn't theirs to get ready for. */
  notInvited?: true;
  /** Class blocks: the player whose schedule this is. */
  owner: string | null;
  /** Classes a viewer may only see as Busy carry no title or room. */
  busyOnly: boolean;
  instructor: string | null;
  pattern: string | null;
  canEdit: boolean;
  /** Soft-cancelled: still shown, struck through, so it never silently disappears. */
  cancelled: boolean;
  /** Set when the event belongs to a repeating series (edits and cancels ask for scope). */
  seriesId: string | null;
  /** The stored start instant (series edits and cancels key on it). */
  startIso: string;
  /** P-14: what a coach changed on this event in the last 72 hours (until it ends): the new value beside the old one struck. */
  change?: ChCalChange | null;
  /** A cancelled event with no live mark: when it was cancelled and why ("Cancelled Tue 9:14 PM"), so the detail still says. */
  cancelNote?: { line: string; reason: string | null } | null;
  /**
   * Multi-day events: the whole span, repeated on each day's entry. A timed one (a tournament from Friday 7 AM to Sunday
   * 4:30 PM, an overnight trip) also carries its first day's start and its last day's end, in decimal hours: each day's
   * entry draws only its part of the run (the start to midnight, the whole day, midnight to the end).
   */
  span: { from: string; to: string; start?: number; end?: number } | null;
  /**
   * P-4: `golf_events.updated_at` as read, an opaque token a move sends back so it never overwrites a newer change.
   * Absent or null for rows that are not team events (classes, busy time).
   */
  version?: string | null;
  /** P-5 WP-P5: `golf_events.course_id`, the library course; absent or null for rows without one. */
  courseId?: string | null;
  /**
   * P-5: set on a tracked tournament round (the loader reads golf_tournament_rounds). Untracked tournament events carry
   * none.
   */
  round?: ChCalRoundRef;
  /** P-5: a tournament event whose round ref couldn't be read: it can't be moved until it is. */
  roundRefFailed?: boolean;
  /**
   * A team trip with no calendar event (golf_travel_itineraries, N13P-24): read-only here, planned in Team Hub's Travel. `leaves` and
   * `returns` are the saved wall times on its first and last day, in decimal hours; null when none was saved. `dates` is the whole
   * trip's first and last day when this entry is only the part of it outside its event (CAL-C14). `fits` is the one tournament on its
   * days, for a coach whose trip has no event: the page asks whether they belong together (CAL-C15).
   */
  trip?: { id: string; leaves: number | null; returns: number | null; dates?: { from: string; to: string }; fits?: { id: string; title: string } };
  /** A coach's data only: a prospect's dated next step (REC-C3), read from Recruiting. Read-only here, and it blocks nobody's time. */
  prospect?: { id: string; name: string; step: string };
  /** The coach's own busy time as it is stored, for editing it: its first and last day, and its repeat rule (CAL-C52). `date` is the repeat drawn. */
  busy?: { from: string; to: string; rule: string | null };
}

/** P-5 8.10: what the calendar knows of a round's tournament. `roundNo` and `lockedAt` are P-4's field names. */
export interface ChCalRoundRef {
  tournamentId: string;
  /** golf_tournaments.name */
  name: string;
  roundNo: number;
  roundsCount: number;
  /** golf_tournaments.version, for compare-and-set. */
  version: number;
  status: 'upcoming' | 'live' | 'suspended_weather' | 'suspended_other' | 'final';
  startType: 'tee_times' | 'shotgun' | 'two_tees';
  /** golf_tournaments.lineup_locked_at */
  lockedAt: string | null;
  lineup: 'none' | 'draft' | 'published' | 'locked';
  /** Every round event of the tournament is cancelled. */
  tournamentCancelled: boolean;
  /** A course typed by hand (golf_tournament_rounds.course_label). */
  courseLabel?: string | null;
  /** The round has per-player tee times (4.33's tee sheet, 100300): a move may shift them (owner call 2). */
  teeSheet?: boolean;
}

export interface ChCalOverlap {
  id: string;
  eventId: string;
  withId: string;
  who: string;
  /** Decimal hours of the overlap. */
  from: number;
  to: number;
}

export const CAL_START = 6;
export const CAL_END = 21;
export const CAL_HH = 52;
/** P1-13: how far a team event steps in over a player's class in the desk week, so the class's edge shows beside it. */
export const CAL_PEEK = 8;

/** A day's light on the grid (P006-A1), as decimal hours on the team's clock; null where the sun doesn't rise or set. */
export interface ChDaylight {
  rise: number | null;
  set: number | null;
  golden: number | null;
}

/** The team's day and hour at an instant. The formatter behind it is kept per zone (lib/zone-format.ts), not built per tick. */
export function zonedNow(timeZone: string, d: Date): ChNow {
  return { ...zonedWallTime(d, timeZone), ms: d.getTime() };
}

/** Sunrise, sunset and the start of golden hour for a calendar day, from the global light's sun (lib/sun.ts sunTimes). */
export function daylightOn(date: string, place: LatLng, timeZone: string): ChDaylight {
  const t = sunTimes(date, place, timeZone);
  const fmt = zoneFormat('en-US', timeZone, 'hm24', { hourCycle: 'h23', hour: '2-digit', minute: '2-digit' });
  const hour = (ms: number | null) => {
    if (ms === null) return null;
    const p = Object.fromEntries(fmt.formatToParts(ms).map((x) => [x.type, x.value]));
    return (Number(p.hour) % 24) + Number(p.minute) / 60;
  };
  return { rise: hour(t.sunrise), set: hour(t.sunset), golden: hour(t.goldenStart) };
}

/**
 * The hour the Week and Day grids open on (P006-B1): now, when today is on show; else the first event still ahead on
 * the days shown; else the first timed event shown; else null (the grid stays at its top).
 */
export function focusHour(dates: string[], events: Array<{ date: string; allDay?: boolean; start: number | null; span?: ChCalEvent['span'] }>, now: { date: string; hour: number }): number | null {
  // Now only leads inside the day's working hours: at 10 PM or 5 AM it would park the grid on its empty bottom or top.
  if (dates.includes(now.date) && now.hour >= CAL_START && now.hour < CAL_END) return now.hour;
  // A later day of a timed run starts at midnight only because the run began the day before: it is not a start to open on.
  const timed = events.filter((e) => !e.allDay && e.start != null && dates.includes(e.date) && !(e.span?.start != null && e.date !== e.span.from)).sort((a, b) => a.date.localeCompare(b.date) || a.start! - b.start!);
  const ahead = timed.find((e) => e.date > now.date || (e.date === now.date && e.start! >= now.hour));
  return (ahead ?? timed[0])?.start ?? null;
}

/**
 * Why a player can no longer reply, or null: the server's locks (lib/calendar/rsvp.ts, as Fairway's drawer reads them).
 * A timed event locks at its stored start, an all-day one once its last day is over in the team's zone (`repliesCloseAt`),
 * every day of a run with the run, and any event past its reply deadline. Without the browser's clock (`ms`: the server's first render, a
 * frozen preview) it reads the team's day and hour instead.
 */
export function replyLock(
  e: Pick<ChCalEvent, 'startIso' | 'allDay' | 'date' | 'start' | 'span' | 'rsvpDeadline'>,
  now: { date: string; hour: number; ms?: number },
): 'started' | 'deadline' | null {
  const lockAt = Date.parse(e.startIso);
  const first = e.span?.from ?? e.date;
  const started = e.allDay
    ? (e.span?.to ?? e.date) < now.date
    : now.ms != null && Number.isFinite(lockAt)
      ? lockAt <= now.ms
      : first < now.date || (first === now.date && (e.span?.start ?? e.start ?? 0) <= now.hour);
  if (started) return 'started';
  const deadline = e.rsvpDeadline ? Date.parse(e.rsvpDeadline) : NaN;
  return now.ms != null && Number.isFinite(deadline) && deadline < now.ms ? 'deadline' : null;
}

/**
 * Decision B (owner, wave 7): a player sees a meeting only when they are on its invite list, which is their own attendance
 * row (`own`; a player reads it before and after migration 20261017102000). Only when that read failed (`own` null) does
 * D2-8 decide: a meeting nobody is invited to is the coach's own. When the count failed too (`invitedCount` null) the
 * meeting is hidden: a failed read never shows a player more than they are invited to (fail closed).
 */
export function playerSeesMeeting(own: boolean | null, invitedCount: number | null): boolean {
  return own ?? (invitedCount != null && invitedCount !== 0);
}

/**
 * The player's own reply mark (Home's Up next, the sidebar's next event), one rule for both: `going` once they said yes;
 * otherwise only while the server would take a reply (`closed` false): `needed` when their own row is unanswered, or,
 * with no row, when the event is open to the whole team (the coach invited no one; null: unknown, nothing claimed).
 */
export function playerMine(reply: ChRsvp | undefined, closed: boolean, openToTeam: boolean | null): 'going' | 'needed' | null {
  if (reply === 'accepted') return 'going';
  if (closed) return null;
  if (reply) return reply === 'pending' ? 'needed' : null;
  return openToTeam ? 'needed' : null;
}

/**
 * A stored event row takes no reply now: the rules updateRSVP enforces (lib/calendar/rsvp.ts), as Team Hub's
 * `replyIsClosed` reads them: it doesn't ask for replies (null reads as off), it is cancelled, it has started (an all-day
 * event once its last day ends in the team's zone), or it is past its RSVP deadline.
 */
export function replyClosedAt(
  e: { requires_rsvp?: boolean | null; status?: string | null; cancelled_at?: string | null; all_day: boolean | null; start_time: string; end_time?: string | null; rsvp_deadline?: string | null },
  nowMs: number,
  timeZone?: string,
): boolean {
  if (e.requires_rsvp !== true || e.status === 'cancelled' || e.cancelled_at) return true;
  const closes = repliesCloseAt(e, timeZone);
  if (closes != null && closes <= nowMs) return true;
  return !!e.rsvp_deadline && Date.parse(e.rsvp_deadline) < nowMs;
}

/** The player's reply is waiting on this event: it asks for replies, they are invited (or it is open to the team), they haven't answered, and the server would still take an answer. */
export function playerReplyNeeded(
  e: Pick<ChCalEvent, 'rsvpRequired' | 'cancelled' | 'people' | 'openReply' | 'rsvp' | 'startIso' | 'allDay' | 'date' | 'start' | 'span' | 'rsvpDeadline'>,
  viewerId: string | null,
  now: { date: string; hour: number; ms?: number },
): boolean {
  if (!viewerId || !e.rsvpRequired || e.cancelled) return false;
  if (!e.people.includes(viewerId) && !e.openReply) return false;
  return (e.rsvp[viewerId] ?? 'pending') === 'pending' && !replyLock(e, now);
}

export const TYPE_LABEL: Record<ChCalType, string> = {
  practice: 'Practice',
  qualifier: 'Qualifier',
  tournament: 'Tournament',
  meeting: 'Meeting',
  travel: 'Travel',
  class: 'Class',
  other: 'Event',
  busy: 'Busy time',
};

export const isMajor = (t: ChCalType) => t === 'qualifier' || t === 'tournament';

const DOW = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const;
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'] as const;

function parts(date: string): [number, number, number] {
  const [y, m, d] = date.split('-').map(Number);
  return [y!, m!, d!];
}
function utc(date: string): Date {
  const [y, m, d] = parts(date);
  return new Date(Date.UTC(y, m - 1, d, 12));
}
const iso = (d: Date) => d.toISOString().slice(0, 10);

export function addMonths(date: string, n: number): string {
  const [y, m] = parts(date);
  return iso(new Date(Date.UTC(y, m - 1 + n, 1, 12)));
}
export const dowOf = (date: string) => DOW[utc(date).getUTCDay()]!;
export const dayNum = (date: string) => parts(date)[2];
export const monthName = (date: string) => MONTHS[parts(date)[1] - 1]!;
export const yearOf = (date: string) => parts(date)[0];
export const monthKey = (date: string) => date.slice(0, 7);

export function weekDates(date: string): string[] {
  const s = weekStart(date);
  return Array.from({ length: 7 }, (_, i) => addDays(s, i));
}

/** Month grid: whole weeks from the Sunday on or before the 1st. */
export function monthCells(date: string): Array<{ date: string; out: boolean }> {
  const first = `${monthKey(date)}-01`;
  const start = weekStart(first);
  const nextMonth = addMonths(first, 1);
  const cells: Array<{ date: string; out: boolean }> = [];
  for (let d = start; d < nextMonth || cells.length % 7 !== 0; d = addDays(d, 1)) {
    cells.push({ date: d, out: monthKey(d) !== monthKey(first) });
  }
  return cells;
}

/**
 * "3:30 PM", or "3:30" without the meridiem; "15:30" with the device's 24-hour clock (Settings › Time format), which has no
 * meridiem to leave out. Every caller in a component passes `useChClock()`; the default is the app's 12-hour voice.
 */
export function fmtHour(h: number, meridiem = true, clock: ChClock = '12'): string {
  // An end at midnight (24) always says its half, "12:00 AM": a bare "12:00" reads as noon (Calendar tab scout, 2026-12-03).
  return clockFromHour(h, clock, meridiem || h >= 24);
}

export function rangeLabel(e: Pick<ChCalEvent, 'allDay' | 'start' | 'end' | 'noEnd'> & { date?: string; span?: ChCalEvent['span'] }, clock: ChClock = '12'): string {
  // One day of a timed run over several days says which part of it this day holds.
  const s = e.span;
  if (!e.allDay && s?.start != null && s.end != null && e.date) {
    if (e.date === s.from) return `From ${fmtHour(s.start, true, clock)}`;
    if (e.date === s.to) return `Until ${fmtHour(s.end, true, clock)}`;
    return 'All day';
  }
  if (e.allDay || e.start == null) return 'All day';
  if (e.noEnd || e.end == null) return fmtHour(e.start, true, clock);
  // An end at midnight (24) is the next day's 12 AM, so it never shares a half with the start: both are said.
  const sameHalf = e.end < 24 && e.start < 12 === e.end < 12;
  return `${fmtHour(e.start, !sameHalf, clock)} – ${fmtHour(e.end, true, clock)}`;
}

/** A list row's time: the start, or, on a later day of a timed run over several days, "All day" or "Until 4:30 PM". */
export function startLabel(e: Pick<ChCalEvent, 'allDay' | 'start' | 'end' | 'date' | 'span'>, meridiem = true, clock: ChClock = '12'): string {
  if (e.allDay || e.start == null) return 'All day';
  if (e.span?.start != null && e.date !== e.span.from) return rangeLabel(e, clock);
  return fmtHour(e.start, meridiem, clock);
}

/**
 * A list row's second time, under `startLabel`: the end, or null for an all-day row and for a later day of a timed run
 * over several days, whose `startLabel` already says the whole of it ("Until 2:00 AM", "All day"). The first day of a run
 * ends at midnight, "12:00 AM", or "12 AM" among the phone's bare times (Calendar tab scout, 2026-12-03: it read "12:00 PM"
 * or "12:00", and a later day repeated its end).
 */
export function endLabel(e: Pick<ChCalEvent, 'allDay' | 'start' | 'end' | 'date' | 'span' | 'noEnd'>, meridiem = true, clock: ChClock = '12'): string | null {
  if (e.allDay || e.end == null || e.noEnd) return null;
  if (e.span?.start != null && e.date !== e.span.from) return null;
  // The phone's bare times: midnight still says its half, kept short for the row's time column ("12 AM").
  if (!meridiem && e.end >= 24) return clockHourLabel(e.end, clock);
  return fmtHour(e.end, meridiem, clock);
}

/**
 * CAL-10: a row's time column, two lines that each fit it without wrapping. The start (bare on the phone's Day row, where
 * the end line says the half) over the end with its half ("6:30" over "7:30 AM"). A timed run over several days names its
 * part: the first day's end is where the run ends ("10:00" over "→ 2:00 AM", `through`), the last day reads "Until" over
 * "2:00 AM", and a middle day "All day" on one line. All-day events read "All day". In the team's zone and the device's clock.
 */
export function rowTimes(
  e: Pick<ChCalEvent, 'allDay' | 'start' | 'end' | 'date' | 'span' | 'noEnd'>,
  meridiem = true,
  clock: ChClock = '12',
): { top: string; end: string | null; through: boolean } {
  if (e.allDay || e.start == null) return { top: 'All day', end: null, through: false };
  const s = e.span;
  if (s?.start != null && s.end != null) {
    if (e.date === s.from) return { top: fmtHour(e.start, meridiem, clock), end: fmtHour(s.end, true, clock), through: true };
    if (e.date === s.to) return { top: 'Until', end: fmtHour(s.end, true, clock), through: false };
    return { top: 'All day', end: null, through: false };
  }
  // With no end under it to say the half, the start says its own.
  if (e.noEnd || e.end == null) return { top: fmtHour(e.start, true, clock), end: null, through: false };
  return { top: fmtHour(e.start, meridiem, clock), end: fmtHour(e.end, true, clock), through: false };
}

/** Minutes `timeZone` is ahead of UTC at the instant `at` (DST included). */
export function zoneOffsetMin(at: number, timeZone: string): number {
  const w = zonedWallTime(at, timeZone);
  return Math.round((Date.parse(`${w.date}T00:00:00Z`) + w.hour * 3_600_000 - at) / 60_000);
}

/**
 * CAL-11: minutes the team's zone is ahead of the device's at `at` (negative: behind), worked out at that instant so a DST
 * change on either side is right. 0 when the zones agree, or the device's is unknown.
 */
export function zoneGapMin(at: number, teamTz: string, deviceTz: string | null): number {
  if (!deviceTz || deviceTz === teamTz || !Number.isFinite(at)) return 0;
  try {
    return zoneOffsetMin(at, teamTz) - zoneOffsetMin(at, deviceTz);
  } catch {
    return 0;
  }
}

/** "2 hours ahead of you", "1 hour behind you", "5 hours 30 minutes ahead of you"; null when there is no gap. */
export function zoneGapWords(min: number): string | null {
  if (!min) return null;
  const a = Math.abs(min);
  const h = Math.floor(a / 60);
  const m = a % 60;
  const amount = [h ? plural(h, 'hour') : null, m ? plural(m, 'minute') : null].filter(Boolean).join(' ');
  return `${amount} ${min > 0 ? 'ahead of' : 'behind'} you`;
}

/**
 * CAL-11: a timed event's start on the device's clock, "6:10 AM your time" (with the day, "11:10 PM Wed your time", when
 * it falls on another), or null when the zones agree, it is all day, or it is a later day of a run. The event itself stays
 * in the team's zone (60104); this only adds the local reading.
 */
export function yourTimeLine(
  e: Pick<ChCalEvent, 'allDay' | 'start' | 'startIso' | 'date' | 'span'>,
  teamTz: string,
  deviceTz: string | null,
  clock: ChClock = '12',
): string | null {
  if (e.allDay || e.start == null || !deviceTz) return null;
  if (e.span?.start != null && e.date !== e.span.from) return null;
  const at = Date.parse(e.startIso);
  if (!zoneGapMin(at, teamTz, deviceTz)) return null;
  const w = zonedWallTime(at, deviceTz);
  const time = clockFromHour(w.hour, clock, true);
  return w.date === e.date ? `${time} your time` : `${time} ${dowOf(w.date)} your time`;
}

/**
 * CAL-5: the event that leads a coach's phone on the day, with Take attendance one tap away: a team event with invitees
 * (never cancelled, a class, busy time or a trip) that is on now, starts within 30 minutes, or ended within 2 hours and
 * isn't settled (every invitee's mark saved, as far as the Attendance panel has read). On now wins, then the next to
 * start, then the latest to end. Timed events of today only.
 */
export function onDeck(
  events: ReadonlyArray<Pick<ChCalEvent, 'id' | 'date' | 'type' | 'cancelled' | 'allDay' | 'start' | 'end' | 'people' | 'trip' | 'span'>>,
  now: { date: string; hour: number },
  settled: (e: { id: string; date: string }) => boolean = () => false,
): { id: string; date: string; phase: 'now' | 'next' | 'ended' } | null {
  const team = events.filter(
    (e) => e.date === now.date && !e.cancelled && !e.allDay && e.start != null && e.end != null && e.type !== 'class' && e.type !== 'busy' && !e.trip && !e.span && e.people.length > 0,
  );
  const live = team.find((e) => e.start! <= now.hour && e.end! > now.hour);
  if (live) return { id: live.id, date: live.date, phase: 'now' };
  const next = team.filter((e) => e.start! > now.hour && e.start! - now.hour <= 0.5).sort((a, b) => a.start! - b.start!)[0];
  if (next) return { id: next.id, date: next.date, phase: 'next' };
  const ended = team.filter((e) => e.end! <= now.hour && now.hour - e.end! <= 2 && !settled(e)).sort((a, b) => b.end! - a.end!)[0];
  return ended ? { id: ended.id, date: ended.date, phase: 'ended' } : null;
}

/**
 * CAL-9: an event that sits in the phone Day's all-day band, above the times: an all-day event, or a middle day of a
 * timed run (a whole day of it). A run's first day ("From 10:00 PM") and last ("Until 2:00 AM") keep their times.
 */
export function inBand(e: Pick<ChCalEvent, 'allDay' | 'date' | 'span'>): boolean {
  if (e.allDay) return true;
  return e.span?.start != null && e.date !== e.span.from && e.date !== e.span.to;
}

/** CAL-9: which day of a run over several team days this entry is, "Day 2 of 3"; null for one day. */
export function runDay(e: Pick<ChCalEvent, 'date' | 'span'>): { n: number; of: number } | null {
  const s = e.span;
  if (!s || s.from === s.to) return null;
  const days = (a: string, b: string) => Math.round((Date.parse(`${b}T12:00:00Z`) - Date.parse(`${a}T12:00:00Z`)) / 86_400_000);
  return { n: days(s.from, e.date) + 1, of: days(s.from, s.to) + 1 };
}

/**
 * CAL-2 (owner pick 2026-12-03, amends D-22): the view the Calendar opens on when the address names none. A player
 * lands on the List from today (Up next, with Needs your reply first); a coach keeps the week, which the phone draws as
 * Day. Only the default: any `?view`, `?date` or `?event` decides as before (60102), and the page writes `?view` for any
 * other view so a reload keeps it.
 */
export function homeView(role: 'coach' | 'player'): ChCalView {
  return role === 'player' ? 'agenda' : 'week';
}

export function dayLabel(date: string, today: string): string {
  return `${date === today ? 'Today · ' : ''}${dowOf(date)}, ${monthName(date)} ${dayNum(date)}`;
}

/** Title for the masthead: "Oct 12 – 18", "Tue, October 14", "October". */
export function viewTitle(view: ChCalView, anchor: string): { main: string; year: string | null } {
  if (view === 'day') return { main: `${dowOf(anchor)}, ${monthName(anchor)} ${dayNum(anchor)}`, year: null };
  if (view === 'week') {
    const [a, , , , , , b] = weekDates(anchor);
    const ma = monthName(a!).slice(0, 3);
    const mb = monthName(b!).slice(0, 3);
    return { main: ma === mb ? `${ma} ${dayNum(a!)} – ${dayNum(b!)}` : `${ma} ${dayNum(a!)} – ${mb} ${dayNum(b!)}`, year: String(yearOf(b!)) };
  }
  return { main: monthName(anchor), year: String(yearOf(anchor)) };
}

/** Players' classes that start in the same half hour, drawn as one block on the Week and Day grids. */
export interface ChClassGroup {
  id: string;
  date: string;
  start: number;
  /** Where the block is drawn to: the next group's start when the two only brush (half an hour or less). */
  end: number;
  /** The last class's end. */
  until: number;
  items: ChCalEvent[];
}

export const isClassGroup = (x: ChCalEvent | ChClassGroup): x is ChClassGroup => 'items' in x;

/**
 * P006 (owner, 2026-10-08: a full roster's class schedules crushed the week into slivers): a day's classes that start
 * in the same half hour fold into one block, earliest start to latest end, listed by player. A class alone in its
 * half hour, and every other event, stays itself, so a one-player filter shows that player's classes as before.
 */
export function groupClasses(events: ChCalEvent[]): Array<ChCalEvent | ChClassGroup> {
  const out: Array<ChCalEvent | ChClassGroup> = [];
  const slots = new Map<string, ChCalEvent[]>();
  for (const e of events) {
    if (e.type !== 'class' || e.allDay || e.start == null || e.end == null) {
      out.push(e);
      continue;
    }
    const key = `${e.date}:${Math.floor(e.start * 2) / 2}`;
    const slot = slots.get(key);
    if (slot) slot.push(e);
    else slots.set(key, [e]);
  }
  // A class alone in its half hour (a player on another timetable) joins the group it overlaps most, so it doesn't
  // lie across two groups as a third block.
  const groups = [...slots.values()].filter((items) => items.length > 1);
  const span = (items: ChCalEvent[]) => [Math.min(...items.map((e) => e.start!)), Math.max(...items.map((e) => e.end!))];
  for (const [key, items] of [...slots]) {
    if (items.length > 1) continue;
    const e = items[0]!;
    let best: ChCalEvent[] | null = null;
    let most = 0;
    for (const g of groups) {
      const [s0, s1] = span(g);
      const shared = Math.min(e.end!, s1!) - Math.max(e.start!, s0!);
      if (shared > most) [best, most] = [g, shared];
    }
    if (best) {
      best.push(e);
      slots.delete(key);
    }
  }
  const made: ChClassGroup[] = [];
  for (const [key, items] of slots) {
    if (items.length === 1) {
      out.push(items[0]!);
      continue;
    }
    items.sort((a, b) => a.start! - b.start! || a.end! - b.end! || a.id.localeCompare(b.id));
    const until = Math.max(...items.map((e) => e.end!));
    made.push({ id: `classes:${key}`, date: items[0]!.date, start: items[0]!.start!, end: until, until, items });
  }
  // Back-to-back groups that only brush (10:00–11:15, then 11:00) stack at full width instead of splitting the column.
  made.sort((a, b) => a.date.localeCompare(b.date) || a.start - b.start);
  for (let i = 0; i + 1 < made.length; i += 1) {
    const [a, b] = [made[i]!, made[i + 1]!];
    if (a.date === b.date && b.start < a.end && a.end - b.start <= 0.5 && b.start > a.start) a.end = b.start;
  }
  return [...out, ...made];
}

export interface ChLaid<E> {
  e: E;
  lane: number;
  lanes: number;
}

/** Overlapping timed events split into side-by-side lanes (per cluster). */
export function layoutLanes<E extends { start: number | null; end: number | null }>(events: E[]): Array<ChLaid<E>> {
  const timed = events.filter((e) => e.start != null && e.end != null);
  const s = [...timed].sort((a, b) => a.start! - b.start! || b.end! - a.end!);
  const out: Array<ChLaid<E>> = [];
  let cluster: Array<{ e: E; lane: number }> = [];
  let clusterEnd = -1;
  const flush = () => {
    const lanes: number[] = [];
    for (const c of cluster) {
      let i = lanes.findIndex((end) => end <= c.e.start!);
      if (i < 0) {
        i = lanes.length;
        lanes.push(0);
      }
      lanes[i] = c.e.end!;
      c.lane = i;
    }
    for (const c of cluster) out.push({ e: c.e, lane: c.lane, lanes: lanes.length });
    cluster = [];
  };
  for (const e of s) {
    if (cluster.length && e.start! >= clusterEnd) flush();
    cluster.push({ e, lane: 0 });
    clusterEnd = cluster.length === 1 ? e.end! : Math.max(clusterEnd, e.end!);
  }
  if (cluster.length) flush();
  return out;
}

type ChSpan = { start: number | null; end: number | null };
const spans = (a: ChSpan, b: ChSpan) => a.start! < b.end! && a.end! > b.start!;

/**
 * P1-13 (prod audit CA-029, 15 Nov 2026): players' classes are the roster's timetable, not the team's events. A full
 * roster's classes took lanes beside every team event, so a 30-minute individual meeting next to two class blocks had a
 * third of the week's column and read "Ind…", a qualifier "Qualifyin…".
 */
export const liesUnder = (x: ChCalEvent | ChClassGroup): boolean => isClassGroup(x) || x.type === 'class';

/**
 * A desk-week day in two layers (P1-13): its classes (`back`) lie under the team's events (`front`), each layer in
 * lanes of its own. The team's events still sit side by side when they overlap one another (A26), and busy time keeps
 * its lane among them; a class no longer takes one. `peek` marks a front block that lies over a class.
 */
export function layerDay(items: Array<ChCalEvent | ChClassGroup>): {
  back: Array<ChLaid<ChCalEvent | ChClassGroup>>;
  front: Array<ChLaid<ChCalEvent> & { peek: boolean }>;
} {
  const back = layoutLanes(items.filter(liesUnder));
  const front = layoutLanes(items.filter((x): x is ChCalEvent => !liesUnder(x))).map((l) => ({ ...l, peek: back.some((b) => spans(b.e, l.e)) }));
  return { back, front };
}

/**
 * Where a block under others comes out from under them: the end of the run of blocks that covers its start, when at
 * least a row (22px drawn) of it shows from there; undefined when its start shows, or no row of it does.
 */
export function surfaceFrom(g: ChSpan, over: ReadonlyArray<ChSpan>, hh = CAL_HH): number | undefined {
  const on = over.filter((x) => x !== g && spans(x, g));
  const covering = (t: number) => on.find((x) => x.start! <= t && x.end! > t);
  let t = g.start!;
  for (let cover = covering(t); cover; cover = covering(t)) t = cover.end!;
  return t > g.start! && (g.end! - t) * hh - 2 >= 22 ? t : undefined;
}

/**
 * The hour the first block over a class starts lying over its words, which begin at `at` (its start, or where it comes
 * out from under, surfaceFrom): its words keep to the rows above that hour.
 */
export function coverFrom(g: ChSpan, over: ReadonlyArray<ChSpan>, at = g.start!): number | undefined {
  const lying = over.filter((x) => x.start! < g.end! && x.end! > at);
  return lying.length ? Math.max(at, Math.min(...lying.map((x) => x.start!))) : undefined;
}

/**
 * Where a block sits across its day's column, as CSS. Overlapping events cascade (each later lane steps right and lies
 * over the earlier ones, to the column's right edge). In a column under 120px (the desktop week at 1440px is 100) the
 * step is halved, so the block on top keeps about 70px for its words instead of 47: the clamp is the switch, nothing
 * under 120px and the rest of the step from there up. `packed`: the lanes sit side by side instead. `peek` (packed
 * only): the block lies over a player's class in the desk week and steps in by CAL_PEEK, so the class shows down its left.
 */
export function laneBox(lane: number, lanes: number, packed = false, peek = false): { left: string; width: string } {
  if (packed && peek) {
    // P1-13: the team's events share what is left of the column after the class's edge, side by side as A26 has them.
    const x = CAL_PEEK + 3;
    if (lanes < 2) return { left: `calc(0% + ${x}px)`, width: `calc(100% - ${x + 3}px)` };
    return { left: `calc((100% - ${CAL_PEEK}px) * ${lane / lanes} + ${x}px)`, width: `calc((100% - ${CAL_PEEK}px) / ${lanes} - 4px)` };
  }
  // R-5 (owner, 18 Nov 2026): a one-day column (the Day view) gives each overlapping event its own lane side by side, so
  // neither title is hidden under the other ("Confirn"). A26 (owner, 19 Nov 2026): the desk week packs too. The cascade
  // below is for a grid drawn without `pack`.
  if (packed && lanes > 1) return { left: `calc(${(lane * 100) / lanes}% + 3px)`, width: `calc(${100 / lanes}% - 4px)` };
  // R-5: two overlapping events in a week column 140px or wider (the desk week at 1440 is about 150) sit side by side too (the clamp is the switch, as below);
  // narrower, or three or more, keep the cascade.
  const PAIR = 'clamp(0px, (100% - 140px) * 999, 50% - 2px)';
  if (lanes === 2 && lane === 0) return { left: 'calc(0% + 3px)', width: `calc(100% - 6px - ${PAIR})` };
  const step = (lanes > 1 ? Math.min(46, 70 / (lanes - 1)) : 0) * lane;
  if (!step) return { left: 'calc(0% + 3px)', width: 'calc(100% - 6px)' };
  const pair = lanes === 2 ? ' + clamp(0px, (100% - 140px) * 999, 4%)' : '';
  const x = `${step / 2}% + clamp(0px, (100% - 120px) * 999, ${step / 2}%)${pair}`;
  return { left: `calc(${x} + 3px)`, width: `calc(100% - (${x}) - 6px)` };
}

/**
 * CAL-6: how many invited players haven't answered an event a coach is collecting replies for, while the server would
 * still take one (not cancelled, not started, not past its deadline: `replyLock`). 0 when none are out or it asks for no
 * replies. Over `e.people`, which already leaves out players who have left. The caller shows nothing when the replies
 * read failed (CH-6205: unknown, not zero).
 */
export function repliesOut(
  e: Pick<ChCalEvent, 'people' | 'rsvp' | 'rsvpRequired' | 'cancelled' | 'startIso' | 'allDay' | 'date' | 'start' | 'span' | 'rsvpDeadline' | 'type'>,
  now: { date: string; hour: number; ms?: number },
): number {
  if (!e.rsvpRequired || e.cancelled || e.type === 'class' || e.type === 'busy' || replyLock(e, now)) return 0;
  return rsvpCounts(e).pending;
}

export function rsvpCounts(e: Pick<ChCalEvent, 'people' | 'rsvp'>): Record<ChRsvp, number> {
  const c: Record<ChRsvp, number> = { accepted: 0, maybe: 0, declined: 0, pending: 0 };
  for (const p of e.people) c[e.rsvp[p] ?? 'pending']++;
  return c;
}

/**
 * A player's commitments on a date: their classes and the events they haven't declined. A cancelled event holds no time.
 * An all-day one (a tournament, a trip) holds the whole day, so its hours read as 0 to 24: it used to be skipped, and a
 * player away at a tournament counted as free (CAL-C07).
 */
export function busyFor(events: ChCalEvent[], playerId: string, date: string, ignoreId?: string): ChCalEvent[] {
  return events
    .filter(
      (e) =>
        e.date === date &&
        !e.cancelled &&
        e.id !== ignoreId &&
        (e.allDay || (e.start != null && e.end != null)) &&
        ((e.type === 'class' && e.owner === playerId) || (e.type !== 'class' && e.people.includes(playerId) && e.rsvp[playerId] !== 'declined')),
    )
    .map((e) => (e.allDay ? { ...e, start: 0, end: 24 } : e));
}

/** The timed ones only, for a check whose answer an all-day event can't change: a time on its own day, or two events that clash. */
const timedFor = (...a: Parameters<typeof busyFor>) => busyFor(...a).filter((e) => !e.allDay);

export const overlaps = (a: [number, number], b: [number, number]) => a[0] < b[1] && a[1] > b[0];

/**
 * `ChCalOverlap.who` for a clash with the coach's own blocked time rather than a player's schedule. Only a coach's
 * calendar carries blocked time (a player never reads any), so only a coach ever sees one.
 */
export const COACH_WHO = 'coach';

/**
 * The coach's own blocked time on a date (the `busy` rows only the coach's calendar carries), not cancelled. An all-day
 * block covers the whole day, so its hours read as 0 to 24.
 */
export function coachBlocksOn(events: ChCalEvent[], date: string, ignoreId?: string): ChCalEvent[] {
  return events
    .filter((e) => e.type === 'busy' && !e.prospect && e.date === date && !e.cancelled && e.id !== ignoreId && (e.allDay || (e.start != null && e.end != null)))
    .map((e) => (e.allDay ? { ...e, start: 0, end: 24 } : e));
}

/**
 * Every player whose schedule collides with a timed team event (class or another invited event), and every timed team
 * event the coach put over their own blocked time (`who` is COACH_WHO). Blocked time used to be left out of every check,
 * so an event could be published over it with no word (calendar audit F13).
 */
export function findOverlaps(events: ChCalEvent[]): ChCalOverlap[] {
  const out: ChCalOverlap[] = [];
  const seen = new Set<string>();
  for (const e of events) {
    if (e.type === 'class' || e.type === 'busy' || e.allDay || e.cancelled || e.start == null || e.end == null) continue;
    for (const b of coachBlocksOn(events, e.date, e.id)) {
      if (!overlaps([e.start, e.end], [b.start!, b.end!])) continue;
      const key = `${e.id}:${b.id}:${COACH_WHO}`;
      if (seen.has(key)) continue;
      seen.add(key);
      out.push({ id: key, eventId: e.id, withId: b.id, who: COACH_WHO, from: Math.max(e.start, b.start!), to: Math.min(e.end, b.end!) });
    }
    for (const pid of e.people) {
      if (e.rsvp[pid] === 'declined') continue;
      for (const b of timedFor(events, pid, e.date, e.id)) {
        if (b.start == null || b.end == null || !overlaps([e.start, e.end], [b.start, b.end])) continue;
        // Report each pair once, on the later-starting event (the one to move); a class doesn't move, so a clash with a
        // class that starts later is reported on the team event (a 3:30 practice over a 4:00 class was missed).
        const [later, earlier] = e.start > b.start || (e.start === b.start && e.id > b.id) ? [e, b] : [b, e];
        const [at, other] = later.type === 'class' ? [earlier, later] : [later, earlier];
        const key = `${at.id}:${other.id}:${pid}`;
        if (seen.has(key)) continue;
        seen.add(key);
        out.push({ id: key, eventId: at.id, withId: other.id, who: pid, from: Math.max(e.start, b.start), to: Math.min(e.end, b.end) });
      }
    }
  }
  return out;
}

/** An event the team is invited to: not a class or blocked time, which say nothing of their own overlaps. */
const isTeamEvent = (e: ChCalEvent) => e.type !== 'class' && e.type !== 'busy';

/** The events that carry the overlap mark: both sides of a pair of team events, and the event a class or blocked time falls in (EAR-C32). */
export function flaggedEvents(overlaps: ChCalOverlap[], events: ChCalEvent[]): Set<string> {
  const team = new Set(events.filter(isTeamEvent).map((e) => e.id));
  return new Set(overlaps.flatMap((o) => (team.has(o.withId) ? [o.eventId, o.withId] : [o.eventId])));
}

/** An event that has ended: on a day before today, or today with its end at or before now. */
export function isPastEvent(e: Pick<ChCalEvent, 'date' | 'allDay' | 'end'>, now: { date: string; hour: number }): boolean {
  if (e.date < now.date) return true;
  return e.date === now.date && !e.allDay && e.end != null && e.end <= now.hour;
}

/**
 * Attendance is taken from 30 minutes before the start, as the phone's card offers it (`onDeck`), and stays open after
 * (CAL-C46). An all-day event opens with its day, and a run over several days once it has begun.
 */
export function attendanceOpen(e: Pick<ChCalEvent, 'date' | 'allDay' | 'start' | 'span'>, now: { date: string; hour: number }): boolean {
  if (e.date !== now.date) return (e.span?.from ?? e.date) < now.date;
  return e.allDay || e.start == null || e.start - now.hour <= 0.5;
}

/**
 * What each flagged event overlaps, in words, for the line under its row on the phone's day ("Overlaps Short-game
 * block"): the other event by the name the page gives it (`nameOf`; a coach sees whose class it is), each name once,
 * two joined and more counted ("Overlaps ECON 101 and 2 more"). An overlap whose other event is not in `events` still
 * says "Overlaps another event", never a bare mark.
 */
export function overlapLines(overlaps: ChCalOverlap[], events: ChCalEvent[], nameOf: (e: ChCalEvent) => string): Map<string, string> {
  const byId = new Map(events.map((e) => [e.id, e]));
  const names = new Map<string, string[]>();
  const add = (id: string, other: ChCalEvent | undefined) => {
    const name = other ? nameOf(other) : 'another event';
    const list = names.get(id) ?? [];
    if (!list.includes(name)) list.push(name);
    names.set(id, list);
  };
  for (const o of overlaps) {
    const other = byId.get(o.withId);
    add(o.eventId, other);
    // Both events are told of it, not only the one to move (EAR-C32).
    if (other && isTeamEvent(other)) add(o.withId, byId.get(o.eventId));
  }
  return new Map([...names].map(([id, n]) => [id, `Overlaps ${n.length <= 2 ? n.join(' and ') : `${n[0]} and ${n.length - 1} more`}`]));
}

/**
 * The hours a time is looked for in: 6 AM to 9 PM, or as wide as the team's own events run (CAL-C51). A class, busy time
 * and an event over several days or past midnight say nothing about when the team meets.
 */
export function dayWindow(events: ChCalEvent[]): [number, number] {
  let from = 6;
  let to = 21;
  for (const e of events) {
    if (e.type === 'class' || e.type === 'busy' || e.cancelled || e.allDay || e.span || e.start == null || e.end == null || e.end >= 24) continue;
    from = Math.min(from, Math.floor(e.start));
    to = Math.max(to, Math.ceil(e.end));
  }
  return [from, to];
}

/**
 * Open windows of `len` hours on a date where none of `people` has something timed,
 * within the team's day (`dayWindow`) on the quarter hour, closest to `near` first (the
 * event's current start), so a suggestion moves the event as little as possible.
 */
export function openTimes(events: ChCalEvent[], people: string[], date: string, len: number, ignoreId?: string, near = 15, max = 3): Array<[number, number]> {
  // The coach's own blocked time is not an open time either (audit F13).
  const busy = [...people.flatMap((p) => timedFor(events, p, date, ignoreId)), ...coachBlocksOn(events, date, ignoreId)].map((b) => [b.start!, b.end!] as [number, number]);
  const free: Array<[number, number]> = [];
  const [from, to] = dayWindow(events);
  for (let s = from; s + len <= to; s += 0.25) {
    const w: [number, number] = [s, s + len];
    if (!busy.some((b) => overlaps(w, b))) free.push(w);
  }
  free.sort((a, b) => Math.abs(a[0] - near) - Math.abs(b[0] - near) || a[0] - b[0]);
  const out: Array<[number, number]> = [];
  for (const w of free) {
    if (out.length >= max) break;
    if (!out.some((o) => overlaps(o, w))) out.push(w);
  }
  return out.sort((a, b) => a[0] - b[0]);
}

/**
 * Where a new event opens (P006 D3): the first two hours on the date, on the quarter hour, when none of `people` is
 * busy, from now on today (from 9 AM on another day), within 7 AM to 8 PM. Practice every afternoon no longer makes
 * every new event open with the whole team Busy. Late in the day, or on a full day, the first free window of the day;
 * failing that the old 3:30.
 */
export function seedWindow(events: ChCalEvent[], people: string[], date: string, now: { date: string; hour: number }): [number, number] {
  const len = 2;
  const busy = [...people.flatMap((p) => timedFor(events, p, date)), ...coachBlocksOn(events, date)].map((b) => [b.start!, b.end!] as [number, number]);
  const firstFree = (from: number): [number, number] | null => {
    for (let s = Math.max(7, Math.ceil(from * 4) / 4); s + len <= 20; s += 0.25) {
      if (!busy.some((b) => overlaps([s, s + len], b))) return [s, s + len];
    }
    return null;
  };
  return firstFree(date === now.date ? now.hour : 9) ?? firstFree(7) ?? [15.5, 17.5];
}

/**
 * The times a new practice opens on: the team's last practice before `date` that had them, when everyone invited is free
 * then and the time hasn't passed (CAL-C18). Null when there is none, so the first free window stands.
 */
export function lastPracticeWindow(events: ChCalEvent[], people: string[], date: string, now: { date: string; hour: number }): [number, number] | null {
  const last = events
    .filter((e) => e.type === 'practice' && !e.cancelled && !e.allDay && !e.span && e.date < date && e.start != null && e.end != null && e.end > e.start)
    .sort((a, b) => a.date.localeCompare(b.date) || a.start! - b.start!)
    .at(-1);
  if (!last) return null;
  const win: [number, number] = [last.start!, last.end!];
  if (date === now.date && win[0] < now.hour) return null;
  const busy = [...people.flatMap((p) => timedFor(events, p, date)), ...coachBlocksOn(events, date)];
  return busy.some((b) => overlaps(win, [b.start!, b.end!])) ? null : win;
}

export const hhmmToHour = (t: string | null): number | null => {
  if (!t) return null;
  const [h, m] = t.split(':').map(Number);
  return Number.isFinite(h) ? (h ?? 0) + (m ?? 0) / 60 : null;
};

/**
 * How many of the invited are on the list shown beside the count: an invitee with no player profile isn't listed, so they
 * aren't counted (coach audit, 13 Nov 2026: "Invite · 12 of 11").
 */
export function listedCount(ids: readonly string[], people: ReadonlyArray<{ id: string }>): number {
  const listed = new Set(people.map((p) => p.id));
  return ids.filter((id) => listed.has(id)).length;
}
