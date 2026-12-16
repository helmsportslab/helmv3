'use client';

import { useCallback, useEffect, useLayoutEffect, useRef, type PointerEvent as ReactPointerEvent, type RefObject } from 'react';
import { haptic } from './haptics';
import { hapticPrepare } from './haptic-prepare';
import { panelDetentLands, panelStops } from './gesture-rules';
import { chSpringCurve } from './motion';
import { chLiveY, releaseSpeed, rubberBand } from './sheet-drag';

/** A press on the grab that moves less than this is a tap (it toggles the panel); further, it drags. */
const TAP_SLOP_PX = 4;

/** A panel's resting places, raised to folded: what the caller draws with its own classes once a drag settles. */
export type ChPanelDetent = 'expanded' | 'medium' | 'collapsed';

/** The detent a stop is, among `stops` (ascending): the first raised, the last folded, one between the middle. */
export function panelDetentOf(stop: number, stops: readonly number[]): ChPanelDetent {
  if (stops.length < 2 || stop <= stops[0]!) return 'expanded';
  return stop >= stops[stops.length - 1]! ? 'collapsed' : 'medium';
}

/**
 * The key of the class a panel rests in: its detent, and for the middle the height it shows. The caller passes it as
 * `rest`, so the hook hands the panel back to that class only once the class is on the page.
 */
export function panelRestKey(detent: ChPanelDetent, shown: number): string {
  return detent === 'medium' ? `medium:${Math.round(shown)}` : detent;
}

/**
 * A panel that rests over a live view and is dragged between detents by its grab (the course view's shot list, owner
 * 16 Dec 2026): raised, a middle that shows a third of the view when the list is tall enough, and folded to its bar.
 * Only the grab starts a drag, so the map under it keeps every pan. The panel follows the finger 1:1, gives like a
 * rubber band past either end (lib/sheet-drag.ts's band), and let go it lands on a detent (`panelDetentLands`: a flick
 * goes on the way it was thrown) on the smooth spring, starting at the finger's speed; a finger can catch it mid-flight.
 * Landing on another detent snaps (`snap`). A press that barely moves stays a tap, which the caller's click toggles.
 *
 * The panel moves by an inline transform while it is held and while it settles. Once settled it stays parked there
 * until the caller's class for the detent is on the page (`rest`, panelRestKey), and only then is the inline style
 * cleared, so a landing that settles before React commits never shows the old class for a frame. A tap on the grab while
 * it settles catches it where it is first, and the class change the tap makes carries it on from there. Reduce Motion:
 * the drag is the same and the landing is at once.
 */
