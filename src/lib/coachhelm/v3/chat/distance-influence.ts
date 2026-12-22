import { satterthwaiteDf, tRange95 } from '../analyst/stats';
import { readFigure, type Measurement } from './provenance';
import { DISTANCE_BANDS } from './distance-report';
import type { DistanceStats } from './screen-loaders';

/**
 * "What would change my mind?" for the Stats page's strokes-to-hole-out table (Ask accuracy plan, section 8). The table
 * says what a lie costs; this says how much that statement can bear: the same comparison with its range, without its single
 * worst shot, with the distance mix held fixed, and in the rounds before the window. It reads the calculator's own cells
 * (count, sum, sum of squares, smallest and largest value), so it can never disagree with the page, and it never changes
 * the report: `distanceReportOf` is not touched and this is a second, optional read beside it.
 *
 * A finding is "steady" only when every check holds. Anything else is "tentative" (with the reasons), "thin" (too few
 * shots to say), or "not_supported" (the harder lie did not cost more). Pure: no database, no model.
 */

export type ContrastLie = 'rough' | 'sand';
export type Verdict = 'steady' | 'tentative' | 'thin' | 'not_supported';

/** Fewest shots in a cell before a comparison is read as more than noise. The Stats page prints cells of any size; a comparison does not. */
export const MIN_SHOTS_PER_CELL = 5;
/** A shot this many spreads above the rest of its cell is called out as an outlier. */
export const OUTLIER_Z = 3;
/** Dropping one shot may take at most this share of a difference before the finding is called tentative. */
export const ONE_SHOT_SHARE = 0.5;

export type Cell = { n: number; sum: number; ss?: number; min?: number; max?: number };
export type Cells = Record<string, { fairway: Cell; rough: Cell; sand: Cell; greenHit: Cell }>;

export interface CellStat {
  n: number;
  mean: number;
  /** Sample spread; null under two shots or when the read kept no sum of squares. */
  sd: number | null;
  max: number | null;
}

export const statOf = (c: Cell | undefined): CellStat | null => {
  if (!c || c.n <= 0) return null;
  const mean = c.sum / c.n;
  const sd = c.n >= 2 && c.ss !== undefined ? Math.sqrt(Math.max(0, (c.ss - c.n * mean * mean) / (c.n - 1))) : null;
  return { n: c.n, mean, sd, max: c.max ?? null };
};

export const round2 = (v: number): number => Math.round(v * 100) / 100;

export interface ContrastRead {
  band: string;
  from_yards: number;
  to_yards: number;
  lie: ContrastLie;
  /** Always the fairway: the comparison is "this lie against the fairway from the same distance". */
  versus: 'fairway';
  n_lie: number;
  n_fairway: number;
  mean_lie: number;
  mean_fairway: number;
  /** Strokes the harder lie costs over the fairway from the same band (positive: costs more). */
  diff: number;
  /** Two-sided 95% range of that difference; null when the read kept no spread or a cell has one shot. */
  range95: { low: number; high: number } | null;
  /** The same difference with the harder lie's single worst shot left out; null with fewer than two shots there or no recorded maximum. */
  without_worst: { diff: number } | null;
  /** The same difference in the rounds before the window; null when they were not read or are too thin to compare. */
  prior: { diff: number; n_lie: number; n_fairway: number } | null;
  /** The same difference on only the courses where both lies were played, so a hard course is not read as a hard lie. Null without the holes behind the cells, or when no course has both. */
  matched_courses: { diff: number; courses: number; n_lie: number; n_fairway: number } | null;
  /** On a team read only: the same difference inside each player who hit from both lies, so a weaker player's rough is not read as the rough. Null when nobody did. */
  matched_players?: WithinPlayers | null;
  /**
   * The same lie cell over time: this window against the rounds before it. This is how a practice is measured afterwards, with no
   * new data path: ask for the window that began after the practice and read the change here. Null when either window has no shot in the cell.
   */
  lie_change: LieChange | null;
  verdict: Verdict;
  reasons: string[];
}

export interface WithinPlayers {
  diff: number;
  players: number;
}

export interface LieChange {
  before: number;
  after: number;
  n_before: number;
  n_after: number;
  /** Both windows have enough shots to read. False: "Waiting for comparable shots." and no range. */
  comparable: boolean;
  range95: { low: number; high: number } | null;
}

