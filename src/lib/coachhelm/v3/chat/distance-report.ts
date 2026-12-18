import { readFigure, type Measurement } from './provenance';
import type { DistanceStats } from './screen-loaders';

/**
 * The Stats screen's "Strokes to hole out" table as a typed report: strokes to finish by starting distance and lie, and the finish
 * on green hits, each cell with its sample. Every value is the calculator's own displayed average (`approachEff*` and
 * `approachProx*`), and every count is `approachCells`, read from the same arrays, so Ask can only quote what the screen shows.
 * Pure: no database, no model. The window is whatever rounds `calculateStatsFromShots` was given.
 */

export type DistanceLie = 'fairway' | 'rough' | 'sand';
export const DISTANCE_LIES: readonly DistanceLie[] = ['fairway', 'rough', 'sand'];

/** The calculator's approach bands through 150 yards, in the screen's words ('30_75' is the 50 to 75 yard band: legacy key). */
export const DISTANCE_BANDS = [
  { bucket: '30_75', label: '50–75', from_yards: 50, to_yards: 75, eff: 'approachEff30_75', prox: 'approachProx30_75' },
  { bucket: '75_100', label: '>75–100', from_yards: 75, to_yards: 100, eff: 'approachEff75_100', prox: 'approachProx75_100' },
  { bucket: '100_125', label: '>100–125', from_yards: 100, to_yards: 125, eff: 'approachEff100_125', prox: 'approachProx100_125' },
  { bucket: '125_150', label: '>125–150', from_yards: 125, to_yards: 150, eff: 'approachEff125_150', prox: 'approachProx125_150' },
] as const;

/** The calculator's short-game (around the green) buckets in the screen's words: its '20_30' key is the 20 to 50 yard row. */
export const SHORT_BANDS = [
  { bucket: '0_10', label: '0–10', from_yards: 0, to_yards: 10 },
  { bucket: '10_20', label: '10–20', from_yards: 10, to_yards: 20 },
  { bucket: '20_30', label: '20–50', from_yards: 20, to_yards: 50 },
] as const;

export interface DistanceCellRead {
  /** The displayed average; null when the cell has no observation. */
  value: number | null;
  /** Observations behind it. 0 with a null value: nothing was logged, which is not a zero. Null: the average is the page's but this read kept no count. */
  n: number | null;
}

export interface DistanceRow {
  band: string;
  from_yards: number;
  to_yards: number;
  strokes: Record<DistanceLie, DistanceCellRead>;
  /** Feet left on green hits (a holed shot counts as 0). Misses are not in it. */
  proximity_green_hit: DistanceCellRead;
}

export interface ShortRow {
  band: string;
  from_yards: number;
  to_yards: number;
  strokes: Record<DistanceLie, DistanceCellRead>;
}

export interface DistanceReport {
  /** Names the definition so it can never be mistaken for strokes gained or for an all-attempts view. */
  definition: 'strokes_to_hole_out_by_lie_and_distance';
  rows: DistanceRow[];
  /** Strokes to hole out from around the green, by distance and lie, each with its shots (the Stats page's short-game table). */
  short_game: ShortRow[];
  /** False when the stats read carries no counts (made before `approachCells` existed): averages are shown, samples are not claimed. */
  counts_available: boolean;
  /** What the table does and does not count, so no answer states more than the screen does. */
  limitations: string[];
}

const cellRead = (value: number | null | undefined, n: number | undefined, counted: boolean): DistanceCellRead =>
  counted ? { value: n ? (value ?? null) : null, n: n ?? 0 } : { value: value ?? null, n: null };

