import { useCallback } from 'react';
import type { ShotRecord, RoundHole } from '@/lib/types/golf';
import { calculateShotDistanceWithDirection } from '@/lib/utils/shot-helpers';
import { getShotTypeFromState, type PenaltyOrigin, type ShotTrackingState, type ShotAction } from './use-shot-state-machine';

export type PenaltyType = NonNullable<ShotRecord['penaltyType']>;

/** OB and lost ball are stroke AND distance: the next stroke is replayed from the original spot. */
export const STROKE_AND_DISTANCE_PENALTIES: ReadonlySet<PenaltyType> = new Set(['ob', 'lost']);

/** Water and unplayable: the ball is dropped, usually nowhere near where the shot was hit from. */
export function isDropPenalty(type: string | null): boolean {
  return type === 'water' || type === 'unplayable';
}

/** Where the player dropped after a water / unplayable shot they had not entered yet, in stored units. */
export interface PenaltyDrop {
  lie: ShotRecord['lieBefore'];
  distance: number;
  unit: ShotRecord['distanceUnitBefore'];
  /** The club of a par 4/5 tee shot; the entry panel asks for it on every other tee shot. */
  usedDriver: boolean | null;
}

/**
 * Build the penalty row for the shot the player just recorded.
 *
 * The row is a stroke of its own (the scorecard counts rows), and its
 * `lieBefore` / `distanceToHoleAfter` are where the ball is played from NEXT —
 * that is what the reducer and the continue-round reload restore position from.
 *
 * - Water / unplayable: the player drops and plays on from where they said the
 *   ball finished, so the row keeps the current position (two rows, correct).
 *   For a shot not entered yet, `drop` says where that is (buildDroppedStroke
 *   writes the shot itself).
 * - OB / lost: stroke and distance. The ball goes back to where the errant shot
 *   was hit from — its `lieBefore` and `distanceToHoleBefore` — so the next
 *   stroke is entered from there (the re-tee at full yardage). Before this, the
 *   row copied the provisional's landing spot and the replayed stroke was never
 *   recorded: 24 of 37 OB tee shots and 24 of 29 lost balls in the 90 days to
 *   2026-09-09 scored one stroke short.
 *
 * Stats charge the penalty to the shot that earned it (the preceding real shot
 * on the hole — see getPenaltyCategory), so the row's own position no longer
 * decides the strokes-gained category either way.
 */
export function buildPenaltyShot(
  state: Pick<ShotTrackingState, 'shotHistory' | 'currentShot' | 'currentLie' | 'distanceToHole' | 'distanceUnit'>,
  penaltyType: PenaltyType,
  /**
   * Which stroke went OB / was lost. 'entered' replays from where the last
   * entered shot was hit; 'here' (a stroke not yet on the card — see
   * buildErrantStroke) replays from the current position. Water / unplayable
   * ignore this: the player plays on from the drop either way.
   */
  origin: PenaltyOrigin = 'entered',
  /** Shot number for the row; defaults to the current shot. Passed when an
   *  errant stroke is being written just ahead of this row. */
  shotNumber: number = state.currentShot,
  drop: PenaltyDrop | null = null,
): ShotRecord {
  const offending = [...state.shotHistory].reverse().find(s => !s.isPenalty) ?? null;
  const strokeAndDistance =
    STROKE_AND_DISTANCE_PENALTIES.has(penaltyType) && origin === 'entered' && offending !== null;

  const lieBefore = strokeAndDistance ? offending.lieBefore : (drop?.lie ?? state.currentLie);
  const distanceToHoleAfter = strokeAndDistance ? offending.distanceToHoleBefore : (drop?.distance ?? state.distanceToHole);
  const distanceUnitAfter = strokeAndDistance ? offending.distanceUnitBefore : (drop?.unit ?? state.distanceUnit);

  const row: ShotRecord = {
    shotNumber,
    shotType: 'penalty',
    clubType: 'non_driver',
    lieBefore,
    distanceToHoleBefore: distanceToHoleAfter,
    distanceUnitBefore: distanceUnitAfter,
    result: 'penalty',
    distanceToHoleAfter,
    distanceUnitAfter,
    shotDistance: 0,
    isPenalty: true,
    penaltyType,
    ...(drop && { strokeAdded: true }),
  };
  // The player entered the shot in front. Say so where the two rows alone would read as one entry, so Undo keeps it.
  // Where only a later edit makes them read that way, `keepEnteredShots` says it then.
  return origin === 'entered' && endsWithErrantStrokePair([...state.shotHistory, row]) ? { ...row, strokeAdded: false } : row;
}

