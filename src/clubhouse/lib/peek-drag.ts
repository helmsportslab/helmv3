'use client';

import { useCallback, useEffect, useRef, type PointerEvent as ReactPointerEvent, type RefObject } from 'react';
import { sheetDragCloses } from './gesture-rules';
import { hapticPrepare } from './haptic-prepare';
import { chSpringCurve } from './motion';
import { chScrimAt, chSetScrim, chThrownExit, releaseSpeed, rubberBand, sheetSettleHaptic } from './sheet-drag';

/** A press on the card that moves less than this is a tap; further, and only downward first, it drags. */
const SLOP_PX = 6;

/**
 * A peek's card dragged away (owner 16 Dec 2026, iOS's context menu preview): once the hold that opened it has let go, a
 * finger on the card pulls it down 1:1, the dim clearing with it. The drag only starts downward; pulled back up past
 * where it rests, it gives like a rubber band (lib/sheet-drag.ts's band). Let go past a quarter
 * of its height or flicked down (the sheet's rule, `sheetDragCloses`) it closes with the soft `settle`, carrying on down
 * at the throw's speed (`chThrownExit`) while the dialog fades it; else it springs home from the finger's speed. A press
 * on the actions, a link or a key is theirs. Esc, a tap on the dim, an action and the hidden Close still close it.
 * Closed some other way mid-drag (Esc, the dim, Close), the drag lets go of the finger and its release does nothing.
 * Reduce Motion: the same drag; the card is home at once, and a close is the dialog's fade.
 */
export function usePeekDrag(
  panel: RefObject<HTMLElement | null>,
  { open, ready, onClose, reduced }: { open: boolean; ready: () => boolean; onClose: () => void; reduced: boolean },
) {
  const opts = useRef({ ready, onClose, reduced });
  opts.current = { ready, onClose, reduced };
  const stop = useRef<(() => void) | null>(null);
  useEffect(() => () => stop.current?.(), []);
  // Closed while a finger holds the card: the drag ends here, so its release never closes it again.
  useEffect(() => {
    if (!open) stop.current?.();
  }, [open]);

  const onPointerDown = useCallback(
    (e: ReactPointerEvent<HTMLElement>) => {
      const el = panel.current;
      if (!el || e.button !== 0 || e.isPrimary === false || stop.current || !opts.current.ready()) return;
      if ((e.target as Element).closest('a, button, input, textarea, select, [role="menu"]')) return;
      const dialog = el.closest('dialog');
      const pointerId = e.pointerId;
      const x0 = e.clientX;
      const y0 = e.clientY;
      const size = el.offsetHeight;
      const base = parseFloat((getComputedStyle(el).translate ?? '').split(' ')[1] ?? '') || 0;
      let live = false;
      let dy = base;
      const samples: Array<[number, number]> = [];
      let swallow: ((c: MouseEvent) => void) | null = null;
      const put = (y: number) => {
        el.style.translate = y ? `0 ${y}px` : '';
        if (dialog) chSetScrim(dialog, chScrimAt(Math.max(0, y), size * 2), 0);
      };
      const move = (ev: PointerEvent) => {
        if (ev.pointerId !== pointerId) return;
        const mx = ev.clientX - x0;
        const my = ev.clientY - y0;
        if (!live) {
          if (Math.max(Math.abs(mx), Math.abs(my)) < SLOP_PX) return;
          // Only a pull down (or back up from a card already pulled) takes the card; a sideways move is left alone.
          if (Math.abs(mx) > Math.abs(my) || (my < 0 && base <= 0)) return stop.current?.();
          live = true;
          el.setPointerCapture?.(pointerId);
          el.getAnimations?.().forEach((a) => {
            if ((a as CSSTransition).transitionProperty === 'translate') a.cancel();
          });
          el.style.transition = 'none';
          hapticPrepare('settle');
          samples.push([ev.timeStamp, base]);
        }
        const raw = base + my;
        dy = raw >= 0 ? raw : -rubberBand(-raw);
        put(dy);
        samples.push([ev.timeStamp, dy]);
        if (samples.length > 12) samples.shift();
      };
      // Nothing on the card scrolls: the page under it never takes the finger while the card might.
      const touchMove = (ev: TouchEvent) => {
        if (ev.cancelable) ev.preventDefault();
      };
      const end = (ev: PointerEvent) => {
        if (ev.pointerId !== pointerId) return;
        stop.current?.();
        if (!live || dialog?.open === false || dialog?.hasAttribute('data-closing') || !opts.current.ready()) return;
        // The press that dragged never lands as a tap on the card.
        swallow = (c: MouseEvent) => {
          c.preventDefault();
          c.stopPropagation();
        };
        window.addEventListener('click', swallow, { capture: true, once: true });
        window.setTimeout(() => swallow && window.removeEventListener('click', swallow, { capture: true }), 300);
        const speed = ev.type === 'pointerup' ? releaseSpeed(samples, ev.timeStamp) : 0;
        const { reduced: r, onClose: close } = opts.current;
        if (ev.type === 'pointerup' && sheetDragCloses({ offset: dy, size, speed })) {
          sheetSettleHaptic();
          if (!r) {
            // On down at the throw's speed while the dialog fades it (lib/dialog-lifetime.ts).
            const travel = Math.max(1, window.innerHeight - el.getBoundingClientRect().top);
            const out = chThrownExit(Math.max(0, speed), travel);
            el.style.transition = `translate ${out.ms}ms ${out.linear}`;
            el.style.translate = `0 ${dy + travel}px`;
          }
          close();
          return;
        }
        // Home, from the finger's speed; the dim with it.
        if (r || Math.abs(dy) < 0.5) {
          el.style.transition = '';
          put(0);
          if (dialog) chSetScrim(dialog, 1, 0);
          return;
        }
        const curve = chSpringCurve('smooth', { velocity: (-speed * 1000) / dy, rest: 0.5 / Math.abs(dy) });
        el.style.transition = `translate ${curve.ms}ms ${curve.linear}`;
        el.style.translate = '';
        if (dialog) chSetScrim(dialog, 1, curve.ms, curve.linear);
        window.setTimeout(() => {
          if (!stop.current) el.style.transition = '';
        }, curve.ms + 40);
      };
      stop.current = () => {
        window.removeEventListener('pointermove', move);
        window.removeEventListener('pointerup', end);
        window.removeEventListener('pointercancel', end);
        el.removeEventListener('touchmove', touchMove);
        if (el.hasPointerCapture?.(pointerId)) el.releasePointerCapture(pointerId);
        stop.current = null;
      };
      window.addEventListener('pointermove', move);
      window.addEventListener('pointerup', end);
      window.addEventListener('pointercancel', end);
      el.addEventListener('touchmove', touchMove, { passive: false });
    },
    [panel],
  );

  return { onPointerDown };
}
