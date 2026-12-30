import { describe, it, expect } from 'vitest';
import type { ShotRecord } from '@/lib/types/golf';
import { canInsertBefore, relinkAfterDelete, relinkAfterEdit, relinkAfterInsert, teeShotType, typeAfterEdit } from '@/lib/golf/shot-chain-relink';
import { findShotChainDiscontinuities } from '@/lib/golf/shot-ledger-continuity';
import { deriveLieAfter } from '@/lib/utils/shot-helpers';
import { deriveHoleCounts } from '@/lib/golf/round-entry-validation';
import { calculateStrokesGainedForShot, getStrokesGainedCategory, withNextShotStart, type RawShot } from '@/lib/utils/golf-stats-calculator-shots';

function shot(n: number, o: Partial<ShotRecord> = {}): ShotRecord {
  return {
    shotNumber: n,
    shotType: 'approach',
    clubType: 'non_driver',
    lieBefore: 'fairway',
    distanceToHoleBefore: 150,
    distanceUnitBefore: 'yards',
    result: 'green',
    distanceToHoleAfter: 20,
    distanceUnitAfter: 'feet',
    shotDistance: 143,
    isPenalty: false,
    ...o,
  };
}

function penalty(n: number, type: NonNullable<ShotRecord['penaltyType']>, o: Partial<ShotRecord> = {}): ShotRecord {
  return shot(n, {
    shotType: 'penalty',
    result: 'penalty',
    isPenalty: true,
    penaltyType: type,
    shotDistance: 0,
    ...o,
  });
}

/** The submit payload's view of a hole, as round-submit builds it. */
function chainBreaks(history: readonly ShotRecord[]) {
  return findShotChainDiscontinuities([
    {
      hole_number: 1,
      shots: history.map(s => ({
        shot_number: s.shotNumber,
        lie_before: s.lieBefore,
        lie_after: deriveLieAfter(s),
        distance_to_hole_before: s.distanceToHoleBefore,
        distance_unit_before: s.distanceUnitBefore,
        distance_to_hole_after: s.distanceToHoleAfter,
        distance_unit_after: s.distanceUnitAfter,
        is_penalty: s.isPenalty,
        penalty_type: s.penaltyType ?? null,
      })),
    },
  ]);
}

const PAR4 = (): ShotRecord[] => [
  shot(1, { shotType: 'tee', lieBefore: 'tee', distanceToHoleBefore: 400, result: 'fairway', distanceToHoleAfter: 150, distanceUnitAfter: 'yards', shotDistance: 250 }),
  shot(2, { distanceToHoleBefore: 150, result: 'green', distanceToHoleAfter: 20, distanceUnitAfter: 'feet' }),
  shot(3, { shotType: 'putting', clubType: 'putter', lieBefore: 'green', distanceToHoleBefore: 20, distanceUnitBefore: 'feet', result: 'hole', distanceToHoleAfter: 0, distanceUnitAfter: 'feet', shotDistance: 7, puttDistanceFeet: 20 }),
];

/** Tee to fairway 150, an errant stroke from 150 that went OB, the OB row at 150, the replay from 150. */
const OB_PAIR = (): ShotRecord[] => [
  shot(1, { shotType: 'tee', lieBefore: 'tee', distanceToHoleBefore: 400, result: 'fairway', distanceToHoleAfter: 150, distanceUnitAfter: 'yards', shotDistance: 250 }),
  shot(2, { lieBefore: 'fairway', distanceToHoleBefore: 150, result: 'other', distanceToHoleAfter: 150, distanceUnitAfter: 'yards', shotDistance: 0 }),
  penalty(3, 'ob', { lieBefore: 'fairway', distanceToHoleBefore: 150, distanceToHoleAfter: 150, distanceUnitAfter: 'yards' }),
  shot(4, { lieBefore: 'fairway', distanceToHoleBefore: 150, result: 'green', distanceToHoleAfter: 20, distanceUnitAfter: 'feet' }),
];