export function distanceReportOf(stats: DistanceStats): DistanceReport {
  const anyValue = DISTANCE_BANDS.some((b) => {
    const eff = (stats as Record<string, Record<DistanceLie, number | null> | undefined>)[b.eff];
    return (stats as Record<string, number | null | undefined>)[b.prox] != null || DISTANCE_LIES.some((l) => eff?.[l] != null);
  });
  // No cells and no average is an empty window (every count is 0); no cells beside an average is a read made before counts existed.
  const counted = stats.approachCells !== undefined || !anyValue;
  const cells = stats.approachCells ?? {};
  const rows = DISTANCE_BANDS.map((b): DistanceRow => {
    const eff = (stats as unknown as Record<string, Record<DistanceLie, number | null> | undefined>)[b.eff];
    const prox = (stats as unknown as Record<string, number | null | undefined>)[b.prox];
    const c = cells[b.bucket];
    return {
      band: b.label,
      from_yards: b.from_yards,
      to_yards: b.to_yards,
      strokes: {
        fairway: cellRead(eff?.fairway, c?.fairway.n, counted),
        rough: cellRead(eff?.rough, c?.rough.n, counted),
        sand: cellRead(eff?.sand, c?.sand.n, counted),
      },
      proximity_green_hit: cellRead(prox, c?.greenHit.n, counted),
    };
  });
  const atg = stats.atgEffByDistanceLie ?? {};
  const atgAny = SHORT_BANDS.some((b) => DISTANCE_LIES.some((l) => atg[b.bucket]?.[l] != null));
  const atgCounted = stats.atgCells !== undefined || !atgAny;
  const short_game = SHORT_BANDS.map((b): ShortRow => ({
    band: b.label,
    from_yards: b.from_yards,
    to_yards: b.to_yards,
    strokes: Object.fromEntries(DISTANCE_LIES.map((l) => [l, cellRead(atg[b.bucket]?.[l], stats.atgCells?.[b.bucket]?.[l].n, atgCounted)])) as Record<DistanceLie, DistanceCellRead>,
  }));
  return {
    definition: 'strokes_to_hole_out_by_lie_and_distance',
    rows,
    short_game,
    counts_available: counted && atgCounted,
    limitations: [
      'Strokes to finish count every stroke from the approach to the hole, penalties included; the approach is the shot the calculator selects, not every swing.',
      'Unknown approach lies are counted as fairway, and a par 3 tee shot as fairway, as the Stats screen counts them.',
      'Proximity is on green hits only. A miss is not in it, and a holed shot is zero feet.',
      'The short-game rows are strokes to hole out from a chip or pitch, by the distance bucket and lie the Stats screen uses.',
      ...(counted && atgCounted ? [] : ['The shot counts behind these averages were not part of this read, so no sample size is stated; treat small bands with care.']),
    ],
  };
}

type Scope = { entity: Measurement['entity']; window_start: string | null; window_end: string | null };

/** The report's cells as measurements, each with its sample, so a claim in an answer can be checked against exactly that cell. */
export function distanceMeasurements(report: DistanceReport, scope: Scope): Measurement[] {
  const out: Measurement[] = [];
  for (const r of report.rows) {
    const id = `${r.from_yards}_${r.to_yards}`;
    for (const lie of DISTANCE_LIES) {
      const c = r.strokes[lie];
      if (c.value == null || c.n == null) continue;
      out.push(readFigure({ metric_id: `strokes_to_finish_${id}_${lie}`, metric_label: `Strokes to finish from ${r.band} yards, ${lie}`, unit: 'strokes', value: c.value, ...scope, sample_size: c.n, sample_unit: 'attempts', direction: 'lower_better', source: 'shots', method: 'stats_calculator_approach_efficiency' }));
    }
    if (r.proximity_green_hit.value != null && r.proximity_green_hit.n != null) {
      out.push(readFigure({ metric_id: `proximity_green_hit_${id}`, metric_label: `Feet left on green hits from ${r.band} yards`, unit: 'feet', value: r.proximity_green_hit.value, ...scope, sample_size: r.proximity_green_hit.n, sample_unit: 'shots', direction: 'lower_better', source: 'shots', method: 'stats_calculator_approach_proximity_green_hit' }));
    }
  }
  for (const r of report.short_game) {
    const id = `short_${r.from_yards}_${r.to_yards}`;
    for (const lie of DISTANCE_LIES) {
      const c = r.strokes[lie];
      if (c.value == null || c.n == null) continue;
      out.push(readFigure({ metric_id: `strokes_to_finish_${id}_${lie}`, metric_label: `Strokes to finish from ${r.band} yards around the green, ${lie}`, unit: 'strokes', value: c.value, ...scope, sample_size: c.n, sample_unit: 'attempts', direction: 'lower_better', source: 'shots', method: 'stats_calculator_short_game_efficiency' }));
    }
  }
  return out;
}