export interface MixRead {
  lie: ContrastLie;
  /** All the lie's shots against all the fairway shots, whatever their distance: this is what a distance mix can distort. */
  pooled_diff: number;
  /** The band-by-band differences weighted together, so each distance counts the same for both lies. */
  adjusted_diff: number;
  bands_used: number;
  changes_sign: boolean;
}

export interface OutlierRead {
  band: string;
  lie: 'fairway' | ContrastLie;
  n: number;
  worst: number;
  mean: number;
  mean_without_worst: number;
}

export interface DistanceInfluence {
  contrasts: ContrastRead[];
  mix: MixRead[];
  outliers: OutlierRead[];
  /** Whether the rounds before the window were compared, and if not why. */
  prior: { compared: boolean; rounds: number | null; why_not: string | null; basis?: PriorBasis };
  counts: Record<Verdict, number>;
  limitations: string[];
}

/** What the "before" of a read is when it is not the wider window minus this one: last season, or nothing at all (a team read loads its own window only). */
export type PriorBasis = 'last_season' | 'none';
export interface PriorRead {
  cells: Cells | null;
  rounds: number | null;
  whyNot?: string | null;
  basis?: PriorBasis;
}

/**
 * The difference between two cells taken inside each player who has shots in both, each player weighted by the smaller of their two
 * sides (the harmonic weight the distance mix uses). Pooled averages can differ only because different players hit the shots; this does not.
 */
export function withinPlayers(pairs: ReadonlyArray<readonly [a: Cell | undefined, b: Cell | undefined]>): WithinPlayers | null {
  let wSum = 0, wDiff = 0, players = 0;
  for (const [ca, cb] of pairs) {
    const a = statOf(ca);
    const b = statOf(cb);
    if (!a || !b) continue;
    const w = (2 * a.n * b.n) / (a.n + b.n);
    wSum += w; wDiff += w * (a.mean - b.mean); players += 1;
  }
  return players ? { diff: round2(wDiff / wSum), players } : null;
}

/** The cells of the rounds that are in `wide` and not in `narrow` (the window before): counts and sums subtract exactly; the spread extremes do not, so they are left out. Null when the windows are not nested. */
export function priorCellsOf(wide: DistanceStats | null | undefined, narrow: DistanceStats | null | undefined): Cells | null {
  const w = wide?.approachCells as Cells | undefined;
  const n = narrow?.approachCells as Cells | undefined;
  if (!w || !n) return null;
  const out: Cells = {};
  for (const [bucket, lies] of Object.entries(w)) {
    const sub = (a: Cell, b: Cell | undefined): Cell | null => {
      const cn = a.n - (b?.n ?? 0);
      const cs = a.sum - (b?.sum ?? 0);
      if (cn < 0) return null;
      const ss = a.ss !== undefined && b?.ss !== undefined ? a.ss - b.ss : undefined;
      return { n: cn, sum: cn === 0 ? 0 : cs, ...(ss !== undefined && cn > 0 ? { ss } : {}) };
    };
    const f = sub(lies.fairway, n[bucket]?.fairway);
    const r = sub(lies.rough, n[bucket]?.rough);
    const s = sub(lies.sand, n[bucket]?.sand);
    const g = sub(lies.greenHit, n[bucket]?.greenHit);
    if (!f || !r || !s || !g) return null;
    out[bucket] = { fairway: f, rough: r, sand: s, greenHit: g };
  }
  return out;
}

/** Two-sided 95% range of the difference between two cells' averages (Welch); null when either kept no spread or has one shot. */
export function rangeOf(a: CellStat, b: CellStat): { low: number; high: number } | null {
  if (a.sd === null || b.sd === null || a.n < 2 || b.n < 2) return null;
  const seA = a.sd / Math.sqrt(a.n);
  const seB = b.sd / Math.sqrt(b.n);
  const se = Math.sqrt(seA * seA + seB * seB);
  if (!(se > 0)) return { low: a.mean - b.mean, high: a.mean - b.mean };
  const r = tRange95(a.mean - b.mean, se, satterthwaiteDf(seA, a.n - 1, seB, b.n - 1));
  return { low: round2(r.low), high: round2(r.high) };
}

