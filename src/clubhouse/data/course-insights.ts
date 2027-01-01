import { deltaTone, diffSe, FLOORS, halvesChange, halvesTone, MIN_TREND_POINTS, POOLED_LEG_SD, sampleSd, OWN_SD_MIN_ROUNDS, standardError, type DeltaTone } from '../lib/stats-signal';
import { formatFixed } from '../lib/format';
import type { ChHolePlay, ChHoleStats } from './course-history-shape';

/*
 * What a course's history says past its averages (1 Jan 2027): the holes the shots go on and how, every score here over
 * time, each part of the game here against the player's other courses, what the best rounds had, and the best score ever
 * made on each hole. Every figure is counted from the rounds and holes the page already reads. Pure: no Supabase, no React.
 */

/** How a hole's scores fell: birdie or better, par, bogey, double or worse. */
export interface ChScoreMix {
  under: number;
  par: number;
  bogey: number;
  double: number;
}

export function scoreMix(plays: ReadonlyArray<{ score: number; par: number }>): ChScoreMix {
  const out: ChScoreMix = { under: 0, par: 0, bogey: 0, double: 0 };
  for (const p of plays) {
    const d = p.score - p.par;
    if (d < 0) out.under += 1;
    else if (d === 0) out.par += 1;
    else if (d === 1) out.bogey += 1;
    else out.double += 1;
  }
  return out;
}

interface CostHole {
  n: number;
  par: number | null;
  yards: number | null;
  stats: ChHoleStats;
}

export interface ChCourseCost {
  n: number;
  par: number | null;
  yards: number | null;
  avg: number;
  plays: number;
  /** What goes differently there, as counted: "Green hit 1 of 6, against 58% on the other par 4s." */
  why: string | null;
}

export interface ChCourseCosts {
  holes: ChCourseCost[];
  /** What those holes cost together, in shots a round. */
  total: number;
  /** What every other hole with a score averages together, and how many they are. */
  rest: { holes: number; total: number };
  /** The fewest times one of them was played, while that is under the hole floor. */
  early: number | null;
}

const COSTS_SHOWN = 3;
/** Under a quarter of a shot a hole isn't where the shots go. */
const COSTS_MIN = 0.25;
const COSTS_EARLY = 5;
/** Tries on the chosen hole, and on the holes it is set against, before the two are put side by side. */
const WHY_MIN = COSTS_EARLY;
const WHY_MIN_OTHERS = 6;
/** How far apart they have to be to be worth saying. */
const WHY_RATE = 0.2;
const WHY_PUTTS = 0.3;

const sumBy = <T,>(xs: readonly T[], f: (x: T) => number) => xs.reduce((a, x) => a + f(x), 0);

/** The one thing that differs most between a hole and the player's other holes of its par here; the two side by side when nothing does. */
function whyOf(h: CostHole, holes: readonly CostHole[]): string | null {
  const s = h.stats;
  const same = holes.filter((x) => x.n !== h.n && x.par === h.par && x.stats.n > 0);
  const rate = (pick: (x: ChHoleStats) => [number, number]) => {
    const [hit, of] = pick(s);
    const others = [sumBy(same, (x) => pick(x.stats)[0]), sumBy(same, (x) => pick(x.stats)[1])] as const;
    return of >= WHY_MIN && others[1] >= WHY_MIN_OTHERS ? { hit, of, usual: others[0] / others[1], gap: others[0] / others[1] - hit / of } : null;
  };
  const against = (word: string, r: { hit: number; of: number; usual: number }) => `${word} hit ${r.hit} of ${r.of}, against ${formatFixed(r.usual * 100, 0)}% on the other par ${h.par}s.`;
  const green = rate((x) => x.greens);
  const fairway = rate((x) => x.fairways);
  const putted = holes.filter((x) => x.n !== h.n && x.stats.putts != null);
  const usualPutts = putted.length >= 3 ? sumBy(putted, (x) => (x.stats.putts as number) * x.stats.n) / sumBy(putted, (x) => x.stats.n) : null;
  const found: Array<{ size: number; text: string }> = [];
  if (green && green.gap >= WHY_RATE) found.push({ size: green.gap / WHY_RATE, text: against('Green', green) });
  if (fairway && fairway.gap >= WHY_RATE) found.push({ size: fairway.gap / WHY_RATE, text: against('Fairway', fairway) });
  if (s.putts != null && s.n >= WHY_MIN && usualPutts != null && s.putts - usualPutts >= WHY_PUTTS) {
    found.push({ size: (s.putts - usualPutts) / WHY_PUTTS, text: `${formatFixed(s.putts, 1)} putts, against ${formatFixed(usualPutts, 1)} on the other greens.` });
  }
  const top = found.sort((a, b) => b.size - a.size)[0];
  if (top) return top.text;
  if (green) return `Green hit ${green.hit} of ${green.of}, and ${formatFixed(green.usual * 100, 0)}% on the other par ${h.par}s.`;
  const plain = [s.greens[1] >= 2 ? `green hit ${s.greens[0]} of ${s.greens[1]}` : null, s.putts != null ? `${formatFixed(s.putts, 1)} putts` : null].filter(Boolean).join(', ');
  return plain ? `${plain.charAt(0).toUpperCase()}${plain.slice(1)}.` : null;
}

