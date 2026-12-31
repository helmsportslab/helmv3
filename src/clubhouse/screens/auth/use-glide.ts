'use client';

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, type RefObject } from 'react';
import { CH_DUR, CH_EASE } from '../../lib/motion';

export interface Glider {
  ref: RefObject<HTMLElement | null>;
  /** Measured against this glider, so a glide inside a gliding parent (the centred form and its button) composes with it. */
  within?: RefObject<HTMLElement | null>;
}

const EASE = `cubic-bezier(${CH_EASE.join(', ')})`;
const ID = 'ch-au-glide';

/**
 * Layout position only: offsets ignore transforms and the panel's scroll. Summed up the offsetParent chain because a
 * glider with a transform running becomes its children's offsetParent in WebKit, which changes what offsetTop is
 * measured from mid-glide.
 */
function layoutTop(el: HTMLElement): number {
  let t = 0;
  for (let e: HTMLElement | null = el; e; e = e.offsetParent as HTMLElement | null) t += e.offsetTop;
  return t;
}

/** Null for a glider that is not drawn (the phone's forgot link on the desktop). */
function topOf(g: Glider): number | null {
  const el = g.ref.current;
  if (!el || !el.offsetParent) return null;
  const parent = g.within?.current;
  return layoutTop(el) - (parent ? layoutTop(parent) : 0);
}

/** Where a glide still running has the element (its translateY), so a second change starts from there, not from rest. */
function inFlight(el: HTMLElement): number {
  const running = el.getAnimations?.().find((a) => a.id === ID);
  if (!running) return 0;
  const m = /matrix(?:3d)?\(([^)]+)\)/.exec(getComputedStyle(el).transform);
  running.cancel();
  const v = (m?.[1] ?? '').split(',').map(Number);
  return (v.length === 16 ? v[13] : v[5]) || 0;
}

function slide(el: HTMLElement, dy: number) {
  if (Math.abs(dy) < 0.5) return;
  el.animate([{ transform: `translateY(${dy}px)` }, { transform: 'translateY(0)' }], { duration: CH_DUR.base * 1000, easing: EASE, id: ID });
}

/**
 * CH-15608: a refusal appearing or changing under the fields moves what is below it (and, on the desktop, recentres the
 * form). Height is never animated: the layout changes at once and each glider is drawn where it was, then slides home
 * on transform over the base beat (FLIP). `capture` before the change, `play` once it has committed. Reduced motion and
 * Animations off, and browsers without the Web Animations API, simply take the new layout.
 */
export function useGlide(reduced: boolean, gliders: readonly Glider[]) {
  const first = useRef<(number | null)[] | null>(null);
  const capture = useCallback(() => {
    first.current = gliders.map(topOf);
  }, [gliders]);
  const play = useCallback(() => {
    const was = first.current;
    first.current = null;
    if (!was || reduced) return;
    // Every new position is read before any glide starts, so no measurement sees another glider's transform.
    const now = gliders.map(topOf);
    gliders.forEach((g, i) => {
      const el = g.ref.current;
      const before = was[i];
      const after = now[i];
      if (!el || before == null || after == null || typeof el.animate !== 'function') return;
      const dy = before - after + inFlight(el);
      slide(el, dy);
    });
  }, [gliders, reduced]);
  return useMemo(() => ({ capture, play }), [capture, play]);
}

type Spots = Map<HTMLElement, { top: number; parent: HTMLElement | null }>;

function spotsOf(root: HTMLElement, parts: string, within: HTMLElement | null): Spots {
  const spots: Spots = new Map();
  // Document order, so a part's own tracked parent is always read before it.
  for (const el of [root, ...Array.from(root.querySelectorAll<HTMLElement>(parts))]) {
    // A view on its way out keeps its place; only the one on show is measured.
    if (!(el instanceof HTMLElement) || !el.offsetParent || el.closest('[inert]')) continue;
    let parent = el === root ? null : el.parentElement;
    while (parent && !spots.has(parent)) parent = parent === root ? null : parent.parentElement;
    spots.set(el, { top: layoutTop(el) - (parent ? layoutTop(parent) : within ? layoutTop(within) : 0), parent });
  }
  return spots;
}

/**
 * The same glide for a whole form, with no `capture`: whenever an answer adds or removes something (a refusal, the team a
 * code matched, the handicap scale), what was already there slides from where it stood to its new place instead of
 * jumping. What arrives brings its own fade. A change of `view` is the frame's to animate (`useGateView`, a question's
 * turn), and a move nobody asked for (the window, a font) is taken as it comes. The page's own parts are watched, not this
 * component's renders: a form keeps its refusal in its own state. The watcher answers before the change is painted.
 * `within`: the sheet the form stands in. It rides over the keyboard on its own, and that ride is no move of the form.
 */
export function useSettle(root: RefObject<HTMLElement | null>, reduced: boolean, parts: string, view: string = '', on = true, within?: RefObject<HTMLElement | null>) {
  const seen = useRef<{ spots: Spots; view: string } | null>(null);
  const shown = useRef(view);
  useLayoutEffect(() => {
    shown.current = view;
  }, [view]);
  useEffect(() => {
    const el = root.current;
    if (!el || !on || reduced || typeof el.animate !== 'function') return;
    const look = () => {
      seen.current = { spots: spotsOf(el, parts, within?.current ?? null), view: shown.current };
    };
    const settle = () => {
      if (el.closest('[inert]')) return;
      const before = seen.current;
      look();
      if (!before || before.view !== shown.current) return;
      for (const [part, now] of seen.current?.spots ?? []) {
        const old = before.spots.get(part);
        if (!old || old.parent !== now.parent || Math.abs(old.top - now.top) < 0.5) continue;
        slide(part, old.top - now.top + inFlight(part));
      }
    };
    look();
    const changed = new MutationObserver(settle);
    changed.observe(el, { childList: true, characterData: true, subtree: true });
    const sized = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(look);
    sized?.observe(el);
    window.addEventListener('resize', look);
    return () => {
      changed.disconnect();
      sized?.disconnect();
      window.removeEventListener('resize', look);
      seen.current = null;
    };
  }, [root, parts, reduced, on, within]);
}
