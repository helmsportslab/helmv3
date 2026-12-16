'use client';

import { useLayoutEffect, useRef, type RefObject } from 'react';
import { CH_SHEET_LEAVE, chDialogTrigger } from './dialog-lifetime';
import { CH_EASE_IOS_CSS, CH_PUSH_MS } from './motion';
import { useChMotionMode, useChReducedMotion } from './reduced-motion';
import { flyFigure, type FigureFlight } from './share-morph';
import { chLiveY, sheetDragOffset } from './sheet-drag';

/**
 * Option C (owner pick, 2026-12-16, "I like C"): a phone sheet opened from a card still rises from the bottom exactly as
 * before, and the card's title lifts off it and flies into the sheet's title over the rise's own length and curve, so
 * the two arrive together. Closed by its key, Esc or the dim, the title flies back into the card as the sheet drops, over
 * the drop's beat. The ghosts are share-morph's (flyFigure), transform and opacity only.
 *
 * The card's title carries `data-ch-sheet-title="<key>"`, and the sheet names the same key (ui/Modal `titleFrom`). The
 * source is the title inside what was just pressed (chDialogTrigger), so a sheet opened any other way (a peek's Open, a
 * link, the keyboard on the desk) moves alone.
 *
 * Never under Reduce Motion or Animations off (the sheet fades or appears, as before), never on the desk, never for a
 * sheet opened at rest or turned round mid-exit. A finger on the sheet or its dim ends a flight at once, so a drag never
 * carries a ghost; a sheet dragged or thrown shut drops alone (it leaves on its own spring, from where the finger left
 * it). Landing, a second open or close, and unmounting (a route change) end it too; both titles always show after.
 */
export const CH_SHEET_TITLE = 'data-ch-sheet-title';

/** The rise as the sheet's CSS runs it (`ch-rise`, --ch-dur-reveal on --ch-ease-ios); the motion tokens where unread. */
export function chRiseTiming(surface: Element): { duration: number; easing: string } {
  const cs = getComputedStyle(surface);
  const first = (v: string | undefined) => (v ?? '').split(',')[0]!.trim();
  const name = first(cs.animationName);
  if (!name || name === 'none') return { duration: CH_PUSH_MS, easing: CH_EASE_IOS_CSS };
  const d = first(cs.animationDuration);
  const ms = d.endsWith('ms') ? parseFloat(d) : d.endsWith('s') ? parseFloat(d) * 1000 : NaN;
  // One curve, as the sheet runs one animation; a list (an unexpected second animation) falls back to the token.
  const easing = (cs.animationTimingFunction ?? '').trim();
  return { duration: Number.isFinite(ms) && ms > 0 ? ms : CH_PUSH_MS, easing: easing && !easing.includes('),') ? easing : CH_EASE_IOS_CSS };
}

const quoted = (key: string): string => `"${key.replace(/["\\]/g, '\\$&')}"`;

/** The marked title in what was just pressed, or the pressed thing itself when it is the title. */
export function sheetTitleSource(key: string, trigger: Element | null = chDialogTrigger()): HTMLElement | null {
  if (!trigger) return null;
  const sel = `[${CH_SHEET_TITLE}=${quoted(key)}]`;
  return trigger.matches(sel) ? (trigger as HTMLElement) : trigger.querySelector<HTMLElement>(sel);
}

export function useSheetTitleFlight(
  ref: RefObject<HTMLDialogElement | null>,
  open: boolean,
  key: string | undefined,
  { enabled, surfaceSelector = '.ch-modal__panel', titleSelector = '.ch-modal__titles h2' }: { enabled: boolean; surfaceSelector?: string; titleSelector?: string },
): void {
  const mode = useChMotionMode();
  const reduced = useChReducedMotion();
  /** The card the open flew from, for the way back. */
  const card = useRef<HTMLElement | null>(null);
  /** The sheet's title as it opened: the way back flies only that title (not one the sheet swapped to, or edited). */
  const named = useRef<string | null>(null);
  const keyRef = useRef(key);
  keyRef.current = key;

  // Declared after useDialogLifetime in its sheet, so this runs once the sheet has opened (held at its first frame) or
  // started to drop.
  useLayoutEffect(() => {
    const dialog = ref.current;
    const from = card.current;
    const was = named.current;
    // Taken before any early return on purpose: a sheet that opened with a flight and closes after Reduce Motion or
    // Animations off came on (or anything else that stops this run) drops its way back rather than flying it later.
    card.current = null;
    named.current = null;
    if (!enabled || mode !== 'full' || reduced || !dialog?.open) return;
    const surface = dialog.querySelector<HTMLElement>(surfaceSelector);
    const title = dialog.querySelector<HTMLElement>(titleSelector);
    if (!surface || !title) return;
    let flight: FigureFlight | null = null;
    let raf = 0;
    if (open) {
      // A fresh rise only: useDialogLifetime holds it at its first frame for two frames (`data-ch-hold`). A sheet opened at
      // rest, or turned round mid-exit, has no hold.
      const k = keyRef.current;
      const source = k && surface.hasAttribute('data-ch-hold') ? sheetTitleSource(k) : null;
      if (!source || dialog.contains(source)) return;
      card.current = source;
      named.current = title.textContent;
      // The title's resting place is a sheet's height above where it stands now (the rise's first frame).
      flight = flyFigure(source, title, { timing: chRiseTiming(surface), into: dialog, rise: chLiveY(surface), held: true });
      // It starts on the frame the rise does, two frames on (useDialogLifetime's hold).
      raf = requestAnimationFrame(() => {
        raf = requestAnimationFrame(() => flight?.play());
      });
    } else {
      // Dropping on the release beat from rest (its key, Esc, the dim); a sheet a finger moved leaves on its own spring.
      if (!from?.isConnected || !dialog.hasAttribute('data-closing') || sheetDragOffset(dialog, 'down') !== 0) return;
      // The sheet now shows another title (Calendar's Attendance, swapped in over the event; an edited name): its ghost
      // would land a word the card does not show, so the sheet drops alone.
      if (title.textContent !== was) return;
      flight = flyFigure(title, from, { timing: { duration: CH_SHEET_LEAVE.ms, easing: CH_SHEET_LEAVE.easing }, into: dialog });
    }
    if (!flight) return;
    const run = flight;
    // A finger on the sheet or its dim ends it at once, as one ends a push's flight (share-morph).
    const stop = () => run.end();
    dialog.addEventListener('pointerdown', stop, true);
    return () => {
      cancelAnimationFrame(raf);
      dialog.removeEventListener('pointerdown', stop, true);
      run.end();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- a flight starts only as the sheet opens or closes
  }, [open]);
}
