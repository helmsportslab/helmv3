'use client';

import { useCallback, useRef } from 'react';

/**
 * The message bar floats over the phone's chat, so the page needs its height to end clear above it: the dock's own box, kept on
 * the column it sits in as `--ch-ask-dock-h` (coachhelm-ask-a.css), as the bar grows with the words in it. Returns the dock's ref.
 */
export function useDockHeight(): (dock: HTMLElement | null) => void {
  const stop = useRef<(() => void) | null>(null);
  return useCallback((dock: HTMLElement | null) => {
    stop.current?.();
    stop.current = null;
    const column = dock?.parentElement;
    if (!dock || !column) return;
    const measure = () => column.style.setProperty('--ch-ask-dock-h', `${Math.ceil(dock.getBoundingClientRect().height)}px`);
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const seen = new ResizeObserver(measure);
    seen.observe(dock, { box: 'border-box' });
    stop.current = () => seen.disconnect();
  }, []);
}