export function usePanelDrag(
  panel: RefObject<HTMLElement | null>,
  {
    peek,
    view,
    onDetent,
    rest,
    reduced = false,
    enabled = true,
  }: {
    /** How much of the panel shows folded, px. */
    peek: () => number;
    /** The height of the view the panel rests over, px. */
    view: () => number;
    onDetent: (detent: ChPanelDetent, shown: number) => void;
    /** panelRestKey of the class the panel is drawn with now. */
    rest: string;
    reduced?: boolean;
    enabled?: boolean;
  },
) {
  const opts = useRef({ peek, view, onDetent, reduced });
  opts.current = { peek, view, onDetent, reduced };
  const stop = useRef<(() => void) | null>(null);
  const settling = useRef<(() => void) | null>(null);
  const dragged = useRef(false);
  /** Settled or caught, held by its inline transform until the class it waits for (`key`; null, any change) is on. */
  const parked = useRef<{ key: string | null; animate: boolean } | null>(null);
  const restNow = useRef(rest);
  const release = useCallback(
    (animate: boolean) => {
      parked.current = null;
      const el = panel.current;
      if (!el) return;
      if (animate) {
        // The class's own transition carries it from where it was held to its new place.
        el.style.transition = '';
        el.style.transform = '';
        return;
      }
      el.style.transition = 'none';
      el.style.transform = '';
      void el.offsetHeight;
      el.style.transition = '';
    },
    [panel],
  );
  useLayoutEffect(() => {
    restNow.current = rest;
    const p = parked.current;
    if (p && (p.key === null || p.key === rest)) release(p.animate);
  }, [rest, release]);

  useEffect(
    () => () => {
      stop.current?.();
      settling.current?.();
    },
    [],
  );

  const onPointerDown = useCallback(
    (e: ReactPointerEvent<HTMLElement>) => {
      const el = panel.current;
      dragged.current = false;
      if (!enabled || !el || e.button !== 0 || e.isPrimary === false || stop.current) return;
      const { peek: peekNow, view: viewNow } = opts.current;
      const size = el.offsetHeight;
      const stops = panelStops({ size, peek: peekNow(), viewHeight: viewNow() });
      if (stops.length < 2) return;
      const folded = stops[stops.length - 1]!;
      const pointerId = e.pointerId;
      const handle = e.currentTarget;
      // Caught mid-settle (or landed and still waiting for its class): it holds where the eye sees it, whether this
      // press drags it or taps.
      const caught = !!settling.current || !!parked.current;
      settling.current?.();
      parked.current = null;
      // Where the eye sees it as the finger lands: at rest, or mid-settle or mid-toggle (read again if it drags).
      let start = chLiveY(el);
      let y0 = e.clientY;
      let offset = start;
      let live = false;
      const samples: Array<[number, number]> = [];
      hapticPrepare('snap');
      const put = (y: number) => {
        el.style.transform = `translateY(${y}px)`;
      };
      const move = (ev: PointerEvent) => {
        if (ev.pointerId !== pointerId) return;
        const dy = ev.clientY - y0;
        if (!live) {
          if (Math.abs(dy) < TAP_SLOP_PX) return;
          live = true;
          dragged.current = true;
          handle.setPointerCapture?.(pointerId);
          // Caught mid-flight, it is taken from where it is now, under the finger.
          settling.current?.();
          start = chLiveY(el);
          y0 = ev.clientY;
          el.style.transition = 'none';
          samples.push([ev.timeStamp, start]);
        }
        const raw = start + ev.clientY - y0;
        offset = raw < 0 ? -rubberBand(-raw) : raw > folded ? folded + rubberBand(raw - folded) : raw;
        put(offset);
        samples.push([ev.timeStamp, offset]);
        if (samples.length > 12) samples.shift();
      };
      const end = (ev: PointerEvent) => {
        if (ev.pointerId !== pointerId) return;
        stop.current?.();
        if (!live) {
          // A tap on a caught panel: the class change its click makes carries it on from where it is held; with no
          // change (the press ended off the grab), it goes on to its class.
          if (caught) {
            parked.current = { key: null, animate: true };
            window.setTimeout(() => {
              if (parked.current?.key === null) release(true);
            }, 120);
          }
          return;
        }
        const speed = ev.type === 'pointerup' ? releaseSpeed(samples, ev.timeStamp) : 0;
        const from = stops.reduce((best, s) => (Math.abs(s - start) < Math.abs(best - start) ? s : best), stops[0]!);
        const to = ev.type === 'pointerup' ? panelDetentLands({ offset, stops, speed, from }) : from;
        if (to !== from) haptic('snap');
        const shown = Math.max(0, size - to);
        const detent = panelDetentOf(to, stops);
        const key = panelRestKey(detent, shown);
        opts.current.onDetent(detent, shown);
        settling.current = glidePanel(el, offset, to, speed, opts.current.reduced, (landed) => {
          settling.current = null;
          if (!landed) return;
          // Hand it to its class only once that class is on the page (at once when it already is).
          if (restNow.current === key) release(false);
          else parked.current = { key, animate: false };
        });
      };
      stop.current = () => {
        window.removeEventListener('pointermove', move);
        window.removeEventListener('pointerup', end);
        window.removeEventListener('pointercancel', end);
        if (handle.hasPointerCapture?.(pointerId)) handle.releasePointerCapture(pointerId);
        stop.current = null;
      };
      window.addEventListener('pointermove', move);
      window.addEventListener('pointerup', end);
      window.addEventListener('pointercancel', end);
    },
    [panel, enabled, release],
  );

  /** Whether the press that just ended dragged the panel: its click is then not a tap. */
  const wasDrag = useCallback(() => {
    const d = dragged.current;
    dragged.current = false;
    return d;
  }, []);

  return { onPointerDown, wasDrag };
}

/**
 * Takes the panel from `from` to `to` (px down from raised) on the smooth spring, starting at `speed` px/ms (positive is
 * down), and leaves it held there by its inline transform: `done(true)` once it has landed, for the hook to hand it to
 * its class. At once under Reduce Motion. Returns the catch, which holds it where the eye sees it (`done(false)`).
 */
function glidePanel(el: HTMLElement, from: number, to: number, speed: number, reduced: boolean, done: (landed: boolean) => void): () => void {
  let timer = 0;
  let over = false;
  const land = () => {
    if (over) return;
    over = true;
    window.clearTimeout(timer);
    el.removeEventListener('transitionend', onEnd);
    el.style.transition = 'none';
    el.style.transform = `translateY(${to}px)`;
    done(true);
  };
  const onEnd = (e: TransitionEvent) => {
    if (e.target === el && e.propertyName === 'transform') land();
  };
  const dist = from - to;
  if (reduced || Math.abs(dist) < 0.5) {
    land();
    return () => {};
  }
  const curve = chSpringCurve('smooth', { velocity: (-speed * 1000) / dist, rest: 0.5 / Math.abs(dist) });
  el.style.transition = `transform ${curve.ms}ms ${curve.linear}`;
  el.style.transform = `translateY(${to}px)`;
  el.addEventListener('transitionend', onEnd);
  timer = window.setTimeout(land, curve.ms + 80);
  return () => {
    // Caught mid-flight: hold it where the eye sees it, for the press to take from there.
    if (over) return;
    const y = chLiveY(el);
    over = true;
    window.clearTimeout(timer);
    el.removeEventListener('transitionend', onEnd);
    el.style.transition = 'none';
    el.style.transform = `translateY(${y}px)`;
    done(false);
  };
}
