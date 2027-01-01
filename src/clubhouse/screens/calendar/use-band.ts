'use client';

import { useLayoutEffect, useRef, type RefObject } from 'react';

/**
 * The masthead and the week's day row are one green surface with one light (calendar.css, "Desktop page"): both paint the
 * same picture, sized to the two together. Their heights follow the reader's text size, so they are measured, never typed.
 * The width is the masthead's too, for when an open panel leaves the day row narrower. Returns the ref for the day row.
 * Week's strip (WeekBrief) is the masthead's last row and stays under the top bar while the hours scroll: how far down the
 * masthead it starts, and how tall it is, are measured here as well.
 */
export function useBand(): RefObject<HTMLDivElement | null> {
  const row = useRef<HTMLDivElement | null>(null);
  useLayoutEffect(() => {
    const page = row.current?.closest<HTMLElement>('.ch-cal');
    const head = page?.querySelector<HTMLElement>('.ch-cal-head');
    if (!page || !head || !row.current || typeof ResizeObserver === 'undefined') return;
    const days = row.current;
    const measure = () => {
      const box = head.getBoundingClientRect();
      page.style.setProperty('--ch-cal-band-h', `${box.height + days.getBoundingClientRect().height}px`);
      page.style.setProperty('--ch-cal-band-w', `${box.width}px`);
      const strip = head.querySelector<HTMLElement>('.ch-cw-brief');
      const at = strip?.offsetHeight ? strip.offsetTop : box.height;
      page.style.setProperty('--ch-cal-pin-at', `${at}px`);
      page.style.setProperty('--ch-cal-pin', `${box.height - at}px`);
    };
    measure();
    const watch = new ResizeObserver(measure);
    watch.observe(head);
    watch.observe(days);
    return () => watch.disconnect();
  }, []);
  return row;
}
