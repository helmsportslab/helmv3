'use client';

import { useLayoutEffect, type RefObject } from 'react';
import { chReturning } from './pop-mark';

/** Where each panel was left, this tab only. */
const kept = new Map<string, number>();
/** How long a returning panel holds its place while its cards settle; a touch, wheel or key ends it at once. */
const HOLD_MS = 1500;
const USER = ['wheel', 'touchstart', 'keydown', 'pointerdown'] as const;

/**
 * Back to a screen that scrolls in a panel of its own, not in the canvas RouteFrame looks after (CoachHelm Ask's home),
 * returns to where the panel was left. `id` names the panel and whose it is; null while it shows something else.
 */
export function useKeptScroll(panel: RefObject<HTMLElement | null>, id: string | null): void {
  useLayoutEffect(() => {
    const el = panel.current;
    if (!el || id === null) return;
    const to = chReturning() ? (kept.get(id) ?? 0) : 0;
    const until = Date.now() + HOLD_MS;
    let frame = 0;
    const stop = () => {
      cancelAnimationFrame(frame);
      frame = 0;
      for (const type of USER) window.removeEventListener(type, stop, true);
    };
    const hold = () => {
      if (Math.abs(el.scrollTop - to) >= 2) el.scrollTop = to;
      if (Date.now() < until) frame = requestAnimationFrame(hold);
      else stop();
    };
    if (to > 0) {
      for (const type of USER) window.addEventListener(type, stop, { capture: true, passive: true });
      hold();
    }
    // While the place is held, a panel still too short must not overwrite it.
    const record = () => void (frame || kept.set(id, el.scrollTop));
    el.addEventListener('scroll', record, { passive: true });
    return () => {
      stop();
      el.removeEventListener('scroll', record);
    };
  }, [panel, id]);
}
