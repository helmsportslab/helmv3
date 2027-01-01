'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { chDialogOpener } from '../../lib/dialog-lifetime';

/** Puts focus on the field a refused save is about, once its message is drawn, so the fault is on screen and read out. */
export function useFaultFocus() {
  const form = useRef<HTMLFormElement>(null);
  const [asked, setAsked] = useState(0);
  useEffect(() => {
    if (asked) form.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
  }, [asked]);
  const show = useCallback(() => setAsked((n) => n + 1), []);
  return { form, show };
}

/**
 * What opened a sheet that steps aside for a question and comes back: by then the dialog's own opener is a key in a sheet that has closed, and
 * focus would fall to the page. Opened from the In class now sheet, which has closed too, it is Coach Home's class line.
 */
export function useSheetOpener(open: boolean): () => HTMLElement | null {
  const opener = useRef<HTMLElement | null>(null);
  const was = useRef(false);
  if (open !== was.current) {
    was.current = open;
    if (open) opener.current = chDialogOpener();
  }
  return () => (opener.current?.isConnected && !opener.current.closest('[inert], dialog:not([open])') ? opener.current : document.querySelector<HTMLElement>('.ch-ca-home__btn'));
}

/**
 * A key that goes with its own answer (Deliver now, Tag, Re-sync, Try again) would drop focus to the page's top. While nothing else has
 * taken it, focus moves to the first heading in the block instead. Give the block `ref` and `onFocus`, and its heading `tabIndex={-1}`.
 */
export function useKeyGone() {
  const root = useRef<HTMLElement | null>(null);
  const last = useRef<HTMLElement | null>(null);
  useEffect(() => {
    if (!last.current || last.current.isConnected || !root.current) return;
    const lost = !document.activeElement || document.activeElement === document.body;
    const heading = root.current.querySelector<HTMLElement>('[tabindex="-1"]');
    // Still loading: wait for the heading to be drawn.
    if (lost && !heading) return;
    last.current = null;
    if (lost) heading?.focus({ preventScroll: true });
  });
  return {
    ref: (el: HTMLElement | null) => {
      if (el) root.current = el;
    },
    onFocus: (e: { target: EventTarget }) => {
      last.current = e.target as HTMLElement;
    },
  };
}
