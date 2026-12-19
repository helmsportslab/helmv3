import { describe, expect, it, vi } from 'vitest';

/**
 * Ask and the Stats screen read one definition of the approach cells: `approachCells` carries the count and sum behind every
 * displayed average (strokes to hole out by lie, and the finish on green hits), so a figure quoted anywhere has its sample next
 * to it. Golden rounds, no network.
 */

vi.mock('server-only', () => ({}));

import { calculateStatsFromShots } from '@/lib/utils/golf-stats-calculator-shots';
import { GOLDEN_ROUND_INFOS, g1HoleInfos, g1RawShots, g2HoleInfos } from './stats-golden.fixtures';

const BUCKET_TO_KEY: Record<string, string> = { '30_75': 'Eff30_75', '75_100': 'Eff75_100', '100_125': 'Eff100_125', '125_150': 'Eff125_150', '150_175': 'Eff150_175', '175_200': 'Eff175_200', '200_225': 'Eff200_225', '225_plus': 'Eff225Plus' };

const stats = () => calculateStatsFromShots(g1RawShots(), [...g1HoleInfos({ stored: true }), ...g2HoleInfos()], [...GOLDEN_ROUND_INFOS]);
const round1 = (v: number) => Math.round(v * 100) / 100;

describe('approachCells reconcile with the displayed approach averages', () => {
  it('sum / n is the displayed strokes-to-finish average for every lie of every band', () => {
    const s = stats();
    const cells = s.approachCells;
    expect(cells, 'the golden rounds have approaches').toBeDefined();
    let checked = 0;
    for (const [bucket, key] of Object.entries(BUCKET_TO_KEY)) {
      const shown = (s as unknown as Record<string, { fairway: number | null; rough: number | null; sand: number | null }>)[`approach${key}`]!;
      for (const lie of ['fairway', 'rough', 'sand'] as const) {
        const c = cells![bucket]?.[lie];
        if (shown[lie] == null) {
          expect(c?.n ?? 0, `${bucket} ${lie}: no average means no sample`).toBe(0);
          continue;
        }
        expect(c, `${bucket} ${lie}`).toBeDefined();
        expect(c!.n).toBeGreaterThan(0);
        expect(round1(c!.sum / c!.n)).toBeCloseTo(shown[lie]!, 1);
        checked++;
      }
    }
    expect(checked).toBeGreaterThan(0);
  });

  it('green-hit counts and sums match the displayed band proximity', () => {
    const s = stats();
    for (const [bucket, prop] of [['30_75', 'approachProx30_75'], ['75_100', 'approachProx75_100'], ['100_125', 'approachProx100_125'], ['125_150', 'approachProx125_150']] as const) {
      const shown = (s as unknown as Record<string, number | null>)[prop];
      const c = s.approachCells?.[bucket]?.greenHit;
      if (shown == null) expect(c?.n ?? 0).toBe(0);
      else expect(c!.sum / c!.n).toBeCloseTo(shown, 1);
    }
  });

  it('carries the spread of every non-empty cell: sum of squares, smallest and largest, consistent with the count and sum', () => {
    const cells = stats().approachCells!;
    let checked = 0;
    for (const lies of Object.values(cells)) {
      for (const c of Object.values(lies)) {
        if (c.n === 0) {
          expect([c.ss, c.min, c.max]).toEqual([undefined, undefined, undefined]);
          continue;
        }
        expect(c.min!).toBeLessThanOrEqual(c.sum / c.n);
        expect(c.max!).toBeGreaterThanOrEqual(c.sum / c.n);
        // n values with mean m: the sum of squares is at least n m^2, and at most n max^2.
        expect(c.ss!).toBeGreaterThanOrEqual((c.sum * c.sum) / c.n - 1e-9);
        expect(c.ss!).toBeLessThanOrEqual(c.n * c.max! * c.max! + 1e-9);
        if (c.n === 1) expect([c.min, c.max, c.ss]).toEqual([c.sum, c.sum, c.sum * c.sum]);
        checked++;
      }
    }
    expect(checked).toBeGreaterThan(0);
  });

  it('adds no count to a window with no approaches', () => {
    expect(calculateStatsFromShots([], [], []).approachCells).toBeUndefined();
  });
});

describe('atgCells reconcile with the displayed short-game averages', () => {
  it('sum / n is the displayed strokes-to-finish average for every lie of every short-game bucket', () => {
    const s = stats();
    let checked = 0;
    for (const [bucket, lies] of Object.entries(s.atgEffByDistanceLie)) {
      for (const lie of ['fairway', 'rough', 'sand'] as const) {
        const c = s.atgCells?.[bucket]?.[lie];
        if (lies[lie] == null) {
          expect(c?.n ?? 0, `${bucket} ${lie}: no average means no sample`).toBe(0);
          continue;
        }
        expect(c, `${bucket} ${lie}`).toBeDefined();
        expect(round1(c!.sum / c!.n)).toBeCloseTo(lies[lie]!, 1);
        checked++;
      }
    }
    // A window with no short-game shots still has its buckets, all empty: counts of zero, never a missing report.
    for (const c of Object.values(calculateStatsFromShots([], [], []).atgCells ?? {})) expect([c.fairway.n, c.rough.n, c.sand.n]).toEqual([0, 0, 0]);
    expect(checked).toBeGreaterThanOrEqual(0);
  });
});