describe('relinkAfterEdit', () => {
  it('moves the next shot\'s lie as well as its distance when a result changes', () => {
    const before = PAR4();
    const edited = { ...before[0]!, result: 'rough' as const, distanceToHoleAfter: 160 };
    const history = [edited, before[1]!, before[2]!];

    const { history: out, changed } = relinkAfterEdit(history, 0, before[0]!);

    expect(changed).toEqual([1]);
    expect(out[1]).toMatchObject({ lieBefore: 'rough', distanceToHoleBefore: 160, distanceUnitBefore: 'yards' });
    expect(chainBreaks(out)).toEqual([]);
  });

  it('keeps a recovery lie the player chose after a ball in the rough', () => {
    const before = PAR4();
    const recovery = { ...before[1]!, lieBefore: 'other' as const };
    const original = { ...before[0]!, result: 'rough' as const };
    const edited = { ...original, distanceToHoleAfter: 140 };

    const { history: out } = relinkAfterEdit([edited, recovery, before[2]!], 0, original);

    expect(out[1]).toMatchObject({ lieBefore: 'other', distanceToHoleBefore: 140 });
  });

  it('moves the previous shot\'s end when the player changes where a shot was played from', () => {
    const before = PAR4();
    const edited = { ...before[1]!, lieBefore: 'rough' as const, distanceToHoleBefore: 120 };
    const history = [before[0]!, edited, before[2]!];

    const { history: out, changed } = relinkAfterEdit(history, 1, before[1]!);

    expect(changed).toEqual([0]);
    expect(out[0]).toMatchObject({ result: 'rough', distanceToHoleAfter: 120, distanceUnitAfter: 'yards', shotDistance: 280 });
    expect(chainBreaks(out)).toEqual([]);
  });

  it('moves a putt\'s start and its putt length when the approach before it changes', () => {
    const before = PAR4();
    const edited = { ...before[1]!, distanceToHoleAfter: 8 };

    const { history: out, changed } = relinkAfterEdit([before[0]!, edited, before[2]!], 1, before[1]!);

    expect(changed).toEqual([2]);
    expect(out[2]).toMatchObject({ distanceToHoleBefore: 8, distanceUnitBefore: 'feet', puttDistanceFeet: 8 });
    expect(chainBreaks(out)).toEqual([]);
  });

  it('carries a changed end through a water drop to the shot after it', () => {
    const history = [
      shot(1, { shotType: 'tee', lieBefore: 'tee', distanceToHoleBefore: 400, result: 'other', distanceToHoleAfter: 130, distanceUnitAfter: 'yards' }),
      penalty(2, 'water', { lieBefore: 'other', distanceToHoleBefore: 130, distanceToHoleAfter: 130, distanceUnitAfter: 'yards' }),
      shot(3, { lieBefore: 'other', distanceToHoleBefore: 130 }),
    ];
    const edited = { ...history[0]!, distanceToHoleAfter: 110 };

    const { history: out, changed } = relinkAfterEdit([edited, history[1]!, history[2]!], 0, history[0]!);

    expect(changed).toEqual([1, 2]);
    expect(out[1]).toMatchObject({ distanceToHoleBefore: 110, distanceToHoleAfter: 110 });
    expect(out[2]).toMatchObject({ distanceToHoleBefore: 110 });
    expect(chainBreaks(out)).toEqual([]);
  });

  it('keeps the lie the player dropped in when the shot into the water is corrected', () => {
    const history = [
      shot(1, { shotType: 'tee', lieBefore: 'tee', distanceToHoleBefore: 400, result: 'other', distanceToHoleAfter: 130, distanceUnitAfter: 'yards' }),
      penalty(2, 'water', { lieBefore: 'fairway', distanceToHoleBefore: 130, distanceToHoleAfter: 130, distanceUnitAfter: 'yards' }),
      shot(3, { lieBefore: 'fairway', distanceToHoleBefore: 130 }),
    ];
    const edited = { ...history[0]!, distanceToHoleAfter: 110 };

    const { history: out } = relinkAfterEdit([edited, history[1]!, history[2]!], 0, history[0]!);

    expect(out[1]).toMatchObject({ lieBefore: 'fairway', distanceToHoleBefore: 110, distanceToHoleAfter: 110 });
    expect(out[2]).toMatchObject({ lieBefore: 'fairway', distanceToHoleBefore: 110 });
    expect(chainBreaks(out)).toEqual([]);
  });

  it('leaves the re-tee alone when only the end of an out-of-bounds shot changes', () => {
    const history = [
      shot(1, { shotType: 'tee', lieBefore: 'tee', distanceToHoleBefore: 400, result: 'other', distanceToHoleAfter: 140, distanceUnitAfter: 'yards' }),
      penalty(2, 'ob', { lieBefore: 'tee', distanceToHoleBefore: 400, distanceToHoleAfter: 400, distanceUnitAfter: 'yards' }),
      shot(3, { shotType: 'tee', lieBefore: 'tee', distanceToHoleBefore: 400, result: 'fairway', distanceToHoleAfter: 150, distanceUnitAfter: 'yards' }),
    ];
    const edited = { ...history[0]!, distanceToHoleAfter: 120 };

    const { changed } = relinkAfterEdit([edited, history[1]!, history[2]!], 0, history[0]!);

    expect(changed).toEqual([]);
  });

  it('replays from the corrected tee when the start of an out-of-bounds shot changes', () => {
    const history = [
      shot(1, { shotType: 'tee', lieBefore: 'tee', distanceToHoleBefore: 400, result: 'other', distanceToHoleAfter: 140, distanceUnitAfter: 'yards' }),
      penalty(2, 'ob', { lieBefore: 'tee', distanceToHoleBefore: 400, distanceToHoleAfter: 400, distanceUnitAfter: 'yards' }),
      shot(3, { shotType: 'tee', lieBefore: 'tee', distanceToHoleBefore: 400, result: 'fairway', distanceToHoleAfter: 150, distanceUnitAfter: 'yards' }),
    ];
    const edited = { ...history[0]!, distanceToHoleBefore: 385 };

    const { history: out, changed } = relinkAfterEdit([edited, history[1]!, history[2]!], 0, history[0]!);

    expect(changed).toEqual([1, 2]);
    expect(out[1]).toMatchObject({ distanceToHoleBefore: 385, distanceToHoleAfter: 385 });
    expect(out[2]).toMatchObject({ lieBefore: 'tee', distanceToHoleBefore: 385 });
  });

  it('stops at a penalty row when walking back: only the row moves', () => {
    const history = [
      shot(1, { shotType: 'tee', lieBefore: 'tee', distanceToHoleBefore: 400, result: 'other', distanceToHoleAfter: 130, distanceUnitAfter: 'yards' }),
      penalty(2, 'water', { lieBefore: 'other', distanceToHoleBefore: 130, distanceToHoleAfter: 130, distanceUnitAfter: 'yards' }),
      shot(3, { lieBefore: 'other', distanceToHoleBefore: 130 }),
    ];
    const edited = { ...history[2]!, lieBefore: 'rough' as const, distanceToHoleBefore: 125 };

    const { history: out, changed } = relinkAfterEdit([history[0]!, history[1]!, edited], 2, history[2]!);

    expect(changed).toEqual([1]);
    expect(out[0]).toEqual(history[0]);
    expect(out[1]).toMatchObject({ lieBefore: 'rough', distanceToHoleBefore: 125, distanceToHoleAfter: 125 });
  });

  it('updates the miss lie with the result so the stored lie follows', () => {
    const before = PAR4();
    const original = { ...before[1]!, result: 'sand' as const, distanceToHoleAfter: 15, distanceUnitAfter: 'yards' as const, approachMissDirection: 'short' as const, approachMissLieType: 'bunker' as const };
    const putt = { ...before[2]!, lieBefore: 'sand' as const, distanceToHoleBefore: 15, distanceUnitBefore: 'yards' as const };
    const editedPutt = { ...putt, lieBefore: 'rough' as const };

    const { history: out } = relinkAfterEdit([before[0]!, original, editedPutt], 2, putt);

    expect(out[1]).toMatchObject({ result: 'rough', approachMissLieType: 'rough' });
    expect(deriveLieAfter(out[1]!)).toBe('rough');
  });

  it('files an approach that now ends in other under the rough miss, as live entry does', () => {
    const before = PAR4();
    const original = { ...before[1]!, result: 'sand' as const, distanceToHoleAfter: 15, distanceUnitAfter: 'yards' as const, approachMissDirection: 'short' as const, approachMissLieType: 'bunker' as const };
    const putt = { ...before[2]!, lieBefore: 'sand' as const, distanceToHoleBefore: 15, distanceUnitBefore: 'yards' as const };
    const editedPutt = { ...putt, lieBefore: 'other' as const };

    const { history: out } = relinkAfterEdit([before[0]!, original, editedPutt], 2, putt);

    expect(out[1]).toMatchObject({ result: 'other', approachMissLieType: 'rough' });
  });

  it('moves the OB row and the replay when the shot before the OB stroke changes', () => {
    const history = OB_PAIR();
    const edited = { ...history[0]!, result: 'rough' as const, distanceToHoleAfter: 160 };

    const { history: out, changed } = relinkAfterEdit([edited, ...history.slice(1)], 0, history[0]!);

    expect(changed).toEqual([1, 2, 3]);
    // The errant stroke starts and ends where the tee shot now finished.
    expect(out[1]).toMatchObject({ lieBefore: 'rough', distanceToHoleBefore: 160, distanceToHoleAfter: 160, shotDistance: 0 });
    expect(out[2]).toMatchObject({ lieBefore: 'rough', distanceToHoleBefore: 160, distanceToHoleAfter: 160 });
    expect(out[3]).toMatchObject({ lieBefore: 'rough', distanceToHoleBefore: 160 });
  });

  it('turns a putt that now starts just off the green into an around-the-green shot', () => {
    const before = PAR4();
    const putt = { ...before[2]!, clubType: 'putter' as const, puttBreak: 'left_to_right' as const, puttSlope: 'uphill' as const };
    const edited = { ...before[1]!, result: 'rough' as const, distanceToHoleAfter: 10, distanceUnitAfter: 'yards' as const };

    const { history: out, changed } = relinkAfterEdit([before[0]!, edited, putt], 1, before[1]!);

    expect(changed).toEqual([2]);
    expect(out[2]).toMatchObject({
      shotType: 'around_green',
      clubType: 'non_driver',
      lieBefore: 'rough',
      distanceToHoleBefore: 10,
      distanceUnitBefore: 'yards',
    });
    expect(out[2]!.puttDistanceFeet).toBeUndefined();
    expect(out[2]!.puttBreak).toBeUndefined();
    expect(out[2]!.puttSlope).toBeUndefined();
  });

  it('turns a putt that now starts 50 yd or more out into an approach', () => {
    const before = PAR4();
    const edited = { ...before[1]!, result: 'rough' as const, distanceToHoleAfter: 60, distanceUnitAfter: 'yards' as const };

    const { history: out } = relinkAfterEdit([before[0]!, edited, before[2]!], 1, before[1]!);

    expect(out[2]).toMatchObject({ shotType: 'approach', lieBefore: 'rough', distanceToHoleBefore: 60 });
  });

  it('splits a moved putt at 50 yd exactly as live entry does: 49 is around the green, 50 is an approach', () => {
    const before = PAR4();
    const at = (yards: number) => {
      const edited = { ...before[1]!, result: 'rough' as const, distanceToHoleAfter: yards, distanceUnitAfter: 'yards' as const };
      return relinkAfterEdit([before[0]!, edited, before[2]!], 1, before[1]!).history[2]!.shotType;
    };

    expect(at(49)).toBe('around_green');
    expect(at(50)).toBe('approach');
  });

  it('turns a chip that now starts on the green into a putt, so the hole counts it as one', () => {
    const tee = shot(1, { shotType: 'tee', lieBefore: 'tee', distanceToHoleBefore: 400, result: 'fairway', distanceToHoleAfter: 150, distanceUnitAfter: 'yards', shotDistance: 250 });
    const approach = shot(2, { distanceToHoleBefore: 150, result: 'rough', distanceToHoleAfter: 15, distanceUnitAfter: 'yards', approachMissDirection: 'short', approachMissLieType: 'rough' });
    const chip = shot(3, { shotType: 'around_green', lieBefore: 'rough', distanceToHoleBefore: 15, distanceUnitBefore: 'yards', result: 'hole', distanceToHoleAfter: 0, distanceUnitAfter: 'feet', shotDistance: 15, missDirection: 'long', distanceFromGreenYards: 3 });
    const edited = { ...approach, result: 'green' as const, distanceToHoleAfter: 45, distanceUnitAfter: 'feet' as const, approachMissDirection: undefined, approachMissLieType: undefined };

    const { history: out, changed } = relinkAfterEdit([tee, edited, chip], 1, approach);

    expect(changed).toEqual([2]);
    expect(out[2]).toMatchObject({
      shotType: 'putting',
      clubType: 'putter',
      lieBefore: 'green',
      distanceToHoleBefore: 45,
      distanceUnitBefore: 'feet',
      puttDistanceFeet: 45,
      result: 'hole',
    });
    expect(out[2]!.missDirection).toBeUndefined();
    expect(out[2]!.distanceFromGreenYards).toBeUndefined();
    expect(deriveHoleCounts(out)).toMatchObject({ score: 3, putts: 1 });
  });

  it('changes nothing around an edit that keeps the shot\'s start and end', () => {
    const before = PAR4();
    const edited = { ...before[1]!, clubType: 'driver' as const };

    expect(relinkAfterEdit([before[0]!, edited, before[2]!], 1, before[1]!).changed).toEqual([]);
  });
});

