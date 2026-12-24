'use client';

import { useCallback, useEffect, useRef, useState, type PointerEvent as ReactPointerEvent, type MouseEvent as ReactMouseEvent, type RefObject } from 'react';
import { haptic } from '../../../lib/haptics';
import { chDragScrollBy, chDragScroller } from '../../../lib/smooth-scroll';
import { autoScrollStep } from '../../calendar/drag-model';

/**
 * Drag to reorder the call sheet's rows (RD-001, Reorder I-28 and I-33), on pointer events and no library.
 *   Phone: press and hold a row 400 ms (a finger that moves first is a scroll, so it never lifts), `lift` plays, the row follows the finger,
 *   the rows it passes make room, `snap` plays for each slot crossed, and letting go plays `snap` (a drop is not a shot logged) and asks for the move once.
 *   Desktop: the grip on a row starts the same drag at once (after a 3px move, so a click on it is still a click).
 *   Near the top or bottom of the screen the list scrolls under the row, at the calendar's speeds, until its first or last place.
 * The dragged row and the rows making room move by the individual `translate` property, never `transform`, so the list's own FLIP
 * (ui/ListPresence) reads the finger's end position as where the row already is and has nothing left to correct on drop.
 * Escape puts everything back. Reduce Motion and Animations off are the stylesheet's (no lift scale, rows jump): it reads `data-mode`.
 */

export const LONG_PRESS_MS = 400;
/** A press that moves this far before it lifts is a scroll. */
const SLOP_PX = 8;
const GRIP_SLOP_PX = 3;
/** How near the edge a held row has to be for the list to scroll, as a phone's calendar drag. */
const EDGE_PX = 72;

/** What scrolls the list: the box it sits in (the block editor), or the page. */
function scrollerOf(list: HTMLElement): HTMLElement {
  for (let p = list.parentElement; p && p !== document.body && p !== document.documentElement; p = p.parentElement) {
    const o = getComputedStyle(p).overflowY;
    if ((o === 'auto' || o === 'scroll') && p.id !== 'ch-canvas') return p;
  }
  return chDragScroller();
}

interface Rect {
  id: string;
  top: number;
  height: number;
}

interface Session {
  id: string;
  from: number;
  startY: number;
  mode: 'press' | 'grip';
  pointerId: number;
  el: HTMLElement;
  rects: Rect[];
  timer: number | undefined;
  active: boolean;
  target: number;
  /** The pointer now, and whether it moved since the lift: a row picked up near an edge doesn't scroll by itself. */
  y: number;
  moved: boolean;
  scroller: HTMLElement;
  startTop: number;
  raf: number;
}

export interface RowReorder {
  /** The row in the air, if any. */
  draggingId: string | null;
  /** Where the lifted row would land if let go now. */
  target: number | null;
  /** The px a row that is not in the air moves to make room (0 when it stays). */
  shiftOf: (id: string) => number;
  /** True for a moment after a drag ends, so the row's own click (the browser sends one after the press lifts) opens nothing. */
  justDragged: () => boolean;
  /** Handlers for a row: `press` on the row (phone), `grip` on its handle (desktop). */
  bind: (id: string, index: number, how: 'press' | 'grip') => { onPointerDown: (e: ReactPointerEvent<HTMLElement>) => void; onContextMenu?: (e: ReactMouseEvent) => void };
  /** The one render after a drop in which rows must not animate their translate back (the list's FLIP already moves them). */
  dropped: boolean;
}

