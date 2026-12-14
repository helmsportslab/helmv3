'use client';

import { useLayoutEffect } from 'react';

// How many glass panels hold the blur, and how many the app's inertness: the Bell closing as the search opens (one
// overlay at a time) must not unblur the app the search has just blurred, whichever effect runs last.
let blurHolds = 0;
let inertHolds = 0;
let unblurTimer = 0;

/**
 * C0, the blur layer: while a glass panel is open, the app behind it is blurred (a class on `.ch-app`), and the panel is
 * centred on the canvas column (glass.css places it 14px from the top, over the bar). Shared with the glass Bell (part
 * D), which is no native modal dialog and so asks for the app to be inert too.
 */
export function useGlassBlur(open: boolean, { inert = false }: { inert?: boolean } = {}): void {
  useLayoutEffect(() => {
    const app = document.querySelector<HTMLElement>('.ch-root .ch-app');
    const root = app?.closest<HTMLElement>('.ch-root');
    if (!app || !root) return;
    if (!open) return;
    const canvas = document.getElementById('ch-canvas')?.getBoundingClientRect();
    if (canvas) root.style.setProperty('--ch-gl-x', `${Math.round(canvas.left + canvas.width / 2)}px`);
    blurHolds += 1;
    window.clearTimeout(unblurTimer);
    app.classList.remove('ch-gl-unblurring');
    app.classList.add('ch-gl-blurred');
    if (inert) {
      inertHolds += 1;
      app.inert = true;
    }
    return () => {
      if (inert) {
        inertHolds = Math.max(0, inertHolds - 1);
        if (inertHolds === 0) app.inert = false;
      }
      blurHolds = Math.max(0, blurHolds - 1);
      if (blurHolds > 0) return;
      app.classList.remove('ch-gl-blurred');
      app.classList.add('ch-gl-unblurring');
      unblurTimer = window.setTimeout(() => app.classList.remove('ch-gl-unblurring'), 200);
    };
  }, [open, inert]);
}