describe('relinkAfterDelete', () => {
  it('starts the shot after a deleted one where the shot before it ended', () => {
    const history = [
      shot(1, { shotType: 'putting', lieBefore: 'green', distanceToHoleBefore: 30, distanceUnitBefore: 'feet', result: 'green', distanceToHoleAfter: 5, distanceUnitAfter: 'feet' }),
      shot(2, { shotType: 'putting', lieBefore: 'green', distanceToHoleBefore: 1, distanceUnitBefore: 'feet', result: 'hole', distanceToHoleAfter: 0, distanceUnitAfter: 'feet', puttDistanceFeet: 1 }),
    ];

    const { history: out, changed } = relinkAfterDelete(history, 1);

    expect(changed).toEqual([1]);
    expect(out[1]).toMatchObject({ distanceToHoleBefore: 5, puttDistanceFeet: 5 });
    expect(chainBreaks(out)).toEqual([]);
  });

  it('leaves the OB row and the replay where they are when the OB stroke is deleted', () => {
    const history = OB_PAIR();
    const remaining = [history[0]!, history[2]!, history[3]!];

    const { history: out, changed } = relinkAfterDelete(remaining, 1);

    expect(changed).toEqual([]);
    expect(out[1]).toMatchObject({ distanceToHoleBefore: 150 });
    expect(out[2]).toMatchObject({ lieBefore: 'fairway', distanceToHoleBefore: 150 });
  });

  it('marks a penalty whose stroke was deleted, and no other row, so Undo never takes the shot before it', () => {
    const [first, stroke, penalty, replay] = OB_PAIR();
    const marks = (rows: ShotRecord[], removed: number) => relinkAfterDelete(rows, removed).history.map((s) => s.strokeAdded);

    expect(marks([first!, penalty!, replay!], 1)).toEqual([undefined, false, undefined]);
    expect(marks([first!, { ...penalty!, penaltyType: 'water', strokeAdded: true }, replay!], 1)).toEqual([undefined, false, undefined]);
    expect(marks([stroke!, { ...penalty!, strokeAdded: true }, replay!], 0)).toEqual([undefined, true, undefined]);
    expect(marks([first!, stroke!, penalty!], 3)).toEqual([undefined, undefined, undefined]);
  });

  it('leaves a new first shot as it is', () => {
    const before = PAR4();
    expect(relinkAfterDelete([before[1]!, before[2]!], 0).changed).toEqual([]);
  });
});

