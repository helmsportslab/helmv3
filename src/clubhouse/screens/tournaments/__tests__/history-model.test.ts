import { describe, expect, it } from 'vitest';
import { tourFixture } from '../../../preview/fixtures-tournaments';
import { historyTrend } from '../../../data/tournaments';
import { barAxis, barLength, ratingGap, trendPoints, type TrendPoint } from '../history-model';

/**
 * The phone History bars (stats and charts audit 2026-11-15, CH-02): a figure against the rating or the field can be either side
 * of zero, so each bar runs from a zero rule, better to one side and worse to the other, every bar on one shared scale. The old
 * bars ran from 14% to 100% of the track across the min-max range, so +5.0 against +5.4 drew as 1 against 7.
 */
const pt = (value: number | null): TrendPoint => ({ value, scorecardsOnly: false, rounds: 3, players: 5, figure: { rounds: 3, players: 5 }, event: { id: String(value) } as TrendPoint['event'] });

describe('barLength · bars from zero on one scale (CH-02)', () => {
  it('+5.0 and +5.4 draw lengths in the ratio of the figures, within 10%', () => {
    const [a, b] = barLength([pt(5.0), pt(5.4)]);
    expect(a!.side).toBe('worse');
    expect(b!.side).toBe('worse');
    expect(a!.len / b!.len).toBeCloseTo(5.0 / 5.4, 5);
    expect(Math.abs(a!.len - b!.len)).toBeLessThan(0.1);
  });

  it('a figure better than the mark and one worse sit on opposite sides of the rule', () => {
    const [a, b] = barLength([pt(-0.3), pt(0.2)]);
    expect(a!.side).toBe('better');
    expect(b!.side).toBe('worse');
    expect(a!.len).toBe(1);
    expect(b!.len).toBeCloseTo(0.2 / 0.3, 5);
  });

  it('no floor: a figure of zero draws no bar, and a missing figure has none', () => {
    const [zero, , none] = barLength([pt(0), pt(2), pt(null)]);
    expect(zero).toEqual({ len: 0, side: 'even' });
    expect(none).toBeNull();
  });
});

describe('ratingGap · why a point is missing', () => {
  const at = (rating: number | null): TrendPoint => ({ ...pt(null), event: { rounds: [{ rating }] } as unknown as TrendPoint['event'] });

  it('counts the events with no rated tee, against the rating only', () => {
    expect(ratingGap([at(72.1), at(null)], { mode: 'actual', adjust: 'raw' })).toMatch(/^1 event has no figure because no rated tees are saved/);
    expect(ratingGap([at(72.1)], { mode: 'actual', adjust: 'raw' })).toBeNull();
    expect(ratingGap([at(null)], { mode: 'actual', adjust: 'field' })).toBeNull();
  });
});

describe('trendPoints · the rounds beside a figure are the ones it averages', () => {
  const desk = tourFixture('ready').desks.e33!.event;
  const event = { ...desk, rounds: desk.rounds.map((r, i) => ({ ...r, rating: i === 0 ? null : 72 })) };
  const team = event.playerRounds.filter((p) => p.role !== 'individual');
  const one = team[0]!.playerId;
  const data = { events: [event], trend: historyTrend([event], [one]) };
  const figure = (search: { mode: 'actual' | 'matched'; adjust: 'raw' | 'field' }) => trendPoints(data, search)[0]!.figure;

  it('leaves out a round with no rated tee against the rating, and keeps it against the field', () => {
    const rated = team.filter((p) => p.roundNumber !== 1);
    expect(rated.length).toBeLessThan(team.length);
    expect(figure({ mode: 'actual', adjust: 'raw' })).toEqual({ rounds: rated.length, players: new Set(rated.map((p) => p.playerId)).size });
    expect(figure({ mode: 'actual', adjust: 'field' }).rounds).toBe(team.length);
  });

  it('for returning players, counts only theirs', () => {
    expect(figure({ mode: 'matched', adjust: 'raw' })).toEqual({ rounds: team.filter((p) => p.playerId === one && p.roundNumber !== 1).length, players: 1 });
  });
});

describe('barAxis · the track holds the figures’ range with zero in it (CH-02)', () => {
  it('a season all over the mark gives the worse side the whole track', () => {
    expect(barAxis([pt(5.0), pt(5.4)])).toEqual({ zero: 1, unit: 1 });
  });

  it('a mixed season splits the track in proportion, and the longest bar fills its side', () => {
    const { zero, unit } = barAxis([pt(-1), pt(3)]);
    expect(zero).toBeCloseTo(0.75, 5);
    expect(unit).toBeCloseTo(0.75, 5);
  });
});
