'use client';

/**
 * The board's first view (RD-003, docs/clubhouse/team-hub/MOTION.md, CH_HUB_SLIPS): the hub's first view in a session is told to
 * the counts, which run up to their values (useHubCountUp's slips argument). The tiles themselves, and the greens, meters and papers
 * in them, are on screen from the first frame: nothing is hidden and revealed in steps (src/clubhouse/AGENTS.md: no first-paint
 * stagger; Nick, 23 Dec 2026, on the Codex review of #3224). It decides the first view once, at mount: never on a revisit, never
 * over a page the server drew, never under Reduce Motion or Animations off.
 */
import { createContext, useContext, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';
import { chMotionModeNow } from '../../../lib/reduced-motion';
import { firstView } from '../../../lib/motion-glide';

export const BOARD_SCREEN = 'team-hub';

/** Where the arrival stands for the tiles under it: `first` is true for the first view this session, decided once at mount. */
export const BoardArrivalContext = createContext<{ first: boolean }>({ first: false });
export const useBoardArrival = () => useContext(BoardArrivalContext);

const noSubscribe = () => () => {};

/**
 * Decides the first view once, at mount: true only on the client's own mount (not while hydrating server HTML) and only the
 * first time this session. A hydrated first view still spends the session's one arrival, so it never plays later on a revisit.
 */
export function useBoardFirstView(): boolean {
  const hydrating = useSyncExternalStore(noSubscribe, () => false, () => true);
  const atMount = useRef(hydrating);
  const [first] = useState(() => (atMount.current || typeof window === 'undefined' ? false : firstView(BOARD_SCREEN, performance.now())));
  useLayoutEffect(() => {
    if (atMount.current) firstView(BOARD_SCREEN, performance.now());
  }, []);
  return first && chMotionModeNow() === 'full';
}
