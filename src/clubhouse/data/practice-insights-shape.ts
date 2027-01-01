import type { DrillRef, PlanArea, PlanBlock } from '@/lib/coachhelm/v3/practice-plan/model';
import { LIBRARY_DRILL_KINDS } from '@/lib/coachhelm/v3/practice-plan/library-kinds';
import { chCsvName, type ChCsvFile } from '../lib/csv';
import { formatWith, isoDay } from '../lib/dates';
import type { ChHoursSettings } from '../screens/calendar/hours/rules';

/**
 * Practice insights and planned hours (RULES.md section E, F1 and F2): the pure half. No React, no reads, so the loader, the
 * screen, the CSV key and the tests share one set of sums.
 *
 * What counts: a team's published practices only, one live version per plan (`is_live`, `kind = 'event'`), on a practice that
 * was not cancelled. A draft on top of a live plan (R13) never counts. A practice's minutes are its blocks' (`len`), not its
 * event's end less its start, so a daylight-saving change or an event that ran past midnight cannot stretch or shrink them.
 *
 * Where a minute goes (the bucket):
 *  - a Team block: its drill's area, else an area written on the block, else Unassigned. Never guessed from a title.
 *  - a Stations block: its minutes split evenly across its stations (every group visits every station), each share to that
 *    station's drill's area, else the block's area, else Unassigned. The shares are whole minutes that add up to the block.
 *  - a Course block: its area if it states one, else Course (the block's own kind says it is on the course).
 *  - an Own work block: Own work, counted per player for each player in the plan. Its lines are each player's own words
 *    and carry no area, so none is read from them.
 *  - a Break: a break. In the session's minutes (Hours), never in the area mix.
 */

export const PLAN_AREAS: readonly PlanArea[] = ['putting', 'short_game', 'bunker', 'approach', 'tee', 'course', 'fitness', 'mental'];
export type InsightBucket = PlanArea | 'unassigned' | 'own' | 'break';
export type ChInsightWeeks = 2 | 4 | 6;
export const INSIGHT_WEEKS: readonly ChInsightWeeks[] = [2, 4, 6];

export const isPlanArea = (v: unknown): v is PlanArea => typeof v === 'string' && (PLAN_AREAS as readonly string[]).includes(v);

/** An area written on the block itself. The plan types don't declare one; a body may still carry it. */
export function statedArea(b: PlanBlock): PlanArea | null {
  const a = (b as { area?: unknown }).area;
  return isPlanArea(a) ? a : null;
}

/**
 * The areas frozen into a published body: migration 010600 keeps each drill as it was published (`drills`, by `team:<id>` or
 * `lib:<id>`), a team drill's `area` and a library drill's `category`. Undefined when the body doesn't carry that drill.
 */
export const libraryArea = (category: unknown): PlanArea | null => (typeof category === 'string' ? (LIBRARY_DRILL_KINDS[category]?.area ?? null) : null);
export function frozenAreas(body: unknown): (ref: DrillRef) => PlanArea | null | undefined {
  const d = (body as { drills?: unknown } | null)?.drills;
  const cards = d && typeof d === 'object' ? (d as Record<string, { area?: unknown; category?: unknown } | undefined>) : {};
  return (ref) => {
    const card = cards[`${ref.src}:${ref.id}`];
    if (!card) return undefined;
    return ref.src === 'team' ? (isPlanArea(card.area) ? card.area : null) : libraryArea(card.category);
  };
}

/** `total` minutes in `n` whole shares that add up to it: the remainder goes one minute each to the first shares. */
export function splitMinutes(total: number, n: number): number[] {
  if (n <= 0) return [];
  const whole = Math.max(0, Math.round(total));
  const base = Math.floor(whole / n);
  const rest = whole - base * n;
  return Array.from({ length: n }, (_, i) => base + (i < rest ? 1 : 0));
}

/** Each block's minutes by bucket. `areaOf` answers a drill's area, or null when the drill has none or is unknown. */
export function blockBuckets(b: PlanBlock, areaOf: (ref: DrillRef) => PlanArea | null): Array<[InsightBucket, number]> {
  const len = Math.max(0, Math.round(b.len));
  if (b.kind === 'break') return [['break', len]];
  if (b.kind === 'own') return [['own', len]];
  if (b.kind === 'course') return [[statedArea(b) ?? 'course', len]];
  if (b.kind === 'team') return [[(b.drill ? areaOf(b.drill) : null) ?? statedArea(b) ?? 'unassigned', len]];
  // Stations.
  const stations = b.stations ?? [];
  if (!stations.length) return [[statedArea(b) ?? 'unassigned', len]];
  const shares = splitMinutes(len, stations.length);
  return stations.map((s, i): [InsightBucket, number] => [(s.drill ? areaOf(s.drill) : null) ?? statedArea(b) ?? 'unassigned', shares[i] ?? 0]);
}