/**
 * The stroke that went OB / was lost when the player taps Penalty WITHOUT
 * having entered it (origin 'here'): they were standing at the current
 * position, hit, and the ball is gone. It counts — that is the stroke the
 * scorecard was missing whenever the replay was entered from the wrong spot
 * — so it goes on the card as a real shot from here whose ball ends up back
 * here (stroke and distance), immediately ahead of the penalty row.
 */
export function buildErrantStroke(state: ShotTrackingState, currentHole: RoundHole | undefined): ShotRecord {
  return {
    shotNumber: state.currentShot,
    shotType: getShotTypeFromState(state, currentHole),
    // Mirrors FairwayShotTracking.getClubType: driver only when the player
    // said so on a non-par-3 tee; a lost putt is not a thing.
    clubType: state.currentLie === 'tee' && currentHole?.par !== 3 && state.usedDriver ? 'driver' : 'non_driver',
    lieBefore: state.currentLie,
    distanceToHoleBefore: state.distanceToHole,
    distanceUnitBefore: state.distanceUnit,
    result: 'other',
    distanceToHoleAfter: state.distanceToHole,
    distanceUnitAfter: state.distanceUnit,
    shotDistance: 0,
    isPenalty: false,
  };
}

/**
 * The shot that found the water or an unplayable lie when the player taps
 * Penalty WITHOUT having entered it. Same reason as buildErrantStroke: the
 * scorecard counts rows, and the penalty row alone left the hole a stroke
 * short. It is the row live entry writes for a ball in trouble ("other",
 * finishing at the drop), so nothing downstream sees a new kind of shot.
 */
export function buildDroppedStroke(state: ShotTrackingState, currentHole: RoundHole | undefined, drop: PenaltyDrop): ShotRecord {
  const yards = (distance: number, unit: 'yards' | 'feet') => (unit === 'feet' ? distance / 3 : distance);
  const putting = state.currentLie === 'green';
  return {
    ...buildErrantStroke({ ...state, usedDriver: drop.usedDriver }, currentHole),
    ...(putting && {
      clubType: 'putter' as const,
      puttDistanceFeet: state.distanceUnit === 'yards' ? state.distanceToHole * 3 : state.distanceToHole,
    }),
    distanceToHoleAfter: drop.distance,
    distanceUnitAfter: drop.unit,
    shotDistance: Math.round(
      calculateShotDistanceWithDirection(yards(state.distanceToHole, state.distanceUnit), yards(drop.distance, drop.unit), null),
    ),
  };
}

/**
 * Does the card end in a stroke the Penalty tap wrote itself, plus its
 * penalty? The two rows are ONE gesture, so Undo must lift both: leaving the
 * auto-written "other" stroke behind would strand a shot the player never
 * entered and restore a position from it.
 *
 * The rows are plain golf_shots, so after a reload they are recognised by
 * shape. OB / lost (`buildErrantStroke`): a 0-yard "other" stroke that ends
 * where it began, then a penalty that replays from that same spot. Water /
 * unplayable (`buildDroppedStroke`): see `endsWithDroppedStroke`.
 *
 * A shot the player entered into trouble always says which side it missed on
 * (entry asks for it off the green), and the tap never writes a side. So a
 * stroke with one is the player's own and is never lifted, whatever else it
 * looks like: a duffed shot that gained no ground. Nor is any shot left in front
 * of the penalty after the added stroke was deleted, nor one the penalty was put
 * on by the player (`strokeAdded` is false).
 */
