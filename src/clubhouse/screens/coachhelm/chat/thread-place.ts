'use client';

import { createContext } from 'react';
import { chMotionModeNow } from '../../../lib/reduced-motion';

/**
 * Where the thread is, for the parts that move inside it. The thread keeps its own place (Thread.tsx); a part of it that brings
 * itself into view, or softens a move of its own, goes through here so the two never work against each other.
 */

/** The nearest ancestor that scrolls, or null when the page itself does. */
export function scrollParentOf(el: HTMLElement | null): HTMLElement | null {
  for (let p = el?.parentElement ?? null; p; p = p.parentElement) {
    const o = getComputedStyle(p).overflowY;
    if (o === 'auto' || o === 'scroll') return p;
  }
  return null;
}

/** Whether the thread is keeping itself at its end for a coach who is there. Read when something is about to move, never drawn from. */
export const KeepsUp = createContext<{ readonly current: boolean }>({ current: false });

/** Sent up from what is about to be brought into view, so the thread it sits in knows the scroll is not the coach's. */
export const OWN_SCROLL = 'ch-ask-own-scroll';

/** Brings a part of a card into view: its form as it opens, the countdown with its Undo, the outcome. By the least it takes, or from its top (`start`). */
export function bringIntoView(el: HTMLElement | null | undefined, block: 'nearest' | 'start' = 'nearest'): void {
  if (!el?.scrollIntoView) return;
  el.dispatchEvent(new CustomEvent(OWN_SCROLL, { bubbles: true }));
  el.scrollIntoView({ block, behavior: chMotionModeNow() === 'full' ? 'smooth' : 'instant' });
}
