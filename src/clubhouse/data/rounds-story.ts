import { changeSe, mean } from '../lib/stats-signal';
import { countsTowardAverage, type ChLibraryRound, type ChRoundsSeason, type ChRoundType } from './rounds-shape';

/**
 * What the player's Rounds list says above and beside the rounds (1 Jan 2027, "more detail and intentionality"): the last
 * rounds against the ones before, the season's low, a usual eighteen, and how the scores split by event and by course.
 * Pure, so the page, its preview and the tests read the same steps. Nothing here is a claim the data can't carry: a change is
 * only called one past `SIGNAL_Z` standard errors (lib/stats-signal.ts), and a figure no round recorded is null, never 0.
 */

/** A round's holes by result, from its stored counts (golf_round_stats_cache). `birdies` holds eagles too, `doubles` anything worse. */
export interface ChRoundHoles {
  birdies: number;
  pars: number;
  bogeys: number;
  doubles: number;
}

/** The event a round was played in: a tournament or a qualifier, and which of its rounds. */
export interface ChRoundEvent {
  name: string;
  round: number | null;
}

/** What the page reads beside the list. `holes` and `events` are by round id; null when that read failed, never "none". */
export interface ChRoundsExtras {
  holes: Record<string, ChRoundHoles> | null;
  events: Record<string, ChRoundEvent> | null;
}

/** A finished 18-hole round's stored counts, or null when they don't add up to eighteen scored holes (a total posted without its holes). */
export function roundHoles(row: { eagles?: number | null; birdies?: number | null; pars?: number | null; bogeys?: number | null; double_bogeys?: number | null; triple_plus?: number | null }): ChRoundHoles | null {
  const all = [row.eagles, row.birdies, row.pars, row.bogeys, row.double_bogeys, row.triple_plus];
  if (!all.every((v): v is number => typeof v === 'number')) return null;
  const [eagles, birdies, pars, bogeys, doubles, worse] = all as [number, number, number, number, number, number];
  if (eagles + birdies + pars + bogeys + doubles + worse !== 18) return null;
  return { birdies: eagles + birdies, pars, bogeys, doubles: doubles + worse };
}

/** The season's rounds, newest first, that every season figure reads: 18 holes, countable, not practice. */
export function countedRounds(list: readonly ChLibraryRound[], season: Pick<ChRoundsSeason, 'listed' | 'rounds'>): ChLibraryRound[] {
  return list.slice(0, season.listed ?? season.rounds).filter((r) => r.countable && r.holes === 18 && countsTowardAverage(r));
}

/** How many rounds "the last rounds" are, and how many must stand before them for a comparison. */
export const RECENT = 5;
export const BEFORE_MIN = 3;

export type ChMoveKey = 'fairways' | 'greens' | 'putts' | 'birdies' | 'doubles';
export interface ChMove {
  key: ChMoveKey;
  now: number;
  before: number | null;
  /** Now minus before, and how sure that difference is; null with nothing to compare. */
  delta: number | null;
  se: number | null;
  better: 'lower' | 'higher';
}
export interface ChRecent {
  /** Newest first, at most `RECENT`. */
  rounds: ChLibraryRound[];
  avg: number;
  /** The season's counted rounds before them; `avg` null until there are `BEFORE_MIN`. */
  before: { rounds: number; avg: number | null; delta: number | null; se: number | null };
  /**
   * What each part of the game did. Compared with the rounds before once there are enough of them; until then, the season's
   * best round (`now`) beside the other counted ones (`before`), which is a fact about them and never a change (`delta` null).
   */
  moves: ChMove[];
  against: 'before' | 'others';
}

const values = (rounds: readonly ChLibraryRound[], pick: (r: ChLibraryRound) => number | null | undefined) => rounds.map(pick).filter((v): v is number => v != null);

