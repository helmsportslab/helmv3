import { courseName, teeColorFor, teeLabel, type ChTeeColor } from './rounds-shape';
import { recordedPutts } from './round-scope';
import { withCanonicalRoundTotal } from '@/lib/golf/round-total';

/*
 * Team Hub's Recent rounds (RD-003): the shapes the tile and the workspace draw, and the pure steps that build them from the
 * rows `loadHubRounds` reads. No server code here, so the preview fixtures, the tests and the client share it (like hub-shape.ts).
 */

/** The newest rounds the tile and the workspace show; the rest live on the Rounds page (C-4). */
export const HUB_ROUNDS_LIMIT = 20;

/**
 * One segment a hole: true for a green hit, false for a miss, null where the hole has no GIR recorded (drawn as a hairline
 * outline). The strip itself is null for a round posted as a total, which has no holes to draw.
 */
export type ChGreensStrip = Array<boolean | null>;

export interface ChHubRound {
  id: string;
  playerId: string;
  /** The player's full name; a player's own board draws the course as the title instead. */
  player: string;
  /** yyyy-mm-dd. */
  date: string;
  course: string;
  /** "Blue tees", or null when none was recorded. */
  tee: string | null;
  teeColor: ChTeeColor | null;
  holes: number;
  /** Strokes, or null when no score was recorded (the slip leaves the score out, never prints 0). */
  score: number | null;
  toPar: number | null;
  /** Null for a round posted as a total: the slip says "Posted as a total" where the strip goes. */
  greensStrip: ChGreensStrip | null;
  /** Greens hit of greens possible, or null when none was recorded. */
  greens: { hit: number; of: number } | null;
  /** Null when no putt count was recorded (a stored 0 is "not recorded", as on Stats). */
  putts: number | null;
  /** Strokes gained, raw (the slip prints it signed, one decimal); null when not computed. */
  sg: number | null;
  /** That player's completed rounds this season, this one included. */
  posted: number;
}

export interface ChHubRounds {
  rows: ChHubRound[];
  /** Rounds posted this season by everyone the board covers: the head line's count ("14 rounds posted by the team"). */
  total: number;
  /** The read failed: `rows` is empty because it didn't load, not because nothing was posted. */
  error: boolean;
}

/** What `loadHubRounds` selects from golf_rounds for the newest rounds. */
export type ChHubRoundRow = {
  id: string;
  player_id: string;
  course_name: string | null;
  tees_played: string | null;
  round_date: string;
  holes_played: number | null;
  total_score: number | null;
  score_to_par: number | null;
  /** The nines, written with the total: a total that has drifted from them is corrected here, as on the Rounds page. */
  front_nine: number | null;
  back_nine: number | null;
  total_putts: number | null;
  total_gir: number | null;
  total_gir_possible: number | null;
  strokes_gained_total: number | null;
};

/** What `loadHubRounds` selects from golf_holes for those rounds. */
export type ChHubHoleRow = { round_id: string; hole_number: number; gir: boolean | null };

export const HUB_ROUNDS_FAILED: ChHubRounds = { rows: [], total: 0, error: true };

/** Newest first: the date, then the id (a stable order for two rounds on one day). */
export function newestHubRound(a: Pick<ChHubRoundRow, 'id' | 'round_date'>, b: Pick<ChHubRoundRow, 'id' | 'round_date'>): number {
  return b.round_date.localeCompare(a.round_date) || b.id.localeCompare(a.id);
}

/**
 * The strip for one round: a segment a hole, placed by hole number, so a hole with no row sits in its own place as a no-GIR
 * outline and never shifts the holes after it. A round with no hole rows was posted as a total (null). A nine played from the
 * back (holes 10 to 18, nine holes played) is drawn as nine segments. A round played for `holesPlayed` holes keeps that many
 * segments even where the last holes have no row.
 */
export function greensStripFor(holes: ReadonlyArray<Pick<ChHubHoleRow, 'hole_number' | 'gir'>>, holesPlayed: number | null): ChGreensStrip | null {
  const rows = holes.filter((h) => h.hole_number >= 1);
  if (!rows.length) return null;
  const backNine = holesPlayed != null && holesPlayed <= 9 && Math.min(...rows.map((h) => h.hole_number)) > 9;
  const offset = backNine ? 9 : 0;
  const length = Math.max(holesPlayed ?? 0, ...rows.map((h) => h.hole_number - offset));
  const strip: ChGreensStrip = Array.from({ length }, () => null);
  for (const h of rows) strip[h.hole_number - offset - 1] = h.gir ?? null;
  return strip;
}

/**
 * The slips: the newest rounds with their strips, names, and the posted counts. `postedBy` is each player's completed rounds
 * this season (the second read, grouped); a round's own player not found there still counts the round itself.
 */
export function toHubRounds(
  rows: readonly ChHubRoundRow[],
  holes: readonly ChHubHoleRow[],
  names: ReadonlyMap<string, string>,
  postedBy: ReadonlyMap<string, number>,
): ChHubRound[] {
  const byRound = new Map<string, ChHubHoleRow[]>();
  for (const h of holes) byRound.set(h.round_id, [...(byRound.get(h.round_id) ?? []), h]);
  return [...rows]
    .sort(newestHubRound)
    .slice(0, HUB_ROUNDS_LIMIT)
    .map((raw) => {
      // The stored total can sit a stroke off the card (lib/golf/round-total.ts): the nines are the ground truth, as on Rounds.
      const r = withCanonicalRoundTotal(raw);
      return {
      id: r.id,
      playerId: r.player_id,
      player: names.get(r.player_id) ?? 'Player',
      date: r.round_date.slice(0, 10),
      course: courseName(r.course_name),
      tee: teeLabel(r.tees_played),
      teeColor: teeColorFor(r.tees_played),
      holes: r.holes_played ?? 18,
      score: r.total_score,
      toPar: r.total_score == null ? null : r.score_to_par,
      greensStrip: greensStripFor(byRound.get(r.id) ?? [], r.holes_played),
      greens: r.total_gir_possible ? { hit: r.total_gir ?? 0, of: r.total_gir_possible } : null,
      putts: recordedPutts(r.total_putts),
      sg: r.strokes_gained_total,
      posted: Math.max(1, postedBy.get(r.player_id) ?? 0),
      };
    });
}
