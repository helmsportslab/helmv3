import type { GolfEventInput } from '@/app/golf/actions/calendar-events';
import { offsetMinutesFor } from '@/lib/golf/timezone';
import { formatWith, isoDay, zonedWallTime } from '../../lib/dates';

/**
 * A practice made from the New plan sheet (Q7, owner, 12 Nov: "New plan" creates the practice itself). The coach picks the
 * day, start and end; Create puts it on the calendar through the Calendar's own create (`createGolfEvent`, the editor's
 * path), then plans it. Times are the team's wall clock, `HH:mm`.
 */
export interface NewPractice {
  date: string;
  start: string;
  end: string;
  place: string;
}

export const NEW_PRACTICE_TITLE = 'Practice';

const addDay = (iso: string) => new Date(Date.parse(`${iso}T12:00:00Z`) + 86_400_000).toISOString().slice(0, 10);
const weekend = (iso: string) => [0, 6].includes(new Date(`${iso}T12:00:00Z`).getUTCDay());
const toMin = (hhmm: string) => {
  const [h, m] = hhmm.split(':').map(Number);
  return h! * 60 + m!;
};

/** The first Monday-to-Friday day after today, in the team's zone. */
export function nextWeekday(now: Date, zone: string): string {
  let day = addDay(isoDay(now, zone));
  while (weekend(day)) day = addDay(day);
  return day;
}

/** The sheet's starting practice: the next weekday, 3:00 to 5:00 PM, no place. */
export function defaultNewPractice(now: Date, zone: string): NewPractice {
  return { date: nextWeekday(now, zone), start: '15:00', end: '17:00', place: '' };
}

/** The practice's window in minutes, for Ask CoachHelm's "How long"; null when the end is not after the start. */
export function newPracticeMinutes(p: NewPractice): number | null {
  const m = toMin(p.end) - toMin(p.start);
  return m > 0 ? m : null;
}

/** A new start keeps the practice's length, as the calendar's editor does; an end that would pass midnight stays where it was. */
export function withStart(p: NewPractice, start: string): NewPractice {
  const end = toMin(start) + (newPracticeMinutes(p) ?? 120);
  if (end >= 24 * 60) return { ...p, start };
  return { ...p, start, end: clockOf(end) };
}

const minuteNow = (now: Date, zone: string) => Math.round(zonedWallTime(now, zone).hour * 60);
const LAST_END = 24 * 60 - 5;

/**
 * Today's practice when its suggested start has gone: the next half hour, for as long as it ran, ending by 11:55 PM. Left as
 * it is on any other day, while the start is still to come, and when less than half an hour of the day would be left for it.
 */
export function nextFreeTime(p: NewPractice, now: Date, zone: string): NewPractice {
  const minute = minuteNow(now, zone);
  if (p.date !== isoDay(now, zone) || toMin(p.start) > minute) return p;
  const start = (Math.floor(minute / 30) + 1) * 30;
  const end = Math.min(start + (newPracticeMinutes(p) ?? 120), LAST_END);
  return end - start < 25 ? p : { ...p, start: clockOf(start), end: clockOf(end) };
}

/**
 * What stops Create, said before anything is sent; null when the practice can be made. `when` is the clock it is judged by: a
 * practice that is already over can't be made; one that is on now can.
 */
export function newPracticeProblem(p: NewPractice, when?: { now: Date; zone: string }): string | null {
  if (!p.date) return 'Pick a day.';
  if (newPracticeMinutes(p) == null) return 'End the practice after it starts.';
  if (!when) return null;
  const today = isoDay(when.now, when.zone);
  return p.date < today || (p.date === today && toMin(p.end) <= minuteNow(when.now, when.zone)) ? 'That time has passed. Pick a later one.' : null;
}

/**
 * The Calendar's create for this practice, as its editor builds a new one-off: timed (`allDay: false`; the server stores a
 * create without it as all-day, which the sheet could not plan), in the team zone's offset on that day (the editor's
 * `offsetMinutesFor`, positive west of UTC), with the whole roster on it as the editor starts a new practice. No replies
 * are asked, so the server writes their attendance rows and notifies no one (createGolfEvent, sendEventInvitations).
 */
export function newPracticeEvent(p: NewPractice, zone: string, roster: readonly string[] = []): GolfEventInput {
  const place = p.place.trim();
  return {
    title: NEW_PRACTICE_TITLE,
    eventType: 'practice',
    startDate: p.date,
    startTime: p.start,
    endTime: p.end,
    allDay: false,
    location: place || undefined,
    requiresRsvp: false,
    ...(roster.length ? { attendeeIds: [...roster] } : {}),
    timezoneOffset: offsetMinutesFor(p.date, p.start, zone) ?? undefined,
  };
}