/** The last counted rounds against the season's before them, and what each part of the game did meanwhile. Null under two counted rounds: one round has nothing beside it. */
export function recentForm(counted: readonly ChLibraryRound[], holes: ChRoundsExtras['holes'] | undefined): ChRecent | null {
  if (counted.length < 2) return null;
  const last = counted.slice(0, RECENT);
  const before = counted.slice(RECENT);
  const compare = before.length >= BEFORE_MIN;
  const diff = (a: number[], b: number[], kind: 'score' | null) => {
    const [x, y] = [mean(a), mean(b)];
    return x == null || y == null ? { before: null, delta: null, se: null } : { before: y, delta: x - y, se: changeSe(a, b, kind) };
  };
  const scores = last.map((r) => r.score);
  const was = compare ? diff(scores, before.map((r) => r.score), 'score') : { before: null, delta: null, se: null };
  const PARTS: ReadonlyArray<[ChMoveKey, 'lower' | 'higher', (r: ChLibraryRound) => number | null | undefined]> = [
    ['fairways', 'higher', (r) => (r.fairways && r.fairways.of > 0 ? (r.fairways.hit / r.fairways.of) * 100 : null)],
    ['greens', 'higher', (r) => (r.greens && r.greens.of > 0 ? (r.greens.hit / r.greens.of) * 100 : null)],
    ['putts', 'lower', (r) => (r.totalOnly ? null : r.putts)],
    ['birdies', 'higher', (r) => holes?.[r.id]?.birdies],
    ['doubles', 'lower', (r) => holes?.[r.id]?.doubles],
  ];
  // A part is said once most of the rounds recorded it: a mean of one round out of five is not "the last five".
  const need = (n: number) => Math.floor(n / 2) + 1;
  // Nothing to compare yet: the season's best beside every other counted round, so this card and the plaque speak of one round.
  const low = seasonLow(counted, holes)!.round;
  const others = counted.filter((r) => r.id !== low.id);
  const moves = PARTS.flatMap(([key, better, pick]): ChMove[] => {
    if (!compare) {
      const [now, rest] = [pick(low), values(others, pick)];
      return now == null || rest.length < need(others.length) ? [] : [{ key, better, now, before: mean(rest), delta: null, se: null }];
    }
    const now = values(last, pick);
    if (now.length < need(last.length)) return [];
    const old = values(before, pick);
    const d = old.length >= Math.max(BEFORE_MIN, need(before.length)) ? diff(now, old, null) : { before: null, delta: null, se: null };
    return [{ key, better, now: mean(now)!, ...d }];
  });
  return { rounds: last, avg: mean(scores)!, before: { rounds: before.length, avg: was.before, delta: was.delta, se: was.se }, moves, against: compare ? 'before' : 'others' };
}

export interface ChSeasonLow {
  round: ChLibraryRound;
  /** Strokes to par (or strokes, with no par) ahead of the next best counted round; null when it has none to be set against. 0 is a tie. */
  ahead: number | null;
  /** What `ahead` is measured in: strokes to par, as the season's best is picked, or bare strokes when no round has a par. */
  by: 'par' | 'strokes';
  /** The season's only counted round. Several can stand with one score to par between them, so `ahead` can't say it. */
  only: boolean;
  holes: ChRoundHoles | null;
}

/** The best counted round by score to par, as the season's `best` picks it (data/rounds-shape.ts `seasonFrom`). */
export function seasonLow(counted: readonly ChLibraryRound[], holes: ChRoundsExtras['holes'] | undefined): ChSeasonLow | null {
  const withPar = counted.filter((r): r is ChLibraryRound & { toPar: number } => r.toPar != null);
  const pool = withPar.length ? withPar : counted;
  if (!pool.length) return null;
  const at = (r: ChLibraryRound) => (withPar.length ? r.toPar! : r.score);
  const round = pool.reduce((m, r) => (at(r) < at(m) || (at(r) === at(m) && r.score < m.score) ? r : m));
  const rest = pool.filter((r) => r.id !== round.id).map(at);
  return { round, ahead: rest.length ? Math.min(...rest) - at(round) : null, by: withPar.length ? 'par' : 'strokes', only: counted.length === 1, holes: holes?.[round.id] ?? null };
}

