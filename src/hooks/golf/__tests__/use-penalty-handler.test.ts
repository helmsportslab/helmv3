import { describe, it, expect } from 'vitest';
import { makeShotRecord, makeRoundHole } from '@/test/fixtures/golf-shots';
import { relinkAfterEdit } from '@/lib/golf/shot-chain-relink';
import { buildDroppedStroke, buildErrantStroke, buildPenaltyShot, endsWithErrantStrokePair, keepEnteredShots, type PenaltyDrop } from '@/hooks/golf/use-penalty-handler';
import type { ShotRecord } from '@/lib/types/golf';
import type { ShotTrackingState } from '@/hooks/golf/use-shot-state-machine';

/** A full tracking state at rest; tests override the position they need. */
function standingState(): ShotTrackingState {
  return {
    currentShot: 1, shotHistory: [], distanceToHole: 400, distanceUnit: 'yards', currentLie: 'tee', holeYardage: 400,
    usedDriver: null, resultOfShot: null, missDirection: null, puttBreak: null, puttSlope: null, puttMissTags: [],
    approachMissDirection: null, approachMissLieType: undefined, distanceAfterShot: '', distanceAfterUnit: 'yards',
    autoSaveStatus: 'idle', pendingSaveCount: 0, showPenaltyModal: false, penaltyType: null, penaltyOrigin: 'here',
    showUndoConfirm: false, undoSaving: false, undoError: null, showEditModal: false, editingShot: null,
    editFormData: null, editSaving: false, editError: null, showDeleteConfirm: false, selectedShotNumber: null,
  } as unknown as ShotTrackingState;
}

/**
 * A penalty row is a stroke of its own; its position is where the ball is
 * played from NEXT. OB / lost ball are stroke and distance — the next stroke
 * is replayed from where the errant shot was hit — while water / unplayable
 * play on from the drop. Before this, every penalty copied the drop spot, so
 * OB holes were scored a stroke short (the re-tee never got entered) and the
 * penalty was charged to the wrong part of the game.
 */
const teeShotIntoTrouble = makeShotRecord({
  shotNumber: 1, shotType: 'tee', lieBefore: 'tee',
  distanceToHoleBefore: 400, distanceUnitBefore: 'yards',
  result: 'other', distanceToHoleAfter: 180, distanceUnitAfter: 'yards',
});

// Position after that shot was recorded: the provisional / drop spot.
const atTheLandingSpot = {
  shotHistory: [teeShotIntoTrouble],
  currentShot: 2,
  currentLie: 'other' as const,
  distanceToHole: 180,
  distanceUnit: 'yards' as const,
};

