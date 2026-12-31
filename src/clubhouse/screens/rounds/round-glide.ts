'use client';

import { useCallback, useLayoutEffect, useRef, type RefObject } from 'react';
import { CH_DUR, CH_EASE_OUT_CSS } from '../../lib/motion';
import { chMotionModeNow } from '../../lib/reduced-motion';

/** Boxes that lay nothing out themselves (`display: contents`): one column holds what they hold. */
const FLAT = '.ch-rv-flat, .ch-rv-flat > div';

/** What stands under an element: the rest of its column, or in one column everything after it, through the boxes that lie flat. */
export function below(el: Element): Element[] {
  const out: Element[] = [];
  for (let n = el.nextElementSibling; n; n = n.nextElementSibling) out.push(...(n.matches(FLAT) ? n.querySelectorAll('.ch-rv-flat > div > *') : [n]));
  const box = el.parentElement;
  return box?.matches(FLAT) ? [...out, ...below(box)] : out;
}

/** Where an element is drawn now against its own place, a move under way included. */
export function shiftOf(el: Element): { x: number; y: number } {
  const t = getComputedStyle(el).transform;
  if (!t || t === 'none') return { x: 0, y: 0 };
  const m = new DOMMatrixReadOnly(t);
  return { x: m.m41, y: m.m42 };
}

const topOf = (el: Element) => el.getBoundingClientRect().top;

/**
 * The page's other rounds arrive just after the page itself. They can put a record or "First round at" under the date, or
 * take the switch under the line away, and everything below then stands somewhere else. It glides there, and the new line
 * comes in as the room opens. No room is kept beforehand: most rounds hold no record, and an empty line would close up in
 * front of the reader on nearly every visit. Call the returned function just before the
 * arrival is drawn; with false, for a change that brings no such line, only what moves is moved.
 */
export function useArrivalGlide(head: RefObject<HTMLElement | null>, still: boolean): (fade?: boolean) => void {
  const was = useRef<{ tops: Map<Element, number>; fade: boolean } | null>(null);
  useLayoutEffect(() => {
    const before = was.current;
    was.current = null;
    if (!before || chMotionModeNow() !== 'full') return;
    // Every new place is read before anything moves.
    const moves = [...before.tops].map(([el, top]) => [el, top - topOf(el)] as const).filter(([el, by]) => el.isConnected && Math.abs(by) >= 1 && typeof el.animate === 'function');
    for (const [el, by] of moves) el.animate([{ transform: `translateY(${by}px)` }, { transform: 'none' }], { duration: CH_DUR.base * 1000, easing: CH_EASE_OUT_CSS });
    if (still || !before.fade || moves.length === 0) return;
    for (const el of head.current?.querySelectorAll('.ch-rv-rec, .ch-rv-first') ?? [])
      if (typeof el.animate === 'function') el.animate([{ opacity: 0 }, { opacity: 0, offset: 0.3 }, { opacity: 1 }], { duration: CH_DUR.base * 1000, easing: 'linear' });
  });
  return useCallback((fade = true) => {
    const el = head.current;
    if (!el) return;
    was.current = { tops: new Map([...el.querySelectorAll('.ch-rf__body'), ...below(el)].map((n) => [n, topOf(n)])), fade };
  }, [head]);
}
