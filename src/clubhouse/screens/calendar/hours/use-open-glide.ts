'use client';

import { useLayoutEffect, useRef } from 'react';
import { CH_DUR, CH_EASE } from '../../../lib/motion';
import { useChMotionMode } from '../../../lib/reduced-motion';

/**
 * A player's week opening or closing between the rows: what sits under it glides to its new place by a transform (FLIP on
 * the base beat, as Swap's neighbours do), instead of jumping a few hundred pixels. `note` is called just before the
 * change and remembers where the rows (`[data-hrs-row]`) and the sections are; the move plays once the change is drawn.
 * Nothing moves under Reduce Motion.
 */
export function useOpenGlide(body: () => HTMLElement | null, openId: string | null): () => void {
  const motion = useChMotionMode();
  const was = useRef<Map<HTMLElement, number> | null>(null);
  // A row is measured in its own table and a section in the page, so a section's move is never added to its rows' too.
  const spots = () => {
    const root = body();
    if (!root) return new Map<HTMLElement, number>();
    const all = [...root.querySelectorAll<HTMLElement>(':scope > *, [data-hrs-row]')];
    return new Map(all.map((el) => [el, el.getBoundingClientRect().top - (el.parentElement?.getBoundingClientRect().top ?? 0)]));
  };
  useLayoutEffect(() => {
    const before = was.current;
    was.current = null;
    if (!before || motion !== 'full') return;
    for (const [el, top] of spots()) {
      const from = before.get(el);
      const dy = from == null ? 0 : from - top;
      if (Math.abs(dy) < 1 || typeof el.animate !== 'function') continue;
      el.animate([{ transform: `translateY(${dy}px)` }, { transform: 'translateY(0)' }], { duration: CH_DUR.base * 1000, easing: `cubic-bezier(${CH_EASE.join(',')})`, composite: 'add' });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- plays for a change of the open row only
  }, [openId]);
  return () => {
    was.current = spots();
  };
}
