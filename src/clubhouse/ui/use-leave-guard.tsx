'use client';

import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { chPageBefore } from '../lib/back-to';
import { chHoldLeaving, chLeaveNow } from '../lib/leave-guard';
import { chNavStarted, usePushOnce } from '../lib/nav-once';
import { refusedMoves } from '../lib/refused-move';
import { chStepOff, useSheetBack } from '../lib/sheet-back';
import { DiscardAsk } from './DiscardAsk';

export interface ChLeaveGuard {
  /** The question, drawn once on the page. */
  question: ReactNode;
  /** The same question for a page that draws its own: whether it is up, and its two answers. */
  asking: boolean;
  keep: () => void;
  discard: () => void;
  /** Asks before `go`, which leaves the page. */
  ask: (go: () => void) => void;
  /** Opens a page without the question: what a landed save calls. */
  leave: (href: string, how?: { replace: boolean }) => void;
}

/** The link a click follows in this tab to another page of ours, or null when it stays here or opens elsewhere. */
function linkOut(e: MouseEvent): string | null {
  if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return null;
  const a = e.target instanceof Element ? e.target.closest<HTMLAnchorElement>('a[href]') : null;
  if (!a || (a.target && a.target !== '_self') || a.hasAttribute('download')) return null;
  const url = new URL(a.href, location.href);
  if (url.origin !== location.origin || url.pathname === location.pathname) return null;
  return url.pathname + url.search + url.hash;
}

/**
 * Unsaved work on a page of its own (the lineup, an event, a reflection), I-1. While `dirty`, a link, the bar's Back, the
 * browser's Back, the iPhone's edge swipe, and a page opened from search, the bell or quick chat (lib/leave-guard.ts) ask "Discard your changes?" (`DiscardAsk`, CH-8509, the question the sheets
 * ask), and closing or reloading the tab gets the browser's own. Clean, none of it is in the way. A form in a `Modal` uses
 * `useDiscardGuard` instead.
 *
 * `leave` opens a page without the question: what a landed save calls. `parent` is where Back goes when the page before
 * this one isn't known.
 */
export function useLeaveGuard(dirty: boolean, parent: string): ChLeaveGuard {
  const router = useRouter();
  const push = usePushOnce(router);
  const [go, setGo] = useState<(() => void) | null>(null);
  const [left, setLeft] = useState(false);
  // Saved (or put back as it was): the next change is asked about again.
  if (!dirty && left) setLeft(false);
  const on = dirty && !left;
  // Saved while the question stood: it goes with what it asked about.
  if (!on && go) setGo(null);

  const leave = useCallback(
    (href: string, how?: { replace: boolean }) => {
      setLeft(true);
      if (how?.replace) chStepOff(() => chLeaveNow(() => router.replace(href)));
      else chLeaveNow(() => push(href));
    },
    [push, router],
  );
  const back = () => {
    // On its way: the step this guard holds in the history isn't taken off under the page that opens (lib/sheet-back.ts).
    chNavStarted(parent);
    const before = chPageBefore();
    if (!before) return router.replace(parent);
    // The Navigation API counts the steps this page holds open (this guard's, the question's); without it (an older iPhone)
    // the trail counts pages, so they are added, or the step back would only land on this same form.
    const held = (window.history.state as { chSheet?: number } | null)?.chSheet ?? 0;
    const own = 'navigation' in window ? 0 : held;
    window.history.go(-(before.steps + own));
  };
  const latest = useRef({ push });
  useEffect(() => {
    latest.current = { push };
  });

  useSheetBack(on, () => setGo(() => back));
  useEffect(() => {
    if (!on) return;
    const ask = (next: () => void) => setGo(() => next);
    const onClick = (e: MouseEvent) => {
      const href = linkOut(e);
      if (!href) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      ask(() => latest.current.push(href));
    };
    const onUnload = (e: BeforeUnloadEvent) => e.preventDefault();
    const release = chHoldLeaving(ask);
    window.addEventListener('click', onClick, true);
    window.addEventListener('beforeunload', onUnload);
    return () => {
      release();
      window.removeEventListener('click', onClick, true);
      window.removeEventListener('beforeunload', onUnload);
    };
  }, [on]);

  const keep = () => setGo(null);
  const discard = () => {
    setGo(null);
    if (!go) return;
    const before = refusedMoves();
    chLeaveNow(go);
    // Refused with no network, the page and what was typed are still here, so the next way off asks again.
    setLeft(refusedMoves() === before);
  };
  const asking = on && go !== null;
  return { question: <DiscardAsk guard={{ formOpen: !asking, asking, requestClose: keep, keep, discard }} />, asking, keep, discard, ask: (next) => setGo(() => next), leave };
}
