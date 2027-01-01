'use client';

import { useCallback, useRef } from 'react';

/**
 * The message bar floats over the conversation, so the page needs its height to end clear above it: the dock's own box, kept on
 * the column it sits in as `--ch-ask-dock-h` (coachhelm-ask-a.css), as the bar grows with the words in it. The app's root keeps
 * it too, as `--ch-ask-toast-lift`: a toast on the phone sits above the bar, never over its Send. Returns the dock's ref.
 */
export function useDockHeight(): (dock: HTMLElement | null) => void {
  const stop = useRef<(() => void) | null>(null);
  return useCallback((dock: HTMLElement | null) => {
    stop.current?.();
    stop.current = null;
    const column = dock?.parentElement;
    if (!dock || !column) return;
    const root = dock.closest<HTMLElement>('.ch-root');
    const scroll = column.querySelector<HTMLElement>('.ch-ask-scroll');
    const measure = () => {
      // Only follow the end if the reader was there before the inset changed.
      const pinned = scroll && scroll.clientHeight > 0 && scroll.scrollHeight - scroll.scrollTop - scroll.clientHeight <= 2;
      column.style.setProperty('--ch-ask-dock-h', `${dock.offsetHeight}px`);
      root?.style.setProperty('--ch-ask-toast-lift', `${dock.offsetHeight}px`);
      if (pinned) scroll.scrollTop = scroll.scrollHeight;
    };
    measure();
    const seen = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(measure);
    seen?.observe(dock, { box: 'border-box' });
    if (!seen) window.addEventListener('resize', measure);
    stop.current = () => {
      seen?.disconnect();
      window.removeEventListener('resize', measure);
      column.style.removeProperty('--ch-ask-dock-h');
      root?.style.removeProperty('--ch-ask-toast-lift');
    };
  }, []);
}
