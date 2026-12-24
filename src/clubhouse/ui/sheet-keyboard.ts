'use client';

import { useEffect } from 'react';
import { isNativeApp } from '@/lib/utils/capacitor';

/** How much of the page the keyboard covers, or 0: a pinch-zoom shrinks the visible area too, and it isn't a keyboard. */
export function keyboardCover(layoutHeight: number, visibleHeight: number, scale: number): number {
  const cover = layoutHeight - visibleHeight;
  return scale <= 1.01 && cover > 120 ? Math.round(cover) : 0;
}

/** The sheets open now. Two can be (a question over a form), and the one below still needs the keyboard's height when the one above closes. */
let watching = 0;

function fit(): void {
  const vv = window.visualViewport;
  if (!vv) return;
  const root = document.documentElement;
  const cover = keyboardCover(root.clientHeight, vv.height, vv.scale);
  document.body.classList.toggle('keyboard-open', cover > 0);
  if (cover > 0) root.style.setProperty('--keyboard-height', `${cover}px`);
  else root.style.removeProperty('--keyboard-height');
}

/**
 * Safari never tells the page the keyboard's height, and the native app's provider does: while a sheet is open this
 * says the same two things that provider says, so the sheet sits on the keyboard and its field and Save stay in view (MOB-PRAC-3).
 */
export function useSheetKeyboardFit(open: boolean): void {
  useEffect(() => {
    const vv = window.visualViewport;
    if (!open || !vv || isNativeApp() || !window.matchMedia?.('(pointer: coarse)').matches) return;
    if (watching++ === 0) vv.addEventListener('resize', fit);
    fit();
    return () => {
      if (--watching > 0) return;
      vv.removeEventListener('resize', fit);
      document.body.classList.remove('keyboard-open');
      document.documentElement.style.removeProperty('--keyboard-height');
    };
  }, [open]);
}
