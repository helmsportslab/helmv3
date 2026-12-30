/**
 * The opening tee shot of each par 4 and par 5, priced in strokes gained
 * (CH-C51). Pure: `loadTeeShotsForStrategy` (`shot-source.ts`) reads the rows.
 *
 * One ball per hole: the first shot on it. A re-hit after a penalty is not a
 * second drive, and counting it as one put the same hole in the driver's
 * numbers twice.
 */
import { shotSgForRound, type RawShotRow } from '@/lib/coachhelm/v3/generators/insight-angles/shot-sg';

export interface TeeStrategyShot {
  round_id: string;
  hole_number: number | null;
  club_type: 'driver' | 'non_driver';
  /** 4 or 5; par 3s have no driver decision and are left out. */
  par: 4 | 5;
  /** The hole's length from this tee, in yards. */
  yards: number;
  /** Strokes gained by the tee shot, less every penalty stroke it earned. */
  strokes_gained: number;
}

/** A `golf_shots` row with the par of its hole. */
export type OpeningShotRow = RawShotRow & { golf_holes: { par: number | null } | null };

/** The most shots of a hole the opening ball and its penalties can take. */
export const OPENING_SHOT_LIMIT = 5;

/** Penalty rows straight after the opening shot, before the next ball is played. */
function penaltiesEarned(hole: readonly OpeningShotRow[]): number {
  let n = 0;
  for (const row of hole.slice(1)) {
    if (row.is_penalty !== true) break;
    n += 1;
  }
  return n;
}

/**
 * One priced tee shot per par 4 and par 5. A hole is left out when its first
 * row is not a tee shot with a known club (a lone penalty row says nothing
 * about which club was hit), or when the shot has no start or finish to price.
 */
export function openingTeeShots(rows: readonly OpeningShotRow[], scale: number): TeeStrategyShot[] {
  const byHole = new Map<string, OpeningShotRow[]>();
  for (const row of rows) {
    if (!row.hole_id) continue;
    const list = byHole.get(row.hole_id);
    if (list) list.push(row);
    else byHole.set(row.hole_id, [row]);
  }

  const out: TeeStrategyShot[] = [];
  for (const [holeId, unsorted] of byHole) {
    const hole = [...unsorted].sort((a, b) => a.shot_number - b.shot_number || a.id.localeCompare(b.id));
    const first = hole[0]!;
    const par = first.golf_holes?.par;
    if (par !== 4 && par !== 5) continue;
    if (first.shot_type !== 'tee' || first.is_penalty === true) continue;
    if (first.club_type !== 'driver' && first.club_type !== 'non_driver') continue;

    const sg = shotSgForRound(hole, new Map([[holeId, par]]), scale, { endpoint: 'next_shot_start' })
      .find((s) => s.shotId === first.id)?.sg;
    if (sg === undefined || !Number.isFinite(sg)) continue;
    // Priced, so the start distance is a positive number.
    const start = Number(first.distance_to_hole_before);
    out.push({
      round_id: first.round_id,
      hole_number: first.hole_number,
      club_type: first.club_type,
      par,
      yards: first.distance_unit_before === 'feet' ? start / 3 : start,
      strokes_gained: sg - penaltiesEarned(hole),
    });
  }
  return out;
}