describe('buildPenaltyShot', () => {
  it('OB is stroke and distance: back to the tee at full yardage', () => {
    const row = buildPenaltyShot(atTheLandingSpot, 'ob');
    expect(row).toMatchObject({
      shotNumber: 2, shotType: 'penalty', isPenalty: true, penaltyType: 'ob', result: 'penalty',
      lieBefore: 'tee', distanceToHoleAfter: 400, distanceUnitAfter: 'yards', shotDistance: 0,
    });
  });

  it('lost ball is stroke and distance too', () => {
    const row = buildPenaltyShot(atTheLandingSpot, 'lost');
    expect(row.lieBefore).toBe('tee');
    expect(row.distanceToHoleAfter).toBe(400);
  });

  it('water plays on from the drop: keeps the current position', () => {
    const row = buildPenaltyShot(atTheLandingSpot, 'water');
    expect(row.lieBefore).toBe('other');
    expect(row.distanceToHoleAfter).toBe(180);
    expect(row.penaltyType).toBe('water');
  });

  it('unplayable plays on from the drop', () => {
    const row = buildPenaltyShot(atTheLandingSpot, 'unplayable');
    expect(row.lieBefore).toBe('other');
    expect(row.distanceToHoleAfter).toBe(180);
  });

  it('OB on a mid-hole shot replays from that shot\'s own spot, not the tee', () => {
    const approach = makeShotRecord({
      shotNumber: 2, shotType: 'approach', lieBefore: 'fairway',
      distanceToHoleBefore: 180, distanceUnitBefore: 'yards',
      result: 'other', distanceToHoleAfter: 40, distanceUnitAfter: 'yards',
    });
    const row = buildPenaltyShot({
      shotHistory: [teeShotIntoTrouble, approach], currentShot: 3,
      currentLie: 'other', distanceToHole: 40, distanceUnit: 'yards',
    }, 'ob');
    expect(row.lieBefore).toBe('fairway');
    expect(row.distanceToHoleAfter).toBe(180);
  });

  it('skips earlier penalty rows when finding the shot that earned this one', () => {
    const firstPenalty = buildPenaltyShot(atTheLandingSpot, 'water');
    const row = buildPenaltyShot({
      ...atTheLandingSpot, shotHistory: [teeShotIntoTrouble, firstPenalty], currentShot: 3,
    }, 'ob');
    expect(row.lieBefore).toBe('tee');
    expect(row.distanceToHoleAfter).toBe(400);
  });

  it('falls back to the current position when no shot has been recorded yet', () => {
    const row = buildPenaltyShot({ ...atTheLandingSpot, shotHistory: [], currentShot: 1, currentLie: 'tee', distanceToHole: 400 }, 'ob');
    expect(row.lieBefore).toBe('tee');
    expect(row.distanceToHoleAfter).toBe(400);
  });
});

/**
 * 2026-09-10 (owner's test round d69bd372, hole 1): shot 3 entered as tee →
 * fairway 115; the player then hit from the fairway, lost it, and tapped
 * Penalty WITHOUT entering that stroke — and was sent back to the tee at 420.
 * The un-entered stroke is the one that went; it is recorded from the current
 * spot and the replay is from there.
 */
describe('buildPenaltyShot — origin', () => {
  const safeInFairway = makeShotRecord({
    shotNumber: 3, shotType: 'tee', lieBefore: 'tee',
    distanceToHoleBefore: 420, distanceUnitBefore: 'yards',
    result: 'fairway', distanceToHoleAfter: 115, distanceUnitAfter: 'yards',
  });
  const standingInFairway = {
    shotHistory: [safeInFairway],
    currentShot: 4,
    currentLie: 'fairway' as const,
    distanceToHole: 115,
    distanceUnit: 'yards' as const,
  };

  it("'here' replays from the current position, not the last entered shot's start", () => {
    const row = buildPenaltyShot(standingInFairway, 'lost', 'here', 5);
    expect(row).toMatchObject({ shotNumber: 5, lieBefore: 'fairway', distanceToHoleAfter: 115, penaltyType: 'lost' });
  });

  it("'entered' still replays from where the last entered shot was hit", () => {
    const row = buildPenaltyShot(standingInFairway, 'ob', 'entered');
    expect(row).toMatchObject({ shotNumber: 4, lieBefore: 'tee', distanceToHoleAfter: 420 });
  });

  it('water ignores origin: plays on from the drop either way', () => {
    expect(buildPenaltyShot(standingInFairway, 'water', 'entered').distanceToHoleAfter).toBe(115);
    expect(buildPenaltyShot(standingInFairway, 'water', 'here').distanceToHoleAfter).toBe(115);
  });
});

describe('buildErrantStroke', () => {
  it('records the un-entered stroke from the current spot with the ball back at the same spot', () => {
    const state = {
      ...standingState(),
      shotHistory: [],
      currentShot: 1,
      currentLie: 'tee' as const,
      distanceToHole: 420,
      distanceUnit: 'yards' as const,
      usedDriver: true,
    };
    const row = buildErrantStroke(state, makeRoundHole({ par: 4 }));
    expect(row).toMatchObject({
      shotNumber: 1, shotType: 'tee', clubType: 'driver', lieBefore: 'tee',
      distanceToHoleBefore: 420, result: 'other', distanceToHoleAfter: 420, isPenalty: false,
    });
  });

  it('types a fairway stroke by distance and never as a driver', () => {
    const state = { ...standingState(), currentShot: 4, currentLie: 'fairway' as const, distanceToHole: 115, distanceUnit: 'yards' as const, usedDriver: true };
    const row = buildErrantStroke(state, makeRoundHole({ par: 4 }));
    expect(row.shotType).toBe('approach');
    expect(row.clubType).toBe('non_driver');
  });
});

