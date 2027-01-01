import type { ChCalType } from '../model';
import { addDays } from '../model';
import { draftHours, type ChHoursRow, type ChHoursWeek } from './model';
import { limitsFor, type ChHoursSettings } from './rules';

/**
 * What the drafted week says at a glance (More detail, 1 Jan 2027): who is closest to the limit, the days as bars, who has
 * their day off, what the hours are made of, and the weeks either side. Every figure is added up from the same draft the
 * table shows (`draftHours`), so a widget and the table can never disagree. Pure: no React, no reads.
 */

const EPS = 1e-6;
const near = (a: number, b: number) => Math.abs(a - b) < EPS;

/** Warnings that belong to one day. */
const DAY_KINDS = new Set(['day', 'roundDay', 'civic', 'afterCompetition']);

export interface ChHoursLead {
  row: ChHoursRow;
  /** Others with exactly the same hours, in roster order. */
  same: number;
  /** Hours left under the week's limit; negative once over; null with no limit. */
  left: number | null;
  /** Something of theirs has no times, so the figure may be short and the hours left are at most this. */
  unknown: boolean;
}

/** The player with the most hours, which is the one closest to the week's limit. Null when nobody has any. */
export function leadOf(week: ChHoursWeek): ChHoursLead | null {
  let row: ChHoursRow | null = null;
  const gap = (r: ChHoursRow) => r.days.some((d) => d.unknown);
  // At the same hours, the one with an event that has no times may have more: they lead.
  for (const r of week.rows) if (!row || r.total > row.total + EPS || (near(r.total, row.total) && gap(r) && !gap(row))) row = r;
  if (!row) return null;
  const unknown = gap(row);
  if (row.total < EPS && !unknown) return null;
  const top = row;
  return {
    row: top,
    same: week.rows.filter((r) => r !== top && near(r.total, top.total)).length,
    left: week.limits.week == null ? null : week.limits.week - top.total,
    unknown,
  };
}

export interface ChHoursDayBar {
  date: string;
  /** The most any one player has that day, which is what the day's limit is read against. */
  hours: number;
  /** The part of it from events that have ended. */
  done: number;
  unknown: boolean;
  competition: boolean;
  /** A warning falls on this day for someone. */
  warn: boolean;
  /** Players with nothing countable that day. */
  off: number;
  /** Nobody has anything countable. */
  allOff: boolean;
}

export function dayBars(week: ChHoursWeek): ChHoursDayBar[] {
  return week.days.map((date, i) => {
    const cells = week.rows.map((r) => r.days[i]!);
    const top = cells.reduce<(typeof cells)[number] | null>((m, c) => (!m || c.hours > m.hours + EPS ? c : m), null);
    const off = cells.filter((c) => c.off).length;
    return {
      date,
      hours: top?.hours ?? 0,
      done: top ? top.items.reduce((n, it) => n + (it.done ? (it.hours ?? 0) : 0), 0) : 0,
      unknown: cells.some((c) => c.unknown),
      competition: cells.some((c) => c.competition),
      warn: week.rows.some((r) => r.flags.some((f) => f.date === date && !f.check && DAY_KINDS.has(f.kind))),
      off,
      allOff: cells.length > 0 && off === cells.length,
    };
  });
}

export interface ChHoursDaysOff {
  /** Days off each player needs this week; 0 when the rules ask for none. */
  needed: number;
  /** The rule is a day off for the whole team at once (Division III): the players' own days don't meet it. */
  team: boolean;
  /** Players who have that many. */
  have: number;
  short: ChHoursRow[];
  /** Days nobody has anything countable. */
  teamDays: string[];
}

export function daysOffOf(week: ChHoursWeek): ChHoursDaysOff {
  const needed = week.limits.daysOff;
  const short = week.rows.filter((r) => r.off < needed);
  return {
    needed,
    team: !!week.limits.teamDayOff,
    have: week.rows.length - short.length,
    short,
    teamDays: week.rows.length ? week.days.filter((_, i) => week.rows.every((r) => r.days[i]!.off)) : [],
  };
}

export interface ChHoursPart {
  type: ChCalType;
  /** Hours a player, on average over everyone on the page. */
  hours: number;
}

