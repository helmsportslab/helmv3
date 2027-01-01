import { courseHref, courseKeyString, groupCourseRounds } from './course-key';
import { addDays, mondayOf } from './practice-insights-shape';
import { isCountedRound, playerForm, TREND_MIN_ROUNDS, type ChPlayerTrend } from './team-events';
import type { ChTeamEvent, ChTeamRound } from './team-rounds-shape';
import { mean } from '../lib/stats-signal';

/**
 * What the coach's Rounds draws from the rounds it has already loaded (1 Jan 2027, "more detail and intentionality"): the season
 * event by event, who is moving, what is behind the score, the courses, who has been out, and the lowest rounds. Pure: no React, no
 * reads. Every average here follows the masthead's rule (`teamSeasonFrom`): complete 18-hole counted rounds of the current roster.
 */

type WithPar = ChTeamRound & { toPar: number };
const hasPar = (r: ChTeamRound): r is WithPar => r.toPar != null;

/** The rounds the masthead's average reads, newest first as they came. */
export const scoringRounds = (rounds: readonly ChTeamRound[], since: string): ChTeamRound[] => rounds.filter((r) => !r.former && r.date >= since && isCountedRound(r));

/* ---------- The season, event by event ---------- */

/** One round is a player's score, not the team's. */
const EVENT_MIN_ROUNDS = 2;

export interface ChSeasonPoint {
  key: string;
  name: string;
  href: string | null;
  start: string;
  end: string;
  /** Mean to par over the event's counted rounds. */
  avg: number;
  rounds: number;
}

/** Each event's team average to par, the one that ended last at the end, as the page orders its boards, and the season's own over every counted round. */
export function seasonLine(rounds: readonly ChTeamRound[], events: readonly ChTeamEvent[], since: string): { points: ChSeasonPoint[]; avg: number | null } {
  const counted = scoringRounds(rounds, since).filter(hasPar);
  const points = events.flatMap((e) => {
    const own = counted.filter((r) => r.event?.id === e.id && r.event.kind === e.kind);
    return own.length < EVENT_MIN_ROUNDS ? [] : [{ key: e.key, name: e.name, href: e.href, start: e.start, end: e.end, avg: mean(own.map((r) => r.toPar))!, rounds: own.length }];
  });
  return { points: points.reverse().sort((a, b) => a.end.localeCompare(b.end) || a.start.localeCompare(b.start)), avg: mean(counted.map((r) => r.toPar)) };
}

/* ---------- Who's moving ---------- */

export interface ChMover {
  id: string;
  name: string;
  /** Counted rounds since August 1. */
  counted: number;
  /** Mean to par of the newest five; of every round when there are fewer than six; null with none. */
  now: number | null;
  /** Mean to par of the up to five before them; null with fewer than three of those. */
  before: number | null;
  trend: ChPlayerTrend | null;
}

const WINDOW = TREND_MIN_ROUNDS - 1;
/** One or two rounds before the last five are no form to have moved from. */
const MOVER_MIN_EARLIER = 3;

/** Every current player by how far their scoring has moved, either way, then the players with too few rounds to say. */
export function movers(rounds: readonly ChTeamRound[], players: readonly { id: string; name: string }[], since: string): ChMover[] {
  return players
    .map((p): ChMover => {
      const form = playerForm(rounds, p.id, Number.MAX_SAFE_INTEGER, since);
      const pars = form.plates.filter(hasPar).map((r) => r.toPar);
      const now = mean(pars.slice(0, WINDOW));
      const trend = form.trend && form.trend.earlier >= MOVER_MIN_EARLIER ? form.trend : null;
      return { id: p.id, name: p.name, counted: form.counted, now, before: trend && now != null ? now + trend.change : null, trend };
    })
    .sort((a, b) => moved(b) - moved(a) || (a.trend ? 0 : b.counted - a.counted) || a.name.localeCompare(b.name));
}

const moved = (m: ChMover) => (m.trend ? Math.abs(m.trend.change) : -1);

/* ---------- Behind the score ---------- */

export type ChPartKey = 'score' | 'greens' | 'fairways' | 'putts' | 'under';
export interface ChPart {
  key: ChPartKey;
  /** Percent for greens, fairways and rounds under par; a mean a round for the score to par and putts. */
  value: number;
  /** The same figure over the rounds it is compared with. */
  against: number;
  /** Positive when `value` is the better golf, in the figure's own unit. */
  better: number;
  /** How many of the rounds recorded it. */
  rounds: number;
}

const share = (of: readonly ({ hit: number; of: number } | null)[]): number | null => {
  const has = of.filter((x): x is { hit: number; of: number } => x != null && x.of > 0);
  const all = has.reduce((n, x) => n + x.of, 0);
  return all ? (100 * has.reduce((n, x) => n + x.hit, 0)) / all : null;
};

