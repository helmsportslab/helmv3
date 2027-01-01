import type { ChPlayerProfile, ChProfileRound } from '../../data/stats-player';
import { formatFixed } from '../../lib/format';
import { plural } from '../../lib/plural';
import { FLOORS, sampleState } from '../../lib/stats-signal';
import { sgLegRows, type SgLegRow } from './leg-rows';
import { sgReady, strongestAndLeak } from './shs-figures';
import { lieRate } from './sample-rows';
import { trendRounds } from './round-trend';
import { teeSplit } from './tee-split';

/**
 * The player overview's own widgets, pure. Every figure comes from the profile the page already loads; a widget whose sample is under
 * its floor says what it needs, and one with nothing to say returns null and is not drawn.
 */
export type PartId = 'tee' | 'approach' | 'short' | 'putting';
type LegKey = Exclude<SgLegRow['key'], 'total'>;

const PART: Readonly<Record<LegKey, { id: PartId; index: 0 | 1 | 2 | 3 }>> = {
  tee: { id: 'tee', index: 0 },
  approach: { id: 'approach', index: 1 },
  around: { id: 'short', index: 2 },
  putting: { id: 'putting', index: 3 },
};

/** One round on a small column chart, oldest first. */
export interface RoundColumn {
  id: string;
  value: number | null;
}
/** The newest rounds a small chart draws; a season of forty would be hairlines. */
export const COLUMN_ROUNDS = 20;

const columns = (rounds: readonly ChProfileRound[], pick: (r: ChProfileRound) => number | null): RoundColumn[] =>
  rounds.slice(0, COLUMN_ROUNDS).map((r) => ({ id: r.id, value: pick(r) })).reverse();

/** A round's strokes gained in one part, scaled to 18 holes. */
const legPer18 = (index: 0 | 1 | 2 | 3) => (r: ChProfileRound) => {
  const v = r.sgLegs[index];
  return v == null ? null : v / (r.holes / 18);
};

export interface PartHistory {
  part: PartId;
  columns: RoundColumn[];
  lost: { n: number; of: number };
}

/** All four parts round by round, on one shared scale, once two rounds have a figure for any part. */
export function partHistory(data: ChPlayerProfile): PartHistory[] {
  const parts = Object.values(PART).map(({ id, index }) => {
    const pick = legPer18(index);
    const cols = columns(data.rounds, pick);
    const known = cols.flatMap((c) => (c.value == null ? [] : [c.value]));
    return { part: id, columns: cols, lost: { n: known.filter((v) => v < 0).length, of: known.length } };
  });
  return parts.some((p) => p.lost.of >= 2) ? parts : [];
}

export interface StartHere {
  state: 'leak' | 'clean';
  part: PartId;
  /** Strokes a round this part costs (leak) or earns (clean, never under zero unless nothing is clear). */
  value: number;
  /** The ranking rests on a part still under its steady floor. */
  early: boolean;
  /** What it adds up to over the window's rounds with shots. */
  total: number;
  rounds: number;
  /** The same part in the window before, a round; null with none. */
  before: { value: number; rounds: number } | null;
  /** The team's figure for the part: a coach's page only. */
  team: number | null;
  columns: RoundColumn[];
  /** Rounds that lost strokes in the part, of the drawn rounds with a figure for it: the strokes gained page counts the same ones. */
  lost: { n: number; of: number };
}

/** The part of the game that costs most, by the rule the Strokes gained card names its leak with; with no leak, the strongest part. Null until strokes gained is ready. */
export function startHere(data: ChPlayerProfile): StartHere | null {
  if (!sgReady(data)) return null;
  const rows = sgLegRows(data, data.viewer === 'coach').filter((r) => !r.total);
  const said = strongestAndLeak(rows);
  if (!said) return null;
  const row = rows.find((r) => r.label === (said.leak?.label ?? said.strongest));
  const value = row?.value ?? row?.raw;
  if (!row || row.key === 'total' || value == null) return null;
  const { id, index } = PART[row.key];
  const cmp = data.extra.sgCompare;
  const was = cmp?.previous[row.key] ?? null;
  const per18 = legPer18(index);
  const bars = columns(data.rounds, per18);
  const known = bars.flatMap((b) => (b.value == null ? [] : [b.value]));
  return {
    state: said.leak ? 'leak' : 'clean',
    part: id,
    value,
    early: !!said.early,
    total: value * data.win.effSgRounds,
    rounds: data.win.sgRounds,
    before: was == null || !cmp ? null : { value: was, rounds: cmp.previous.rounds },
    team: data.viewer === 'coach' ? (row.team ?? null) : null,
    columns: bars,
    lost: { n: known.filter((v) => v < 0).length, of: known.length },
  };
}

