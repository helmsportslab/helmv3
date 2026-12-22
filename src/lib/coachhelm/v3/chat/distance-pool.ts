import { safeAverage } from '@/lib/utils/golf-stats-calculator-shots';
import { DISTANCE_BANDS, DISTANCE_LIES, SHORT_BANDS, distanceReportOf } from './distance-report';
import type { DistanceStats } from './screen-loaders';

/**
 * Several players' strokes-to-hole-out cells as one team's. The Stats calculator says what a shot counts as and keeps each cell's count,
 * sum, sum of squares, smallest and largest value; those add up exactly, so a pooled average is the one the calculator gives over
 * everyone's shots together (`distance-pool.test.ts` runs both). Nothing here decides which shot belongs in which cell.
 * Pure: no database, no model.
 */

type ApproachCells = NonNullable<DistanceStats['approachCells']>;
type ShortCells = NonNullable<DistanceStats['atgCells']>;
type Cell = ApproachCells[string]['fairway'];

function add(cells: ReadonlyArray<Cell | undefined>): Cell {
  const some = cells.filter((c): c is Cell => !!c && c.n > 0);
  const out: Cell = { n: some.reduce((t, c) => t + c.n, 0), sum: some.reduce((t, c) => t + c.sum, 0) };
  // The spread is the pool's only when every cell in it kept its own.
  if (some.length && some.every((c) => c.ss !== undefined && c.min !== undefined && c.max !== undefined)) {
    out.ss = some.reduce((t, c) => t + (c.ss as number), 0);
    out.min = Math.min(...some.map((c) => c.min as number));
    out.max = Math.max(...some.map((c) => c.max as number));
  }
  return out;
}

/** Can this read be pooled? A read made before the counts existed has averages and nothing to weigh them by. */
export const canPool = (stats: DistanceStats): boolean => distanceReportOf(stats).counts_available;

export function poolDistance(parts: readonly DistanceStats[]): DistanceStats {
  const approachCells: ApproachCells = {};
  for (const bucket of new Set(parts.flatMap((p) => Object.keys(p.approachCells ?? {})))) {
    const of = (k: 'fairway' | 'rough' | 'sand' | 'greenHit') => add(parts.map((p) => p.approachCells?.[bucket]?.[k]));
    approachCells[bucket] = { fairway: of('fairway'), rough: of('rough'), sand: of('sand'), greenHit: of('greenHit') };
  }
  const atgCells: ShortCells = {};
  for (const bucket of new Set(parts.flatMap((p) => Object.keys(p.atgCells ?? {})))) {
    const of = (k: 'fairway' | 'rough' | 'sand') => add(parts.map((p) => p.atgCells?.[bucket]?.[k]));
    atgCells[bucket] = { fairway: of('fairway'), rough: of('rough'), sand: of('sand') };
  }
  const average = (c: Cell | undefined) => (c ? safeAverage(c.sum, c.n) : null);
  const byLie = (c: { fairway: Cell; rough: Cell; sand: Cell } | undefined) => ({ fairway: average(c?.fairway), rough: average(c?.rough), sand: average(c?.sand) });
  const holes: NonNullable<DistanceStats['approachCellHoles']> = {};
  for (const bucket of new Set(parts.flatMap((p) => Object.keys(p.approachCellHoles ?? {})))) {
    const of = (k: 'fairway' | 'rough' | 'sand') => parts.flatMap((p) => p.approachCellHoles?.[bucket]?.[k] ?? []);
    holes[bucket] = { fairway: of('fairway'), rough: of('rough'), sand: of('sand') };
  }
  return {
    ...Object.fromEntries(DISTANCE_BANDS.flatMap((b) => [[b.eff, byLie(approachCells[b.key])], [b.prox, average(approachCells[b.key]?.greenHit)]])),
    atgEffByDistanceLie: Object.fromEntries(Object.entries(atgCells).map(([bucket, c]) => [bucket, byLie(c)])),
    ...(Object.keys(approachCells).length ? { approachCells } : {}),
    ...(Object.keys(atgCells).length ? { atgCells } : {}),
    ...(Object.keys(holes).length ? { approachCellHoles: holes, approachCellRounds: Object.assign({}, ...parts.map((p) => p.approachCellRounds ?? {})) } : {}),
  };
}

/** How many of the table's shots one read holds: approaches of 50 to 150 yards, and shots from around the green. */
export function shotsIn(stats: DistanceStats): { approaches: number; short_game: number } {
  const count = (cells: Record<string, { fairway: Cell; rough: Cell; sand: Cell }> | undefined, keys: readonly string[]) => keys.reduce((t, k) => t + DISTANCE_LIES.reduce((n, l) => n + (cells?.[k]?.[l].n ?? 0), 0), 0);
  return { approaches: count(stats.approachCells, DISTANCE_BANDS.map((b) => b.key)), short_game: count(stats.atgCells, SHORT_BANDS.map((b) => b.key)) };
}
