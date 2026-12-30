/**
 * One hole as the database stores it, built from the hole as the phone holds it.
 *
 * A finished round (round-submit.ts) and a correction to one hole of a posted
 * round (round-correction.ts) write the same four row sets, so both build them
 * here. Plain server module: no server directive, nothing here is an action.
 */
import type { ShotRecord } from '@/lib/types/golf';
import { lieAfterRecoveryPayload } from '@/lib/golf/data-prompts/recovery';
import { deriveLieAfter } from '@/lib/utils/shot-helpers';
import { derivePuttDistanceFeet, derivePuttMade, isRealApproachShot, toDbLieType } from './golf-action-shared';
import type {
  RoundApproachDetailPayload,
  RoundHolePayload,
  RoundPuttDetailPayload,
  RoundShotGroupPayload,
} from './golf-action-shared';

/**
 * Calculate GIR (Green in Regulation) from shot data
 * GIR = reaching the green in (par - 2) strokes or fewer
 * Par 3: 1 shot, Par 4: 2 shots, Par 5: 3 shots
 */
/** Source of truth for GIR calculation on stored rounds. Client-side calculateHoleStats() in shot-helpers.ts mirrors this logic. */
export function calculateGirFromShots(
  shots: ReadonlyArray<{ shotNumber: number; result: string | null }>,
  par: number,
): boolean {
  const greenHitResults = ['green', 'hole', 'gir'];
  const shotToGreen = shots.find(s =>
    greenHitResults.includes((s.result || '').toLowerCase())
  );

  if (!shotToGreen) return false;

  // GIR means reaching green in (par - 2) strokes or fewer
  return shotToGreen.shotNumber <= (par - 2);
}

/** The figures of a hole its row needs. */
export interface HolePayloadSource {
  holeNumber: number;
  par: number;
  yardage?: number | null;
  score: number;
  putts: number;
  fairwayHit?: boolean | null;
  penaltyStrokes?: number | null;
  scrambleAttempt: boolean;
  scrambleMade: boolean;
  sandSaveAttempt: boolean;
  sandSaveMade: boolean;
  shots: ShotRecord[];
}

export function holeRowPayload(hole: HolePayloadSource): RoundHolePayload {
  return {
    hole_number: hole.holeNumber,
    par: hole.par,
    yardage: hole.yardage ?? null,
    score: hole.score,
    putts: hole.putts,
    fairway_hit: hole.fairwayHit ?? null,
    gir: calculateGirFromShots(hole.shots, hole.par),
    penalty_strokes: hole.penaltyStrokes ?? null,
    up_and_down: hole.scrambleAttempt ? hole.scrambleMade : null,
    sand_save: hole.sandSaveAttempt ? hole.sandSaveMade : null,
  };
}

type HoleShots = Pick<HolePayloadSource, 'holeNumber' | 'par' | 'shots'>;

export function shotGroupPayload(hole: HoleShots): RoundShotGroupPayload {
  return {
    hole_number: hole.holeNumber,
    shots: hole.shots.map(shot => ({
      shot_number: shot.shotNumber,
      shot_type: shot.shotType,
      club_type: shot.clubType,
      lie_before: shot.lieBefore,
      lie_after: deriveLieAfter(shot),
      distance_to_hole_before: shot.distanceToHoleBefore,
      distance_unit_before: shot.distanceUnitBefore,
      result: shot.result,
      distance_to_hole_after: shot.distanceToHoleAfter,
      distance_unit_after: shot.distanceUnitAfter,
      shot_distance: shot.shotDistance,
      miss_direction: shot.missDirection || null,
      putt_break: shot.puttBreak || null,
      putt_slope: shot.puttSlope || null,
      putt_distance_feet: derivePuttDistanceFeet(shot),
      putt_made: derivePuttMade(shot),
      is_penalty: shot.isPenalty,
      penalty_type: shot.penaltyType || null,
      ...lieAfterRecoveryPayload(shot),
    })),
  };
}

/** Putt details keyed by (hole_number, shot_number). */
export function puttDetailPayload(hole: HoleShots): RoundPuttDetailPayload[] {
  return hole.shots
    .filter(shot => shot.shotType === 'putting')
    .map(shot => {
      const rawDist = shot.puttDistanceFeet ?? derivePuttDistanceFeet(shot);
      return {
        hole_number: hole.holeNumber,
        shot_number: shot.shotNumber,
        miss_tags: shot.puttMissTags || [],
        break_direction: shot.puttBreak || null,
        ...(shot.puttEstimatedBreakInches != null ? { estimated_break_inches: shot.puttEstimatedBreakInches } : {}),
        distance_feet: rawDist != null ? Math.min(rawDist, 500) : null,
        made: shot.result === 'hole',
      };
    });
}

/** Approach details keyed by (hole_number, shot_number). */
export function approachDetailPayload(hole: HoleShots): RoundApproachDetailPayload[] {
  return hole.shots
    // Tee shots on par 3s ARE the approach; layups and post-penalty tee
    // shots are NOT, even though they carry shot_type='approach'.
    .filter(shot => isRealApproachShot(shot, hole.par) &&
      shot.result !== 'green' && shot.result !== 'hole')
    .map(shot => ({
      hole_number: hole.holeNumber,
      shot_number: shot.shotNumber,
      miss_direction: shot.approachMissDirection || null,
      lie_type: toDbLieType(shot.approachMissLieType),
      distance_from_green_yards: shot.distanceToHoleAfter != null
        ? (shot.distanceUnitAfter === 'feet'
          ? Math.round(shot.distanceToHoleAfter / 3)
          : shot.distanceToHoleAfter)
        : null,
    }));
}
