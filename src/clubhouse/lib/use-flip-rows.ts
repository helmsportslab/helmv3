'use client';

import { useCallback, useLayoutEffect, useRef, type RefObject } from 'react';
import { CH_EASE_IOS_CSS, CH_EASE_OUT, CH_FADE_MS, CH_DUR_MS } from './motion';
import { useChMotionMode } from './reduced-motion';

/** The rows travel on the iOS curve (motion audit 2026-12-03, F7); the reduced-motion crossfade fades on ease-out. */
const EASE = CH_EASE_IOS_CSS;
const FADE_EASE = `cubic-bezier(${CH_EASE_OUT.join(', ')})`;
/** A sort glides its rows on standard (RD-011; it was the marks beat). */
const FLIP_MS = CH_DUR_MS.standard;

/**
 * The sort reorder (07 M-CRH-27): `capture()` reads each row's place on screen as the sort is chosen, so a second sort mid-flight
 * starts from where the rows are, and after the commit each moved row slides from there on the iOS curve over the standard beat, all together. Reduced motion: the
 * list crossfades over `CH_FADE_MS`, nothing travels. Animations off: nothing. A refresh never captures, so it never moves a row.
 * Shared (lib/): the roster's sort, and Team stats' Players between Avg and SG (MO-16, owner pick 2026-12-03). Each row is
 * marked `data-flip` with its id inside `list`.
 */
export function useFlipRows(list: RefObject<HTMLElement | null>, order: string) {
  const mode = useChMotionMode();
  const first = useRef<Map<string, number> | null>(null);
  const rows = () => Array.from(list.current?.querySelectorAll<HTMLElement>('[data-flip]') ?? []);
  const capture = useCallback(() => {
    const at = new Map<string, number>();
    for (const el of rows()) at.set(el.dataset.flip!, el.getBoundingClientRect().top);
    first.current = at;
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `rows` reads the ref
  }, []);
  useLayoutEffect(() => {
    const from = first.current;
    first.current = null;
    if (!from || mode === 'off') return;
    if (mode === 'fade') {
      list.current?.animate?.([{ opacity: 0 }, { opacity: 1 }], { duration: CH_FADE_MS, easing: FADE_EASE });
      return;
    }
    for (const el of rows()) {
      for (const a of el.getAnimations?.() ?? []) a.cancel();
      const was = from.get(el.dataset.flip!);
      if (was == null) continue;
      const dy = was - el.getBoundingClientRect().top;
      if (Math.abs(dy) < 1) continue;
      el.animate?.([{ transform: `translateY(${dy}px)` }, { transform: 'none' }], { duration: FLIP_MS, easing: EASE });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- runs when the order changes; `rows` reads the ref
  }, [order]);
  return capture;
}
