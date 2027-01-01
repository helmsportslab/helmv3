'use client';

import { useEffect, type RefObject } from 'react';
import { CH_DUR_MS, CH_EASE_OUT_CSS } from './motion';
import { onShotEntryPage } from './shot-entry-page';

/** A text box that grew by a line is not a new shape: smaller changes than this are left to land at once. */
const MIN_PX = 32;
const MOVE_ID = 'ch-sheet-resize';

/**
 * A pop-up whose form shows more (or fewer) fields moves to its new place instead of jumping there: its top is drawn where it
 * was and travels over the quick beat. Only the panel's transform moves, never its height. It lands at once under Reduce
 * Motion, while the sheet is opening, closing or dragged, while the keyboard or the window changes size, and in shot entry,
 * which keeps today's.
 */
export function useSheetResize(ref: RefObject<HTMLDialogElement | null>, { open, phone, reduced }: { open: boolean; phone: boolean; reduced: boolean }): void {
  useEffect(() => {
    const dialog = ref.current;
    const panel = open ? dialog?.querySelector<HTMLElement>(':scope > .ch-modal__panel') : null;
    if (!dialog || !panel || reduced || typeof ResizeObserver === 'undefined' || typeof panel.animate !== 'function' || onShotEntryPage()) return;
    const view = () => `${window.innerWidth}x${Math.round(window.visualViewport?.height ?? window.innerHeight)}`;
    const mine = (a: Animation) => a.id === MOVE_ID;
    let top: number | null = null;
    let seen = view();
    const seat = () => {
      const now = view();
      const running = panel.getAnimations?.() ?? [];
      const move = running.find(mine);
      // How far the move that may still be playing holds the panel from its place.
      const shift = move ? new DOMMatrixReadOnly(getComputedStyle(panel).transform).m42 : 0;
      const dragged = !!dialog.style.translate || !!panel.style.translate;
      const settled = !dragged && !running.some((a) => !mine(a) && a.playState === 'running');
      // Where the panel is laid out: from the dialog, which stays put while the panel rises or grows in.
      const at = dialog.getBoundingClientRect().top + panel.offsetTop;
      const was = top;
      top = dragged ? null : at;
      const sameView = now === seen;
      seen = now;
      if (was === null || !settled || !sameView) return;
      const from = was + shift - at;
      move?.cancel();
      panel.style.boxShadow = '';
      if (Math.abs(was - at) < MIN_PX && !move) return;
      const run = panel.animate([{ transform: `translateY(${from}px)` }, { transform: 'none' }], { id: MOVE_ID, duration: CH_DUR_MS.quick, easing: CH_EASE_OUT_CSS });
      if (!phone || from >= 0) return;
      // A phone sheet that gets shorter comes down from above: a floor in its own color keeps the page from showing under it.
      const face = getComputedStyle(panel);
      const shadow = face.boxShadow;
      panel.style.boxShadow = `0 ${-from}px 0 ${face.backgroundColor}${shadow && shadow !== 'none' ? `, ${shadow}` : ''}`;
      const lift = () => {
        if (!panel.getAnimations().some(mine)) panel.style.boxShadow = '';
      };
      run.onfinish = lift;
      run.oncancel = lift;
    };
    const watch = new ResizeObserver(seat);
    watch.observe(panel);
    return () => watch.disconnect();
  }, [ref, open, phone, reduced]);
}
