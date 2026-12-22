import { describe, expect, it } from 'vitest';
import { calculateHoleStatsFromShots, type RawShot } from '@/lib/utils/golf-stats-calculator-shots';
import { areaOf, buildRows, resultOf, strokesGainedByShot, type HoleDb, type RoundInfo, type ShotDb } from '../rows';

const round: RoundInfo = { id: 'r1', player_id: 'p1', player: 'Eli Brandt', date: '2026-10-04', round_type: 'tournament', course: 'Hilltop' };
const hole = (n: number, over: Partial<HoleDb> = {}): HoleDb => ({ id: `h${n}`, round_id: 'r1', hole_number: n, par: 4, yardage: 400, score: 4, putts: 2, fairway_hit: true, gir: true, sand_save: null, penalty_strokes: 0, ...over });
let id = 0;
const shot = (n: number, s: number, over: Partial<ShotDb>): ShotDb => ({
  id: `s${++id}`, round_id: 'r1', hole_id: `h${n}`, hole_number: n, shot_number: s, shot_type: 'approach', club_type: 'non_driver', lie_before: 'fairway', lie_after: null,
  distance_to_hole_before: null, distance_unit_before: 'yards', distance_to_hole_after: null, distance_unit_after: 'yards', shot_distance: null, result: null, miss_direction: null,
  is_penalty: false, putt_made: null, putt_break: null, putt_slope: null, lie_after_recovery: null, ...over,
});
/** Drive 260, approach from 140 to 25 feet, two putts. */
const parFour = (n: number): ShotDb[] => [
  shot(n, 1, { shot_type: 'tee', club_type: 'driver', lie_before: 'tee', distance_to_hole_before: 400, distance_to_hole_after: 140, shot_distance: 260, result: 'fairway', lie_after: 'fairway' }),
  shot(n, 2, { distance_to_hole_before: 140, distance_to_hole_after: 25, distance_unit_after: 'feet', shot_distance: 132, result: 'green', lie_after: 'green' }),
  shot(n, 3, { shot_type: 'putting', club_type: 'putter', lie_before: 'green', distance_to_hole_before: 25, distance_unit_before: 'feet', distance_to_hole_after: 3, distance_unit_after: 'feet', result: 'green', miss_direction: 'short_low', putt_made: false, putt_break: 'right_to_left', putt_slope: 'uphill' }),
  shot(n, 4, { shot_type: 'putting', club_type: 'putter', lie_before: 'green', distance_to_hole_before: 3, distance_unit_before: 'feet', distance_to_hole_after: 0, distance_unit_after: 'feet', result: 'hole', putt_made: true }),
];

describe('the rows of a hole', () => {
  const built = buildRows([round], [hole(2, { score: 5 }), hole(1), hole(3, { par: 3, yardage: 170, score: 3, putts: 1, fairway_hit: null })], [...parFour(1)], () => 1);
  const [one, two, three] = built.holes;

  it('knows the hole before, the hole after and how the round stood', () => {
    expect(one).toMatchObject({ hole: 1, previous_to_par: null, next_to_par: 1, to_par_before: 0, result: 'par' });
    expect(two).toMatchObject({ hole: 2, previous_to_par: 0, next_to_par: 0, to_par_before: 0, to_par: 1, result: 'bogey' });
    expect(three).toMatchObject({ hole: 3, previous_to_par: 1, to_par_before: 1, fairway_hit: null });
  });

  it('takes the approach, the first putt and the chip from the Stats page\'s own per-hole function', () => {
    const stats = calculateHoleStatsFromShots(parFour(1) as unknown as RawShot[], hole(1));
    expect(one).toMatchObject({ approach_yards: stats.approachDistance, approach_lie: stats.approachLie, approach_left_feet: stats.approachProximity, first_putt_feet: stats.firstPuttDistance, first_putt_left_feet: stats.firstPuttLeave, chip_yards: null });
    expect(one).toMatchObject({ approach_yards: 140, approach_left_feet: 25, first_putt_feet: 25, first_putt_left_feet: 3, drive_yards: 260, driver: true, drive_finish: 'fairway' });
  });

  it('says nothing about shots on a hole with none logged', () => {
    expect(two).toMatchObject({ first_putt_feet: null, approach_yards: null, drive_yards: null, sg: null });
    expect(two!.three_putt).toBe(false);
    expect([...built.tracked]).toEqual(['r1']);
  });
});

