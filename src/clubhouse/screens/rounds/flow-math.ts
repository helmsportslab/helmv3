import { holeLabel } from '../../data/hole-label';
import { formatFixed } from '../../lib/format';
import type { FlowPoint } from './round-insights';

/** The running line's sums, shared by the round's own line (RoundLine) and the course page's average (CourseArc). */

/**
 * P-7: the scales, one set for both lines so the two line up exactly.
 * Holes run left to right from `x0` to `x1`; to par runs from `lo` at the top to `hi` at the foot (better is up). `split` is
 * the x between holes 9 and 10 on a round longer than nine.
 */
export function flowGeometry({ x0, x1, top, height, holes, lo, hi }: { x0: number; x1: number; top: number; height: number; holes: number; lo: number; hi: number }) {
  const x = (hole: number) => x0 + ((hole - 1) / Math.max(1, holes - 1)) * (x1 - x0);
  const y = (v: number) => top + ((v - lo) / (hi - lo)) * height;
  const split = holes > 9 ? x(9) + (x(10) - x(9)) / 2 : null;
  return { x, y, split };
}

/** "plus 3", "minus 2", "level par": a to-par figure as it is spoken. */
export const spokenToPar = (v: number) => {
  const r = Math.round(v * 10) / 10;
  const mag = Number.isInteger(r) ? String(Math.abs(r)) : formatFixed(Math.abs(r), 1);
  return r === 0 ? 'level par' : r > 0 ? `plus ${mag}` : `minus ${mag}`;
};

/** What the line's slider says for a hole: "Hole 14, par 4, made 6, plus 3 through 14". */
export function flowValueText(p: FlowPoint): string {
  return `Hole ${holeLabel(p.n)}, par ${p.par}, made ${p.score}, ${spokenToPar(p.cum)} through ${holeLabel(p.n)}`;
}

/** The hole a key moves the slider to, or null for a key the slider does not take: arrows a hole, Page keys three, Home and End the ends. */
export function flowKeyStep(key: string, at: number, count: number): number | null {
  const to = (i: number) => Math.max(0, Math.min(count - 1, i));
  switch (key) {
    case 'ArrowRight':
    case 'ArrowUp':
      return to(at + 1);
    case 'ArrowLeft':
    case 'ArrowDown':
      return to(at - 1);
    case 'PageUp':
      return to(at + 3);
    case 'PageDown':
      return to(at - 3);
    case 'Home':
      return 0;
    case 'End':
      return count - 1;
    default:
      return null;
  }
}
