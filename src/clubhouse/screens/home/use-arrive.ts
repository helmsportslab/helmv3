'use client';

import { useLayoutEffect, useRef, type RefObject } from 'react';
import { CH_DUR_MS, CH_EASE_OUT } from '../../lib/motion';
import { useChMotionMode, type ChMotionMode } from '../../lib/reduced-motion';

const EASE = `cubic-bezier(${CH_EASE_OUT.join(',')})`;

/** One short fade in, with a 6px rise when `rise` and the reader hasn't asked for less motion; Animations off, nothing. A new one replaces it, so it never queues. */
export function arrive(el: Element | null | undefined, motion: ChMotionMode, rise = false): void {
  if (!el || motion === 'off' || typeof el.animate !== 'function') return;
  const up = rise && motion === 'full';
  el.animate(up ? [{ opacity: 0, transform: 'translateY(6px)' }, { opacity: 1, transform: 'none' }] : [{ opacity: 0 }, { opacity: 1 }], {
    duration: motion === 'fade' ? CH_DUR_MS.fade : CH_DUR_MS.quick,
    easing: EASE,
  });
}

/**
 * A card's answer changed in place: it failed and has now loaded, it was empty and now holds something, or the other way round. What
 * `find` returns fades in, so the reader sees which card just answered instead of a cut. Never on first paint, and not when only the
 * figures inside changed (`state` is the card's kind of answer, not its data).
 */
export function useArrive<T extends HTMLElement>(ref: RefObject<T | null>, state: string, find: (el: T) => Element | null, when: (was: string, is: string) => boolean = () => true): void {
  const motion = useChMotionMode();
  const last = useRef(state);
  useLayoutEffect(() => {
    const was = last.current;
    last.current = state;
    if (was !== state && when(was, state) && ref.current) arrive(find(ref.current), motion);
    // The card's state alone starts it: a new callback or a changed setting never replays it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state]);
}