export interface PartEvidence {
  /** "From 125 to 175 yards". */
  where: string;
  you: string;
  /** Only with a loaded Tour value over the same sample. */
  tour: string | null;
  sample: string;
}

/** The weakest measured spot inside a part: furthest behind the Tour where a Tour value is loaded, on samples past their floors. */
export function weakestSpot(data: ChPlayerProfile, part: PartId): PartEvidence | null {
  const s = data.stats;
  if (!s || data.statsError) return null;
  if (part === 'approach') {
    const band = (data.extra.approach ?? [])
      .flatMap((b) => (b.value != null && b.bench != null && b.bench > 0 && !b.belowFloor && b.value > b.bench ? [{ ...b, value: b.value, bench: b.bench }] : []))
      .sort((a, b) => b.value / b.bench - a.value / a.bench)[0];
    return band ? { where: `Approaches from ${band.label.replace('-', '–')}`, you: `Finish ${Math.round(band.value)} ft away`, tour: `${Math.round(band.bench)} ft`, sample: plural(band.shots, 'shot') } : null;
  }
  if (part === 'putting') {
    const band = (data.puttBands ?? [])
      .flatMap((b) => (b.attempts >= FLOORS.make.show && b.bench != null ? [{ ...b, rate: (b.made / b.attempts) * 100, bench: b.bench }] : []))
      .map((b) => ({ ...b, extra: ((b.bench - b.rate) / 100) * b.attempts }))
      .filter((b) => b.extra > 0)
      .sort((a, b) => b.extra - a.extra)[0];
    return band ? { where: `Putts from ${band.label}`, you: `${Math.round(band.rate)}% made`, tour: `${Math.round(band.bench)}%`, sample: plural(band.attempts, 'putt') } : null;
  }
  if (part === 'short') {
    const sand = data.bench.scrambling_pct_sand;
    if (sand != null && s.sandSavePercentage != null && s.sandSaveAttempts >= FLOORS.scramble.show && s.sandSavePercentage < sand)
      return { where: 'From the sand', you: `${Math.round(s.sandSavePercentage)}% saved`, tour: `${Math.round(sand)}%`, sample: plural(s.sandSaveAttempts, 'chance') };
    return s.scramblingPercentage != null && s.scrambleAttempts >= FLOORS.scramble.show
      ? { where: 'After a missed green', you: `${Math.round(s.scramblingPercentage)}% saved`, tour: null, sample: plural(s.scrambleAttempts, 'chance') }
      : null;
  }
  if (!(s.fairwayOpportunities >= 10)) return null;
  // A side is named only on a clear lead: five misses or more that way, and at least half as many again as the other.
  const most = Math.max(s.missLeftCount, s.missRightCount);
  const miss = most >= 5 && most >= 1.5 * Math.min(s.missLeftCount, s.missRightCount) ? teeSplit(s).find((x) => x.key === (s.missLeftCount > s.missRightCount ? 'left' : 'right')) : undefined;
  return miss ? { where: `Misses go ${miss.label.toLowerCase()} most`, you: `${miss.p}% of tee shots`, tour: null, sample: plural(s.fairwayOpportunities, 'tee shot') } : null;
}

