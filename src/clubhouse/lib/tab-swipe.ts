'use client';

import { useEffect, useLayoutEffect, useRef, type RefObject } from 'react';
import { swipeFinish } from '../shell/edge-swipe';
import { tabSwipeLands } from './gesture-rules';
import { CH_SWIPE } from './motion';
import { haptic } from './haptics';
import { hapticPrepare } from './haptic-prepare';
import { releaseSpeed, rubberBand } from './sheet-drag';
import { SWIPE_CLAIM_EVENT, swipeAxis } from './swipe-row';
import { claimTouch } from './touch-claim';

/**
 * Whether a finger that lands at `target` inside the swipe area belongs to something that reads a sideways finger
 * itself: what stops a content swipe back too (a field, a slider, a switch, a segmented control, a swipe row, a chart
 * that scrubs with `touch-action: pan-y`; shell/edge-swipe.ts backSwipeBlockedAt), an opt-out (`data-ch-no-pager`), and
 * any sideways scroller with room to scroll at all.
 */
export function tabSwipeBlockedAt(target: EventTarget | null, root: Element): boolean {
  for (let n = target instanceof Element ? target : null; n && n !== root; n = n.parentElement) {
    if (n.matches('[data-ch-no-pager]')) return true;
    const st = getComputedStyle(n);
    if ((st.overflowX === 'auto' || st.overflowX === 'scroll') && n.scrollWidth > n.clientWidth) return true;
    if (n.matches('input, textarea, select, [contenteditable], [role="slider"], [role="switch"], .ch-seg, [data-ch-swipe-row]')) return true;
    if (st.touchAction.includes('pan-y') && !st.touchAction.includes('pan-x')) return true;
  }
  return false;
}

/**
 * Swipe sideways between peer tabs (Team Hub, owner 16 Dec 2026): the tab's panel follows the finger, the segmented
 * control's chip follows with it (`follow`), and let go past 40% of the width or flicked (`tabSwipeLands`) it turns to the
 * neighbour with the selection tick; else it springs home. The next tab comes in from the side the finger pulled it
 * from, carrying the release speed (the back swipe's finish, `swipeFinish`). A finger within Back's own edge (20 px,
 * `CH_SWIPE.edge`) is Back's; a vertical move is the page's scroll; anything that reads a sideways finger itself keeps it
 * (`tabSwipeBlockedAt`). The tabs stay the way to do it by tap, keyboard and VoiceOver. Reduce Motion: nothing travels
 * under the finger; a swipe past the mark still turns, and the panel swaps with its own fade. Off on desktop.
 *
 * The area takes `touch-action: pan-y` (hub.css `.ch-hb-swipe`): the browser keeps the vertical scroll and hands a
 * sideways finger to these pointer events, with no blocking touch listener in the way of the scroll.
 *
 * `pageKey` is the tab the panel shows now; the hook enters the new one when it changes after a swipe.
 */