const clockOf = (min: number) => `${String(Math.floor(min / 60)).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`;

/**
 * A new practice's end from its source (RULES R4): the start plus the source's length, rounded to 5 minutes. A source with no length
 * (Blank) or one that would run past midnight keeps the end the coach has.
 */
export function withLength(p: NewPractice, minutes: number | null): NewPractice {
  if (!minutes || minutes < 5) return p;
  const end = toMin(p.start) + Math.round(minutes / 5) * 5;
  return end >= 24 * 60 ? p : { ...p, end: clockOf(end) };
}

/**
 * Where a plan can start (RULES R3), in this order: repeat a recent plan, a team template, CoachHelm, a GolfHelm starter, Blank.
 * `minutes` is the source's length (R4); `name` its title (R5).
 */
export type StartKind = 'repeat' | 'template' | 'ask' | 'starter' | 'blank';
export interface PlanCopy {
  id: string;
  /** "Tuesday practice · Tue, Nov 3". */
  label: string;
  /** The plan's own title, for the new plan's (R5). */
  title?: string;
  /** Its practice's weekday in the team's zone, 0 Sunday to 6 Saturday: the default repeat is the last one on the same weekday. */
  weekday?: number;
  /** Its blocks' minutes, for the new practice's length (R4). */
  minutes?: number;
}

/** The plan Repeat starts on (R3): the most recent on the same weekday as the practice being planned, else the most recent. Copies come newest first. */
export function repeatFor(copies: readonly PlanCopy[], weekday: number | null): PlanCopy | null {
  if (!copies.length) return null;
  return (weekday != null ? copies.find((c) => c.weekday === weekday) : undefined) ?? copies[0]!;
}

/** The start the sheet opens on (R3): Repeat when the team has a past plan, else CoachHelm when it can draft, else a starter. */
export function defaultStart(has: { copies: number; helper: boolean }): StartKind {
  if (has.copies > 0) return 'repeat';
  return has.helper ? 'ask' : 'starter';
}

/** The plan's title (R5): the source's name; with CoachHelm or Blank, "Practice" and what it works on. The calendar event stays "Practice". */
export function planTitle(kind: StartKind, source: { name?: string | null; areas?: readonly string[] }): string {
  const name = source.name?.trim();
  if ((kind === 'repeat' || kind === 'template' || kind === 'starter') && name) return name.slice(0, 80);
  const areas = (source.areas ?? []).map((a) => a.trim()).filter(Boolean);
  return (areas.length ? `${NEW_PRACTICE_TITLE} · ${areas.join(', ')}` : NEW_PRACTICE_TITLE).slice(0, 80);
}

/** The weekday of an ISO day, 0 Sunday to 6 Saturday. */
export const weekdayOf = (iso: string) => new Date(`${iso}T12:00:00Z`).getUTCDay();

/**
 * The length question for a practice already on the calendar (R4): the plan is `plan` minutes, the practice `window`. Null when they match,
 * the plan has no length, or the practice has no end. `over` is when the plan runs past the end; `end` is the practice's end if extended.
 */
export function lengthGap(plan: number | null | undefined, window: number | null | undefined, start?: { clock: string } | null): { over: boolean; plan: number; window: number; extendTo: string | null } | null {
  if (!plan || !window || plan === window) return null;
  const extendTo = start && plan > window ? clockOf(toMin(start.clock) + plan) : null;
  return { over: plan > window, plan, window, extendTo: extendTo && toMin(extendTo) < 24 * 60 && toMin(extendTo) > toMin(start!.clock) ? extendTo : null };
}

/** "Tuesday, Nov 17" and "3:00 to 5:00 PM", for the sheet's line once the practice is on the calendar. */
export function newPracticeWords(p: NewPractice): { day: string; time: string } {
  // The wall clock as written, read in UTC so no zone moves it; the start drops its AM/PM as the practice list's lines do.
  // Formatted through lib/dates (CONS-16), the one place a date's options are built.
  const at = (hhmm: string) => new Date(`${p.date}T${hhmm}:00Z`);
  const clock = (hhmm: string) => formatWith(at(hhmm), { hour: 'numeric', minute: '2-digit', timeZone: 'UTC' });
  return {
    day: formatWith(at('12:00'), { weekday: 'long', month: 'short', day: 'numeric', timeZone: 'UTC' }),
    time: `${clock(p.start).replace(/\s?[AP]M$/, '')} to ${clock(p.end)}`,
  };
}