export function useRowReorder({ listRef, onMove }: { listRef: RefObject<HTMLElement | null>; onMove: (id: string, toIndex: number) => void }): RowReorder {
  const session = useRef<Session | null>(null);
  const moveRef = useRef(onMove);
  moveRef.current = onMove;
  const [drag, setDrag] = useState<{ id: string; from: number; target: number; height: number; ids: string[] } | null>(null);
  const [dropped, setDropped] = useState(false);
  const quiet = useRef(0);

  const teardown = useRef<(() => void) | null>(null);
  useEffect(
    () => () => {
      if (session.current) cancelAnimationFrame(session.current.raf);
      teardown.current?.();
    },
    [],
  );

  const finish = useCallback((commit: boolean) => {
    const s = session.current;
    if (!s) return;
    window.clearTimeout(s.timer);
    cancelAnimationFrame(s.raf);
    teardown.current?.();
    teardown.current = null;
    session.current = null;
    if (!s.active) return;
    s.el.style.translate = '';
    s.el.releasePointerCapture?.(s.pointerId);
    quiet.current = Date.now() + 350;
    setDrag(null);
    if (commit) {
      haptic('snap');
      setDropped(true);
      // Two frames: the render that reorders the rows, then the one after it paints.
      requestAnimationFrame(() => requestAnimationFrame(() => setDropped(false)));
      if (s.target !== s.from) moveRef.current(s.id, s.target);
    }
  }, []);

  const bind = useCallback<RowReorder['bind']>(
    (id, index, how) => ({
      onPointerDown: (e) => {
        if (e.button !== 0 || session.current) return;
        // Controls inside the row (Extend, the move buttons) keep their own presses.
        if ((e.target as Element).closest('[data-no-drag]')) return;
        const list = listRef.current;
        if (!list) return;
        const el = e.currentTarget.closest<HTMLElement>('[data-row-id]');
        if (!el) return;
        const rects = Array.from(list.querySelectorAll<HTMLElement>('[data-row-id]')).map((r) => {
          const box = r.getBoundingClientRect();
          return { id: r.dataset.rowId!, top: box.top, height: box.height };
        });
        const s: Session = { id, from: index, startY: e.clientY, mode: how, pointerId: e.pointerId, el, rects, timer: undefined, active: false, target: index, y: e.clientY, moved: false, scroller: scrollerOf(list), startTop: 0, raf: 0 };
        s.startTop = s.scroller.scrollTop;
        session.current = s;

        // The row under the pointer: as far as the finger went, and as far again as the list scrolled. Answers how far the list
        // may still scroll each way: once the row is in the first or last place, only until it shows whole.
        const place = (edge?: { top: number; bottom: number }): { up: number; down: number } => {
          const mine = rects[s.from]!;
          const top = rects[0]!.top - mine.top;
          const last = rects[rects.length - 1]!;
          const foot = last.top + last.height - (mine.top + mine.height);
          // The row stays inside the list's own top and bottom.
          const clamped = Math.max(top, Math.min(s.y - s.startY + s.scroller.scrollTop - s.startTop, foot));
          el.style.translate = `0 ${clamped}px`;
          // A row is passed once the held row's leading edge crosses its middle, so the first and last places can be reached whatever the heights.
          const head = mine.top + clamped;
          const target = rects.filter((r, i) => i !== s.from && r.top + r.height / 2 < (i < s.from ? head : head + mine.height)).length;
          if (target !== s.target) {
            s.target = target;
            haptic('snap');
            setDrag((d) => (d ? { ...d, target } : d));
          }
          const seen = mine.top + clamped - (s.scroller.scrollTop - s.startTop);
          return {
            up: edge && clamped <= top ? Math.max(0, edge.top - seen) : Infinity,
            down: edge && clamped >= foot ? Math.max(0, seen + mine.height - edge.bottom) : Infinity,
          };
        };
        let frameAt = 0;
        const frame = (t: number) => {
          if (session.current !== s) return;
          s.raf = requestAnimationFrame(frame);
          const dt = frameAt ? t - frameAt : 16;
          frameAt = t;
          if (!s.moved) return;
          const page = s.scroller === document.scrollingElement || s.scroller === document.documentElement;
          const edge = page ? { top: 0, bottom: window.innerHeight } : s.scroller.getBoundingClientRect();
          const want = s.y < edge.top + EDGE_PX ? -autoScrollStep(s.y - edge.top, EDGE_PX, dt) : s.y > edge.bottom - EDGE_PX ? autoScrollStep(edge.bottom - s.y, EDGE_PX, dt) : 0;
          if (!want) return;
          const room = place(edge);
          const dy = Math.max(-room.up, Math.min(want, room.down));
          if (!dy) return;
          if (page || s.scroller.id === 'ch-canvas') chDragScrollBy(dy);
          else s.scroller.scrollTop += dy;
          place();
        };

        const activate = () => {
          if (session.current !== s || s.active) return;
          s.active = true;
          haptic('commit');
          s.raf = requestAnimationFrame(frame);
          try {
            el.setPointerCapture?.(s.pointerId);
          } catch {
            /* a pointer already gone: the window listeners still carry the drag */
          }
          setDrag({ id, from: index, target: index, height: rects[index]?.height ?? 0, ids: rects.map((r) => r.id) });
        };
        if (how === 'press') s.timer = window.setTimeout(activate, LONG_PRESS_MS);

        const onMoveEvt = (ev: PointerEvent) => {
          if (ev.pointerId !== s.pointerId) return;
          const dy = ev.clientY - s.startY;
          s.y = ev.clientY;
          if (!s.active) {
            if (how === 'press' && Math.abs(dy) > SLOP_PX) finish(false);
            else if (how === 'grip' && Math.abs(dy) > GRIP_SLOP_PX) activate();
            if (!s.active) return;
          }
          ev.preventDefault();
          if (Math.abs(dy) > SLOP_PX) s.moved = true;
          place();
        };
        const onUp = (ev: PointerEvent) => {
          if (ev.pointerId === s.pointerId) finish(true);
        };
        const onCancel = (ev: PointerEvent) => {
          if (ev.pointerId === s.pointerId) finish(false);
        };
        const onKey = (ev: KeyboardEvent) => {
          if (ev.key === 'Escape') finish(false);
        };
        // Once a row is in the air the page under the finger must not scroll with it; the browser only honours this from a non-passive listener.
        const onTouchMove = (ev: TouchEvent) => {
          if (s.active && ev.cancelable) ev.preventDefault();
        };
        window.addEventListener('pointermove', onMoveEvt);
        window.addEventListener('pointerup', onUp);
        window.addEventListener('pointercancel', onCancel);
        window.addEventListener('keydown', onKey);
        window.addEventListener('touchmove', onTouchMove, { passive: false });
        teardown.current = () => {
          window.removeEventListener('pointermove', onMoveEvt);
          window.removeEventListener('pointerup', onUp);
          window.removeEventListener('pointercancel', onCancel);
          window.removeEventListener('keydown', onKey);
          window.removeEventListener('touchmove', onTouchMove);
        };
      },
      // A long press opens no menu: the row lifts instead.
      onContextMenu: how === 'press' ? (e) => e.preventDefault() : undefined,
    }),
    [finish, listRef],
  );

  const shiftOf = useCallback(
    (id: string) => {
      if (!drag || id === drag.id) return 0;
      const at = drag.ids.indexOf(id);
      if (at < 0) return 0;
      if (drag.target > drag.from && at > drag.from && at <= drag.target) return -drag.height;
      if (drag.target < drag.from && at >= drag.target && at < drag.from) return drag.height;
      return 0;
    },
    [drag],
  );

  return { draggingId: drag?.id ?? null, target: drag?.target ?? null, shiftOf, justDragged: () => Date.now() < quiet.current, bind, dropped };
}