export function endsWithErrantStrokePair(shotHistory: readonly ShotRecord[]): boolean {
  const penalty = shotHistory[shotHistory.length - 1];
  const errant = shotHistory[shotHistory.length - 2];
  if (!penalty?.isPenalty || !penalty.penaltyType || !errant || penalty.strokeAdded === false) return false;
  if (errant.isPenalty || errant.result !== 'other') return false;
  if (errant.missDirection || errant.approachMissDirection || errant.puttMissTags?.length) return false;
  if (penalty.strokeAdded === true) return true;
  if (isDropPenalty(penalty.penaltyType)) return endsWithDroppedStroke(errant, penalty);
  return (
    endsWhereItBegan(errant) &&
    penalty.lieBefore === errant.lieBefore &&
    penalty.distanceToHoleAfter === errant.distanceToHoleBefore &&
    penalty.distanceUnitAfter === errant.distanceUnitBefore
  );
}

/**
 * After an edit, an insert or a delete moved a hole's rows: a penalty that did not read as one entry with the stroke in front
 * of it before, and does now, only came to look that way. The stroke is treated as the player's own: the penalty is marked and
 * Undo lifts it alone. A penalty known to have been written with its stroke keeps its mark. `wasAt` gives where a row of `after` stood in `before`.
 */
export function keepEnteredShots(before: readonly ShotRecord[], after: ShotRecord[], wasAt: (index: number) => number = (i) => i): ShotRecord[] {
  return after.map((row, i) =>
    row.strokeAdded !== true && endsWithErrantStrokePair(after.slice(0, i + 1)) && !endsWithErrantStrokePair(before.slice(0, wasAt(i) + 1)) ? { ...row, strokeAdded: false } : row,
  );
}

function endsWhereItBegan(shot: ShotRecord): boolean {
  return shot.shotDistance === 0 && shot.distanceToHoleAfter === shot.distanceToHoleBefore && shot.distanceUnitAfter === shot.distanceUnitBefore;
}

/**
 * `strokeAdded` says so until the round is reloaded. After that, a penalty on
 * an entered "other" shot always copies that shot's `other` lie, so a drop in
 * any named lie (or a stroke that went nowhere) was written by the tap. A
 * reloaded drop in an "other" lie looks the same as an entered shot: Undo
 * then lifts the penalty alone, and never a shot the player may have entered.
 */
function endsWithDroppedStroke(errant: ShotRecord, penalty: ShotRecord): boolean {
  return penalty.lieBefore !== 'other' || endsWhereItBegan(errant);
}

interface UsePenaltyHandlerParams {
  state: ShotTrackingState;
  dispatch: React.Dispatch<ShotAction>;
  currentHole: RoundHole;
  onSaveShot?: (shot: ShotRecord) => void;
}

export function usePenaltyHandler({
  state,
  dispatch,
  currentHole,
  onSaveShot,
}: UsePenaltyHandlerParams) {
  const handleAddPenalty = useCallback(() => {
    dispatch({ type: 'SHOW_PENALTY_MODAL' });
  }, [dispatch]);

  /**
   * `drop` is for a water / unplayable shot not entered yet: the shot is written with its penalty. `usedDriver` is the
   * club the sheet asked for on a lost or out of bounds tee shot not entered yet (RND-C14).
   */
  const confirmPenalty = useCallback((drop: PenaltyDrop | null = null, usedDriver: boolean | null = state.usedDriver) => {
    if (!state.penaltyType) return;
    if (state.shotHistory.some(s => s.result === 'hole')) return;

    const penaltyType = state.penaltyType as PenaltyType;
    const notEntered = state.penaltyOrigin === 'here';
    let errantStroke: ShotRecord | undefined;
    if (notEntered && STROKE_AND_DISTANCE_PENALTIES.has(penaltyType)) errantStroke = buildErrantStroke({ ...state, usedDriver }, currentHole);
    else if (notEntered && drop) errantStroke = buildDroppedStroke(state, currentHole, drop);
    // A drop penalty with no shot before it and no drop named would score the hole a stroke short: write nothing.
    else if (notEntered) return;
    const penaltyShot = buildPenaltyShot(
      state,
      penaltyType,
      state.penaltyOrigin,
      errantStroke ? state.currentShot + 1 : state.currentShot,
      notEntered ? drop : null,
    );

    dispatch({ type: 'CONFIRM_PENALTY', payload: penaltyShot, errantStroke });
    if (errantStroke) onSaveShot?.(errantStroke);
    onSaveShot?.(penaltyShot);
  }, [state, dispatch, currentHole, onSaveShot]);

  return { handleAddPenalty, confirmPenalty };
}
