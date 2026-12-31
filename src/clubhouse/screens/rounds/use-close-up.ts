import { useCallback, useRef, type RefObject } from 'react';
import { CH_DUR_MS, CH_EASE_OUT_CSS } from '../../lib/motion';

/** What follows `box` on the page, and the cards in it: everything that moves when it changes height. */
function after(box: HTMLElement): HTMLElement[] {
  const parts = [...box.children].filter((el): el is HTMLElement => el instanceof HTMLElement);
  for (let at: HTMLElement | null = box; at && at.tagName !== 'MAIN'; at = at.parentElement)
    for (let next = at.nextElementSibling; next; next = next.nextElementSibling) if (next instanceof HTMLElement) parts.push(next);
  return parts;
}

/**
 * The cards under one that grew, shrank or left slide to their new place instead of jumping: `mark` keeps where they stand
 * under `box`, `play` slides them from there once the page is drawn again. Measured from the box, so a scroll in between (a
 * keyboard opening) is not part of it. Transform only; nothing under Reduce Motion or Animations off.
 */
export function useCloseUp(box: RefObject<HTMLElement | null>, reduced: boolean) {
  const stood = useRef<Map<HTMLElement, number> | null>(null);
  const mark = useCallback(() => {
    const at = box.current?.getBoundingClientRect().top;
    stood.current = box.current && at !== undefined && !reduced ? new Map(after(box.current).map((el) => [el, el.getBoundingClientRect().top - at])) : null;
  }, [box, reduced]);
  const play = useCallback(() => {
    const was = stood.current;
    stood.current = null;
    const at = box.current?.getBoundingClientRect().top;
    if (!was || at === undefined) return;
    // Every place is read before the first slide starts, so no card is measured inside another's movement.
    const by = [...was].map(([el, top]) => [el, top - (el.getBoundingClientRect().top - at)] as const);
    for (const [el, y] of by)
      if (el.isConnected && Math.abs(y) >= 1 && getComputedStyle(el).position !== 'absolute')
        el.animate?.([{ transform: `translateY(${y}px)` }, { transform: 'none' }], { duration: CH_DUR_MS.base, easing: CH_EASE_OUT_CSS, composite: 'add' });
  }, [box]);
  return { mark, play };
}