describe('endsWithErrantStrokePair: a water or unplayable shot added with its penalty', () => {
  const drop = (over: Partial<PenaltyDrop> = {}): PenaltyDrop => ({ lie: 'rough', distance: 180, unit: 'yards', usedDriver: true, ...over });
  const added = (where: PenaltyDrop, type: 'water' | 'unplayable' = 'water') => {
    const state = standingState();
    return [buildDroppedStroke(state, makeRoundHole({ par: 4 }), where), buildPenaltyShot(state, type, 'here', 2, where)];
  };
  /** The rows as they come back from the server: only what golf_shots stores. */
  const reloaded = (rows: ReturnType<typeof added>) => rows.map(({ strokeAdded: _, ...row }) => row);

  it.each([
    ['in the rough', drop()],
    ['on the green', drop({ lie: 'green', distance: 30, unit: 'feet' })],
    ['on the same spot', drop({ lie: 'tee', distance: 400 })],
    ['in another lie', drop({ lie: 'other' })],
  ])('dropped %s: one entry, so one Undo lifts both', (_where, where) => {
    expect(endsWithErrantStrokePair(added(where))).toBe(true);
    expect(endsWithErrantStrokePair(added(where, 'unplayable'))).toBe(true);
  });

  it('is still known after a reload when the drop lie tells it apart from an entered shot', () => {
    expect(endsWithErrantStrokePair(reloaded(added(drop())))).toBe(true);
    expect(endsWithErrantStrokePair(reloaded(added(drop({ lie: 'tee', distance: 400 }))))).toBe(true);
  });

  it('a reloaded drop in an "other" lie looks the same as an entered shot, so the shot is kept', () => {
    expect(endsWithErrantStrokePair(reloaded(added(drop({ lie: 'other' }))))).toBe(false);
  });

  it('never takes a shot the player entered', () => {
    expect(endsWithErrantStrokePair([teeShotIntoTrouble, buildPenaltyShot(atTheLandingSpot, 'water')])).toBe(false);
    const inTheRough = { ...teeShotIntoTrouble, result: 'rough' as const };
    const penalty = buildPenaltyShot({ ...atTheLandingSpot, shotHistory: [inTheRough], currentLie: 'rough' }, 'unplayable');
    expect(endsWithErrantStrokePair([inTheRough, penalty])).toBe(false);
  });

  it.each(['ob', 'lost', 'water', 'unplayable'] as const)('never takes an entered shot that went nowhere and says no side (%s)', (type) => {
    // Entry that asks for no side: an "other" shot from an "other" lie, 0 yards. The tap writes the same row for a shot not entered.
    const wentNowhere = { ...teeShotIntoTrouble, lieBefore: 'other' as const, distanceToHoleAfter: teeShotIntoTrouble.distanceToHoleBefore, distanceUnitAfter: teeShotIntoTrouble.distanceUnitBefore, shotDistance: 0 };
    const penalty = buildPenaltyShot({ ...atTheLandingSpot, shotHistory: [wentNowhere], currentLie: 'other', distanceToHole: wentNowhere.distanceToHoleAfter }, type, 'entered');
    expect(endsWithErrantStrokePair([wentNowhere, penalty])).toBe(false);
  });

  it.each(['ob', 'lost'] as const)('still lifts a stroke the tap wrote itself (%s)', (type) => {
    const state = standingState();
    const pair = [buildErrantStroke(state, makeRoundHole({ par: 4 })), buildPenaltyShot(state, type, 'here', 2)];
    expect(endsWithErrantStrokePair(pair)).toBe(true);
    expect(endsWithErrantStrokePair(reloaded(pair))).toBe(true);
  });

  /** The rows after the player edits one of them, relinked as the edit sheet does it. */
  const edited = (rows: ShotRecord[], index: number, change: Partial<ShotRecord>) =>
    keepEnteredShots(rows, relinkAfterEdit(rows.map((row, i) => (i === index ? { ...row, ...change } : row)), index, rows[index]!, 4).history);

  it('never takes an entered shot after a later edit makes the two rows look like one entry', () => {
    // Water on an entered shot; the shot after it is then moved to the rough, and the penalty moves with it.
    const water = buildPenaltyShot(atTheLandingSpot, 'water', 'entered');
    const next = makeShotRecord({ shotNumber: 3, shotType: 'approach', lieBefore: 'other', distanceToHoleBefore: 180, distanceUnitBefore: 'yards', result: 'green', distanceToHoleAfter: 20, distanceUnitAfter: 'feet' });
    const moved = edited([teeShotIntoTrouble, water, next], 2, { lieBefore: 'rough' });
    expect(moved[1]!.lieBefore).toBe('rough');
    expect(endsWithErrantStrokePair(moved.slice(0, 2))).toBe(false);

    // Out of bounds on an entered shot, which is then changed to one that went nowhere.
    const ob = buildPenaltyShot(atTheLandingSpot, 'ob', 'entered');
    const nowhere = edited([teeShotIntoTrouble, ob], 0, { distanceToHoleAfter: 400, shotDistance: 0 });
    expect(nowhere[0]).toMatchObject({ result: 'other', distanceToHoleAfter: 400, shotDistance: 0 });
    expect(endsWithErrantStrokePair(nowhere)).toBe(false);
  });

  it('keeps an entered shot when its penalty is changed to another kind', () => {
    const ob = buildPenaltyShot(atTheLandingSpot, 'ob', 'entered');
    expect(endsWithErrantStrokePair(edited([teeShotIntoTrouble, ob], 1, { penaltyType: 'water' }))).toBe(false);
  });

  it('marks nothing on a pair the tap wrote, whatever else on the hole is edited', () => {
    const next = makeShotRecord({ shotNumber: 3, shotType: 'approach', lieBefore: 'rough', distanceToHoleBefore: 180, distanceUnitBefore: 'yards', result: 'green', distanceToHoleAfter: 20, distanceUnitAfter: 'feet' });
    const rows = [...added(drop()), next];
    const after = edited(rows, 2, { distanceToHoleAfter: 12 });
    expect(after[1]).toEqual(rows[1]);
    expect(endsWithErrantStrokePair(after.slice(0, 2))).toBe(true);
  });

  it('still lifts both after a side is put on the stroke the tap wrote and taken off again', () => {
    const withSide = edited(added(drop()), 0, { missDirection: 'left' });
    expect(endsWithErrantStrokePair(withSide)).toBe(false);
    expect(endsWithErrantStrokePair(edited(withSide, 0, { missDirection: undefined }))).toBe(true);
  });

  it('still lifts both after the penalty added with its shot is changed to another kind', () => {
    const [stroke, water] = added(drop());
    expect(endsWithErrantStrokePair([stroke!, { ...water!, penaltyType: 'ob' }])).toBe(true);
  });

  it('never takes that shot either once its first penalty was deleted and another one added to it', () => {
    const [stroke] = added(drop({ lie: 'other' }));
    const again = buildPenaltyShot({ ...atTheLandingSpot, shotHistory: [stroke!] }, 'water');
    expect(endsWithErrantStrokePair([stroke!, again])).toBe(false);
  });

  it('a second penalty added after the pair is lifted alone', () => {
    const pair = added(drop());
    const again = buildPenaltyShot({ ...atTheLandingSpot, shotHistory: pair, currentShot: 3, currentLie: 'rough' }, 'water');
    expect(endsWithErrantStrokePair([...pair, again])).toBe(false);
  });
});
