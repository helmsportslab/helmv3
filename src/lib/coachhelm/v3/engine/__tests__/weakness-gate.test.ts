import { describe, it, expect } from 'vitest';
import { isWorthSaving, printedGap } from '../weakness-gate';

const penalties = (your_value: number, strokes_impact = 0) =>
  ({
    metric: 'penalty_rate_per_round',
    unit: 'count',
    polarity: 'lower_better',
    your_value,
    comparison_value: 0.3,
    comparison_source: 'pga_baseline',
    strokes_impact,
  }) as const;

describe('the check before a read is saved as a weakness (CH-C32)', () => {
  it('level with the Tour is not a weakness, even when the hidden decimals differ', () => {
    expect(isWorthSaving('leak', penalties(0.3))).toBe(false);
    expect(isWorthSaving('leak', penalties(0.34))).toBe(false);
  });

  it('worse than the Tour is one, with or without a cost in strokes', () => {
    expect(isWorthSaving('leak', penalties(0.4))).toBe(true);
    expect(isWorthSaving('leak', penalties(0.31, 0.2))).toBe(true);
  });

  it('the player compared with their own numbers needs a cost', () => {
    const own = { ...penalties(0.9), comparison_source: 'your_baseline' } as const;
    expect(isWorthSaving('leak', own)).toBe(false);
    expect(isWorthSaving('leak', { ...own, strokes_impact: 0.1 })).toBe(true);
    expect(isWorthSaving('leak', { ...own, comparison_source: 'absolute_target' })).toBe(false);
  });

  it('worse than the teammates counts', () => {
    const low = { ...penalties(75), unit: 'percent', comparison_value: 50, comparison_source: 'team_avg' } as const;
    expect(isWorthSaving('leak', low)).toBe(true);
    expect(isWorthSaving('leak', { ...low, your_value: 50 })).toBe(false);
  });

  it('a check that found nothing is not saved; a strength and a descriptive row are', () => {
    expect(isWorthSaving('neutral', penalties(0.9, 1))).toBe(false);
    expect(isWorthSaving('strength', penalties(0.1))).toBe(true);
    expect(isWorthSaving('neutral', { ...penalties(0.3), feed_exempt: true })).toBe(true);
  });

  it('a tie that no generator called a strength is not saved either', () => {
    expect(isWorthSaving(undefined, penalties(0.3))).toBe(false);
    expect(isWorthSaving(undefined, penalties(0.1))).toBe(true);
  });

  it('keeps a read when nothing says which way is worse', () => {
    expect(isWorthSaving(undefined, { ...penalties(0.4), metric: 'something_new', polarity: undefined })).toBe(true);
  });

  it('compares the numbers a reader sees', () => {
    expect(printedGap(0.34, 0.3, 'count')).toBe(0);
    expect(printedGap(-0.24, -0.2, 'strokes')).toBe(-0.04);
  });
});