/** The holes that cost the most here; null when none costs a quarter of a shot over two plays. */
export function courseCosts(holes: readonly CostHole[]): ChCourseCosts | null {
  const played = holes.filter((h) => h.stats.avg != null);
  const top = played
    .filter((h) => h.stats.n >= 2 && (h.stats.avg as number) >= COSTS_MIN)
    .sort((a, b) => (b.stats.avg as number) - (a.stats.avg as number) || a.n - b.n)
    .slice(0, COSTS_SHOWN);
  if (!top.length) return null;
  const rest = played.filter((h) => !top.includes(h));
  const fewest = Math.min(...top.map((h) => h.stats.n));
  return {
    holes: top.map((h) => ({ n: h.n, par: h.par, yards: h.yards, avg: h.stats.avg as number, plays: h.stats.n, why: whyOf(h, holes) })),
    total: sumBy(top, (h) => h.stats.avg as number),
    rest: { holes: rest.length, total: sumBy(rest, (h) => h.stats.avg as number) },
    early: fewest < COSTS_EARLY ? fewest : null,
  };
}

/** A completed 18-hole round here with its score, newest first as the list is. */
export interface ChCourseScoreRow {
  id: string;
  date: string;
  score: number;
  toPar: number | null;
  practice: boolean;
  fairways: [number, number] | null;
  greens: [number, number] | null;
  putts: number | null;
}

export interface ChCourseScores {
  /** Oldest first. */
  rounds: Array<Pick<ChCourseScoreRow, 'id' | 'date' | 'score' | 'toPar' | 'practice'>>;
  avg: number;
  bestId: string;
  /** The newer half against the older half; null under four rounds. */
  change: { newer: number; older: number; each: number; tone: DeltaTone } | null;
  /** What the three best rounds had against the others; null under six rounds, or when nothing was recorded. */
  had: { others: number; rows: Array<{ key: 'fairways' | 'greens' | 'putts'; best: number; rest: number; of: number | null }> } | null;
}

const SCORES_MIN = 3;
const HAD_MIN = 6;
const HAD_BEST = 3;
const avgOf = (xs: readonly number[]) => sumBy(xs, (x) => x) / xs.length;

export function courseScores(rows: readonly ChCourseScoreRow[]): ChCourseScores | null {
  if (rows.length < SCORES_MIN) return null;
  const old = [...rows].reverse();
  const scores = old.map((r) => r.score);
  const half = Math.floor(scores.length / 2);
  const h = scores.length >= MIN_TREND_POINTS ? halvesChange(scores) : null;
  // The rows are newest first and the sort is stable, so of equal scores the newest leads, as it does in the masthead.
  const ranked = [...rows].sort((a, b) => a.score - b.score);
  const best = ranked.slice(0, HAD_BEST);
  const others = ranked.slice(HAD_BEST);
  const had: NonNullable<ChCourseScores['had']>['rows'] = [];
  if (rows.length >= HAD_MIN) {
    const share = (key: 'fairways' | 'greens') => {
      const of = (rs: readonly ChCourseScoreRow[]) => rs.map((r) => r[key]).filter((v): v is [number, number] => !!v && v[1] > 0);
      const [b, o] = [of(best), of(others)];
      if (b.length === HAD_BEST && o.length >= HAD_BEST) {
        const rate = (vs: ReadonlyArray<[number, number]>) => (sumBy(vs, (v) => v[0]) / sumBy(vs, (v) => v[1])) * 100;
        had.push({ key, best: rate(b), rest: rate(o), of: 100 });
      }
    };
    share('fairways');
    share('greens');
    const putts = (rs: readonly ChCourseScoreRow[]) => rs.map((r) => r.putts).filter((v): v is number => v != null);
    const [b, o] = [putts(best), putts(others)];
    if (b.length === HAD_BEST && o.length >= HAD_BEST) had.push({ key: 'putts', best: avgOf(b), rest: avgOf(o), of: null });
  }
  return {
    rounds: old.map(({ id, date, score, toPar, practice }) => ({ id, date, score, toPar, practice })),
    avg: avgOf(scores),
    bestId: ranked[0]!.id,
    change: h ? { newer: avgOf(scores.slice(-half)), older: avgOf(scores.slice(0, half)), each: half, tone: halvesTone(h, true) } : null,
    had: had.length ? { others: others.length, rows: had } : null,
  };
}

export type ChLegKey = 'tee' | 'approach' | 'around' | 'putting';
export type ChLegValues = Record<ChLegKey, number | null>;