interface Part {
  key: ChPartKey;
  has: (r: ChTeamRound) => boolean;
  read: (r: readonly ChTeamRound[]) => number | null;
  lower: boolean;
}
// No nines: their pars differ from course to course and the list doesn't carry them, so strokes alone could call a harder nine worse golf.
const PARTS: readonly Part[] = [
  { key: 'score', has: hasPar, read: (r) => mean(r.filter(hasPar).map((x) => x.toPar)), lower: true },
  { key: 'greens', has: (r) => !!r.greens?.of, read: (r) => share(r.map((x) => x.greens)), lower: false },
  { key: 'fairways', has: (r) => !!r.fairways?.of, read: (r) => share(r.map((x) => x.fairways)), lower: false },
  { key: 'putts', has: (r) => !r.totalOnly && r.putts != null, read: (r) => mean(r.map((x) => x.putts!)), lower: true },
  { key: 'under', has: hasPar, read: (r) => share(r.filter(hasPar).map((x) => ({ hit: x.toPar < 0 ? 1 : 0, of: 1 }))), lower: false },
];

/** The parts both sets of rounds recorded, one set against the other. Nothing when the score would stand there alone, or against itself. */
export function behindTheScore(own: readonly ChTeamRound[], against: readonly ChTeamRound[]): ChPart[] {
  const mine = new Set(own.map((r) => r.id));
  if (against.every((r) => mine.has(r.id))) return [];
  const parts = PARTS.flatMap(({ key, has, read, lower }) => {
    const with_ = own.filter(has);
    const value = read(with_);
    const other = read(against.filter(has));
    return value == null || other == null ? [] : [{ key, value, against: other, better: lower ? other - value : value - other, rounds: with_.length }];
  });
  return parts.some((p) => p.key !== 'score' && p.key !== 'under') ? parts : [];
}

/* ---------- Courses ---------- */

export interface ChCourseScoring {
  key: string;
  name: string;
  rounds: number;
  avg: number;
  low: number;
  high: number;
  /** One player's course history; null for the whole team. */
  href: string | null;
}

/** Every round by course, grouped as the course page groups them, so a typed name lands on the same course in both places. */
const byCourse = (rounds: readonly ChTeamRound[]) => groupCourseRounds(rounds.map((r) => ({ id: r.id, course_id: r.courseId ?? null, course_name: r.courseRaw ?? r.course, course_library_name: r.courseLibrary ?? null, round: r })));

/** One course by its key: the name its newest round goes by, and its rounds. Null when no round was played there. */
export function courseNamed(rounds: readonly ChTeamRound[], key: string): { name: string; ids: ReadonlySet<string> } | null {
  const g = byCourse(rounds).get(key);
  return g ? { name: g.rounds[0]!.round.course, ids: new Set(g.rounds.map((x) => x.id)) } : null;
}

/** Scoring by course, hardest first. With `player`, each course opens that player's history there. */
export function courseScoring(rounds: readonly ChTeamRound[], since: string, player: string | null): ChCourseScoring[] {
  const own = player ? rounds.filter((r) => r.playerId === player) : rounds;
  const counted = new Set(scoringRounds(own, since).filter(hasPar).map((r) => r.id));
  return [...byCourse(own).values()]
    .flatMap((g) => {
      const list = g.rounds.filter((x) => counted.has(x.id)).map((x) => x.round as WithPar);
      if (!list.length) return [];
      const pars = list.map((r) => r.toPar);
      return [{ key: courseKeyString(g.key), name: g.rounds[0]!.round.course, rounds: list.length, avg: mean(pars)!, low: Math.min(...pars), high: Math.max(...pars), href: player ? courseHref(g.key, { player }) : null }];
    })
    .sort((a, b) => b.avg - a.avg || a.name.localeCompare(b.name));
}

/* ---------- Who's been out ---------- */

export interface ChPlayerWeeks {
  id: string;
  name: string;
  /** Oldest first, one for each of `weeks`. */
  weeks: Array<{ counted: number; practice: number }>;
  /** The day of their newest round, this season or before; null with none. */
  last: string | null;
}

/** Rounds a week for each player over the `n` weeks ending with `today`'s, longest away first. */
export function weeksOut(rounds: readonly ChTeamRound[], players: readonly { id: string; name: string }[], today: string, n: number): { weeks: string[]; players: ChPlayerWeeks[] } {
  const now = mondayOf(today);
  const weeks = Array.from({ length: n }, (_, i) => addDays(now, -7 * (n - 1 - i)));
  const at = new Map(weeks.map((w, i) => [w, i]));
  const rows = new Map(players.map((p): [string, ChPlayerWeeks] => [p.id, { id: p.id, name: p.name, weeks: weeks.map(() => ({ counted: 0, practice: 0 })), last: null }]));
  for (const r of rounds) {
    const row = rows.get(r.playerId);
    if (!row) continue;
    if (row.last == null || r.date > row.last) row.last = r.date;
    const i = at.get(mondayOf(r.date));
    if (i != null) row.weeks[i]![r.averaged === false ? 'practice' : 'counted'] += 1;
  }
  return { weeks, players: [...rows.values()].sort((a, b) => (a.last ?? '').localeCompare(b.last ?? '') || a.name.localeCompare(b.name)) };
}

/* ---------- Lowest rounds ---------- */

/** The season's lowest counted rounds by score to par, then by score, then the newer. */
export const lowestRounds = (rounds: readonly ChTeamRound[], since: string, n: number): WithPar[] =>
  scoringRounds(rounds, since)
    .filter(hasPar)
    .sort((a, b) => a.toPar - b.toPar || a.score - b.score || b.date.localeCompare(a.date))
    .slice(0, n);