/** A rate's rounds for its glance tile; null under three rounds with a figure, where columns would show nothing but noise. */
export function glanceColumns(data: ChPlayerProfile, label: string): { bars: RoundColumn[]; max: number; mean: number | null } | null {
  const s = data.stats;
  const pick: Record<string, { of: (r: ChProfileRound) => number | null; max: number; mean: number | null | undefined }> = {
    Fairways: { of: (r) => r.fairwaysPct, max: 100, mean: s?.fairwayPercentage },
    Greens: { of: (r) => r.girPct, max: 100, mean: s?.girPercentage },
    Scrambling: { of: (r) => r.scramblePct, max: 100, mean: s?.scramblingPercentage },
  };
  const p = pick[label];
  if (!p) return null;
  const bars = columns(data.rounds, p.of);
  return bars.filter((b) => b.value != null).length >= 3 ? { bars, max: p.max, mean: p.mean ?? null } : null;
}

export interface ChanceRow {
  key: string;
  label: string;
  made: number;
  of: number;
  pct: number | null;
  needs: string | null;
}

const CHANCE_FLOOR = 10;
/** The overview card's rows. The page it opens has nothing to show while the shots are missing, so neither does the card. */
export const chances = (data: ChPlayerProfile): ChanceRow[] | null => (data.stats && !data.statsError ? chanceRows(data.extra.holeSplits) : null);

/** Hole conversions over the window's scored holes, each with its count. Null when the holes didn't load or none was scored. */
export function chanceRows(h: ChPlayerProfile['extra']['holeSplits']): ChanceRow[] | null {
  if (!h || h.parOrBetter.of === 0) return null;
  const row = (key: string, label: string, c: { made: number; of: number }): ChanceRow => ({
    key,
    label,
    made: c.made,
    of: c.of,
    pct: c.of >= CHANCE_FLOOR ? Math.round((c.made / c.of) * 100) : null,
    needs: c.of >= CHANCE_FLOOR ? null : `Needs ${CHANCE_FLOOR}, has ${c.of}`,
  });
  return [
    row('birdie', 'Birdies on greens hit', h.birdieConversion),
    row('par', 'Holes at par or better', h.parOrBetter),
    row('bounce', 'Birdies right after a bogey', h.bounceBack),
  ];
}

export interface ParRow {
  par: 3 | 4 | 5;
  toPar: number;
  /** The Tour's average on the same par, to par. */
  tour: number | null;
  holes: number;
  early: boolean;
}

export function byPar(data: ChPlayerProfile): ParRow[] | null {
  const s = data.stats;
  if (!s || data.statsError) return null;
  const rows = ([3, 4, 5] as const).flatMap((par): ParRow[] => {
    const d = s.scoringByPar?.[`par${par}`];
    if (!d || !(d.total > 0) || d.avgToPar == null) return [];
    const bench = data.bench[`scoring_par_${par}`];
    return [{ par, toPar: d.avgToPar, tour: bench == null ? null : bench - par, holes: d.total, early: sampleState('holes', d.total) === 'early' }];
  });
  return rows.length ? rows : null;
}

/** One scale for every dot and tick, zero (par) always on it, a little room at both ends. */
export function parScale(rows: ReadonlyArray<{ toPar: number; tour: number | null }>): { min: number; max: number; at: (v: number) => number } {
  const all = rows.flatMap((r) => [r.toPar, r.tour ?? 0]).concat(0);
  const min = Math.floor((Math.min(...all) - 0.05) * 4) / 4;
  const max = Math.ceil((Math.max(...all) + 0.05) * 4) / 4;
  return { min, max, at: (v) => ((v - min) / (max - min)) * 100 };
}

/** "Par 4s cost the most against the Tour, 1.9 strokes a round." Weighted by how often each par comes up; null with no Tour value. */
export function parSentence(rows: readonly ParRow[]): string | null {
  const holes = rows.reduce((a, r) => a + r.holes, 0);
  const worst = rows
    .flatMap((r) => (r.tour == null ? [] : [{ par: r.par, cost: (r.toPar - r.tour) * (r.holes / holes) * 18 }]))
    .sort((a, b) => b.cost - a.cost)[0];
  return worst && worst.cost >= 0.05 ? `Par ${worst.par}s cost the most against the Tour: ${formatFixed(worst.cost)} strokes a round.` : null;
}

export interface KindRow {
  type: 'tournament' | 'qualifier' | 'practice';
  rounds: number;
  avg: number;
  /** Strokes over (or under) the window's scoring average. */
  off: number;
}