export function useTabSwipe(
  area: RefObject<HTMLElement | null>,
  {
    pageKey,
    canPrev,
    canNext,
    onTurn,
    follow,
    reduced,
    enabled,
  }: {
    pageKey: string;
    canPrev: boolean;
    canNext: boolean;
    /**
     * Turn to the next tab (1) or the one before (-1). Returning `false` says the turn did not happen now (a question
     * asked first, such as unsaved input): the panel springs home with no tick, and a later page change enters as a tap's.
     */
    onTurn: (dir: 1 | -1) => void | boolean;
    /** Moves the chip `fraction` (0 to 1) of the way toward the neighbour `dir`; 0 puts it home, `animate` gliding it there. */
    follow?: (dir: 1 | -1, fraction: number, animate?: boolean) => void;
    reduced: boolean;
    enabled: boolean;
  },
) {
  const opts = useRef({ canPrev, canNext, onTurn, follow, reduced });
  opts.current = { canPrev, canNext, onTurn, follow, reduced };
  /** A swipe that turned: where the panel was and how fast, for the next tab to enter from. */
  const entering = useRef<{ dx: number; dir: 1 | -1; speed: number; width: number } | null>(null);

  useEffect(() => {
    const el = area.current;
    if (!enabled || !el) return;
    let d: { id: number; x0: number; y0: number; base: number; axis: 'x' | 'y' | null; dx: number; samples: Array<[number, number]> } | null = null;
    let swallow = false;
    const width = () => el.offsetWidth || 390;
    const put = (dx: number) => {
      el.style.translate = dx ? `${dx}px 0` : '';
    };
    const down = (e: PointerEvent) => {
      // A swipe whose closing click never came (iOS sends none after a pan) must not eat this press's tap.
      swallow = false;
      d = null;
      if (e.pointerType === 'mouse' || !e.isPrimary || e.button !== 0) return;
      if (e.clientX < CH_SWIPE.edge || tabSwipeBlockedAt(e.target, el)) return;
      // A turn whose tab has not rendered yet enters at once rather than under this finger.
      entering.current = null;
      // Caught mid-settle: the panel stays where the eye sees it, and the finger takes it from there.
      const caught = parseFloat((getComputedStyle(el).translate ?? '').split(' ')[0] ?? '');
      const base = Number.isFinite(caught) ? caught : 0;
      el.getAnimations?.().forEach((a) => a.cancel());
      put(base);
      d = { id: e.pointerId, x0: e.clientX, y0: e.clientY, base, axis: null, dx: base, samples: [[e.timeStamp, base]] };
    };
    const move = (e: PointerEvent) => {
      if (!d || e.pointerId !== d.id || d.axis === 'y') return;
      const dx = d.base + e.clientX - d.x0;
      if (d.axis == null) {
        d.axis = swipeAxis(e.clientX - d.x0, e.clientY - d.y0);
        if (d.axis == null) return;
        if (d.axis === 'y' || document.querySelector('.ch-ptr[data-state="pull"], .ch-ptr[data-state="spin"]')) {
          d.axis = 'y';
          return;
        }
        // Claimed: a hold under the finger (a peek) gives up, a pull to refresh stays off, and the tap never lands.
        e.target?.dispatchEvent(new Event(SWIPE_CLAIM_EVENT, { bubbles: true }));
        if (e.pointerType === 'touch') claimTouch('lifted');
        el.setPointerCapture?.(e.pointerId);
        hapticPrepare('select');
        swallow = true;
      }
      const { canPrev: p, canNext: n, follow: f, reduced: r } = opts.current;
      // Toward a side with no tab it gives like a rubber band.
      d.dx = (dx > 0 && !p) || (dx < 0 && !n) ? Math.sign(dx) * rubberBand(Math.abs(dx)) : dx;
      d.samples.push([e.timeStamp, d.dx]);
      if (d.samples.length > 12) d.samples.shift();
      if (r) return;
      put(d.dx);
      const dir: 1 | -1 = d.dx < 0 ? 1 : -1;
      if ((dir === 1 && n) || (dir === -1 && p)) f?.(dir, Math.min(1, Math.abs(d.dx) / width()));
    };
    const end = (e: PointerEvent) => {
      if (!d || e.pointerId !== d.id) return;
      const g = d;
      d = null;
      if (el.hasPointerCapture?.(e.pointerId)) el.releasePointerCapture(e.pointerId);
      // The click a swipe ends on comes in this same task if it comes at all; after that nothing is left to swallow.
      if (swallow) {
        window.setTimeout(() => {
          swallow = false;
        }, 0);
      }
      if (g.axis !== 'x') {
        // Caught mid-settle and then scrolled or tapped: home from where it was.
        if (g.base) {
          put(0);
          el.animate?.([{ translate: `${g.base}px 0` }, { translate: '0px 0' }], { duration: swipeFinish(Math.abs(g.base) / width()).ms, easing: swipeFinish(1).easing });
        }
        return;
      }
      const { canPrev: p, canNext: n, onTurn, follow: f, reduced: r } = opts.current;
      const speed = e.type === 'pointerup' ? releaseSpeed(g.samples, e.timeStamp) : 0;
      const w = width();
      const turn = e.type === 'pointerup' ? tabSwipeLands({ dx: g.dx, width: w, speed, canPrev: p, canNext: n }) : 0;
      if (turn && onTurn(turn) !== false) {
        haptic('select');
        entering.current = r ? null : { dx: g.dx, dir: turn, speed: Math.abs(speed), width: w };
        return;
      }
      // Home: on the back swipe's finish from where it is, at the finger's speed; the chip glides back with it.
      f?.(g.dx < 0 ? 1 : -1, 0, true);
      if (r || !g.dx) return put(0);
      const fin = swipeFinish(Math.abs(g.dx) / w, { speed: Math.max(0, g.dx < 0 ? speed : -speed), width: w });
      put(0);
      el.animate?.([{ translate: `${g.dx}px 0` }, { translate: '0px 0' }], { duration: fin.ms, easing: fin.easing });
    };
    const click = (e: MouseEvent) => {
      if (!swallow) return;
      swallow = false;
      e.preventDefault();
      e.stopPropagation();
    };
    el.addEventListener('pointerdown', down);
    el.addEventListener('pointermove', move);
    el.addEventListener('pointerup', end);
    el.addEventListener('pointercancel', end);
    el.addEventListener('click', click, { capture: true });
    return () => {
      el.removeEventListener('pointerdown', down);
      el.removeEventListener('pointermove', move);
      el.removeEventListener('pointerup', end);
      el.removeEventListener('pointercancel', end);
      el.removeEventListener('click', click, { capture: true });
      el.style.translate = '';
    };
  }, [area, enabled]);

  // The tab a swipe turned to comes in from where the finger left the old one, one width on, and the old copy leaves at
  // once (it would otherwise ride back in with the new one while it fades).
  useLayoutEffect(() => {
    const el = area.current;
    const go = entering.current;
    entering.current = null;
    if (!el || !go) return;
    for (const body of el.querySelectorAll<HTMLElement>('.ch-swap__body[aria-hidden="true"]')) {
      const item = body.parentElement;
      if (item) item.style.visibility = 'hidden';
    }
    const from = go.dx + go.dir * go.width;
    const fin = swipeFinish(Math.abs(from) / go.width, { speed: go.speed, width: go.width });
    el.style.translate = '';
    el.animate?.([{ translate: `${from}px 0` }, { translate: '0px 0' }], { duration: fin.ms, easing: fin.easing });
  }, [area, pageKey]);
}
