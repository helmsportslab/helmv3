import { frontierIndex, nextPlayIndex, playedBefore, previousPlayIndex } from '@/lib/golf/round-session/play-order';

/**
 * Where the round's hole strip lets the player go from `current` (TrackStrip): any hole played before it, any hole
 * with a score, and the next hole to play (the frontier). Never the hole on screen. A swipe goes only where a tap on the
 * strip could, so it can never reach a hole the strip keeps shut.
 */
export function holeCanJump(i: number, current: number, scores: ReadonlyArray<number | null>, startHole: number): boolean {
  const total = scores.length;
  if (i === current || i < 0 || i >= total) return false;
  const frontier = frontierIndex(total, startHole, (k) => scores[k] != null);
  return playedBefore(i, current, total, startHole) || scores[i] != null || i === frontier;
}

/**
 * The holes a sideways swipe on the scoring screen turns to (owner, 16 Dec 2026): the one played before this and the
 * one played after it, in play order (a shotgun start wraps past the card's last hole), each only where the strip would
 * let a tap go (holeCanJump). Null on a side with nowhere to go.
 */
export function holeSwipeTargets(current: number, scores: ReadonlyArray<number | null>, startHole: number): { prev: number | null; next: number | null } {
  const total = scores.length;
  if (total < 1 || current < 0 || current >= total) return { prev: null, next: null };
  const before = previousPlayIndex(current, total, startHole);
  const after = nextPlayIndex(current, total, startHole);
  return {
    prev: before != null && holeCanJump(before, current, scores, startHole) ? before : null,
    next: after !== current && holeCanJump(after, current, scores, startHole) ? after : null,
  };
}

/**
 * The hole a swipe that landed turning `dir` (1 next, -1 before) goes to, or null when it springs home instead: no hole
 * that way, or a holed hole still saving (its Back to hole action is off then too).
 */
export function holeSwipeTurnTo(dir: 1 | -1, targets: { prev: number | null; next: number | null }, { saving }: { saving: boolean }): number | null {
  if (saving) return null;
  return dir === 1 ? targets.next : targets.prev;
}