/** The kinds of round side by side, from the figures the scoring page's own "By round type" reads; one kind alone compares with nothing and is left out. */
export function byKind(data: ChPlayerProfile): KindRow[] | null {
  const s = data.stats;
  const mean = data.win.avg;
  if (!s || data.statsError || mean == null) return null;
  const kinds: ReadonlyArray<[KindRow['type'], number | null, number]> = [
    ['tournament', s.tournamentScoringAvg, s.tournamentRounds],
    ['qualifier', s.qualifyingScoringAvg, s.qualifyingRounds],
    ['practice', s.practiceScoringAvg, s.practiceRounds],
  ];
  const rows = kinds.flatMap(([type, avg, rounds]): KindRow[] => (avg == null || !(rounds > 0) ? [] : [{ type, rounds, avg, off: avg - mean }]));
  return rows.length > 1 ? rows : null;
}

const lostOrGained = (v: number): string => `${formatFixed(Math.abs(v))} ${v < 0 ? 'lost' : 'gained'}`;
export const beforeWords = (b: { value: number; rounds: number }): string => `${lostOrGained(b.value)} a round in the ${b.rounds} earlier rounds with shots`;
export const teamWords = (v: number): string => `The team ${v < 0 ? 'loses' : 'gains'} ${formatFixed(Math.abs(v))} a round`;

export interface PartFact {
  label: string;
  value: string;
  /** Only where a Tour value over the same shots is loaded. */
  tour: string | null;
}

/** Two figures from inside a part, for the list that opens it. A rate under its floor is left out, never drawn thin; null when the figures never loaded. */
export function partFacts(data: ChPlayerProfile, part: PartId): PartFact[] | null {
  const s = data.stats;
  if (!s || data.statsError) return null;
  const rate = (label: string, kind: 'greens' | 'scramble' | 'make', value: number | null | undefined, n: number, tour: number | null = null): PartFact[] => {
    const r = lieRate(kind, value, n);
    return r.value == null || r.needs ? [] : [{ label, value: `${Math.round(r.value)}%`, tour: tour == null ? null : `${Math.round(tour)}%` }];
  };
  if (part === 'tee') {
    if (!(s.fairwayOpportunities >= 10)) return [];
    return teeSplit(s).flatMap((x): PartFact[] => (x.key === 'left' || x.key === 'right' ? [{ label: `Missed ${x.label.toLowerCase()}`, value: `${x.p}%`, tour: null }] : []));
  }
  if (part === 'approach') return [...rate('Greens from fairway', 'greens', s.girPctFromFairway, s.girCountFromFairway), ...rate('Greens from rough', 'greens', s.girPctFromRough, s.girCountFromRough)];
  if (part === 'short')
    return [...rate('Saved from sand', 'scramble', s.sandSavePercentage, s.sandSaveAttempts, data.bench.scrambling_pct_sand ?? null), ...rate('Saved inside 10 yds', 'scramble', s.scramblingPct0_10, s.scrambleCountByDistance['0_10'])];
  return (data.puttBands ?? []).slice(0, 2).flatMap((b) => rate(`Made from ${b.label}`, 'make', b.attempts ? (b.made / b.attempts) * 100 : null, b.attempts, b.bench ?? null));
}

export interface SgRoundFact {
  label: string;
  course: string;
  value: number;
}

/** The strokes gained trend's best and toughest rounds, and how many read above zero as printed; null under three rounds, as the trend is. */
export function sgRoundFacts(rounds: ChProfileRound[]): { best: SgRoundFact; worst: SgRoundFact; above: number; of: number } | null {
  const known = trendRounds(rounds, 'sg').flatMap((r): SgRoundFact[] => (r.value == null ? [] : [{ label: r.label, course: r.course ?? '', value: r.value }]));
  if (known.length < 3) return null;
  const best = known.reduce((a, b) => (b.value > a.value ? b : a));
  const worst = known.reduce((a, b) => (b.value < a.value ? b : a));
  return { best, worst, above: known.filter((r) => r.value >= 0.05).length, of: known.length };
}