describe('relinkAfterInsert (RND-C13)', () => {
  /** Drive to 150, approach short in the rough at 20 yd, then one shot from there onto the green, then the putt. */
  const FORGOT_A_CHIP = (): ShotRecord[] => [
    PAR4()[0]!,
    shot(2, { result: 'rough', distanceToHoleAfter: 20, distanceUnitAfter: 'yards', shotDistance: 130 }),
    shot(3, { shotType: 'around_green', lieBefore: 'rough', distanceToHoleBefore: 20, result: 'green', distanceToHoleAfter: 6, distanceUnitAfter: 'feet', shotDistance: 18 }),
    shot(4, { shotType: 'putting', clubType: 'putter', lieBefore: 'green', distanceToHoleBefore: 6, distanceUnitBefore: 'feet', result: 'hole', distanceToHoleAfter: 0, distanceUnitAfter: 'feet', shotDistance: 2, puttDistanceFeet: 6 }),
  ];
  const chip = (o: Partial<ShotRecord> = {}) =>
    shot(3, { shotType: 'around_green', lieBefore: 'rough', distanceToHoleBefore: 20, result: 'rough', distanceToHoleAfter: 8, distanceUnitAfter: 'yards', shotDistance: 12, ...o });

  it('puts the forgotten chip in: later numbers go up by one and each start is the end before it', () => {
    const before = FORGOT_A_CHIP();
    const { history, changed } = relinkAfterInsert(before, 2, chip());
    expect(history.map((s) => s.shotNumber)).toEqual([1, 2, 3, 4, 5]);
    expect(history[2]).toMatchObject({ distanceToHoleBefore: 20, distanceToHoleAfter: 8 });
    expect(history[3]).toMatchObject({ lieBefore: 'rough', distanceToHoleBefore: 8, distanceToHoleAfter: 6, shotType: 'around_green' });
    expect(history[4]).toMatchObject({ distanceToHoleBefore: 6, result: 'hole' });
    expect(changed).toEqual([3]);
    expect(chainBreaks(history)).toEqual([]);
    expect(deriveHoleCounts(history).score).toBe(deriveHoleCounts(before).score + 1);
    // The rows handed in are left alone.
    expect(before.map((s) => s.shotNumber)).toEqual([1, 2, 3, 4]);
  });

  it('makes the next shot a putt when the forgotten one reached the green', () => {
    const { history } = relinkAfterInsert(FORGOT_A_CHIP(), 2, chip({ result: 'green', distanceToHoleAfter: 30, distanceUnitAfter: 'feet' }));
    expect(history[3]).toMatchObject({ shotType: 'putting', clubType: 'putter', lieBefore: 'green', distanceToHoleBefore: 30, puttDistanceFeet: 30 });
    expect(chainBreaks(history)).toEqual([]);
  });

  /** The shot played from 150 yd, then one that starts `yards` out because of a forgotten shot put in before it. */
  const nextAfterForgotten = (yards: number, start: Partial<ShotRecord> = {}) => {
    const rows = [PAR4()[0]!, shot(2, start), PAR4()[2]!];
    return relinkAfterInsert(rows, 1, shot(2, { result: 'rough', distanceToHoleAfter: yards, distanceUnitAfter: 'yards' })).history[2]!;
  };

  it.each([[49, 'around_green'], [50, 'approach'], [8, 'around_green']] as const)('an approach that now starts %s yd out counts as %s, so strokes gained files it right', (yards, shotType) => {
    expect(nextAfterForgotten(yards)).toMatchObject({ shotType, distanceToHoleBefore: yards });
  });

  it('a chip that now starts 120 yd out counts as an approach', () => {
    expect(nextAfterForgotten(120, { shotType: 'around_green' })).toMatchObject({ shotType: 'approach', distanceToHoleBefore: 120 });
  });

  it('leaves the type alone when the next shot still starts where it did, and on a par 3 tee', () => {
    expect(nextAfterForgotten(40, { lieBefore: 'rough', distanceToHoleBefore: 40 }).shotType).toBe('approach');
    // Out of bounds from a par 3 tee, with a shot added before the replay's own next one: the replay is a tee shot.
    const par3 = [
      shot(1, { lieBefore: 'tee', distanceToHoleBefore: 170, result: 'other', distanceToHoleAfter: 170, distanceUnitAfter: 'yards', shotDistance: 0 }),
      penalty(2, 'ob', { lieBefore: 'tee', distanceToHoleBefore: 170, distanceToHoleAfter: 170, distanceUnitAfter: 'yards' }),
      shot(3, { lieBefore: 'tee', distanceToHoleBefore: 170, result: 'rough', distanceToHoleAfter: 30, distanceUnitAfter: 'yards' }),
      shot(4, { shotType: 'around_green', lieBefore: 'rough', distanceToHoleBefore: 30 }),
    ];
    const { history } = relinkAfterInsert(par3, 3, shot(4, { shotType: 'around_green', lieBefore: 'rough', distanceToHoleBefore: 30, result: 'rough', distanceToHoleAfter: 10, distanceUnitAfter: 'yards' }));
    expect(history.map((s) => s.shotType)).toEqual(['approach', 'penalty', 'approach', 'around_green', 'around_green']);
  });

  it('keeps a stroke that went out of bounds, its penalty and its replay together', () => {
    const { history } = relinkAfterInsert(OB_PAIR(), 1, shot(2, { result: 'fairway', distanceToHoleAfter: 100, distanceUnitAfter: 'yards', shotDistance: 50 }));
    expect(history.slice(2).map((s) => [s.shotNumber, s.distanceToHoleBefore])).toEqual([[3, 100], [4, 100], [5, 100]]);
    expect(chainBreaks(history)).toEqual([]);
  });

  it('is offered before any played shot but the one from the tee, and never between a stroke and its penalty', () => {
    const rows = OB_PAIR();
    expect(rows.map(canInsertBefore)).toEqual([false, true, false, true]);
    const teeReplay = [shot(1, { lieBefore: 'tee', result: 'other' }), penalty(2, 'ob', { lieBefore: 'tee' }), shot(3, { lieBefore: 'tee' })];
    expect(teeReplay.map(canInsertBefore)).toEqual([false, false, false]);
  });
});