const PART_ORDER: ChCalType[] = ['practice', 'qualifier', 'tournament', 'meeting', 'travel', 'other'];

/** What the week's hours are made of, by kind of event, as an average player's week (a player's page holds only their own). */
export function madeOf(week: ChHoursWeek): { total: number; parts: ChHoursPart[] } {
  const sum = new Map<ChCalType, number>();
  for (const r of week.rows) for (const d of r.days) for (const it of d.items) sum.set(it.type, (sum.get(it.type) ?? 0) + (it.hours ?? 0));
  const n = week.rows.length || 1;
  const parts = PART_ORDER.flatMap((type) => {
    const hours = (sum.get(type) ?? 0) / n;
    return hours > EPS ? [{ type, hours }] : [];
  });
  return { total: parts.reduce((t, p) => t + p.hours, 0), parts };
}

/** One week beside the one on the page: the most any one player has in it, against its own limit. */
export interface ChHoursWeekSum {
  /** The week's first day. */
  from: string;
  to: string;
  hours: number;
  done: number;
  unknown: boolean;
  /** Countable events in it; none is a week off, not a gap in the data. */
  events: number;
  /** Warnings that week: players with one, and the team's own. */
  flagged: number;
  limit: number | null;
}

/** Four weeks back and two ahead: far enough to see a build-up, near enough that the plan can still change. */
export const WEEKS_BACK = 4;
export const WEEKS_AHEAD = 2;

/**
 * The weeks to draw for the one on the page. They stay put around the week today is in (`current`) while the page is near
 * it, so a picked column doesn't move from under the finger; further off they go around the page's own week. Near is what
 * the calendar's loaded window (data/calendar.ts windowFor, 42 days either side) is sure to hold.
 */
export function weekStarts(first: string, current: string = first): string[] {
  const off = Math.round((Date.parse(`${first}T12:00:00Z`) - Date.parse(`${current}T12:00:00Z`)) / 604800000);
  const at = off >= -3 && off <= 1 ? current : first;
  return Array.from({ length: WEEKS_BACK + 1 + WEEKS_AHEAD }, (_, i) => addDays(at, (i - WEEKS_BACK) * 7));
}

export function sumWeek(from: string, input: Omit<Parameters<typeof draftHours>[0], 'days' | 'limits'> & { settings: ChHoursSettings }): ChHoursWeekSum {
  const { settings, ...rest } = input;
  const days = Array.from({ length: 7 }, (_, i) => addDays(from, i));
  const limits = limitsFor(settings, from);
  const week = draftHours({ ...rest, days, limits });
  const top = leadOf(week);
  return {
    from,
    to: days[6]!,
    hours: top?.row.total ?? 0,
    done: top?.row.done ?? 0,
    unknown: week.rows.some((r) => r.days.some((d) => d.unknown)),
    events: week.lines.filter((l) => l.counted).length,
    flagged: week.flagged + week.teamFlags.length,
    limit: limits.week,
  };
}

/** The season a week sits in, 1 August to 31 July, as shares of its length for the season line. */
export function seasonLine(settings: Pick<ChHoursSettings, 'fall' | 'spring'>, weekFirst: string): { from: string; spans: { name: 'Fall' | 'Spring'; from: string; to: string; x: number; w: number }[]; at: number } | null {
  if (!settings.fall && !settings.spring) return null;
  const year = Number(weekFirst.slice(0, 4)) - (Number(weekFirst.slice(5, 7)) >= 8 ? 0 : 1);
  const from = `${year}-08-01`;
  const ms = (d: string) => Date.parse(`${d}T12:00:00Z`);
  const start = ms(from);
  const length = ms(`${year + 1}-08-01`) - start;
  const at = (d: string) => Math.max(0, Math.min(1, (ms(d) - start) / length));
  const spans = ([['Fall', settings.fall], ['Spring', settings.spring]] as const).flatMap(([name, r]) => {
    if (!r) return [];
    const x = at(r.from);
    const w = at(addDays(r.to, 1)) - x;
    // Dates saved for another season fall outside this one: nothing to draw.
    return w > 0 ? [{ name, from: r.from, to: r.to, x, w }] : [];
  });
  return spans.length ? { from, spans, at: at(addDays(weekFirst, 3)) } : null;
}
