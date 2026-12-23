/**
 * Whether a read is firm enough to state, in the one form every surface may read (coachhelm-02).
 *
 * The support pass rates each read (`evidence.ladder`). A coach's copy carries that rating; a player's copy never does
 * (`delivery/player-projection.ts`), so the server puts this one safe field on it instead: `learning` for a read rated
 * "Not enough yet", `firm` for any other rung. A read the pass never rated has no state and is not held back.
 *
 * The sample-size words (Solid, Early and Thin read, `confidence-label.ts`) are never said of a read that is still learning: 49
 * attempts can fill the sample and still not settle the question.
 *
 * Pure.
 */
export type ReadState = 'learning' | 'firm';

/** What a read that is still learning says in place of a sample-size word, for a coach and a player alike. */
export const STILL_LEARNING_WORD = 'Not enough yet';

export function readState(evidence: unknown): ReadState | null {
  if (!evidence || typeof evidence !== 'object' || Array.isArray(evidence)) return null;
  const { ladder, read_state: projected } = evidence as Record<string, unknown>;
  if (typeof ladder === 'string') return ladder === 'not_enough_yet' ? 'learning' : 'firm';
  return projected === 'learning' || projected === 'firm' ? projected : null;
}

export const isStillLearning = (evidence: unknown): boolean => readState(evidence) === 'learning';
