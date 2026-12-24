/**
 * A stored shot (`golf_shots`, with its putt or approach details) as the shot tracker holds it. Continuing a round and
 * correcting a hole of a posted one (round-correction.ts) both start from the stored shots, so both read them here.
 */
import { lieAfterRecoveryFromRow } from '@/lib/golf/data-prompts/recovery';
import type { Tables } from '@/lib/types/database';
import type { ApproachMissDirection, PuttMissTag, ShotRecord } from '@/lib/types/golf';

type GolfShot = Tables<'golf_shots'>;

const PUTT_MISS_TAGS = new Set<PuttMissTag>(['low', 'high', 'short', 'long']);
const APPROACH_MISS_DIRECTIONS = new Set<ApproachMissDirection>([
  'short',
  'long',
  'left',
  'right',
  'short_left',
  'short_right',
  'long_left',
  'long_right',
]);

function parsePuttMissTags(shot: GolfShot): PuttMissTag[] | undefined {
  const shotType = shot.shot_type ?? '';
  if (shotType !== 'putting' && shotType !== 'putt') return undefined;
  if (!shot.miss_direction) return undefined;
  const tags = shot.miss_direction
    .toLowerCase()
    .split('_')
    .filter(tag => PUTT_MISS_TAGS.has(tag as PuttMissTag)) as PuttMissTag[];
  return tags.length > 0 ? tags : undefined;
}

function parseApproachMissDirection(shot: GolfShot): ApproachMissDirection | undefined {
  const shotType = shot.shot_type ?? '';
  if (shotType !== 'approach' && shotType !== 'around_green') return undefined;
  if (!shot.miss_direction) return undefined;
  const normalized = shot.miss_direction.toLowerCase().replace('-', '_') as ApproachMissDirection;
  return APPROACH_MISS_DIRECTIONS.has(normalized) ? normalized : undefined;
}

function parseApproachMissLieType(shot: GolfShot): ShotRecord['approachMissLieType'] | undefined {
  const source = shot.lie_after ?? shot.result;
  if (!source) return undefined;
  switch (source) {
    case 'fairway':
      return 'fairway';
    case 'rough':
      return 'rough';
    case 'sand':
      return 'bunker';
    case 'hazard':
    case 'penalty':
    case 'other':
      return 'hazard';
    default:
      return undefined;
  }
}

function derivePuttDistanceFeet(shot: GolfShot): number | undefined {
  const shotType = shot.shot_type ?? '';
  if (shotType !== 'putting' && shotType !== 'putt') return undefined;
  if (shot.putt_distance_feet != null) return Math.min(shot.putt_distance_feet, 500);
  if (shot.distance_to_hole_before == null) return undefined;
  const feet = shot.distance_unit_before === 'yards'
    ? shot.distance_to_hole_before * 3
    : shot.distance_to_hole_before;
  // Clamp to DB CHECK constraint max (500 feet)
  return Math.min(feet, 500);
}

/** A stored shot as the tracker holds it. The details win over the parts of them packed into the shot row. */
export function mapShotToRecord(
  shot: GolfShot,
  puttDetail?: { miss_tags: string[] | null; break_direction?: string | null; estimated_break_inches?: number | null },
  approachDetail?: { miss_direction: string | null; lie_type: string | null; distance_from_green_yards: number | null },
): ShotRecord {
  const shotType = (shot.shot_type ?? 'approach') as ShotRecord['shotType'];
  const distanceUnitBefore = (shot.distance_unit_before ??
    (shotType === 'putting' ? 'feet' : 'yards')) as ShotRecord['distanceUnitBefore'];
  const distanceUnitAfter = (shot.distance_unit_after ??
    (shot.result === 'green' || shot.result === 'hole' ? 'feet' : 'yards')) as ShotRecord['distanceUnitAfter'];

  // Bug 5 fix: Prefer putt miss tags from putt_details table over parsing miss_direction
  let puttMissTags: PuttMissTag[] | undefined;
  if (puttDetail?.miss_tags && puttDetail.miss_tags.length > 0) {
    puttMissTags = puttDetail.miss_tags.filter(
      tag => PUTT_MISS_TAGS.has(tag as PuttMissTag)
    ) as PuttMissTag[];
    if (puttMissTags.length === 0) puttMissTags = undefined;
  } else {
    puttMissTags = parsePuttMissTags(shot);
  }

  // Bug 6 fix: Prefer approach miss details from approach_miss_details table
  let approachMissDir = parseApproachMissDirection(shot);
  let approachMissLie = parseApproachMissLieType(shot);
  let distanceFromGreenYards: number | undefined;

  if (approachDetail) {
    if (approachDetail.miss_direction) {
      const normalized = approachDetail.miss_direction.toLowerCase().replace('-', '_') as ApproachMissDirection;
      if (APPROACH_MISS_DIRECTIONS.has(normalized)) {
        approachMissDir = normalized;
      }
    }
    if (approachDetail.lie_type) {
      const lieMap: Record<string, ShotRecord['approachMissLieType']> = {
        fairway: 'fairway', rough: 'rough', sand: 'bunker', bunker: 'bunker', hazard: 'hazard',
      };
      approachMissLie = lieMap[approachDetail.lie_type] ?? approachMissLie;
    }
    if (approachDetail.distance_from_green_yards != null) {
      distanceFromGreenYards = approachDetail.distance_from_green_yards;
    }
  }

  return {
    id: shot.id,
    shotNumber: shot.shot_number,
    shotType,
    clubType: (shot.club_type || 'non_driver') as ShotRecord['clubType'],
    lieBefore: (shot.lie_before || 'other') as ShotRecord['lieBefore'],
    distanceToHoleBefore: shot.distance_to_hole_before ?? 0,
    distanceUnitBefore,
    result: (shot.result || 'other') as ShotRecord['result'],
    distanceToHoleAfter: shot.distance_to_hole_after ?? 0,
    distanceUnitAfter,
    shotDistance: shot.shot_distance ?? 0,
    missDirection: shot.miss_direction ?? undefined,
    puttBreak: (shot.putt_break ?? puttDetail?.break_direction ?? undefined) as ShotRecord['puttBreak'],
    puttSlope: (shot.putt_slope ?? undefined) as ShotRecord['puttSlope'],
    isPenalty: shot.is_penalty ?? false,
    penaltyType: (shot.penalty_type ?? undefined) as ShotRecord['penaltyType'],
    puttMissTags,
    ...(puttDetail?.estimated_break_inches != null ? { puttEstimatedBreakInches: puttDetail.estimated_break_inches } : {}),
    puttDistanceFeet: derivePuttDistanceFeet(shot),
    approachMissDirection: approachMissDir,
    approachMissLieType: approachMissLie,
    distanceFromGreenYards,
    // Slice 8b recovery tap: absent until the held migration adds the column.
    ...(lieAfterRecoveryFromRow(shot) !== undefined ? { lieAfterRecovery: lieAfterRecoveryFromRow(shot) } : {}),
  };
}
