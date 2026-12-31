'use client';

import { useCallback, useLayoutEffect, useMemo, useRef, type RefObject } from 'react';
import { CH_DUR, CH_EASE_OUT_CSS, CH_EASE_OUT, CH_FADE_MS } from '../../../lib/motion';
import { useChMotionMode, type ChMotionMode } from '../../../lib/reduced-motion';

/** Where a card stood when the view was switched: on screen (what it glides from) and in its own box (where it is held while it leaves). */
interface Place {
  y: number;
  opacity: number;
  box: { top: number; left: number; width: number };
}

export interface CardGlide {
  /** Reads where every card is now. Call it just before the view changes. */
  capture: () => void;
  placeOf: (card: HTMLElement) => Place | undefined;
  mode: ChMotionMode;
}

/** Every card on the file, in either layout: the note above the cards, the phone's one column, the desk's two. */
const CARDS = ':scope > .wrap-collapse, :scope > .ch-hf-flow > :not(.grid2), :scope > .ch-hf-flow > .grid2 > .col > *';

/**
 * The file's cards move with a card that comes or goes (CH-C27). Coach view and the player's view hold different cards, so
 * switching used to drop one in and jump everything under it in a single frame. Now each card already on the page glides
 * from where it stood to its new place over the base beat (260ms, iOS curve), and a card that is new rises 8px into its own.
 * The page takes its new layout once and only transforms and opacity move (FLIP), so no frame of it is laid out.
 * One glide per card: `Swap` slides its own siblings for its own height, and on a switch several swaps change at once, so
 * their slides are replaced here by the one that knows the whole move. Reduce Motion: the file fades, nothing travels.
 * Animations off: the switch is one frame.
 */
export function useCardGlide(file: RefObject<HTMLElement | null>, view: string): CardGlide {
  const mode = useChMotionMode();
  const places = useRef<Map<HTMLElement, Place> | null>(null);

  const capture = useCallback(() => {
    const at = new Map<HTMLElement, Place>();
    for (const el of file.current?.querySelectorAll<HTMLElement>(CARDS) ?? []) {
      at.set(el, {
        y: el.getBoundingClientRect().top,
        opacity: Number(getComputedStyle(el).opacity || 1),
        box: { top: el.offsetTop, left: el.offsetLeft, width: el.offsetWidth },
      });
    }
    places.current = at;
  }, [file]);

  // Runs after the cards' own layout effects: a leaving card has left the layout, and every Swap has set its slides.
  useLayoutEffect(() => {
    const from = places.current;
    places.current = null;
    const root = file.current;
    if (!from || !root || mode === 'off' || typeof root.animate !== 'function') return;
    if (mode === 'fade') {
      for (const el of root.querySelectorAll<HTMLElement>(':scope > .wrap-collapse:not([data-leaving]), :scope > .ch-hf-flow')) el.animate([{ opacity: 0 }, { opacity: 1 }], { duration: CH_FADE_MS, easing: 'linear' });
      return;
    }
    const cards = [...root.querySelectorAll<HTMLElement>(CARDS)].filter((el) => !el.hasAttribute('data-leaving'));
    for (const el of cards) stopMoving(el);
    // Every place is read before the first card moves, so the page is measured once.
    const to = cards.map((el) => el.getBoundingClientRect().top);
    const timing = { duration: CH_DUR.base * 1000, easing: CH_EASE_OUT_CSS };
    cards.forEach((el, i) => {
      const was = from.get(el);
      if (!was) {
        el.animate([{ opacity: 0, transform: 'translateY(-8px)' }, { opacity: 1, transform: 'none' }], timing);
        return;
      }
      const dy = was.y - to[i]!;
      if (Math.abs(dy) < 1 && was.opacity === 1) return;
      el.animate([{ opacity: was.opacity, transform: `translateY(${dy}px)` }, { opacity: 1, transform: 'none' }], timing);
    });
    // Only a switch of view moves the cards; a refresh of the same view never captures.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view]);

  const placeOf = useCallback((card: HTMLElement) => places.current?.get(card), []);
  return useMemo(() => ({ capture, placeOf, mode }), [capture, placeOf, mode]);
}

function stopMoving(el: HTMLElement) {
  for (const a of el.getAnimations?.() ?? []) a.cancel();
}

/** Leaving rides the out curve (P3-305 / GAP-H-23: from lib/motion, not a hard-coded copy). */
const LEAVE = `cubic-bezier(${CH_EASE_OUT.join(', ')})`;

/**
 * Lifts a leaving card out of the layout, exactly where it stood, and fades it over the quick beat (180ms), so the cards
 * under it start for their new places at once. Null when nothing is to be seen leaving: the caller drops the card then.
 */
export function leaveFrom(el: HTMLElement, glide: CardGlide): Promise<unknown> | null {
  const was = glide.placeOf(el);
  if (!was || glide.mode !== 'full' || typeof el.animate !== 'function') return null;
  stopMoving(el);
  const { top, left, width } = was.box;
  Object.assign(el.style, { position: 'absolute', top: `${top}px`, left: `${left}px`, width: `${width}px` });
  return el.animate([{ opacity: was.opacity, transform: 'none' }, { opacity: 0, transform: 'translateY(-8px)' }], { duration: CH_DUR.quick * 1000, easing: LEAVE, fill: 'forwards' }).finished;
}

/** Puts a card back in the layout: the view was switched back while it was leaving. */
export function backInPlace(el: HTMLElement) {
  for (const p of ['position', 'top', 'left', 'width']) el.style.removeProperty(p);
}
