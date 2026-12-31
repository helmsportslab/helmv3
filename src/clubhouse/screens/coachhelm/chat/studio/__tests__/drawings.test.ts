import { describe, expect, it } from 'vitest';
import type { AskEvidence } from '../../../../../data/coachhelm-chat-thread';
import { lastFigure, trendTone } from '../drawings';

/**
 * The Ask studio's ruled trend (stats and charts audit 2026-11-15, CH-24): the last point turned green or amber whenever that one
 * round was better or worse than the reference, so one round set the colour. Now only past the shown rounds' usual spread.
 */
type TrendBlock = Extract<AskEvidence, { kind: 'trend' }>;
const block = (values: number[], ref: number | null, goodDirection: 'up' | 'down' | null = 'down') =>
  ({ kind: 'trend', unit: 'strokes', points: values.map((value, i) => ({ label: `R${i + 1}`, value, n: 1 })), reference: ref == null ? null : { label: 'Average', value: ref }, summary: '', goodDirection }) as unknown as TrendBlock;

describe('trendTone · one round inside the usual spread is plain ink (CH-24)', () => {
  it('74, 75, 73 then 74.5 against an average of 74 is no colour', () => {
    expect(trendTone(block([74, 75, 73, 74.5], 74))).toBe('');
  });

  it('a last round well past the spread is coloured by the measure’s direction', () => {
    expect(trendTone(block([74, 75, 73, 74, 80], 74))).toBe('is-loss');
    expect(trendTone(block([74, 75, 73, 74, 68], 74))).toBe('is-gain');
    expect(trendTone(block([60, 62, 61, 70], 61, 'up'))).toBe('is-gain');
  });

  it('under three rounds, no reference or no known direction: plain ink', () => {
    expect(trendTone(block([74, 80], 74))).toBe('');
    expect(trendTone(block([74, 75, 73, 80], null))).toBe('');
    expect(trendTone(block([74, 75, 73, 80], 74, null))).toBe('');
  });
});

/** Full check, 31 Dec 2026: with twenty rounds on a phone the newest figure was printed over the line that led to it. */
describe('lastFigure · the newest figure never sits on the line', () => {
  const across = (step: number, n: number) => (i: number) => 300 - (n - 1 - i) * step;

  it('stays beside its point when the rounds stand well apart', () => {
    expect(lastFigure({ x: 300, y: [100, 60, 90], at: across(120, 3), wide: 26, above: false })).toEqual({ x: 290, y: 104 });
  });

  it('goes over the highest round behind it when they stand close', () => {
    const spot = lastFigure({ x: 300, y: [120, 90, 60, 80, 70], at: across(14, 5), wide: 26, above: true });
    expect(spot.y).toBeLessThanOrEqual(46);
  });

  it('goes under the lowest one when the paper has no room over them', () => {
    const spot = lastFigure({ x: 300, y: [90, 40, 24, 50, 32], at: across(14, 5), wide: 26, above: true });
    expect(spot.y).toBeGreaterThan(50 + 20);
  });
});
