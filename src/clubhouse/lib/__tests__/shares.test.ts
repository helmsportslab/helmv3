import { describe, expect, it } from 'vitest';
import { roundShares, roundAround } from '../shares';

const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);

describe('roundShares', () => {
  it('rounds a split so it adds to exactly 100 (Braeden: Left 20.4, Fairway 60.2, Right 19.4 read 20 + 60 + 19)', () => {
    const r = roundShares([20.4, 60.2, 19.4]);
    expect(sum(r)).toBe(100);
    expect(r).toEqual([21, 60, 19]);
  });

  it('gives the spare point to the largest remainder, thirds included', () => {
    expect(roundShares([1, 1, 1])).toEqual([34, 33, 33]);
  });

  it('takes counts as well as percentages', () => {
    expect(sum(roundShares([12, 11, 25, 21, 13, 6, 8, 3, 3]))).toBe(100);
  });

  it('leaves an empty split empty', () => {
    expect(roundShares([0, 0])).toEqual([0, 0]);
    expect(roundShares([])).toEqual([]);
  });
});

describe('roundAround', () => {
  it('keeps the headline share as its own rounding and fits the others round it, adding to 100', () => {
    // 17 of 28 fairways is 61; 3 left, 3 right and 5 with no side share the other 39.
    const r = roundAround(17, [3, 3], 28);
    expect(r.lead).toBe(61);
    expect(r.lead + r.others.reduce((a, b) => a + b, 0) + r.rest).toBe(100);
    expect(r.rest).toBeGreaterThan(r.others[0]!);
  });

  it('rounds parts of a whole so they add to 100', () => {
    // 118 drives: 24 left, 71 fairway, 23 right; 20 + 60 + 19 would read 99.
    const r = roundAround(71, [24, 23], 118);
    expect(r.lead).toBe(60);
    expect(r.lead + r.others[0]! + r.others[1]!).toBe(100);
    expect(r.rest).toBe(0);
  });

  it('gives the rest its own share when some drives had no side logged', () => {
    expect(roundAround(1, [1, 1], 4)).toEqual({ lead: 25, others: [25, 25], rest: 25 });
  });

  it('leaves an empty whole empty, and a full lead alone', () => {
    expect(roundAround(0, [0, 0], 0)).toEqual({ lead: 0, others: [0, 0], rest: 0 });
    expect(roundAround(9, [0, 0], 9)).toEqual({ lead: 100, others: [0, 0], rest: 0 });
  });
});
