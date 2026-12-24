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
    expect(isWorthSaving('leak', penalties(0.4, 0.2))).toBe(true);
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

  it('the same number printed twice is no weakness, whatever tiny cost sits behind it', () => {
    // One decimal is all this card prints: 0.31 and 0.3 both read "0.3".
    expect(isWorthSaving('leak', penalties(0.31, 0.2))).toBe(false);
    const putts = {
      metric: 'putts_made_10_15ft_pct', unit: 'percent', polarity: 'higher_better', comparison_source: 'pga_baseline',
      your_value: 30.6, your_value_display: '31%', comparison_value: 31, strokes_impact: 0.01,
    } as const;
    expect(isWorthSaving(undefined, putts)).toBe(false);
    expect(isWorthSaving(undefined, { ...putts, your_value: 29.6, your_value_display: '30%' })).toBe(true);
  });

  it('a distance printed in whole feet is compared in whole feet, on both sides of the Tour', () => {
    const approach = {
      metric: 'approach_proximity_125_175ft', unit: 'feet', polarity: 'lower_better', comparison_source: 'pga_baseline',
      your_value: 30.3, your_value_display: '30 ft', comparison_value: 30, strokes_impact: 0,
    } as const;
    expect(isWorthSaving(undefined, approach)).toBe(false);
    expect(isWorthSaving(undefined, { ...approach, your_value: 29.9 })).toBe(false);
    expect(isWorthSaving(undefined, { ...approach, your_value: 31.2, your_value_display: '31 ft' })).toBe(true);
  });

  it('reads how many decimals the card prints from the words it prints', () => {
    expect(printedGap(30.3, 30, 'feet', '30 ft')).toBe(0);
    expect(printedGap(8.4, 8.1, 'percent', '8.4%')).toBe(0.3);
    expect(printedGap(0.21, 0.2, 'strokes', '+0.21 per shot')).toBe(0.01);
    expect(printedGap(51.5, 68, 'percent', '17 of 33 (52%)')).toBe(-16);
  });

  it('compares the numbers a reader sees', () => {
    expect(printedGap(0.34, 0.3, 'count')).toBe(0);
    expect(printedGap(-0.24, -0.2, 'strokes')).toBe(-0.04);
  });
});