/** A lie's pooled and distance-adjusted gap to the fairway across the approach bands. */
function mixOf(cells: Cells, lie: ContrastLie): MixRead | null {
  let nL = 0, sL = 0, nF = 0, sF = 0, wSum = 0, wDiff = 0, bands = 0;
  for (const b of DISTANCE_BANDS) {
    const c = cells[b.key];
    if (!c) continue;
    nL += c[lie].n; sL += c[lie].sum; nF += c.fairway.n; sF += c.fairway.sum;
    const a = statOf(c[lie]);
    const f = statOf(c.fairway);
    if (!a || !f) continue;
    const w = (2 * a.n * f.n) / (a.n + f.n);
    wSum += w; wDiff += w * (a.mean - f.mean); bands += 1;
  }
  if (nL === 0 || nF === 0 || bands === 0) return null;
  const pooled = sL / nL - sF / nF;
  const adjusted = wDiff / wSum;
  return { lie, pooled_diff: round2(pooled), adjusted_diff: round2(adjusted), bands_used: bands, changes_sign: pooled > 0 !== adjusted > 0 && Math.abs(pooled) > 0.005 && Math.abs(adjusted) > 0.005 };
}

type CellHolesByBand = NonNullable<DistanceStats['approachCellHoles']>;
type RoundsById = NonNullable<DistanceStats['approachCellRounds']>;

/** The lie against the fairway on the courses that have both, each course weighted by the smaller of its two sides (the harmonic weight the distance mix uses). */
function matchedOf(held: CellHolesByBand[string] | undefined, rounds: RoundsById | undefined, lie: ContrastLie): ContrastRead['matched_courses'] {
  if (!held || !rounds) return null;
  const by = (list: ReadonlyArray<{ r: string; s: number }>) => {
    const m = new Map<string, { n: number; sum: number }>();
    for (const h of list) {
      const course = rounds[h.r]?.course?.trim();
      if (!course) continue;
      const c = m.get(course) ?? { n: 0, sum: 0 };
      c.n += 1; c.sum += h.s; m.set(course, c);
    }
    return m;
  };
  const a = by(held[lie]);
  const f = by(held.fairway);
  let wSum = 0, wDiff = 0, courses = 0, nA = 0, nF = 0;
  for (const [course, ca] of a) {
    const cf = f.get(course);
    if (!cf) continue;
    const w = (2 * ca.n * cf.n) / (ca.n + cf.n);
    wSum += w; wDiff += w * (ca.sum / ca.n - cf.sum / cf.n); courses += 1; nA += ca.n; nF += cf.n;
  }
  return courses ? { diff: round2(wDiff / wSum), courses, n_lie: nA, n_fairway: nF } : null;
}

