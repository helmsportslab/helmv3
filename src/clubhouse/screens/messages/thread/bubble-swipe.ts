'use client';

import { useEffect, useRef, type MouseEvent as ReactMouseEvent, type PointerEvent as ReactPointerEvent } from 'react';
import { CH_REPLY_SWIPE_DRIFT_PX, replySwipeArmed, replySwipeOffset, replySwipeReveal } from '../../../lib/gesture-rules';
import { haptic } from '../../../lib/haptics';
import { hapticPrepare } from '../../../lib/haptic-prepare';
import { CH_SWIPE, chSpringCurve } from '../../../lib/motion';
import { chMotionModeNow } from '../../../lib/reduced-motion';
import { rubberBand } from '../../../lib/sheet-drag';
import { SWIPE_CLAIM_EVENT, swipeAxis } from '../../../lib/swipe-row';
import { claimTouch } from '../../../lib/touch-claim';

/** The CSS custom property the reply icon under a bubble reads its fade from (0 to 1; messages.css `.ch-ms-reply-cue`). */
export const REPLY_CUE_VAR = '--ch-ms-reply';

type Drag = { id: number; x0: number; y0: number; axis: 'x' | 'y' | null; dx: number; armed: boolean; el: HTMLElement };

/**
 * Swipe a message sideways (phone; owner, 16 Dec 2026, after iOS Messages): right past CH_REPLY_SWIPE_PX arms a reply
 * with a `threshold` tick, and a reply icon fades in under the bubble as it goes; let go armed, `onSwipe('right')`
 * starts the reply quoting it (the thread's own reply, as the menu's Reply does). Left past the same mark shows the
 * thread's times, as it did before, with its selection tick on release.
 *
 * To the right the bubble follows the finger 1:1 to the mark and gives like a rubber band past it (to the left it stays in
 * its row and the whole thread moves, use-thread-drag-times.ts), and springs home on release on
 * the smooth spring. A finger within Back's own edge (`CH_SWIPE.edge`) is Back's, and a vertical move is the thread's
 * scroll (the phone's stack is `touch-action: pan-y`, messages.css, so no blocking touch listener is needed). Once the
 * drag is sideways it is claimed: a hold under the finger (the long press, a sender peek) gives up on
 * `SWIPE_CLAIM_EVENT`, pull to refresh stays off, the bubble captures the pointer, and the click it would end on is
 * swallowed (it would count toward double-tap Like). A cancelled touch springs home and replies to nothing.
 *
 * Reduce Motion and Animations off: nothing travels under the finger; the icon still says when the reply is armed, and
 * the swipe still replies. Reply stays in the message's menu, the way by VoiceOver, Switch Control and the keyboard.
 */
export function useBubbleSwipe(onSwipe: ((direction: 'left' | 'right') => void) | undefined) {
  const drag = useRef<Drag | null>(null);
  const swallow = useRef(false);
  const latest = useRef(onSwipe);
  latest.current = onSwipe;
  // A bubble that unmounts mid-drag (the thread closed, the message deleted) leaves nothing armed behind it.
  useEffect(
    () => () => {
      drag.current = null;
    },
    [],
  );

  const paint = (el: HTMLElement, dx: number) => {
    el.style.setProperty(REPLY_CUE_VAR, String(replySwipeReveal(dx)));
    if (chMotionModeNow() === 'full') el.style.translate = dx ? `${replySwipeOffset(dx, rubberBand)}px 0` : '';
  };

  /** Home from wherever the finger left it: on the smooth spring when motion is on, at once otherwise. */
  const home = (g: Drag) => {
    const { el } = g;
    el.style.removeProperty(REPLY_CUE_VAR);
    const from = parseFloat(el.style.translate || '0') || 0;
    el.style.translate = '';
    if (!from || chMotionModeNow() !== 'full' || typeof el.animate !== 'function') return;
    const curve = chSpringCurve('smooth', { rest: 0.5 / Math.abs(from) });
    el.animate([{ translate: `${from}px 0` }, { translate: '0px 0' }], { duration: curve.ms, easing: curve.linear });
  };

  const end = (e: ReactPointerEvent, cancelled: boolean) => {
    const g = drag.current;
    if (!g || e.pointerId !== g.id) return;
    drag.current = null;
    if (g.axis !== 'x') return;
    // The click a swipe ends on comes in this same task if it comes at all; after that nothing is left to swallow.
    window.setTimeout(() => {
      swallow.current = false;
    }, 0);
    if (g.el.hasPointerCapture?.(e.pointerId)) g.el.releasePointerCapture(e.pointerId);
    home(g);
    if (cancelled) return;
    const landed = replySwipeArmed(g.dx);
    if (landed === 'reply') latest.current?.('right');
    else if (landed === 'time') {
      haptic('select');
      latest.current?.('left');
    }
  };

  return {
    /** Whether a sideways drag owns the finger now (the long press stops counting it as a hold). */
    active: () => drag.current?.axis === 'x',
    /**
     * The hold fired (the message's actions opened): this finger is no longer a swipe. It goes home and replies to
     * nothing however far it moves after.
     */
    cancel: () => {
      const g = drag.current;
      drag.current = null;
      if (!g) return;
      if (g.axis === 'x') home(g);
    },
    onPointerDown: (e: ReactPointerEvent) => {
      // A swipe whose closing click never came (iOS sends none after a pan) must not eat this press's tap.
      swallow.current = false;
      drag.current = null;
      // A phone layout only (the caller passes onSwipe there), by finger or by a mouse as before; never a second finger.
      if (!latest.current || e.isPrimary === false) return;
      if (e.clientX < CH_SWIPE.edge) return;
      drag.current = { id: e.pointerId, x0: e.clientX, y0: e.clientY, axis: null, dx: 0, armed: false, el: e.currentTarget as HTMLElement };
    },
    onPointerMove: (e: ReactPointerEvent) => {
      const g = drag.current;
      if (!g || e.pointerId !== g.id || g.axis === 'y') return;
      const dx = e.clientX - g.x0;
      const dy = e.clientY - g.y0;
      if (g.axis == null) {
        g.axis = swipeAxis(dx, dy);
        if (g.axis !== 'x') return;
        // Claimed: the hold gives up, a pull to refresh stays off, and the tap it would end on never lands.
        e.target.dispatchEvent(new Event(SWIPE_CLAIM_EVENT, { bubbles: true }));
        if (e.pointerType === 'touch') claimTouch('lifted');
        g.el.setPointerCapture?.(e.pointerId);
        hapticPrepare('threshold');
        swallow.current = true;
      }
      // Drifted up or down past the slack: the thread's scroll after all. The bubble goes home and replies to nothing.
      if (Math.abs(dy) > CH_REPLY_SWIPE_DRIFT_PX) {
        g.axis = 'y';
        if (g.el.hasPointerCapture?.(e.pointerId)) g.el.releasePointerCapture(e.pointerId);
        home(g);
        return;
      }
      g.dx = dx;
      const armed = replySwipeArmed(dx) === 'reply';
      if (armed && !g.armed) haptic('threshold');
      g.armed = armed;
      paint(g.el, dx);
    },
    onPointerUp: (e: ReactPointerEvent) => end(e, false),
    onPointerCancel: (e: ReactPointerEvent) => end(e, true),
    onClickCapture: (e: ReactMouseEvent) => {
      if (!swallow.current) return;
      swallow.current = false;
      e.preventDefault();
      e.stopPropagation();
    },
  };
}
