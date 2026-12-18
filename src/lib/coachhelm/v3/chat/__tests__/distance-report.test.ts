import { describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

import { calculateStatsFromShots } from '@/lib/utils/golf-stats-calculator-shots';
import { GOLDEN_ROUND_INFOS, g1HoleInfos, g1RawShots, g2HoleInfos } from '@/clubhouse/__tests__/stats-golden.fixtures';
import { distanceMeasurements, distanceReportOf } from '../distance-report';

const stats = () => calculateStatsFromShots(g1RawShots(), [...g1HoleInfos({ stored: true }), ...g2HoleInfos()], [...GOLDEN_ROUND_INFOS]);
const scope = { entity: { kind: 'player', id: 'syn', label: 'Synthetic Golfer' } as never, window_start: '2026-01-01', window_end: '2026-02-01' };

describe('distanceReportOf', () => {
  it('quotes the screen: every cell is the calculator average with its own count', () => {
    const s = stats();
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
    const report = distanceReportOf(stats());
    const ms = distanceMeasurements(report, scope);
    expect(ms.length).toBeGreaterThan(0);
    for (const m of ms) expect(m.sample_size).toBeGreaterThan(0);
  });
});
