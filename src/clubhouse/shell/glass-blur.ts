'use client';

import { useLayoutEffect } from 'react';

/**
 * C0, the blur layer: while a glass panel is open, the app behind it is blurred (a class on `.ch-app`), and the panel is
 * centred on the canvas column (glass.css places it 14px from the top, over the bar). Shared with the glass Bell (part D).
 */
export function useGlassBlur(open: boolean, { inert = false }: { inert?: boolean } = {}): void {
  useLayoutEffect(() => {
    const app = document.querySelector<HTMLElement>('.ch-root .ch-app');
    const root = app?.closest<HTMLElement>('.ch-root');
    if (!app || !root) return;
    if (!open) return;
    const canvas = document.getElementById('ch-canvas')?.getBoundingClientRect();
    if (canvas) root.style.setProperty('--ch-gl-x', `${Math.round(canvas.left + canvas.width / 2)}px`);
    app.classList.remove('ch-gl-unblurring');
    app.classList.add('ch-gl-blurred');
    // A panel that is not a native modal dialog (the glass Bell) makes the app behind it inert itself.
    if (inert) app.inert = true;
    return () => {
      if (inert) app.inert = false;
      app.classList.remove('ch-gl-blurred');
      app.classList.add('ch-gl-unblurring');
      window.setTimeout(() => app.classList.remove('ch-gl-unblurring'), 200);
    };
  }, [open, inert]);
}
