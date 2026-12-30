'use client';

import { useLayoutEffect, useRef, useState } from 'react';
import { CH_SHEET_LEAVE } from '../../lib/dialog-lifetime';
import { CH_FADE_MS } from '../../lib/motion';
import { useChMotionMode } from '../../lib/reduced-motion';

/**
 * A desktop pane beside the conversation (the evidence, the full plan) that stays on the page until it has slid out (CH-C14).
 * It is not a dialog over the page, so it does not use `useDialogLifetime`; it leaves on that one's beat and curve. The
 * conversation takes the pane's room in one layout as the pane starts to leave, and the pane slides away over it: a width
 * animated frame by frame lays the whole thread out each time (MOT-11, lib/rail-fold.ts).
 *
 * `subject` is what the pane shows, or null when it is closed. Draw the pane while `shown` is set, put `ref` on the part that
 * moves, and mark it `inert` while `leaving`. Opened again on its way out, it is back at rest at once. Reduce Motion fades it
 * where it stands; with Animations off it goes in the same frame.
 */
export function usePaneExit<T extends object | true, E extends HTMLElement = HTMLDivElement>(subject: T | null) {
  const ref = useRef<E>(null);
  const mode = useChMotionMode();
  const [shown, setShown] = useState(subject);
  if (subject !== null && subject !== shown) setShown(subject);
  const leaving = subject === null && shown !== null;
  useLayoutEffect(() => {
    if (!leaving) return;
    const pane = ref.current;
    const gone = () => setShown(null);
    if (!pane?.animate || mode === 'off') {
      gone();
      return;
    }
    const exit = pane.animate(
      mode === 'fade' ? [{ opacity: 1 }, { opacity: 0 }] : [{ transform: 'none' }, { transform: 'translateX(100%)' }],
      { duration: mode === 'fade' ? CH_FADE_MS : CH_SHEET_LEAVE.ms, easing: CH_SHEET_LEAVE.easing, fill: 'forwards' },
    );
    exit.onfinish = gone;
    return () => {
      exit.onfinish = null;
      exit.cancel();
    };
  }, [leaving, mode]);
  return { ref, shown, leaving };
}
