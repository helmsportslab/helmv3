/**
 * How far a posted putt was judged to break goes with that putt. A putt that now starts somewhere else or breaks another way
 * (changed itself, or moved by a change to the shot before it) is another putt, so it is saved without the old figure.
 */
import type { ShotRecord } from '@/lib/types/golf';

const samePutt = (a: ShotRecord, b: ShotRecord) =>
  a.shotType === 'putting' &&
  b.shotType === 'putting' &&
  a.distanceToHoleBefore === b.distanceToHoleBefore &&
  a.distanceUnitBefore === b.distanceUnitBefore &&
  (a.puttBreak ?? null) === (b.puttBreak ?? null) &&
  a.puttEstimatedBreakInches === b.puttEstimatedBreakInches;

export function keepSavedBreaks(posted: readonly ShotRecord[], shots: readonly ShotRecord[]): ShotRecord[] {
  return shots.map((shot) => {
    if (shot.puttEstimatedBreakInches === undefined || posted.some((was) => samePutt(was, shot))) return shot;
    const { puttEstimatedBreakInches: _old, ...rest } = shot;
    return rest;
  });
}