describe('the rows of a shot', () => {
  const { shots } = buildRows([round], [hole(1)], parFour(1), () => 1);

  it('keeps yards for shots and feet for putts', () => {
    expect(shots.map((s) => [s.type, s.from_yards, s.from_feet, s.left_feet])).toEqual([
      ['tee', 400, null, 420],
      ['approach', 140, null, 25],
      ['putt', null, 25, 3],
      ['putt', null, 3, 0],
    ]);
  });

  it('counts putts in order, strokes to finish with the shot itself, and what was holed', () => {
    expect(shots.map((s) => s.putt)).toEqual([null, null, 1, 2]);
    expect(shots.map((s) => s.strokes_to_finish)).toEqual([4, 3, 2, 1]);
    expect(shots.map((s) => s.holed)).toEqual([false, false, false, true]);
    expect(shots.map((s) => s.finish)).toEqual(['fairway', 'green', 'green', 'holed']);
  });

  it('knows a shot at the green from a layup', () => {
    expect(shots.map((s) => s.at_green)).toEqual([false, true, false, false]);
    const layup = buildRows([round], [hole(1, { par: 5 })], [shot(1, 2, { distance_to_hole_before: 270, distance_to_hole_after: 90, result: 'fairway' })], () => 1);
    expect(layup.shots[0]!.at_green).toBe(false);
  });
});

describe('a penalty', () => {
  // Drive in the water from 400, dropped at 180, on the green in 4, two putts: a double bogey.
  const water = [
    shot(1, 1, { shot_type: 'tee', club_type: 'driver', lie_before: 'tee', distance_to_hole_before: 400, distance_to_hole_after: 180, result: 'penalty', lie_after: 'penalty', shot_distance: 220 }),
    shot(1, 2, { shot_type: 'penalty', is_penalty: true, lie_before: 'penalty', distance_to_hole_before: 180, distance_to_hole_after: 180, result: 'penalty' }),
    shot(1, 3, { lie_before: 'rough', distance_to_hole_before: 180, distance_to_hole_after: 30, distance_unit_after: 'feet', result: 'green', lie_after: 'green' }),
    shot(1, 4, { shot_type: 'putting', lie_before: 'green', distance_to_hole_before: 30, distance_unit_before: 'feet', distance_to_hole_after: 2, distance_unit_after: 'feet', result: 'green', putt_made: false }),
    shot(1, 5, { shot_type: 'putting', lie_before: 'green', distance_to_hole_before: 2, distance_unit_before: 'feet', distance_to_hole_after: 0, distance_unit_after: 'feet', result: 'hole', putt_made: true }),
  ];
  const { holes, shots } = buildRows([round], [hole(1, { score: 5, penalty_strokes: 1, gir: false, fairway_hit: false })], water, () => 1);

  it('is not a swing of its own: it belongs to the shot that drew it', () => {
    expect(shots).toHaveLength(4);
    expect(shots.map((s) => s.drew_penalty)).toEqual([true, false, false, false]);
    expect(shots[0]!.finish).toBe('penalty');
    expect(holes[0]).toMatchObject({ drive_finish: 'penalty', penalties: 1 });
    expect(shots[0]!.strokes_to_finish).toBe(5);
  });

  it('costs that shot the stroke, so a hole\'s shots still add up to the hole', () => {
    const total = shots.reduce((a, s) => a + Number(s.sg), 0);
    // Expected from the tee less the strokes taken: 3.99 from 400 yards, 5 strokes.
    expect(total).toBeCloseTo(3.99 - 5, 6);
    expect(holes[0]!.sg).toBeCloseTo(total, 6);
  });
});

describe('strokes gained', () => {
  it('is left out, never guessed, without the player\'s yardstick', () => {
    const { shots, holes } = buildRows([round], [hole(1)], parFour(1), () => null);
    expect(shots.every((s) => s.sg === null)).toBe(true);
    expect(holes[0]!.sg).toBeNull();
  });

  it('adds up to the hole on a hole with no penalty', () => {
    const list = parFour(1);
    const sum = [...strokesGainedByShot(list, new Map([['h1', 4]]), 1).values()].reduce((a, b) => a + b, 0);
    expect(sum).toBeCloseTo(3.99 - 4, 6);
  });

  it('counts a par 3 tee shot as an approach, as the round figures do', () => {
    expect(areaOf({ shot_type: 'tee' }, 3)).toBe('approach');
    expect(areaOf({ shot_type: 'tee' }, 4)).toBe('off_the_tee');
    expect(areaOf({ shot_type: 'around_green' }, 5)).toBe('around_the_green');
  });
});

it('names a result by its score to par', () => {
  expect([-3, -2, -1, 0, 1, 2, 5, null].map(resultOf)).toEqual(['eagle_or_better', 'eagle_or_better', 'birdie', 'par', 'bogey', 'double_or_worse', 'double_or_worse', null]);
});
