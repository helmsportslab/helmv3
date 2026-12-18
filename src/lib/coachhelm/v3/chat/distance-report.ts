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

export interface DistanceReport {
  /** Names the definition so it can never be mistaken for strokes gained or for an all-attempts view. */
  definition: 'strokes_to_hole_out_by_lie_and_distance';
  rows: DistanceRow[];
  /** False when the stats read carries no counts (made before `approachCells` existed): averages are shown, samples are not claimed. */
  counts_available: boolean;
  /** The calculator keeps no count for short-game cells yet, so the report says so instead of showing them without one. */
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
  return {
    definition: 'strokes_to_hole_out_by_lie_and_distance',
    rows,
    counts_available: counted,
    limitations: [
      'Strokes to finish count every stroke from the approach to the hole, penalties included; the approach is the shot the calculator selects, not every swing.',
      'Unknown approach lies are counted as fairway, and a par 3 tee shot as fairway, as the Stats screen counts them.',
      'Proximity is on green hits only. A miss is not in it, and a holed shot is zero feet.',
      'Short-game cells are not in this report: the calculator keeps no count for them yet.',
      ...(counted ? [] : ['The shot counts behind these averages were not part of this read, so no sample size is stated; treat small bands with care.']),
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
  return out;
}