export type ChMark = 'birdie' | 'par' | 'bogey' | 'double';
/** Eighteen marks in the shares a round has (largest remainder when they are averages), best first. */
export function marksOf(each: ChRoundHoles): ChMark[] {
  const order: ReadonlyArray<[ChMark, number]> = [['birdie', each.birdies], ['par', each.pars], ['bogey', each.bogeys], ['double', each.doubles]];
  const whole = order.map(([, v]) => Math.floor(v));
  let left = 18 - whole.reduce((a, v) => a + v, 0);
  for (const i of order.map((_, k) => k).sort((a, b) => order[b]![1] - whole[b]! - (order[a]![1] - whole[a]!))) {
    if (left <= 0) break;
    whole[i]! += 1;
    left -= 1;
  }
  return order.flatMap(([mark], i) => Array.from({ length: whole[i]! }, () => mark));
}

export interface ChUsualRound {
  /** How many of the counted rounds have their holes, out of how many. */
  rounds: number;
  of: number;
  /** Holes of each result a round. */
  each: ChRoundHoles;
  marks: ChMark[];
  out: number | null;
  inn: number | null;
}

/** The season's average round as eighteen marks. Null while no counted round has its holes. */
export function usualRound(counted: readonly ChLibraryRound[], holes: ChRoundsExtras['holes'] | undefined): ChUsualRound | null {
  const rows = counted.map((r) => holes?.[r.id]).filter((h): h is ChRoundHoles => !!h);
  if (!rows.length) return null;
  const avg = (k: keyof ChRoundHoles) => mean(rows.map((h) => h[k]))!;
  const each: ChRoundHoles = { birdies: avg('birdies'), pars: avg('pars'), bogeys: avg('bogeys'), doubles: avg('doubles') };
  const nines = counted.filter((r) => r.out != null && r.inn != null);
  return {
    rounds: rows.length,
    of: counted.length,
    each,
    marks: marksOf(each),
    out: mean(nines.map((r) => r.out!)),
    inn: mean(nines.map((r) => r.inn!)),
  };
}

export interface ChKindLine {
  type: ChRoundType;
  rounds: number;
  toPar: number;
  /** The best of them, to par. */
  best: number;
}

/** This season's 18-hole rounds by what they were played for, each with its average to par. Practice is here, and says it isn't in the average. */
export function byKind(list: readonly ChLibraryRound[], season: Pick<ChRoundsSeason, 'listed' | 'rounds'>): ChKindLine[] {
  const rows = list.slice(0, season.listed ?? season.rounds).filter((r) => r.countable && r.holes === 18 && r.toPar != null);
  return (['tournament', 'qualifier', 'practice'] as const).flatMap((type) => {
    const s = rows.filter((r) => r.type === type).map((r) => r.toPar!);
    return s.length ? [{ type, rounds: s.length, toPar: mean(s)!, best: Math.min(...s) }] : [];
  });
}

export interface ChCourseLine {
  name: string;
  href: string | null;
  rounds: number;
  toPar: number | null;
  best: number;
}

/** The courses played most, from the list's own "By course" groups; 18-hole rounds, practice too, as each course's page counts them. */
export function topCourses(groups: ReadonlyArray<{ key: string; rounds: readonly ChLibraryRound[]; href?: string | null }>, take = 3): ChCourseLine[] {
  return groups
    .filter((g) => g.href !== undefined)
    .map((g) => ({ g, s: g.rounds.filter((r) => r.holes === 18 && r.countable) }))
    .filter(({ s }) => s.length > 0)
    .sort((a, b) => b.s.length - a.s.length || (a.s[0]!.date < b.s[0]!.date ? 1 : -1))
    .slice(0, take)
    .map(({ g, s }) => ({ name: g.key, href: g.href ?? null, rounds: s.length, toPar: mean(values(s, (r) => r.toPar)), best: Math.min(...s.map((r) => r.score)) }));
}
