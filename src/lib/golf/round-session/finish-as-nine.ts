import type { HoleStats, ShotRecord } from '@/lib/types/golf';

/** The nine holes an 18-hole round can be posted as, when the player stops there (RND-C17). */
export interface FinishedNine {
  /** The hole on the card the nine starts at. */
  first: 1 | 10;
  /** The nine, numbered 1 to 9 by position, a back nine included, as every nine-hole round is (`NewRoundStartForm.holes`). */
  holes: HoleStats[];
  strokes: number;
  toPar: number;
  /** Holes outside the nine that have a score or shots: they are not posted. */
  leftOut: number[];
}

/**
 * The nine an unfinished 18-hole round can be posted as: the front nine, or the back nine for a round that started on 10,
 * once every hole of it is scored. Null for any other round: fewer holes, nine holes across the turn, or all 18.
 * `completed` and `shotsByHole` are by position and sparse, as the round engines keep them. A qualifier never offers it,
 * nor a round linked to a tournament; its caller knows both, and the server refuses them.
 */
export function finishedNine(
  holes: ReadonlyArray<{ number: number; par: number }>,
  completed: ReadonlyArray<HoleStats | null | undefined>,
  shotsByHole: Readonly<Record<number, readonly ShotRecord[] | undefined>>,
): FinishedNine | null {
  if (holes.length !== 18) return null;
  const scored = (i: number) => completed[i]?.score != null;
  const whole = [0, 9].filter((from) => Array.from({ length: 9 }, (_, i) => from + i).every(scored));
  if (whole.length !== 1) return null;
  const from = whole[0]!;
  const nine = completed.slice(from, from + 9).map((hole, i) => ({ ...hole!, holeNumber: i + 1 }));
  const strokes = nine.reduce((n, hole) => n + hole.score, 0);
  const par = holes.slice(from, from + 9).reduce((n, hole) => n + hole.par, 0);
  return {
    first: from === 0 ? 1 : 10,
    holes: nine,
    strokes,
    toPar: strokes - par,
    leftOut: holes.flatMap((hole, i) => ((i < from || i >= from + 9) && (scored(i) || !!shotsByHole[i]?.length) ? [hole.number] : [])),
  };
}
