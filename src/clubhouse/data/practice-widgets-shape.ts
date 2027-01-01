import type { DrillRef, PlanArea, PlanBlock } from '@/lib/coachhelm/v3/practice-plan/model';
import { playedAt, type DrillResult, type ScoreFormatType } from '@/lib/golf/practice-scores';
import { limitsFor } from '../screens/calendar/hours/rules';
import { areaMix, blockBuckets, hoursWeeks, insightWindow, mondayOf, PLAN_AREAS, wholePercents, type ChInsightPractice, type ChInsightsLimits, type ChSgRead } from './practice-insights-shape';

/**
 * The sums behind Practice's own widgets (1 Jan 2027, "more detail and intentionality on each screen"). Pure: no React, no reads. A
 * minute goes where `practice-insights-shape.ts` puts it, so a widget and the page it opens can never disagree.
 */

/* ── Where the time goes: practice minutes beside the team's strokes gained, by the part of the game strokes gained knows ───────── */

export type GamePart = 'tee' | 'approach' | 'around' | 'putting';
export const GAME_PARTS: readonly GamePart[] = ['tee', 'approach', 'around', 'putting'];
/** Short game and bunker are one part: strokes gained has one figure for both. */
const PART_AREAS: Record<GamePart, readonly PlanArea[]> = { tee: ['tee'], approach: ['approach'], around: ['short_game', 'bunker'], putting: ['putting'] };

export interface ChGameRow {
  part: GamePart;
  minutes: number;
  /** Whole percent of all practice minutes in the window, breaks left out. */
  pct: number;
  /** The team's strokes gained a round; null when there is no figure. */
  sg: number | null;
}
export interface ChGameMix {
  practices: number;
  total: number;
  /** The four parts, always all four: a part with no practice time is the news. */
  rows: ChGameRow[];
  /** What isn't one of the four: the course, fitness and mental work, own work, and blocks with no drill. Only those with minutes. */
  rest: Array<{ key: 'course' | 'body' | 'own' | 'unassigned'; minutes: number; pct: number }>;
  /** The part that loses the most strokes, when strokes gained has every part and one of them is below zero. */
  costly: ChGameRow | null;
}

export function gameMix(practices: ReadonlyArray<Pick<ChInsightPractice, 'day' | 'upcoming' | 'buckets'>>, from: string, to: string, sg: ChSgRead | undefined): ChGameMix {
  const mix = areaMix(practices, from, to);
  const min = new Map(mix.rows.map((r) => [r.bucket, r.minutes]));
  const sum = (areas: readonly PlanArea[]) => areas.reduce((n, a) => n + (min.get(a) ?? 0), 0);
  const parts = GAME_PARTS.map((part) => ({ part, minutes: sum(PART_AREAS[part]) }));
  const rest = (
    [
      ['course', sum(['course'])],
      ['body', sum(['fitness', 'mental'])],
      ['own', min.get('own') ?? 0],
      ['unassigned', min.get('unassigned') ?? 0],
    ] as const
  ).filter(([, m]) => m > 0);
  const pcts = wholePercents([...parts.map((p) => p.minutes), ...rest.map(([, m]) => m)]);
  const level = sg?.status === 'ready' ? sg.level : null;
  const rows = parts.map((p, i): ChGameRow => ({ ...p, pct: pcts[i]!, sg: level?.[p.part] ?? null }));
  const known = rows.filter((r): r is ChGameRow & { sg: number } => r.sg != null);
  const worst = known.length === GAME_PARTS.length ? known.reduce((a, b) => (b.sg < a.sg ? b : a)) : null;
  return {
    practices: mix.practices,
    total: mix.total,
    rows,
    rest: rest.map(([key, minutes], i) => ({ key, minutes, pct: pcts[parts.length + i]! })),
    // Said to one decimal, so a part that rounds to zero isn't "losing" anything.
    costly: worst && worst.sg <= -0.05 ? worst : null,
  };
}

/** One plan's minutes the same way, whether or not it has been run: what this practice trains. */
export const planMix = (buckets: ChInsightPractice['buckets'], sg?: ChSgRead): ChGameMix => gameMix([{ day: '2000-01-01', upcoming: false, buckets }], '2000-01-01', '2000-01-01', sg);

/** A plan's blocks as minutes by bucket, for a plan still being written. */
export function bucketsOf(blocks: readonly PlanBlock[], areaOf: (ref: DrillRef) => PlanArea | null): ChInsightPractice['buckets'] {
  const out: ChInsightPractice['buckets'] = {};
  for (const b of blocks) for (const [k, m] of blockBuckets(b, areaOf)) out[k] = (out[k] ?? 0) + m;
  return out;
}

