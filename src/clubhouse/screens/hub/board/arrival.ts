'use client';

/**
 * The board's arrival (RD-003, docs/clubhouse/team-hub/MOTION.md, CH_HUB_SLIPS): on the hub's first view in a session the six
 * tiles rise 10px and fade in, 35 ms apart from 150 ms, and what is in them follows: the greens fill hole by hole, the meters
 * and the strokes-gained bars grow from their axis, the papers fan out. Counts go through useHubCountUp's slips argument.
 *
 * Played with the Web Animations API from the marks the tiles carry (`data-slips-*`), in a layout effect, on the same footing
 * as lib/motion-glide.ts's first-view hooks: never on a revisit, never over a page the server drew (its tiles are already on
 * screen), never under Reduce Motion (the board shows at once) or Animations off. Only transform and opacity move. Each
 * delay after a tile's own rise counts from the start of that rise, so nothing inside a tile moves before the tile shows.
 * A scroll, a press or new data jumps every mark to its final frame.
 */
import { createContext, useCallback, useContext, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';
import { CH_DUR_MS, CH_EASE_IOS_CSS, CH_EASE_OUT_CSS, CH_HUB_SLIPS } from '../../../lib/motion';
import { chMotionModeNow } from '../../../lib/reduced-motion';
import { firstView } from '../../../lib/motion-glide';

export const BOARD_SCREEN = 'team-hub';

/** Where the arrival stands for the tiles under it: `first` is true for the first view this session, decided once at mount. */
export const BoardArrivalContext = createContext<{ first: boolean }>({ first: false });
export const useBoardArrival = () => useContext(BoardArrivalContext);

const noSubscribe = () => () => {};

/** The start of tile `i`'s own rise. */
export function tileStart(i: number): number {
  return CH_HUB_SLIPS.tileStartMs + Math.min(i, CH_HUB_SLIPS.tileMaxSteps - 1) * CH_HUB_SLIPS.tileStepMs;
}

/** Where a hole's fill starts, from the start of the page's arrival: its tile's rise, then 260 + 20 x h (RD-003). */
export function holeStart(tile: number, hole: number): number {
  return tileStart(tile) + CH_HUB_SLIPS.greensStartMs + hole * CH_HUB_SLIPS.greensStepMs;
}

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

const el = (root: ParentNode, sel: string) => Array.from(root.querySelectorAll<HTMLElement | SVGElement>(sel));

/**
 * Plays the arrival over `root`'s marks when `first`. Returns a ref callback for the board's root; the animations are
 * cancelled on unmount, and `finish()` (the returned ref's `.finish`) lands every mark on its final frame.
 */
export function useBoardArrivalRun(first: boolean): { ref: (n: HTMLElement | null) => void; finish: () => void } {
  const node = useRef<HTMLElement | null>(null);
  const runs = useRef<Animation[]>([]);
  const finish = useCallback(() => {
    for (const a of runs.current) {
      try {
        a.finish();
      } catch {
        // An animation already cancelled has nothing to finish.
      }
    }
    runs.current = [];
  }, []);
  useLayoutEffect(() => {
    const root = node.current;
    if (!first || !root || typeof root.animate !== 'function') return;
    const out: Animation[] = [];
    const run = (n: Element, keyframes: Keyframe[], delay: number, duration: number, easing: string) => {
      if (typeof (n as HTMLElement).animate !== 'function') return;
      out.push((n as HTMLElement).animate(keyframes, { delay, duration, easing, fill: 'backwards' }));
    };
    for (const tile of el(root, '[data-slips-tile]')) {
      const i = Number(tile.getAttribute('data-slips-tile')) || 0;
      const start = tileStart(i);
      run(tile, [{ opacity: 0, transform: `translateY(${CH_HUB_SLIPS.tileRisePx}px)` }, { opacity: 1, transform: 'none' }], start, CH_DUR_MS.reveal, CH_EASE_IOS_CSS);
      for (const h of el(tile, '[data-slips-hole]')) {
        const hole = Number(h.getAttribute('data-slips-hole')) || 0;
        run(h, [{ opacity: 0 }, { opacity: 1 }], start + CH_HUB_SLIPS.greensStartMs + hole * CH_HUB_SLIPS.greensStepMs, CH_DUR_MS.quick, CH_EASE_IOS_CSS);
      }
      for (const g of el(tile, '[data-slips-grow]')) {
        const origin = g.getAttribute('data-slips-grow') || 'left';
        run(g, [{ transform: 'scaleX(0)', transformOrigin: origin }, { transform: 'none', transformOrigin: origin }], start + CH_HUB_SLIPS.growStartMs, CH_DUR_MS.marks, CH_EASE_OUT_CSS);
      }
      for (const p of el(tile, '[data-slips-paper]')) {
        const deg = Number(p.getAttribute('data-slips-paper')) || 0;
        run(p, [{ transform: 'rotate(0deg)' }, { transform: `rotate(${deg}deg)` }], start + CH_HUB_SLIPS.growStartMs, CH_DUR_MS.reveal, CH_EASE_IOS_CSS);
      }
    }
    runs.current = out;
    // A scroll or a press before it ends lands everything on its final frame.
    const jump = () => finish();
    root.addEventListener('pointerdown', jump, { passive: true });
    root.addEventListener('wheel', jump, { passive: true });
    root.addEventListener('touchmove', jump, { passive: true });
    return () => {
      root.removeEventListener('pointerdown', jump);
      root.removeEventListener('wheel', jump);
      root.removeEventListener('touchmove', jump);
      out.forEach((a) => a.cancel());
      runs.current = [];
    };
    // Decided once, at mount: new data on a board that has arrived never replays it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const ref = useCallback((n: HTMLElement | null) => {
    node.current = n;
  }, []);
  return { ref, finish };
}
