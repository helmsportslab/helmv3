import { describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

import { calculateStatsFromShots } from '@/lib/utils/golf-stats-calculator-shots';
import { GOLDEN_ROUND_INFOS, g1HoleInfos, g1RawShots, g2HoleInfos } from '@/clubhouse/__tests__/stats-golden.fixtures';
import { CELL_HOLES_CAP, cellHolesLines, cellHolesOf, type CellHoles } from '../distance-cell';
import { DISTANCE_BANDS, DISTANCE_LIES } from '../distance-report';
import type { DistanceStats } from '../screen-loaders';

const golden = () => calculateStatsFromShots(g1RawShots(), [...g1HoleInfos({ stored: true }), ...g2HoleInfos()], [...GOLDEN_ROUND_INFOS]);
const synth = (strokes: number[]): DistanceStats => ({
  approachCells: { '125_150': { fairway: { n: 0, sum: 0 }, rough: { n: strokes.length, sum: strokes.reduce((a, x) => a + x, 0) }, sand: { n: 0, sum: 0 }, greenHit: { n: 0, sum: 0 } } },
  approachCellHoles: { '125_150': { fairway: [], rough: strokes.map((s, i) => ({ r: `r${i % 3}`, h: i + 1, s })), sand: [] } },
  approachCellRounds: { r0: { date: '2026-10-01', course: 'Synthetic GC' }, r1: { date: '2026-10-08', course: 'Synthetic GC' }, r2: { date: '2026-10-15', course: null } },
});
const ok = (r: ReturnType<typeof cellHolesOf>): CellHoles => {
  if ('error' in r) throw new Error(r.error);
  return r;
};

describe('the holes behind a cell are the cell', () => {
  it('on the golden rounds, every non-empty cell lists holes whose strokes are exactly the count and sum the Stats page averages', () => {
    const s = golden();
    let checked = 0;
    for (const b of DISTANCE_BANDS) {
      for (const lie of DISTANCE_LIES) {
        const c = ok(cellHolesOf(s, { from_yards: b.from_yards, to_yards: b.to_yards, lie }));
        const cell = s.approachCells?.[b.bucket]?.[lie];
        expect(c.n).toBe(cell?.n ?? 0);
        if (!c.n) continue;
        expect(c.reconciles).toBe(true);
        expect(c.holes.length + c.more).toBe(c.n);
        if (!c.more) expect(c.holes.reduce((a, h) => a + h.strokes, 0)).toBeCloseTo(cell!.sum, 9);
        expect(c.holes.every((h) => h.round_id && h.date && h.hole >= 1)).toBe(true);
        checked++;
      }
    }
    expect(checked).toBeGreaterThan(0);
  });
});

describe('listing a cell', () => {
  it('worst first, with the round, course and hole, and says what the number does not say', () => {
    const c = ok(cellHolesOf(synth([3, 5, 4, 4]), { from_yards: 125, to_yards: 150, lie: 'rough' }));
    expect(c.holes.map((h) => h.strokes)).toEqual([5, 4, 4, 3]);
    expect(c).toMatchObject({ band: '>125–150', n: 4, mean: 4, more: 0, reconciles: true });
    const text = cellHolesLines(c).join('\n');
    expect(text).toMatch(/The 4 holes behind >125–150 yards from the rough \(average 4 strokes/);
    expect(text).toMatch(/2026-10-08, Synthetic GC, hole 2: 5 strokes/);
    expect(text).toMatch(/does not say why/);
  });

  it('caps a long list and counts the rest', () => {
    const c = ok(cellHolesOf(synth(Array.from({ length: CELL_HOLES_CAP + 7 }, (_, i) => 3 + (i % 3))), { from_yards: 125, to_yards: 150, lie: 'rough' }));
    expect(c.holes).toHaveLength(CELL_HOLES_CAP);
    expect(c.more).toBe(7);
    expect(cellHolesLines(c).join('\n')).toMatch(/and 7 more/);
  });

  it('a read made before holes were kept lists none and says so rather than inventing them', () => {
    const { approachCellHoles: _h, approachCellRounds: _r, ...old } = synth([3, 4, 5]);
    void _h; void _r;
    const c = ok(cellHolesOf(old, { from_yards: 125, to_yards: 150, lie: 'rough' }));
    expect(c).toMatchObject({ reconciles: false, holes: [] });
    expect(cellHolesLines(c).join('\n')).toMatch(/were not part of this read/);
  });

  it('holes that do not add up to the cell are not presented as it', () => {
    const bad = synth([3, 4, 5]);
    bad.approachCellHoles!['125_150']!.rough.pop();
    expect(ok(cellHolesOf(bad, { from_yards: 125, to_yards: 150, lie: 'rough' })).reconciles).toBe(false);
  });

  it('an empty cell is empty, and a row that does not exist is an error naming the rows', () => {
    expect(cellHolesLines(ok(cellHolesOf(synth([3]), { from_yards: 125, to_yards: 150, lie: 'sand' })))[0]).toMatch(/No holes are counted/);
    expect(cellHolesOf(synth([3]), { from_yards: 10, to_yards: 20, lie: 'rough' })).toEqual({ error: expect.stringMatching(/rows are 50 to 75, 75 to 100/) });
  });
});
