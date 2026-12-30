import { describe, expect, it } from 'vitest';
import type { ShotRecord } from '@/lib/types/golf';
import { addMissedPenalty, penaltyFits } from '../missed-penalty';

const shot = (over: Partial<ShotRecord>): ShotRecord => ({
  shotNumber: 1,
  shotType: 'approach',
  clubType: 'non_driver',
  lieBefore: 'fairway',
  distanceToHoleBefore: 150,
  distanceUnitBefore: 'yards',
  result: 'rough',
  distanceToHoleAfter: 20,
  distanceUnitAfter: 'yards',
  shotDistance: 130,
  isPenalty: false,
  ...over,
});

const tee = shot({ id: 'a', shotType: 'tee', clubType: 'driver', lieBefore: 'tee', distanceToHoleBefore: 400, result: 'fairway', distanceToHoleAfter: 150, shotDistance: 250 });
const approach = shot({ id: 'b', shotNumber: 2 });
const chip = shot({ id: 'c', shotNumber: 3, shotType: 'around_green', lieBefore: 'rough', distanceToHoleBefore: 20, result: 'green', distanceToHoleAfter: 6, distanceUnitAfter: 'feet', shotDistance: 18 });
const putt = shot({ id: 'd', shotNumber: 4, shotType: 'putting', clubType: 'putter', lieBefore: 'green', distanceToHoleBefore: 6, distanceUnitBefore: 'feet', result: 'hole', distanceToHoleAfter: 0, distanceUnitAfter: 'feet', shotDistance: 2 });
const hole = [tee, approach, chip, putt];

describe('adding a penalty the player missed', () => {
  it('adds one stroke for water, at the spot the ball was dropped', () => {
    const after = addMissedPenalty(hole, 1, 'water')!;
    expect(after).toHaveLength(5);
    expect(after.map(s => s.shotNumber)).toEqual([1, 2, 3, 4, 5]);
    expect(after[2]).toMatchObject({
      shotType: 'penalty', result: 'penalty', isPenalty: true, penaltyType: 'water',
      lieBefore: 'rough', distanceToHoleBefore: 20, distanceToHoleAfter: 20, shotDistance: 0,
    });
    // The shots either side keep what the player entered.
    expect(after[1]).toMatchObject({ result: 'rough', distanceToHoleAfter: 20 });
    expect(after[3]).toMatchObject({ shotType: 'around_green', distanceToHoleBefore: 20 });
  });

  it('adds the lost stroke and its penalty for a ball out of bounds, and keeps the shot in play as the replay', () => {
    const after = addMissedPenalty(hole, 0, 'ob')!;
    expect(after).toHaveLength(6);
    expect(after[0]).toMatchObject({ shotType: 'tee', lieBefore: 'tee', result: 'other', distanceToHoleBefore: 400, distanceToHoleAfter: 400, isPenalty: false });
    expect(after[1]).toMatchObject({ isPenalty: true, penaltyType: 'ob', lieBefore: 'tee', distanceToHoleBefore: 400 });
    expect(after[2]).toMatchObject({ shotNumber: 3, shotType: 'tee', result: 'fairway', distanceToHoleAfter: 150 });
  });

  it('adds only the penalty when the replay is already on the card', () => {
    const lost = shot({ shotType: 'tee', clubType: 'driver', lieBefore: 'tee', distanceToHoleBefore: 400, result: 'other', distanceToHoleAfter: 400, shotDistance: 0 });
    const after = addMissedPenalty([lost, { ...tee, shotNumber: 2 }, { ...approach, shotNumber: 3 }], 0, 'lost')!;
    expect(after).toHaveLength(4);
    expect(after[1]).toMatchObject({ isPenalty: true, penaltyType: 'lost', distanceToHoleBefore: 400 });
    expect(after[2]).toMatchObject({ shotNumber: 3, shotType: 'tee' });
  });

  it('refuses a holed shot, a putt out of bounds, a penalty row and a shot that already has its penalty', () => {
    expect(penaltyFits(hole, 3, 'water')).toBe(false);
    expect(penaltyFits(hole, 2, 'water')).toBe(false);
    const missedPutt = [tee, { ...putt, shotNumber: 2, result: 'green' as const, distanceToHoleAfter: 2 }, { ...putt, shotNumber: 3 }];
    expect(penaltyFits(missedPutt, 1, 'ob')).toBe(false);
    const once = addMissedPenalty(hole, 1, 'water')!;
    expect(penaltyFits(once, 1, 'water')).toBe(false);
    expect(penaltyFits(once, 2, 'water')).toBe(false);
    expect(addMissedPenalty(once, 1, 'unplayable')).toBeNull();
    expect(penaltyFits(hole, 9, 'water')).toBe(false);
  });

  it('refuses out of bounds on a replay whose lost stroke and penalty are already there', () => {
    const once = addMissedPenalty(hole, 0, 'ob')!;
    // The errant stroke has its penalty; the replay itself may go out again.
    expect(penaltyFits(once, 0, 'ob')).toBe(false);
    expect(penaltyFits(once, 2, 'ob')).toBe(true);
  });
});
