import { describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

import { calculateStatsFromShots } from '@/lib/utils/golf-stats-calculator-shots';
import { GOLDEN_ROUND_INFOS, g1HoleInfos, g1RawShots, g2HoleInfos } from '@/clubhouse/__tests__/stats-golden.fixtures';
import { distanceMeasurements, distanceReportOf } from '../distance-report';

const stats0 = () => calculateStatsFromShots(g1RawShots(), [...g1HoleInfos({ stored: true }), ...g2HoleInfos()], [...GOLDEN_ROUND_INFOS]);
const scope = { entity: { kind: 'player', id: 'syn', label: 'Synthetic Golfer' } as never, window_start: '2026-01-01', window_end: '2026-02-01' };

describe('distanceReportOf', () => {
  it('quotes the screen: every cell is the calculator average with its own count', () => {
    const s = stats0();
    const report = distanceReportOf(s);
    expect(report.rows.map((r) => r.band)).toEqual(['50–75', '>75–100', '>100–125', '>125–150']);
    for (const row of report.rows) {
      const shown = (s as unknown as Record<string, { fairway: number | null; rough: number | null; sand: number | null }>)[`approachEff${row.from_yards === 50 ? '30_75' : `${row.from_yards}_${row.to_yards}`}`]!;
      for (const lie of ['fairway', 'rough', 'sand'] as const) {
        expect(row.strokes[lie].value).toBe(shown[lie] == null ? null : shown[lie]);
        if (shown[lie] == null) expect(row.strokes[lie].n).toBe(0);
        else expect(row.strokes[lie].n).toBeGreaterThan(0);
      }
    }
  });

  it('a window with no approaches reports empty cells, not zeros, and still states its limits', () => {
    const report = distanceReportOf(calculateStatsFromShots([], [], []));
    for (const r of report.rows) {
      expect(r.proximity_green_hit).toEqual({ value: null, n: 0 });
      expect(Object.values(r.strokes).every((c) => c.value === null && c.n === 0)).toBe(true);
    }
    expect(report.limitations.length).toBeGreaterThan(0);
    expect(distanceMeasurements(report, scope)).toEqual([]);
  });

  it('every measurement carries the sample of its cell', () => {
    const report = distanceReportOf(stats0());
    const ms = distanceMeasurements(report, scope);
    expect(ms.length).toBeGreaterThan(0);
    for (const m of ms) expect(m.sample_size).toBeGreaterThan(0);
  });

  it('carries the short-game rows in the screen’s own buckets, with the sample beside each', () => {
    const withShort = { ...stats0(), atgEffByDistanceLie: { '0_10': { fairway: 2.1, rough: 2.4, sand: null }, '10_20': { fairway: 2.3, rough: null, sand: null }, '20_30': { fairway: null, rough: null, sand: null } }, atgCells: { '0_10': { fairway: { n: 8, sum: 16.8 }, rough: { n: 5, sum: 12 }, sand: { n: 0, sum: 0 } }, '10_20': { fairway: { n: 3, sum: 6.9 }, rough: { n: 0, sum: 0 }, sand: { n: 0, sum: 0 } }, '20_30': { fairway: { n: 0, sum: 0 }, rough: { n: 0, sum: 0 }, sand: { n: 0, sum: 0 } } } };
    const report = distanceReportOf(withShort);
    expect(report.short_game.map((r) => r.band)).toEqual(['0–10', '10–20', '20–50']);
    expect(report.short_game[0]!.strokes.fairway).toEqual({ value: 2.1, n: 8 });
    expect(report.short_game[0]!.strokes.sand).toEqual({ value: null, n: 0 });
    const ms = distanceMeasurements(report, scope);
    expect(ms.find((m) => m.metric_id === 'strokes_to_finish_short_0_10_fairway')).toMatchObject({ value: 2.1, sample_size: 8 });
    expect(ms.some((m) => m.metric_id.includes('short_20_50'))).toBe(false);
  });
});
