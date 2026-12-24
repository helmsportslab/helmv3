import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const { logServerError } = vi.hoisted(() => ({ logServerError: vi.fn(async (..._args: unknown[]) => undefined) }));
vi.mock('@/lib/server-error-logger', () => ({ logServerError }));

import { TOUR_STANDARDS, tourValuesByMetric, type TourKey } from '@/lib/golf/benchmarks/tour';
import { reportTourTableDrift, tourTableDifferences, type TourTableRow } from '@/lib/golf/benchmarks/tour-table-check';

const TOURS: readonly TourKey[] = ['pga', 'lpga'];

function table(change: (row: TourTableRow) => TourTableRow = (r) => r): TourTableRow[] {
  return TOURS.flatMap((tour) =>
    Object.entries(tourValuesByMetric(tour)).map(([metric_id, value]) =>
      change({ metric_id, season: '2024', tour, pga_tour_value: value }),
    ),
  );
}

const db = (result: { data: unknown; error: unknown }) =>
  ({ from: () => ({ select: async () => result }) }) as unknown as Parameters<typeof reportTourTableDrift>[0];

function sourceFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const path = join(dir, e.name);
    if (e.isDirectory()) return e.name === '__tests__' ? [] : sourceFiles(path);
    return /\.ts$/.test(e.name) && !/\.test\.ts$/.test(e.name) ? [path] : [];
  });
}

describe('one copy of the Tour numbers (CH-C31)', () => {
  beforeEach(() => logServerError.mockClear());

  it('no other module in the engine or the golf library lists the Tour putting numbers', () => {
    const own = join('src', 'lib', 'golf', 'benchmarks', 'tour.ts');
    // Old and new: three of the five in one file is a list, not a coincidence.
    const lists = [[90.5, 62.2, 35.7, 15.4, 5.5], Object.values(TOUR_STANDARDS.pga.putts)];
    const copies = ['src/lib/golf', 'src/lib/coachhelm', 'src/app/golf/actions']
      .flatMap(sourceFiles)
      .filter((path) => path !== own && !path.endsWith('.generated.ts'))
      .filter((path) => {
        const text = readFileSync(path, 'utf8');
        return lists.some((list) => list.filter((n) => new RegExp(`(?<![\\d.])${String(n).replace('.', '\\.')}(?!\\d)`).test(text)).length >= 3);
      });
    expect(copies).toEqual([]);
  });

  it('finds nothing when the table holds what the code holds, as numbers or as text', () => {
    expect(tourTableDifferences(table())).toEqual([]);
    expect(tourTableDifferences(table((r) => ({ ...r, pga_tour_value: Number(r.pga_tour_value).toFixed(2) })))).toEqual([]);
  });

  it('names the metric, the tour and both numbers when the table moved', () => {
    const moved = table((r) => (r.tour === 'pga' && r.metric_id === 'putts_made_3_5ft_pct' ? { ...r, pga_tour_value: 90 } : r));
    expect(tourTableDifferences(moved)).toEqual([{ tour: 'pga', metricId: 'putts_made_3_5ft_pct', code: 88.03, table: 90 }]);
  });

  it('compares with the newest season, and skips a metric with no row or no value', () => {
    const rows: TourTableRow[] = [
      { metric_id: 'gir_pct', season: '2025', tour: 'pga', pga_tour_value: 67 },
      { metric_id: 'gir_pct', season: '2024', tour: 'pga', pga_tour_value: 66.75 },
      { metric_id: 'scoring_par_3', season: '2024', tour: 'pga', pga_tour_value: null },
    ];
    expect(tourTableDifferences(rows)).toEqual([{ tour: 'pga', metricId: 'gir_pct', code: 66.75, table: 67 }]);
  });

  it('logs one line when they differ, none when they match, and never throws', async () => {
    await reportTourTableDrift(db({ data: table(), error: null }));
    expect(logServerError).not.toHaveBeenCalled();

    await reportTourTableDrift(db({ data: [{ metric_id: 'gir_pct', season: '2024', tour: 'pga', pga_tour_value: 70 }], error: null }));
    expect(logServerError).toHaveBeenCalledTimes(1);
    expect(logServerError.mock.calls[0]![0]).toContain('pga gir_pct: code 66.75, table 70');

    await expect(reportTourTableDrift(db({ data: null, error: { message: 'no' } }))).resolves.toBeUndefined();
    await expect(reportTourTableDrift({} as Parameters<typeof reportTourTableDrift>[0])).resolves.toBeUndefined();
  });
});