/** One published practice, as both tabs read it. Plain data: it crosses from the server to the screen. */
export interface ChInsightPractice {
  planId: string;
  title: string;
  /** The team-zone date it starts on (an all-day practice: the date it was written for). */
  day: string;
  allDay: boolean;
  /** The start as an instant (ms), for order; null for an all-day practice. */
  at: number | null;
  /** The start and end on the team's clock, "3:00 PM"; null for an all-day practice. */
  start: string | null;
  end: string | null;
  /** The plan runs past midnight: its end is on the next day. Its minutes all stay on the day it starts. */
  endsNextDay: boolean;
  /** The plan's minutes: every block, breaks included. */
  minutes: number;
  ownMinutes: number;
  breakMinutes: number;
  /** Minutes by bucket (own work and breaks included, so the buckets add up to `minutes`). */
  buckets: Partial<Record<InsightBucket, number>>;
  /** The players in the plan. */
  players: string[];
  /** Not started yet: drawn as planned on Hours, left out of Insights. */
  upcoming: boolean;
}

const clockWords = (ms: number, zone: string) => formatWith(new Date(ms), { hour: 'numeric', minute: '2-digit', timeZone: zone });

/**
 * A live version on its practice. `event.day` is given for an all-day practice (the loader reads it with the calendar's own
 * helper); a timed one is dated by its start in the team's zone.
 */
export function toInsightPractice(input: {
  planId: string;
  title: string;
  blocks: readonly PlanBlock[];
  players: readonly string[];
  event: { start: string; allDay: boolean; day?: string };
  zone: string;
  now: number;
  areaOf: (ref: DrillRef) => PlanArea | null;
}): ChInsightPractice {
  const buckets: Partial<Record<InsightBucket, number>> = {};
  for (const b of input.blocks) for (const [k, m] of blockBuckets(b, input.areaOf)) buckets[k] = (buckets[k] ?? 0) + m;
  const minutes = Object.values(buckets).reduce<number>((a, m) => a + (m ?? 0), 0);
  const startMs = Date.parse(input.event.start);
  const timed = !input.event.allDay && Number.isFinite(startMs);
  const day = !timed ? (input.event.day ?? input.event.start.slice(0, 10)) : isoDay(startMs, input.zone);
  const endMs = timed ? startMs + minutes * 60_000 : null;
  return {
    planId: input.planId,
    title: input.title,
    day,
    allDay: !timed,
    at: timed ? startMs : null,
    start: timed ? clockWords(startMs, input.zone) : null,
    end: endMs != null ? clockWords(endMs, input.zone) : null,
    endsNextDay: endMs != null && isoDay(endMs, input.zone) > day,
    minutes,
    ownMinutes: buckets.own ?? 0,
    breakMinutes: buckets.break ?? 0,
    buckets,
    players: [...input.players],
    // An all-day practice is over once its day is past on the team's calendar.
    upcoming: timed ? startMs > input.now : day > isoDay(input.now, input.zone),
  };
}

/* Dates as team-zone yyyy-mm-dd strings. Weeks are counted in days, never as 7 × 24 hours, so a daylight-saving week is a week. */
const parts = (day: string) => day.split('-').map(Number) as [number, number, number];
export function addDays(day: string, n: number): string {
  const [y, m, d] = parts(day);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
}
/** The Monday of the Monday-to-Sunday week a date is in. */
export function mondayOf(day: string): string {
  const [y, m, d] = parts(day);
  const dow = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  return addDays(day, -((dow + 6) % 7));
}

export interface ChInsightWindow {
  weeks: ChInsightWeeks;
  /** The first Monday and the last Sunday: the last `weeks` whole weeks, this one included. */
  from: string;
  to: string;
  /** The same number of weeks just before, which strokes gained is compared with. */
  priorFrom: string;
  priorTo: string;
}
export function insightWindow(today: string, weeks: ChInsightWeeks): ChInsightWindow {
  const monday = mondayOf(today);
  const from = addDays(monday, -7 * (weeks - 1));
  return { weeks, from, to: addDays(monday, 6), priorFrom: addDays(from, -7 * weeks), priorTo: addDays(from, -1) };
}