export interface ChCourseLeg {
  key: ChLegKey;
  here: number;
  elsewhere: number;
  rounds: number;
  /** Too few rounds on a side to be more than an early read: it is drawn plain, and nothing is claimed from it. */
  early: boolean;
  tone: DeltaTone;
}

export interface ChCourseParts {
  legs: ChCourseLeg[];
  /** Parts still short of their own floor, with the rounds they need. */
  missing: Array<{ key: ChLegKey; needs: number }>;
  here: number;
  elsewhere: number;
  /** The part that loses the most here against the other courses, when one is clearly past its noise; then the one that gains. */
  worst: ChLegKey | null;
  best: ChLegKey | null;
}

const LEGS: readonly ChLegKey[] = ['tee', 'approach', 'around', 'putting'];
const floorOf = (k: ChLegKey) => (k === 'tee' || k === 'approach' ? FLOORS.sgLong : FLOORS.sgShort);

/** Strokes gained a round by part of the game, here against the player's other courses. Each part past its floor on both sides. */
export function courseParts(here: readonly ChLegValues[], elsewhere: readonly ChLegValues[]): ChCourseParts | null {
  const legs: ChCourseLeg[] = [];
  const missing: ChCourseParts['missing'] = [];
  let [nHere, nElse] = [0, 0];
  for (const key of LEGS) {
    const of = (rs: readonly ChLegValues[]) => rs.map((r) => r[key]).filter((v): v is number => v != null);
    const [h, e] = [of(here), of(elsewhere)];
    const { show, early: steady } = floorOf(key);
    if (h.length < show || e.length < show) {
      missing.push({ key, needs: show });
      continue;
    }
    const early = h.length < steady || e.length < steady;
    const se = (xs: number[]) => {
      const own = xs.length >= OWN_SD_MIN_ROUNDS ? sampleSd(xs) : null;
      return standardError(own != null && own > 0.05 ? own : POOLED_LEG_SD[key], xs.length);
    };
    const [a, b] = [avgOf(h), avgOf(e)];
    legs.push({ key, here: a, elsewhere: b, rounds: h.length, early, tone: early ? '' : deltaTone(a - b, diffSe(se(h), se(e)), false) });
    nHere = Math.max(nHere, h.length);
    nElse = Math.max(nElse, e.length);
  }
  if (legs.length < 2) return null;
  const gap = (l: ChCourseLeg) => l.here - l.elsewhere;
  const lost = legs.filter((l) => l.tone === 'is-loss').sort((a, b) => gap(a) - gap(b))[0];
  const won = legs.filter((l) => l.tone === 'is-gain').sort((a, b) => gap(b) - gap(a))[0];
  return { legs, missing, here: nHere, elsewhere: nElse, worst: lost?.key ?? null, best: won?.key ?? null };
}

export interface ChCardBest {
  n: number;
  par: number;
  yards: number | null;
  avg: number;
  best: number;
  /** The newest round that made it. */
  roundId: string;
  date: string;
}

export interface ChCourseBestCard {
  holes: ChCardBest[];
  total: number;
  par: number;
  /** The card's length, when every hole has one. */
  yards: number | null;
  rating: number | null;
  slope: number | null;
  /** The lowest whole round here, to set the card against. */
  bestRound: number | null;
  /** The fewest times any one hole was played. */
  plays: number;
  rounds: number;
}

const CARD_MIN_PLAYS = 3;

/** The lowest score made on each hole, as one card; null until every hole has been played three times. */
export function bestCard(input: {
  holes: ReadonlyArray<CostHole & { plays: ReadonlyArray<Pick<ChHolePlay, 'score' | 'par'> & { roundId: string; date: string }> }>;
  rounds: number;
  rating: number | null;
  slope: number | null;
  bestRound: number | null;
}): ChCourseBestCard | null {
  const shown = input.holes.length > 9 && input.holes.slice(9).every((h) => h.par == null && !h.plays.length) ? input.holes.slice(0, 9) : input.holes;
  if (!shown.length || shown.some((h) => h.plays.length < CARD_MIN_PLAYS || h.par == null)) return null;
  const holes = shown.map((h): ChCardBest => {
    // Against the par it was played to: a hole whose par was changed since keeps its best honest.
    const top = h.plays.reduce((a, p) => (p.score < a.score ? p : a));
    return { n: h.n, par: h.par as number, yards: h.yards, avg: h.stats.avg as number, best: top.score, roundId: top.roundId, date: top.date };
  });
  const yards = holes.every((h) => h.yards != null) ? sumBy(holes, (h) => h.yards as number) : null;
  return { holes, total: sumBy(holes, (h) => h.best), par: sumBy(holes, (h) => h.par), yards, rating: input.rating, slope: input.slope, bestRound: holes.length === 18 ? input.bestRound : null, plays: Math.min(...shown.map((h) => h.plays.length)), rounds: input.rounds };
}