/** Strokes gained per group for a hole, worked out by the app from the stored columns. */
function strokesGained(history: readonly ShotRecord[], par = 4) {
  const rows = history.map((s): RawShot => ({
    id: String(s.shotNumber),
    round_id: 'round',
    hole_number: 1,
    shot_number: s.shotNumber,
    shot_type: s.shotType,
    club_type: s.clubType,
    lie_before: s.lieBefore,
    lie_after: deriveLieAfter(s),
    distance_to_hole_before: s.distanceToHoleBefore,
    distance_unit_before: s.distanceUnitBefore,
    result: s.result,
    distance_to_hole_after: s.distanceToHoleAfter,
    distance_unit_after: s.distanceUnitAfter,
    miss_direction: null,
    putt_break: null,
    is_penalty: s.isPenalty,
  }));
  const total: Record<string, number> = {};
  for (const row of rows) {
    const group = getStrokesGainedCategory(row, par);
    total[group] = (total[group] ?? 0) + calculateStrokesGainedForShot(withNextShotStart(row, rows))!;
  }
  return total;
}

/**
 * The figures below are worked out by hand, not copied from the app. A shot gains (strokes expected from where it was hit)
 * minus 1 minus (strokes expected from where it finished), and it counts under Around the green when it was hit from inside
 * 50 yards, under Approach from 50 or more. Strokes expected, from the strokes gained tables (Broadie, Table B.1):
 *
 *   fairway 160 yd 2.98, 140 yd 2.91, so 150 yd is halfway: 2.945
 *   rough   60 yd 2.91, 30 yd 2.70, 20 yd 2.59
 *   green   30 ft 1.98, 8 ft 1.50, 6 ft 1.34, 2 ft 1.01
 */