/** One practice's minutes in each of the four parts, newest first: how the time moved from one practice to the next. */
export interface ChPracticeRow {
  planId: string;
  day: string;
  title: string;
  minutes: number;
  parts: Record<GamePart, number>;
  /** Some of its minutes name no part of the game, so a part with none may still have been worked on. */
  unset: boolean;
}
export function practiceRows(practices: readonly ChInsightPractice[], from: string, to: string): ChPracticeRow[] {
  return practices
    .filter((p) => !p.upcoming && p.day >= from && p.day <= to)
    .sort((a, b) => b.day.localeCompare(a.day) || (b.at ?? 0) - (a.at ?? 0))
    .map((p) => {
      const of = (part: GamePart) => PART_AREAS[part].reduce((n, a) => n + (p.buckets[a] ?? 0), 0);
      return { planId: p.planId, day: p.day, title: p.title, minutes: p.minutes, parts: { tee: of('tee'), approach: of('approach'), around: of('around'), putting: of('putting') }, unset: (p.buckets.unassigned ?? 0) > 0 };
    });
}

/* ── The drill bank: what it covers ──────────────────────────────────────────────────────────────────────────────────────────── */

/** The areas a golf team plans for; fitness and mental work show only once the bank has some. */
const CORE: readonly PlanArea[] = ['tee', 'approach', 'short_game', 'bunker', 'putting'];
export interface ChBankRow {
  area: PlanArea;
  drills: number;
  /** Times its drills have been in a practice that was played. Null when that didn't read for one of them. */
  used: number | null;
}
export function bankCover(drills: ReadonlyArray<{ area: PlanArea | null; usedIn: number | null }>): ChBankRow[] {
  const areas = [...CORE, ...PLAN_AREAS.filter((a) => !CORE.includes(a) && drills.some((d) => d.area === a))];
  return areas.map((area) => {
    const these = drills.filter((d) => d.area === area);
    return { area, drills: these.length, used: these.some((d) => d.usedIn == null) ? null : these.reduce((n, d) => n + (d.usedIn ?? 0), 0) };
  });
}

/* ── A drill's scores: the team's average each time, and who did what ───────────────────────────────────────────────────────── */

/** How many practices a drill's board goes back. */
export const BOARD_DAYS = 6;
export interface ChDrillBoard {
  format: ScoreFormatType;
  attempts: number | null;
  /** Oldest first. */
  days: Array<{ planId: string; at: string; average: number; players: number }>;
  /** One a player, the newest score first; `scores` lines up with `days`, null where they have none. */
  rows: Array<{ playerId: string; scores: Array<number | null>; best: number }>;
}
/** Only results scored the way the newest one is: two ways of scoring don't share a scale. Null when nothing is scored. */
export function drillBoard(results: readonly DrillResult[]): ChDrillBoard | null {
  const list = [...results].sort((a, b) => Date.parse(playedAt(a)) - Date.parse(playedAt(b)));
  const newest = list[list.length - 1];
  if (!newest) return null;
  const same = list.filter((r) => scoredAs(r) === scoredAs(newest));
  const plans = [...new Set(same.map((r) => r.planId))].slice(-BOARD_DAYS);
  const days = plans.map((planId) => {
    const these = same.filter((r) => r.planId === planId);
    return { planId, at: playedAt(these[0]!), average: mean(these), players: new Set(these.map((r) => r.playerId)).size };
  });
  const shown = same.filter((r) => plans.includes(r.planId));
  const rows = [...new Set(shown.map((r) => r.playerId))].map((playerId) => {
    const mine = shown.filter((r) => r.playerId === playerId);
    // Done twice in one practice: the later one is the score of the day.
    return { playerId, scores: plans.map((id) => mine.filter((r) => r.planId === id).at(-1)?.value ?? null), best: Math.max(...mine.map((r) => r.value)) };
  });
  const last = (r: { scores: Array<number | null> }) => r.scores[r.scores.length - 1] ?? -Infinity;
  return { format: newest.format, attempts: newest.attempts, days, rows: rows.sort((a, b) => (last(b) === last(a) ? b.best - a.best : last(b) > last(a) ? 1 : -1)) };
}

/* ── Planned hours: a bar a week ─────────────────────────────────────────────────────────────────────────────────────────────── */

export interface ChHoursBar {
  monday: string;
  sunday: string;
  /** Minutes of practices that have started, and of those still to come. */
  done: number;
  planned: number;
  /** The week's own limit in minutes; null when it has none. */
  cap: number | null;
  current: boolean;
}

/** The last `weeks` weeks, oldest first, this one last. */
export function hoursBars(practices: readonly ChInsightPractice[], limits: ChInsightsLimits, today: string, weeks: 2 | 4 | 6 = 6): ChHoursBar[] {
  const w = insightWindow(today, weeks);
  return hoursWeeks(practices, w.from, w.to)
    .map((k): ChHoursBar => {
      const cap = limitsFor(limits.settings, k.monday).week;
      return { monday: k.monday, sunday: k.sunday, done: k.minutes - k.plannedMinutes, planned: k.plannedMinutes, cap: cap != null ? Math.round(cap * 60) : null, current: today >= k.monday && today <= k.sunday };
    })
    .reverse();
}

