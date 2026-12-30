import { describe, it, expect } from 'vitest';
import { calculateStatsFromShots, type RawShot } from '../golf-stats-calculator-shots';
import { makeHoleInfo, makeRawShot, makeRoundInfo } from '@/test/fixtures/golf-shots';

/**
 * Stats root cause STAT-C5 (stats-05): "Greens hit" by distance and by lie is about the shot, not the hole. Both splits asked
 * whether the hole was a green in regulation, so a full shot that found the green after a punch out or a penalty read as a miss.
 */
const round = makeRoundInfo({ id: 'round-1', holes_played: 18 });
const shot = (n: number, from: number, lie: string, result: string, after: number, more: Partial<RawShot> = {}) =>
  makeRawShot({
    hole_number: 1,
    shot_number: n,
    shot_type: n === 1 ? 'tee' : 'approach',
    club_type: n === 1 ? 'driver' : 'non_driver',
    lie_before: lie,
    distance_to_hole_before: from,
    distance_unit_before: 'yards',
    result,
    distance_to_hole_after: after,
    distance_unit_after: result === 'green' ? 'feet' : 'yards',
    ...more,
  });
const putts = (first: number) => [
  shot(first, 20, 'green', 'green', 2, { shot_type: 'putting', club_type: 'putter', distance_unit_before: 'feet', putt_made: false }),
  shot(first + 1, 2, 'green', 'hole', 0, { shot_type: 'putting', club_type: 'putter', distance_unit_before: 'feet', putt_made: true }),
];
const statsOf = (shots: RawShot[], score: number) => calculateStatsFromShots(shots, [makeHoleInfo({ round_id: 'round-1', hole_number: 1, par: 4, score, putts: 2 })], [round]);

describe('greens hit, by distance and by lie', () => {
  it('counts a full shot onto the green after a punch out: 1 of 1 from 125 to 150 yards and from the fairway, still no green in regulation', () => {
    const s = statsOf([shot(1, 420, 'tee', 'rough', 200), shot(2, 200, 'rough', 'fairway', 150), shot(3, 150, 'fairway', 'green', 20), ...putts(4)], 5);
    expect(s.girPct125_150).toBe(100);
    expect(s.girCountFromFairway).toBe(1);
    expect(s.girPctFromFairway).toBe(100);
    expect(s.girTotal).toBe(0);
  });

  it('a 40 yard shot is around the green, so it is in neither split', () => {
    const s = statsOf([shot(1, 320, 'tee', 'fairway', 40), shot(2, 40, 'fairway', 'green', 10), ...putts(3)], 4);
    expect(s.girCountFromFairway).toBe(0);
    expect(s.girPctFromFairway).toBeNull();
    expect(s.girPct50_75).toBeNull();
    expect(s.girTotal).toBe(1);
  });

  it('each distance says how many shots its rate comes from, so a screen can hold a rate from one shot', () => {
    const s = statsOf([shot(1, 420, 'tee', 'rough', 200), shot(2, 200, 'rough', 'fairway', 150), shot(3, 150, 'fairway', 'green', 20), ...putts(4)], 5);
    expect(s.girCountByDistance['125_150']).toBe(1);
    expect(Object.values(s.girCountByDistance).reduce((a, n) => a + n, 0)).toBe(s.girCountFromFairway + s.girCountFromRough + s.girCountFromSand);
    const chip = statsOf([shot(1, 420, 'tee', 'fairway', 150), shot(2, 150, 'fairway', 'rough', 8), shot(3, 8, 'rough', 'green', 3), ...putts(4)], 5);
    expect(chip.scrambleCountByDistance).toEqual({ '0_10': 1, '10_20': 0, '20_30': 0 });
    expect(chip.girCountByDistance['100_125']).toBe(0);
  });

  it('a full shot that misses the green is still a miss', () => {
    const s = statsOf([shot(1, 420, 'tee', 'rough', 160), shot(2, 160, 'rough', 'sand', 15), shot(3, 15, 'sand', 'green', 20), ...putts(4)], 5);
    expect(s.girPct150_175).toBe(0);
    expect(s.girPctFromRough).toBe(0);
    expect(s.girCountFromSand).toBe(0);
  });
});
