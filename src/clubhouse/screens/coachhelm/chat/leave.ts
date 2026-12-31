'use client';

import { CH_EASE_OUT_CSS, CH_FADE_MS } from '../../../lib/motion';
import { chMotionModeNow } from '../../../lib/reduced-motion';

/**
 * A small part of the conversation going away on a press (the save panel, the reasons under a thumb): it fades down the way it
 * came, then `gone` takes it off the page. It cannot be pressed on its way out. Reduce Motion only fades it; with Animations off,
 * or where the browser cannot animate, it goes at once.
 */
export function leaveThen(el: HTMLElement | null, gone: () => void): void {
  const mode = chMotionModeNow();
  if (!el?.animate || mode === 'off') {
    gone();
    return;
  }
  el.inert = true;
  const to = mode === 'fade' ? { opacity: 0 } : { opacity: 0, transform: 'translateY(8px)' };
  const exit = el.animate([mode === 'fade' ? { opacity: 1 } : { opacity: 1, transform: 'none' }, to], { duration: CH_FADE_MS, easing: CH_EASE_OUT_CSS, fill: 'forwards' });
  exit.onfinish = gone;
  exit.oncancel = gone;
}
