/**
 * Put a penalty the player forgot onto a hole that is already played out.
 *
 * Live entry adds a penalty at the end of the ledger (use-penalty-handler.ts);
 * here the hole is complete, so the rows go in beside the shot that earned it
 * and every shot after them keeps what the player entered:
 * - water / unplayable: one row where the ball was dropped, which is where the
 *   next shot already starts. One stroke.
 * - out of bounds / lost: stroke and distance. When the next shot starts where
 *   this one did, the replay is on the card and only the penalty is missing.
 *   Otherwise the shot on the card IS the replay, so the lost stroke and its
 *   penalty go in ahead of it. Two strokes.
 */
import type { ShotRecord } from '@/lib/types/golf';
import { lieFromShotResult } from '@/lib/utils/shot-helpers';

export type MissedPenaltyType = NonNullable<ShotRecord['penaltyType']>;

type Spot = { lie: ShotRecord['lieBefore']; distance: number; unit: ShotRecord['distanceUnitBefore'] };

const isStrokeAndDistance = (type: MissedPenaltyType) => type === 'ob' || type === 'lost';
const isPenaltyRow = (shot: ShotRecord) => shot.isPenalty || shot.shotType === 'penalty' || shot.result === 'penalty';
const startsWhere = (a: ShotRecord, b: ShotRecord) =>
  a.lieBefore === b.lieBefore && a.distanceToHoleBefore === b.distanceToHoleBefore && a.distanceUnitBefore === b.distanceUnitBefore;

/** Can this shot have earned a penalty that is not on the card yet? */
export function penaltyFits(history: readonly ShotRecord[], index: number, type: MissedPenaltyType): boolean {
  const shot = history[index];
  if (!shot || isPenaltyRow(shot) || shot.result === 'hole') return false;
  const next = history[index + 1];
  if (next && isPenaltyRow(next)) return false;
  // A ball that finished on the green was never dropped, and a putt does not go out of bounds.
  return isStrokeAndDistance(type) ? shot.shotType !== 'putting' : shot.result !== 'green';
}

function penaltyRow(spot: Spot, type: MissedPenaltyType): ShotRecord {
  return {
    shotNumber: 0,
    shotType: 'penalty',
    clubType: 'non_driver',
    lieBefore: spot.lie,
    distanceToHoleBefore: spot.distance,
    distanceUnitBefore: spot.unit,
    result: 'penalty',
    distanceToHoleAfter: spot.distance,
    distanceUnitAfter: spot.unit,
    shotDistance: 0,
    isPenalty: true,
    penaltyType: type,
  };
}

/** The stroke that left the course: hit from where the replay was, finishing back there. */
function lostStroke(replay: ShotRecord): ShotRecord {
  return {
    shotNumber: 0,
    shotType: replay.shotType,
    clubType: replay.clubType,
    lieBefore: replay.lieBefore,
    distanceToHoleBefore: replay.distanceToHoleBefore,
    distanceUnitBefore: replay.distanceUnitBefore,
    result: 'other',
    distanceToHoleAfter: replay.distanceToHoleBefore,
    distanceUnitAfter: replay.distanceUnitBefore,
    shotDistance: 0,
    isPenalty: false,
  };
}

/** The hole with the missed penalty on it, renumbered; null when that shot cannot have earned one. */
export function addMissedPenalty(history: readonly ShotRecord[], index: number, type: MissedPenaltyType): ShotRecord[] | null {
  const shot = history[index];
  if (!shot || !penaltyFits(history, index, type)) return null;
  const start: Spot = { lie: shot.lieBefore, distance: shot.distanceToHoleBefore, unit: shot.distanceUnitBefore };
  const next = history[index + 1];

  let rows: ShotRecord[];
  if (!isStrokeAndDistance(type)) {
    const drop: Spot = next
      ? { lie: next.lieBefore, distance: next.distanceToHoleBefore, unit: next.distanceUnitBefore }
      : { lie: lieFromShotResult(shot), distance: shot.distanceToHoleAfter, unit: shot.distanceUnitAfter };
    rows = [shot, penaltyRow(drop, type)];
  } else if (next && startsWhere(next, shot)) {
    rows = [shot, penaltyRow(start, type)];
  } else {
    rows = [lostStroke(shot), penaltyRow(start, type), shot];
  }

  return [...history.slice(0, index), ...rows, ...history.slice(index + 1)]
    .map((row, i) => ({ ...row, shotNumber: i + 1 }));
}