/** A chart's top and its gridlines in minutes: whole hours, two to four lines, always from zero. */
export function hoursScale(bars: readonly ChHoursBar[]): { top: number; ticks: number[]; /** The one limit every week shares, when it is near enough to the bars to draw to scale. */ limit: number | null } {
  const most = Math.max(60, ...bars.map((b) => b.done + b.planned));
  const caps = new Set(bars.map((b) => b.cap));
  const cap = caps.size === 1 ? [...caps][0]! : null;
  const limit = cap != null && cap <= most * 2 ? cap : null;
  const high = Math.max(most, limit ?? 0);
  const step = [60, 120, 180, 240, 300, 600, 1200].find((s) => high / s <= 4) ?? 2400;
  const top = Math.ceil(high / step) * step;
  return { top, ticks: Array.from({ length: top / step + 1 }, (_, i) => i * step), limit };
}

/* ── The last practice: its scored drills, each beside the time before ───────────────────────────────────────────────────────── */

export interface ChDrillAverage {
  drillId: string;
  name: string;
  format: ScoreFormatType;
  /** Makes are out of this many. */
  attempts: number | null;
  average: number;
  players: number;
  /** The same drill, scored the same way, the last time the team did it. */
  before: { average: number; players: number; day: string } | null;
}

/** Scores entered in two ways can't be averaged or compared: a drill's results are kept apart by their format. */
const scoredAs = (r: Pick<DrillResult, 'format' | 'attempts'>) => `${r.format}:${r.format === 'makes' ? r.attempts : ''}`;
const mean = (list: readonly DrillResult[]) => list.reduce((n, r) => n + r.value, 0) / list.length;

export function drillAverages(results: readonly DrillResult[], planId: string, dayOf: ReadonlyMap<string, string>, nameOf: ReadonlyMap<string, string>): ChDrillAverage[] {
  const day = dayOf.get(planId);
  const here = new Map<string, DrillResult[]>();
  for (const r of results) if (r.planId === planId) here.set(`${r.drillId}|${scoredAs(r)}`, [...(here.get(`${r.drillId}|${scoredAs(r)}`) ?? []), r]);
  return [...here.values()]
    .map((list): ChDrillAverage => {
      const one = list[0]!;
      const earlier = results.filter((r) => r.drillId === one.drillId && scoredAs(r) === scoredAs(one) && r.planId !== planId && day && (dayOf.get(r.planId) ?? '9') < day);
      const last = earlier.reduce<string | null>((d, r) => (!d || dayOf.get(r.planId)! > d ? dayOf.get(r.planId)! : d), null);
      const then = earlier.filter((r) => dayOf.get(r.planId) === last);
      return {
        drillId: one.drillId,
        name: nameOf.get(one.drillId) ?? 'Drill',
        format: one.format,
        attempts: one.attempts,
        average: mean(list),
        players: new Set(list.map((r) => r.playerId)).size,
        before: last && then.length ? { average: mean(then), players: new Set(then.map((r) => r.playerId)).size, day: last } : null,
      };
    })
    .sort((a, b) => b.players - a.players || a.name.localeCompare(b.name));
}

export interface ChLastPractice {
  planId: string;
  title: string;
  day: string;
  minutes: number;
  players: number;
  /** Left out when nobody had any, or when it didn't read. */
  ownWork?: { done: number; of: number };
  /** 'failed': the scores didn't read, and the card says so. Empty: nothing was scored. */
  scores: ChDrillAverage[] | 'failed';
}

/* ── Saved groups: how each scored, the last time drills were ────────────────────────────────────────────────────────────────── */