export const inDays = (p: Pick<ChInsightPractice, 'day'>, from: string, to: string): boolean => p.day >= from && p.day <= to;

export interface ChAreaRow {
  bucket: Exclude<InsightBucket, 'break'>;
  minutes: number;
  /** Whole percent of the window's practice minutes (breaks left out); the rows add up to 100. */
  pct: number;
}
export interface ChAreaMix {
  practices: number;
  /** Practice minutes, breaks left out: what the percentages are of. */
  total: number;
  breakMinutes: number;
  /** The areas by minutes, then Unassigned, then Own work. Areas with no minutes are left out. */
  rows: ChAreaRow[];
}

/** Whole percents of `values` that add up to 100 (largest remainder; a tie goes to the earlier value). */
export function wholePercents(values: readonly number[]): number[] {
  const total = values.reduce((a, v) => a + v, 0);
  if (total <= 0) return values.map(() => 0);
  const raw = values.map((v) => (v * 100) / total);
  const out = raw.map(Math.floor);
  let left = 100 - out.reduce((a, v) => a + v, 0);
  const order = raw.map((v, i) => [v - Math.floor(v), i] as const).sort((a, b) => b[0] - a[0] || a[1] - b[1]);
  for (const [, i] of order) {
    if (left <= 0) break;
    out[i]! += 1;
    left -= 1;
  }
  return out;
}

/** Where the window's minutes went: the practices that have started, in `from` to `to`. */
export function areaMix(practices: ReadonlyArray<Pick<ChInsightPractice, 'day' | 'upcoming' | 'buckets'>>, from: string, to: string): ChAreaMix {
  const these = practices.filter((p) => !p.upcoming && inDays(p, from, to));
  const sum = new Map<InsightBucket, number>();
  for (const p of these) for (const [k, m] of Object.entries(p.buckets) as Array<[InsightBucket, number]>) sum.set(k, (sum.get(k) ?? 0) + m);
  const areas = PLAN_AREAS.filter((a) => (sum.get(a) ?? 0) > 0).sort((a, b) => (sum.get(b) ?? 0) - (sum.get(a) ?? 0) || PLAN_AREAS.indexOf(a) - PLAN_AREAS.indexOf(b));
  const order: Array<ChAreaRow['bucket']> = [...areas, ...(['unassigned', 'own'] as const).filter((k) => (sum.get(k) ?? 0) > 0)];
  const minutes = order.map((k) => sum.get(k) ?? 0);
  const pcts = wholePercents(minutes);
  return {
    practices: these.length,
    total: minutes.reduce((a, m) => a + m, 0),
    breakMinutes: sum.get('break') ?? 0,
    rows: order.map((bucket, i) => ({ bucket, minutes: minutes[i]!, pct: pcts[i]! })),
  };
}

export interface ChHoursWeek {
  monday: string;
  sunday: string;
  /** The week's practices, in order. Planned ones (not started) are in, and say so. */
  rows: ChInsightPractice[];
  minutes: number;
  ownMinutes: number;
  /** Of `minutes`, the planned ones. */
  plannedMinutes: number;
}

/** Every Monday-to-Sunday week from `from` to `to`, newest first, with its practices; a week with none is still a week. */
export function hoursWeeks(practices: readonly ChInsightPractice[], from: string, to: string): ChHoursWeek[] {
  const weeks: ChHoursWeek[] = [];
  for (let monday = mondayOf(to); monday >= mondayOf(from); monday = addDays(monday, -7)) {
    const sunday = addDays(monday, 6);
    const rows = practices.filter((p) => inDays(p, monday, sunday)).sort((a, b) => a.day.localeCompare(b.day) || (a.at ?? 0) - (b.at ?? 0));
    weeks.push({
      monday,
      sunday,
      rows,
      minutes: rows.reduce((a, p) => a + p.minutes, 0),
      ownMinutes: rows.reduce((a, p) => a + p.ownMinutes, 0),
      plannedMinutes: rows.filter((p) => p.upcoming).reduce((a, p) => a + p.minutes, 0),
    });
  }
  return weeks;
}

