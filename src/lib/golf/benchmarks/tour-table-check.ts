/**
 * Does the code's one copy of the Tour numbers still match the live table?
 *
 * `TOUR_STANDARDS` mirrors `golf_pga_standards`. The table can change without a
 * deploy: it did on 2026-11-16, and for five weeks CoachHelm's sentences and
 * costs used the old numbers while the bars beside them used the new ones
 * (CH-C31). The nightly standing refresh runs this and logs any difference.
 */
import type { SupabaseClient } from '@supabase/supabase-js';
import { logServerError } from '@/lib/server-error-logger';
import { describeError } from '@/lib/utils/describe-error';
import { tourValuesByMetric, type TourKey } from './tour';

export interface TourTableRow {
  metric_id: string;
  season: string;
  tour: string;
  /** Postgres `numeric`: a number, or a string over some drivers. */
  pga_tour_value: number | string | null;
}

export interface TourTableDifference {
  tour: TourKey;
  metricId: string;
  code: number;
  table: number;
}

/** Every metric whose newest row holds another value than the code. A metric with no row is not a difference. */
export function tourTableDifferences(rows: readonly TourTableRow[]): TourTableDifference[] {
  const out: TourTableDifference[] = [];
  for (const tour of ['pga', 'lpga'] as const) {
    const newest = new Map<string, TourTableRow>();
    for (const row of rows) {
      if (row.tour !== tour || row.pga_tour_value === null) continue;
      const seen = newest.get(row.metric_id);
      if (!seen || row.season > seen.season) newest.set(row.metric_id, row);
    }
    for (const [metricId, code] of Object.entries(tourValuesByMetric(tour))) {
      const row = newest.get(metricId);
      if (!row) continue;
      const table = Number(row.pga_tour_value);
      if (Number.isFinite(table) && Math.abs(table - code) > 0.0001) out.push({ tour, metricId, code, table });
    }
  }
  return out;
}

/** Reads the table, compares, logs what differs. Never throws. */
export async function reportTourTableDrift(supabase: Pick<SupabaseClient, 'from'>): Promise<void> {
  const action = 'golf.tourTableCheck';
  try {
    const { data, error } = await supabase
      .from('golf_pga_standards')
      .select('metric_id, season, tour, pga_tour_value');
    if (error) {
      await logServerError(`Tour table check could not read golf_pga_standards: ${describeError(error)}`, { action }, 'warning');
      return;
    }
    const different = tourTableDifferences((data ?? []) as TourTableRow[]);
    if (different.length === 0) return;
    const list = different.map((d) => `${d.tour} ${d.metricId}: code ${d.code}, table ${d.table}`).join('; ');
    await logServerError(
      `The Tour numbers in code differ from golf_pga_standards. Update src/lib/golf/benchmarks/tour.ts. ${list}`,
      { action },
    );
  } catch (err) {
    await logServerError(`Tour table check failed: ${describeError(err)}`, { action }, 'warning');
  }
}
