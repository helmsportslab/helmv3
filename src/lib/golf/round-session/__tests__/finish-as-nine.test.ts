import { describe, expect, it } from 'vitest';
import type { HoleStats, ShotRecord } from '@/lib/types/golf';
import { finishedNine } from '../finish-as-nine';

const holes = (n: number) => Array.from({ length: n }, (_, i) => ({ number: i + 1, par: 4 }));
const shots = (n: number) => Array.from({ length: n }, (_, i) => ({ shotNumber: i + 1 })) as unknown as ShotRecord[];
const stat = (holeNumber: number, score = 5) => ({ holeNumber, par: 4, yardage: 400, score, putts: 2, shots: shots(score) }) as unknown as HoleStats;
/** Sparse, by position, as the engines keep them. */
function card(numbers: number[], score = 5) {
  const out: HoleStats[] = [];
  for (const n of numbers) out[n - 1] = stat(n, score);
  return out;
}
const run = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, i) => from + i);

describe('finishedNine (RND-C17)', () => {
  it('nine of 18 scored: the front nine, its strokes and its score to par', () => {
    const nine = finishedNine(holes(18), card(run(1, 9)), {});
    expect(nine).toMatchObject({ first: 1, strokes: 45, toPar: 9, leftOut: [] });
    expect(nine!.holes.map((h) => h.holeNumber)).toEqual(run(1, 9));
  });

  it('a round that started on 10 posts its back nine, numbered 1 to 9 as every nine-hole round is', () => {
    const nine = finishedNine(holes(18), card(run(10, 18)), {});
    expect(nine!.first).toBe(10);
    expect(nine!.holes.map((h) => h.holeNumber)).toEqual(run(1, 9));
    expect(nine!.holes[0]!.shots).toHaveLength(5);
  });

  it('names the holes it leaves out: the scored ones, and the one with shots so far', () => {
    expect(finishedNine(holes(18), card(run(1, 11)), { 11: shots(2), 12: [] })!.leftOut).toEqual([10, 11, 12]);
  });

  it.each([
    ['eight holes', 18, run(1, 8)],
    ['nine holes that are not a front or a back nine', 18, run(5, 13)],
    ['every hole', 18, run(1, 18)],
    ['a round that is nine holes already', 9, run(1, 9)],
  ])('no offer with %s', (_name, count, numbers) => {
    expect(finishedNine(holes(count as number), card(numbers as number[]), {})).toBeNull();
  });

  it('leaves the round it was given as it was', () => {
    const stats = card(run(10, 18));
    finishedNine(holes(18), stats, {});
    expect(stats[9]!.holeNumber).toBe(10);
  });
});
