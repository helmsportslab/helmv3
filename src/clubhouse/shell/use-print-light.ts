'use client';

import { useEffect } from 'react';

/**
 * Paper is always light (EAR-C43): the print sheet paints the page white (globals.css), so a page in dark mode would print
 * its dark cards and pale text on it. The dark theme comes off while the page prints and goes back on afterwards. The
 * stored choice is never touched.
 */
export function usePrintLight(): void {
  useEffect(() => {
    const html = document.documentElement;
    let back: (() => void) | null = null;
    const before = () => {
      const dark = html.classList.contains('dark');
      // A page that prints its own head may have dropped the attribute already (screens/stats/PrintHead.tsx).
      const marked = html.getAttribute('data-fw-theme') === 'dark';
      if (back || !(dark || marked)) return;
      html.classList.remove('dark');
      if (marked) html.setAttribute('data-fw-theme', 'light');
      back = () => {
        if (dark) html.classList.add('dark');
        if (marked) html.setAttribute('data-fw-theme', 'dark');
      };
    };
    const after = () => {
      back?.();
      back = null;
    };
    window.addEventListener('beforeprint', before);
    window.addEventListener('afterprint', after);
    return () => {
      window.removeEventListener('beforeprint', before);
      window.removeEventListener('afterprint', after);
      after();
    };
  }, []);
}