/** `players`: on a team read, the players the cells were pooled from, for the check inside each player. */
export function distanceInfluenceOf(stats: DistanceStats, prior?: PriorRead | null, players?: readonly DistanceStats[]): DistanceInfluence | null {
  const cells = stats.approachCells as Cells | undefined;
  if (!cells) return null;
  const priorCells = prior?.cells ?? null;
  const contrasts: ContrastRead[] = [];
  const outliers: OutlierRead[] = [];

  for (const b of DISTANCE_BANDS) {
    const c = cells[b.key];
    if (!c) continue;
    for (const lie of ['fairway', 'rough', 'sand'] as const) {
      const s = statOf(c[lie]);
      const cell = c[lie];
      if (s && s.n >= 4 && cell.ss !== undefined && cell.max !== undefined) {
        const nRest = s.n - 1;
        const meanRest = (cell.sum - cell.max) / nRest;
        const varRest = (cell.ss - cell.max * cell.max - nRest * meanRest * meanRest) / (nRest - 1);
        const sdRest = Math.sqrt(Math.max(0, varRest));
        // A cell whose other shots are all alike has no spread to measure against: any single shot that differs is then the whole story.
        const z = sdRest > 0 ? (cell.max - meanRest) / sdRest : cell.max > meanRest ? Infinity : 0;
        if (z >= OUTLIER_Z) outliers.push({ band: b.label, lie, n: s.n, worst: round2(cell.max), mean: round2(s.mean), mean_without_worst: round2(meanRest) });
      }
    }
    const fair = statOf(c.fairway);
    const pc = priorCells?.[b.key];
    for (const lie of ['rough', 'sand'] as const) {
      const a = statOf(c[lie]);
      if (!a || !fair) continue;
      const diff = a.mean - fair.mean;
      const reasons: string[] = [];
      const worstMax = c[lie].max;
      const without = a.n >= 2 && worstMax !== undefined ? { diff: round2((c[lie].sum - worstMax) / (a.n - 1) - fair.mean) } : null;
      const range95 = rangeOf(a, fair);
      const pa = statOf(pc?.[lie]);
      const pf = statOf(pc?.fairway);
      const priorRead = pa && pf && pa.n >= MIN_SHOTS_PER_CELL && pf.n >= MIN_SHOTS_PER_CELL ? { diff: round2(pa.mean - pf.mean), n_lie: pa.n, n_fairway: pf.n } : null;

      const matched = matchedOf(stats.approachCellHoles?.[b.key], stats.approachCellRounds, lie);
      const within = players ? withinPlayers(players.map((p) => { const own = (p.approachCells as Cells | undefined)?.[b.key]; return [own?.[lie], own?.fairway] as const; })) : null;
      const lieBefore = statOf(pc?.[lie]);
      const lie_change: LieChange | null = lieBefore
        ? {
            before: round2(lieBefore.mean), after: round2(a.mean), n_before: lieBefore.n, n_after: a.n,
            comparable: lieBefore.n >= MIN_SHOTS_PER_CELL && a.n >= MIN_SHOTS_PER_CELL,
            range95: lieBefore.n >= MIN_SHOTS_PER_CELL && a.n >= MIN_SHOTS_PER_CELL ? rangeOf(a, lieBefore) : null,
          }
        : null;

      let verdict: Verdict = 'steady';
      if (a.n < MIN_SHOTS_PER_CELL || fair.n < MIN_SHOTS_PER_CELL) {
        verdict = 'thin';
        reasons.push(`fewer than ${MIN_SHOTS_PER_CELL} shots in ${a.n < MIN_SHOTS_PER_CELL ? lie : 'fairway'} (${Math.min(a.n, fair.n)})`);
      } else if (diff <= 0) {
        verdict = 'not_supported';
        reasons.push(`${lie} did not cost more than fairway`);
      } else {
        if (range95 && range95.low <= 0) reasons.push('the range includes zero');
        if (without && without.diff <= 0) reasons.push('without its single worst shot the gap is gone');
        else if (without && without.diff < diff * (1 - ONE_SHOT_SHARE)) reasons.push('one shot is more than half of the gap');
        if (priorRead && priorRead.diff <= 0) reasons.push(prior?.basis === 'last_season' ? 'last season shows the opposite' : 'the rounds before show the opposite');
        if (matched && matched.diff <= 0) reasons.push('on the courses where both lies were played the gap is gone');
        else if (matched && matched.diff < diff * (1 - ONE_SHOT_SHARE)) reasons.push('most of the gap is the course, not the lie');
        if (within && within.diff <= 0) reasons.push('inside each player the gap is gone');
        else if (within && within.diff < diff * (1 - ONE_SHOT_SHARE)) reasons.push('most of the gap is which players hit from there, not the lie');
        if (reasons.length) verdict = 'tentative';
      }
      contrasts.push({
        band: b.label, from_yards: b.from_yards, to_yards: b.to_yards, lie, versus: 'fairway',
        n_lie: a.n, n_fairway: fair.n, mean_lie: round2(a.mean), mean_fairway: round2(fair.mean), diff: round2(diff),
        range95, without_worst: without, prior: priorRead, matched_courses: matched, ...(players ? { matched_players: within } : {}), lie_change, verdict, reasons,
      });
    }
  }

  const mix = (['rough', 'sand'] as const).map((l) => mixOf(cells, l)).filter((m): m is MixRead => m !== null);
  // A distance mix that reverses the pooled gap makes every steady finding for that lie tentative.
  for (const m of mix) {
    if (!m.changes_sign) continue;
    for (const c of contrasts) {
      if (c.lie !== m.lie || c.verdict !== 'steady') continue;
      c.verdict = 'tentative';
      c.reasons.push('the mix of distances reverses the overall gap');
    }
  }
  const counts: Record<Verdict, number> = { steady: 0, tentative: 0, thin: 0, not_supported: 0 };
  for (const c of contrasts) counts[c.verdict] += 1;

  return {
    contrasts, mix, outliers,
    prior: { ...(priorCells && prior ? { compared: true, rounds: prior.rounds, why_not: null } : { compared: false, rounds: null, why_not: prior?.whyNot ?? 'The rounds before this window were not read.' }), ...(prior?.basis ? { basis: prior.basis } : {}) },
    counts,
    limitations: [
      'Each comparison is a lie against the fairway from the same distance band; a cell holds the Stats page\'s selected approaches, not every swing.',
      'The range treats shots as independent; shots from one hole or one round are not, so a narrow range is not proof.',
      ...(prior?.basis ? [] : ['The rounds before the window are the next wider Stats window minus this one; windows without a wider one are not compared.']),
      ...(players ? ['Every shot counts once, so a player with more shots weighs more; the check inside each player uses only those who hit from both lies.'] : []),
      stats.approachCellHoles
        ? 'The same-course check uses only courses with shots from both lies; rounds with no course name are left out of it. Every cell here comes from shot-tracked holes, so no hole-only round is in it.'
        : 'Shots from different courses are not matched: a course effect is not separated from a lie effect. Every cell here comes from shot-tracked holes, so no hole-only round is in it.',
    ],
  };
}