describe('strokes gained after a shot is changed or deleted', () => {
  /** Tee shot to 150 in the fairway, a shot that finished in the rough `missed` yards out, a chip to `chipTo` feet, one putt. */
  const missedGreen = (missed: number, chipTo: number): ShotRecord[] => [
    shot(1, { shotType: 'tee', lieBefore: 'tee', distanceToHoleBefore: 400, result: 'fairway', distanceToHoleAfter: 150, distanceUnitAfter: 'yards', shotDistance: 250 }),
    shot(2, { result: 'rough', distanceToHoleAfter: missed, distanceUnitAfter: 'yards', shotDistance: 150 - missed }),
    shot(3, { shotType: missed < 50 ? 'around_green' : 'approach', lieBefore: 'rough', distanceToHoleBefore: missed, distanceToHoleAfter: chipTo }),
    shot(4, { shotType: 'putting', clubType: 'putter', lieBefore: 'green', distanceToHoleBefore: chipTo, distanceUnitBefore: 'feet', result: 'hole', distanceToHoleAfter: 0, puttDistanceFeet: chipTo }),
  ];
  /** The player opens shot 2 and corrects how far out it finished. */
  const correctMiss = (from: number, to: number, chipTo: number) => {
    const before = missedGreen(from, chipTo);
    const edited = { ...before[1]!, distanceToHoleAfter: to, shotDistance: 150 - to };
    return relinkAfterEdit([before[0]!, edited, before[2]!, before[3]!], 1, before[1]!);
  };

  it.each([
    // Approach: 2.945 - 1 - 2.70 = -0.755. Around the green: 2.70 - 1 - 1.34 = 0.36.
    { from: 60, to: 30, chipTo: 6, approach: -0.755, around: 0.36 },
    // Approach: the same -0.755. Around the green: 2.70 - 1 - 1.98 = -0.28.
    { from: 60, to: 30, chipTo: 30, approach: -0.755, around: -0.28 },
    // Approach: 2.945 - 1 - 2.59 = -0.645. Around the green: 2.59 - 1 - 1.01 = 0.58.
    { from: 60, to: 20, chipTo: 2, approach: -0.645, around: 0.58 },
  ])('counts the chip around the green when the miss moves from $from to $to yards ($chipTo ft putt left)', ({ from, to, chipTo, approach, around }) => {
    const { history, changed } = correctMiss(from, to, chipTo);

    expect(changed).toEqual([2]);
    expect(history[2]!.shotType).toBe('around_green');
    const gained = strokesGained(history);
    expect(gained.approach).toBeCloseTo(approach, 3);
    expect(gained.around_green).toBeCloseTo(around, 3);
  });

  it('counts it as an approach when the miss moves the other way, from 30 to 60 yards', () => {
    const { history } = correctMiss(30, 60, 6);

    expect(history[2]!.shotType).toBe('approach');
    const gained = strokesGained(history);
    // Shot 2: 2.945 - 1 - 2.91 = -0.965. Shot 3 from 60 in the rough: 2.91 - 1 - 1.34 = 0.57. Both are approaches: -0.395.
    expect(gained.approach).toBeCloseTo(-0.395, 3);
    expect(gained.around_green).toBeUndefined();
  });

  it('counts the shot left after a delete by where it now starts', () => {
    const before = missedGreen(20, 8);
    const remaining = [before[0]!, before[2]!, before[3]!].map((s, i) => ({ ...s, shotNumber: i + 1 }));

    const { history } = relinkAfterDelete(remaining, 1);

    // The one shot left before the putt: 150 in the fairway to 8 ft, 2.945 - 1 - 1.50 = 0.445, all of it approach.
    expect(history[1]).toMatchObject({ shotType: 'approach', lieBefore: 'fairway', distanceToHoleBefore: 150 });
    const gained = strokesGained(history);
    expect(gained.approach).toBeCloseTo(0.445, 3);
    expect(gained.around_green).toBeUndefined();
  });

  it('files a bunker shot near the green as one when the miss is corrected', () => {
    const before = missedGreen(60, 6);
    const bunker = { ...before[2]!, lieBefore: 'sand' as const };
    const missed = { ...before[1]!, result: 'sand' as const };
    const edited = { ...missed, distanceToHoleAfter: 15 };

    expect(relinkAfterEdit([before[0]!, edited, bunker, before[3]!], 1, missed).history[2]).toMatchObject({ shotType: 'around_green', lieBefore: 'sand' });
  });

  it('leaves the next shot alone when its start did not move', () => {
    const before = missedGreen(30, 6);
    // An older round can hold a 30 yard shot as an approach; an edit elsewhere on the hole must not refile it.
    const old = { ...before[2]!, shotType: 'approach' as const };
    const edited = { ...before[1]!, clubType: 'driver' as const };

    expect(relinkAfterEdit([before[0]!, edited, old, before[3]!], 1, before[1]!)).toMatchObject({ changed: [], history: [{}, {}, { shotType: 'approach' }, {}] });
  });

  const TEE_PENALTY = (par3: boolean, type: 'ob' | 'water'): ShotRecord[] => {
    const teeType = par3 ? 'approach' : 'tee';
    const replay = type === 'ob' ? { shotType: teeType, lieBefore: 'tee', distanceToHoleBefore: 180 } as const : { shotType: 'around_green', lieBefore: 'rough', distanceToHoleBefore: 40 } as const;
    return [
      shot(1, { shotType: teeType, lieBefore: 'tee', distanceToHoleBefore: 180, result: 'rough', distanceToHoleAfter: 40, distanceUnitAfter: 'yards' }),
      penalty(2, type, { lieBefore: replay.lieBefore, distanceToHoleBefore: replay.distanceToHoleBefore, distanceToHoleAfter: replay.distanceToHoleBefore, distanceUnitAfter: 'yards' }),
      shot(3, replay),
    ];
  };

  it.each([false, true])('files the next shot by its new spot when a tee penalty changes between OB and water (par 3: %s)', (par3) => {
    const swap = (from: 'ob' | 'water', to: 'ob' | 'water') => {
      const before = TEE_PENALTY(par3, from);
      const target = TEE_PENALTY(par3, to)[1]!;
      // The penalty's type was corrected first; the next change to the tee shot places the rows after it again.
      return relinkAfterEdit([before[0]!, { ...before[1]!, penaltyType: target.penaltyType }, before[2]!], 0, before[0]!).history[2];
    };

    expect(swap('ob', 'water')).toMatchObject({ shotType: 'around_green', distanceToHoleBefore: 40 });
    expect(swap('water', 'ob')).toMatchObject({ shotType: par3 ? 'approach' : 'tee', lieBefore: 'tee', distanceToHoleBefore: 180 });
  });

  describe('the replayed tee shot, once the one that went out of bounds is deleted', () => {
    /** Out of bounds from the tee, the replay to `left` yards, on to the green, one putt. */
    const outFromTheTee = (par: 3 | 4): ShotRecord[] => {
      const teeType = par === 3 ? 'approach' : 'tee';
      const from = par === 3 ? 180 : 400;
      const tee = { shotType: teeType, lieBefore: 'tee', distanceToHoleBefore: from } as const;
      return [
        shot(1, { ...tee, result: 'other', distanceToHoleAfter: from, distanceUnitAfter: 'yards' }),
        penalty(2, 'ob', { lieBefore: 'tee', distanceToHoleBefore: from, distanceToHoleAfter: from, distanceUnitAfter: 'yards' }),
        shot(3, { ...tee, result: 'fairway', distanceToHoleAfter: 60, distanceUnitAfter: 'yards' }),
        shot(4, { lieBefore: 'fairway', distanceToHoleBefore: 60, distanceToHoleAfter: 6 }),
        shot(5, { shotType: 'putting', clubType: 'putter', lieBefore: 'green', distanceToHoleBefore: 6, distanceUnitBefore: 'feet', result: 'hole', distanceToHoleAfter: 0, puttDistanceFeet: 6 }),
      ];
    };
    /** The first shot is deleted, so its penalty row is now the hole's first. */
    const afterDelete = (par: 3 | 4) => relinkAfterDelete(outFromTheTee(par).slice(1).map((s, i) => ({ ...s, shotNumber: i + 1 })), 0, par).history;

    it.each([
      { par: 3, kind: 'approach' },
      { par: 4, kind: 'tee' },
    ] as const)('stays a tee shot when its start is corrected (par $par)', ({ par, kind }) => {
      const history = afterDelete(par);
      expect(history[0]!.shotType).toBe('penalty');
      const replay = history[1]!;

      const edited = typeAfterEdit({ ...replay, distanceToHoleBefore: replay.distanceToHoleBefore - 10 }, replay, teeShotType(history, par));

      expect(edited.shotType).toBe(kind);
      const saved = relinkAfterEdit([history[0]!, edited, ...history.slice(2)], 1, replay, par).history;
      expect(saved.filter((s) => s.shotType === 'penalty')).toHaveLength(1);
    });

    it.each([
      { par: 3, kind: 'approach' },
      { par: 5, kind: 'tee' },
    ] as const)('is filed by the par when no other stroke was played from the tee (par $par)', ({ par, kind }) => {
      const drop = penalty(1, 'water', { lieBefore: 'rough', distanceToHoleBefore: 40, distanceToHoleAfter: 40, distanceUnitAfter: 'yards' });
      const next = shot(2, { shotType: 'around_green', lieBefore: 'rough', distanceToHoleBefore: 40 });

      expect(teeShotType([drop, next], par)).toBe(kind);
      const toTee = relinkAfterEdit([{ ...drop, lieBefore: 'tee', distanceToHoleBefore: 170, distanceToHoleAfter: 170 }, next], 0, drop, par);
      expect(toTee.history[1]).toMatchObject({ shotType: kind, lieBefore: 'tee', distanceToHoleBefore: 170 });
    });
  });

  describe('the changed shot itself', () => {
    const chip = missedGreen(60, 6)[2]!;

    it('is refiled when its own start crosses 50 yards', () => {
      expect(typeAfterEdit({ ...chip, distanceToHoleBefore: 30 }, chip).shotType).toBe('around_green');
      expect(typeAfterEdit({ ...chip, distanceToHoleBefore: 50 }, { ...chip, shotType: 'around_green', distanceToHoleBefore: 49 }).shotType).toBe('approach');
    });

    it('keeps its type when its start did not move, and when it is a par 3 tee shot or a penalty', () => {
      expect(typeAfterEdit({ ...chip, distanceToHoleBefore: 30, result: 'rough' }, { ...chip, distanceToHoleBefore: 30 }).shotType).toBe('approach');
      const teeShot = shot(1, { lieBefore: 'tee', distanceToHoleBefore: 160 });
      expect(typeAfterEdit({ ...teeShot, distanceToHoleBefore: 45 }, teeShot).shotType).toBe('approach');
      const drop = penalty(2, 'water', { distanceToHoleBefore: 60 });
      expect(typeAfterEdit({ ...drop, distanceToHoleBefore: 30 }, drop).shotType).toBe('penalty');
    });

    it('becomes a putt when the player says it was on the green, and a chip when a putt was not', () => {
      expect(typeAfterEdit({ ...chip, lieBefore: 'green', distanceToHoleBefore: 40, distanceUnitBefore: 'feet' }, chip)).toMatchObject({ shotType: 'putting', clubType: 'putter', puttDistanceFeet: 40 });
      const putt = missedGreen(30, 6)[3]!;
      const off = typeAfterEdit({ ...putt, lieBefore: 'rough', distanceToHoleBefore: 10, distanceUnitBefore: 'yards' }, putt);
      expect(off).toMatchObject({ shotType: 'around_green', clubType: 'non_driver' });
      expect(off.puttDistanceFeet).toBeUndefined();
    });
  });
});
