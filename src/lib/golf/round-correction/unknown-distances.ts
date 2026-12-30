/**
 * RND-C18: the tracker holds a distance that was never recorded as 0, so a posted hole's shots come back from the correction
 * sheet with zeros the player did not enter. This puts "not known" back before the hole is saved: a corrected penalty must not
 * turn an unknown distance on another shot into a real 0.
 *
 * A shot never starts at 0, and only a holed one ends there.
 */
type ShotRow = {
  distance_to_hole_before: number;
  distance_unit_before: string;
  result: string | null;
  distance_to_hole_after: number | null;
  distance_unit_after: string | null;
  shot_distance: number | null;
  shot_type: string | null;
  putt_distance_feet: number | null;
  is_penalty: boolean;
};

export type KnownDistances<T extends ShotRow> = Omit<T, 'distance_to_hole_before'> & { distance_to_hole_before: number | null };

export function forgetUnknownDistances<T extends ShotRow>(shot: T): KnownDistances<T> {
  const before = shot.distance_to_hole_before || null;
  const after = shot.result === 'hole' ? shot.distance_to_hole_after : shot.distance_to_hole_after || null;
  const stayed = before === after && shot.distance_unit_before === shot.distance_unit_after;
  // A 0 between two known places is real for a penalty, a ball that did not move and a tap-in too short to count.
  const wentNowhere = before != null && after != null && (stayed || shot.is_penalty || shot.shot_type === 'putting');
  return {
    ...shot,
    distance_to_hole_before: before,
    distance_to_hole_after: after,
    shot_distance: shot.shot_distance || (wentNowhere ? shot.shot_distance : null),
    putt_distance_feet: shot.putt_distance_feet || null,
  };
}