/** A date in words without a zone shift: "Mon, Nov 3". */
export const dayWords = (day: string, opts: Intl.DateTimeFormatOptions = { weekday: 'short', month: 'short', day: 'numeric' }): string => formatWith(new Date(`${day}T12:00:00Z`), { ...opts, timeZone: 'UTC' });

/** "7 h 30", "2 h 05", "45 min", "0 min". */
export function hoursWords(min: number): string {
  const m = Math.max(0, Math.round(min));
  const h = Math.floor(m / 60);
  const r = m % 60;
  return h ? (r ? `${h} h ${String(r).padStart(2, '0')}` : `${h} h`) : `${r} min`;
}

/** Hours as a spreadsheet sums them: 7.5. */
const asHours = (min: number) => Math.round((min / 60) * 100) / 100;

/** The Hours sheet as a CSV: one row a practice, oldest first, with each week's total in its own column on every row. */
export function hoursCsv(weeks: readonly ChHoursWeek[], teamName: string | null, range: { from: string; to: string }): ChCsvFile {
  const rows = [...weeks].reverse().flatMap((w) =>
    w.rows.map((p) => [w.monday, dayWords(p.day, { weekday: 'short' }), p.day, p.allDay ? 'All day' : p.start, p.allDay ? 'All day' : p.endsNextDay ? `${p.end} (next day)` : p.end, p.minutes, p.ownMinutes, asHours(p.minutes), p.upcoming ? 'Planned' : 'Done', p.title, asHours(w.minutes)]),
  );
  return {
    name: chCsvName(teamName, 'planned-practice-hours', range.from, range.to),
    head: ['Week of', 'Day', 'Date', 'Start', 'End', 'Minutes', 'Own work minutes', 'Hours', 'Status', 'Plan', 'Week total hours'],
    rows,
  };
}

/* Strokes gained beside the minutes. The figure is Team stats' own (`team-sg.ts`), read for the window and the weeks before it. */
export type ChSgLeg = 'total' | 'tee' | 'approach' | 'around' | 'putting';
/** The strokes-gained part each area is practice for. Course, fitness and mental have none, so no strokes-gained line is drawn for them. */
export const LEG_OF_AREA: Partial<Record<PlanArea, Exclude<ChSgLeg, 'total'>>> = { putting: 'putting', short_game: 'around', bunker: 'around', approach: 'approach', tee: 'tee' };
export const LEG_WORDS: Record<ChSgLeg, string> = { total: 'Strokes gained', tee: 'SG off the tee', approach: 'SG approach', around: 'SG around the green', putting: 'SG putting' };

export type ChSgRead =
  /** The rounds didn't load: said, never drawn as zero. */
  | { status: 'failed' }
  /** No round with strokes gained in the window. */
  | { status: 'none' }
  /** Rounds, but no player has the three that strokes gained needs (`MIN_SG_ROUNDS`). */
  | { status: 'thin'; rounds: number }
  | {
      status: 'ready';
      /** A round, in the window. */
      level: Record<ChSgLeg, number | null>;
      /** The window less the same number of weeks before it; null where the weeks before have no figure. */
      change: Record<ChSgLeg, number | null>;
      /** The change's standard error, so only a real change is painted (`DeltaChip`). */
      se: Record<ChSgLeg, number | null>;
      rounds: number;
      players: number;
    };

export interface ChInsightsSg {
  /** The team's, over the active roster. */
  team: ChSgRead;
}

export interface ChInsightsData {
  teamName: string | null;
  zone: string;
  /** Today on the team's clock. */
  today: string;
  practices: ChInsightPractice[];
  sg: Record<ChInsightWeeks, ChInsightsSg>;
  /** Strokes gained a round over the last twelve weeks, whichever window is open: where the team stands now. */
  recent?: ChInsightsSg;
  /**
   * PRAC-3 (owner, 3 Dec 2026): the team's hour limits, the ones Calendar's Practice hours reads (`loadHoursSettings`), so each
   * week is read against the limit that applies to it (`limitsFor`), never a flat 20 hours. `from` says where they came from;
   * `failed`, that the saved limits didn't load and the defaults stand in.
   */
  limits: ChInsightsLimits;
}

export interface ChInsightsLimits {
  settings: ChHoursSettings;
  from: 'saved' | 'division' | 'default';
  failed: boolean;
}

export type ChInsightsLoad = { status: 'ready'; data: ChInsightsData } | { status: 'failed' } | { status: 'unavailable' };
