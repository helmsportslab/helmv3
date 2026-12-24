'use client';

import type { IslandModel } from './model';
import { TurnWork } from './TurnWork';

export interface TurnIslandProps {
  model: IslandModel;
  /** What the work came to, once it is over ("Read 8 rounds"). */
  summary: string;
  /** "3 steps · 4s", beside the summary. */
  meta: string;
  /** The words of a live turn that has no step yet ("Sending", "Reading your question"); null while there is nothing to say. */
  words: string | null;
  /** Said in place of the work while the turn is live and this browser is not hearing it; null while it is. */
  instead?: string | null;
  open: boolean;
  /** Every step, not only the latest few (the coach opened the list by hand). */
  all?: boolean;
  /** When the question was sent (performance.now), for the wait's clock; null when this browser did not watch it. */
  since?: number | null;
  onToggle: () => void;
  /** The coach asked for the folded steps. */
  onShowAll?: () => void;
  onOpenStep?: (ref: string, label: string) => void;
}

/**
 * How CoachHelm's steps show in the thread while it works: a status line over a short list (`TurnWork`). Every row is one of
 * the engine's own events (`island/model.ts`). When the answer's first words arrive, or the work finishes, it folds to one line.
 */
export function TurnIsland(props: TurnIslandProps) {
  return <TurnWork {...props} />;
}