const sign = (v: number): string => (v >= 0 ? '+' : '−') + Math.abs(round2(v)).toFixed(2);

/** The influence read as lines for the model: each contrast with its verdict and the reasons, the mix and the outliers. Thin cells are counted, not listed one by one. */
export function influenceLines(inf: DistanceInfluence): string[] {
  const last = inf.prior.basis === 'last_season';
  const lines: string[] = ['How well each lie-versus-fairway comparison holds up (strokes; positive = the lie costs more):'];
  for (const c of inf.contrasts.filter((x) => x.verdict !== 'thin')) {
    const range = c.range95 ? `, range ${sign(c.range95.low)} to ${sign(c.range95.high)}` : '';
    const wo = c.without_worst ? `, ${sign(c.without_worst.diff)} without its worst shot` : '';
    const pr = `${c.prior ? `, ${last ? 'last season' : 'earlier rounds'} ${sign(c.prior.diff)}` : ''}${c.matched_courses ? `, same courses ${sign(c.matched_courses.diff)} (${c.matched_courses.courses})` : ''}${c.matched_players ? `, inside the ${c.matched_players.players} ${c.matched_players.players === 1 ? 'player' : 'players'} who hit from both ${sign(c.matched_players.diff)}` : ''}`;
    const ch = c.lie_change ? `; ${c.lie} itself ${c.lie_change.before.toFixed(2)} ${last ? 'last season' : 'before'}, ${c.lie_change.after.toFixed(2)} now (${c.lie_change.n_before} and ${c.lie_change.n_after} shots)${c.lie_change.comparable ? '' : ': waiting for comparable shots'}` : '';
    lines.push(`  ${c.band} yd ${c.lie} vs fairway: ${sign(c.diff)} (${c.n_lie} vs ${c.n_fairway} shots)${range}${wo}${pr}: ${c.verdict}${c.reasons.length ? ` (${c.reasons.join('; ')})` : ''}${ch}`);
  }
  if (inf.counts.thin) lines.push(`  ${inf.counts.thin} comparison${inf.counts.thin === 1 ? '' : 's'} had fewer than ${MIN_SHOTS_PER_CELL} shots in a cell and ${inf.counts.thin === 1 ? 'is' : 'are'} not read.`);
  for (const m of inf.mix) lines.push(`  ${m.lie} over all bands: ${sign(m.pooled_diff)} pooled, ${sign(m.adjusted_diff)} with distance held fixed${m.changes_sign ? ' (the mix of distances changes the answer)' : ''}.`);
  for (const o of inf.outliers) lines.push(`  ${o.band} yd ${o.lie}: one shot of ${o.worst} strokes against an average of ${o.mean_without_worst} for the others (${o.n} shots).`);
  lines.push(inf.prior.compared ? `  ${last ? 'Last season\u2019s rounds' : 'The rounds before the window'} (${inf.prior.rounds ?? '?'}) were compared.` : `  ${last ? 'Last season was' : 'The rounds before the window were'} not compared: ${inf.prior.why_not}`);
  for (const l of inf.limitations) lines.push(`Note: ${l}`);
  return lines;
}

type Scope = { entity: Measurement['entity']; window_start: string | null; window_end: string | null };

/** The steady and tentative gaps as measurements so a figure in an answer can be checked against exactly that comparison. */
export function influenceMeasurements(inf: DistanceInfluence, scope: Scope): Measurement[] {
  return inf.contrasts
    .filter((c) => c.verdict !== 'thin')
    .map((c) => readFigure({
      metric_id: `lie_gap_${c.from_yards}_${c.to_yards}_${c.lie}_vs_fairway`,
      metric_label: `Extra strokes from ${c.band} yards, ${c.lie} against fairway (${c.verdict})`,
      unit: 'strokes', value: c.diff, ...scope, sample_size: Math.min(c.n_lie, c.n_fairway), sample_unit: 'attempts',
      direction: 'lower_better', source: 'shots', method: 'stats_calculator_approach_efficiency',
    }));
}