export interface ChGroupScores {
  planId: string;
  /** When that practice was. */
  at: string;
  /** The groups with a score in it, in the page's order. */
  groups: Array<{ id: string; name: string }>;
  /** `averages` lines up with `groups`; null where none of them scored. `best`: the one group ahead, when there is one. */
  rows: Array<{ drillId: string; name: string; format: ScoreFormatType; attempts: number | null; averages: Array<number | null>; best: number | null }>;
}
/** Null: nobody in a saved group has scored a drill. Averages that print the same are level, so neither is ahead. */
export function groupScores(results: readonly DrillResult[], groups: ReadonlyArray<{ id: string; name: string; playerIds: readonly string[] }>, nameOf: ReadonlyMap<string, string>): ChGroupScores | null {
  const inOne = new Set(groups.flatMap((g) => g.playerIds));
  const mine = results.filter((r) => inOne.has(r.playerId));
  const newest = mine.reduce<DrillResult | null>((a, r) => (!a || Date.parse(playedAt(r)) > Date.parse(playedAt(a)) ? r : a), null);
  if (!newest) return null;
  const here = mine.filter((r) => r.planId === newest.planId);
  const scored = groups.filter((g) => here.some((r) => g.playerIds.includes(r.playerId)));
  const rows = [...new Set(here.map((r) => `${r.drillId}|${scoredAs(r)}`))].map((key) => {
    const list = here.filter((r) => `${r.drillId}|${scoredAs(r)}` === key);
    const one = list[0]!;
    const averages = scored.map((g) => {
      const theirs = list.filter((r) => g.playerIds.includes(r.playerId));
      return theirs.length ? Math.round(mean(theirs) * 10) / 10 : null;
    });
    const top = Math.max(...averages.map((a) => a ?? -Infinity));
    const ahead = averages.filter((a) => a === top).length === 1 && averages.filter((a) => a != null).length > 1;
    return { drillId: one.drillId, name: nameOf.get(one.drillId) ?? 'Drill', format: one.format, attempts: one.attempts, averages, best: ahead ? averages.indexOf(top) : null };
  });
  return { planId: newest.planId, at: playedAt(newest), groups: scored.map(({ id, name }) => ({ id, name })), rows: rows.sort((a, b) => a.name.localeCompare(b.name)) };
}

/* ── A player's own: their time and their scores ─────────────────────────────────────────────────────────────────────────────── */

export interface ChPlayerTime {
  /** Six weeks, oldest first: minutes of the plans they were in. */
  weeks: Array<{ monday: string; done: number; planned: number; current: boolean }>;
  practices: number;
  /** Every minute of the practices already run, breaks in it: what the weeks' bars add up to, and what `parts` adds up to. */
  total: number;
  /** By part of the game over the same weeks, the most first; then own work, blocks with no drill, and breaks. */
  parts: Array<{ bucket: PlanArea | 'own' | 'unassigned' | 'break'; minutes: number }>;
}

export function playerTime(practices: readonly ChInsightPractice[], today: string): ChPlayerTime {
  const w = insightWindow(today, 6);
  const mix = areaMix(practices, w.from, w.to);
  return {
    weeks: hoursWeeks(practices, w.from, w.to)
      .map((k) => ({ monday: k.monday, done: k.minutes - k.plannedMinutes, planned: k.plannedMinutes, current: k.monday === mondayOf(today) }))
      .reverse(),
    practices: mix.practices,
    total: mix.total + mix.breakMinutes,
    parts: [...mix.rows.map(({ bucket, minutes }) => ({ bucket, minutes })), ...(mix.breakMinutes > 0 ? [{ bucket: 'break' as const, minutes: mix.breakMinutes }] : [])],
  };
}

export interface ChMyDrill {
  drillId: string;
  name: string;
  format: ScoreFormatType;
  attempts: number | null;
  /** Oldest first, the last few: what the line draws. */
  points: Array<{ planId: string; value: number; at: string }>;
  best: number;
  /** How many times in all it has been scored this way. */
  times: number;
}

/** A drill on the player's page: `href` opens the plan its newest score was taken in, when they can still open it. */
export type ChMyDrillCard = ChMyDrill & { href: string | null };

/** How many of a drill's scores its line draws. */
export const MY_POINTS = 8;

/**
 * A player's drills with their own scores over time, the one played last first. A drill whose scoring changed is read as it is
 * scored now (its newest score's way); the older way is left out rather than drawn on the same scale.
 */
export function myDrills(results: readonly DrillResult[], nameOf: ReadonlyMap<string, string>): ChMyDrill[] {
  const byDrill = new Map<string, DrillResult[]>();
  for (const r of [...results].sort((a, b) => Date.parse(playedAt(a)) - Date.parse(playedAt(b)))) byDrill.set(r.drillId, [...(byDrill.get(r.drillId) ?? []), r]);
  return [...byDrill.values()]
    .map((all) => {
      const newest = all[all.length - 1]!;
      const same = all.filter((r) => scoredAs(r) === scoredAs(newest));
      return {
        at: Date.parse(playedAt(newest)),
        drill: {
          drillId: newest.drillId,
          name: nameOf.get(newest.drillId) ?? 'Drill',
          format: newest.format,
          attempts: newest.attempts,
          points: same.slice(-MY_POINTS).map((r) => ({ planId: r.planId, value: r.value, at: playedAt(r) })),
          best: Math.max(...same.map((r) => r.value)),
          times: same.length,
        } satisfies ChMyDrill,
      };
    })
    .sort((a, b) => b.at - a.at || a.drill.name.localeCompare(b.drill.name))
    .map((d) => d.drill);
}
