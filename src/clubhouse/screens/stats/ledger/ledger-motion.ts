'use client';

/**
 * The Strokes ledger's first view (owner's choice 2026-12-13, signed off 2026-12-14; docs/clubhouse/team-stats-ledger/MOTION.md,
 * CH_STATS_LEDGER in lib/motion.ts). The body is drawn whole on the server and on the first client render; before the first
 * paint the root decides once whether this view plays, then runs Web Animations on the marks the parts carry
 * (data-ch-ledger-card, -line, -pin, -end, -ring, -bar, -heat-row), all held at their start with fill "backwards" and finishing on
 * the drawn frame, so nothing depends on the animation to be right. Compositor properties only (transform, opacity) plus
 * stroke-dashoffset. Reduce Motion: one fade of the body. Animations off: nothing runs; the frame is final.
 * It plays once per session: a window switch, a return to the page or a re-render shows the final frame.
 */
import { createContext, useContext, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { CH_EASE_IOS_CSS, CH_STATS_LEDGER as M } from '../../../lib/motion';
import { useChMotionMode } from '../../../lib/reduced-motion';

const useIsoLayoutEffect = typeof window === 'undefined' ? useEffect : useLayoutEffect;

let playedThisSession = false;
/** Tests only: forget that the ledger has played. */
export function resetLedgerMotion(): void {
  playedThisSession = false;
}

/** True while the ledger's figures should run from 0 (the view that plays, in full motion). */
const LedgerPlaying = createContext(false);
export const LedgerPlayingProvider = LedgerPlaying.Provider;
export const useLedgerPlaying = () => useContext(LedgerPlaying);

type Animatable = Element & { animate?: Element['animate'] };

function run(el: Animatable, keyframes: Keyframe[], delay: number, duration: number): void {
  if (typeof el.animate !== 'function') return;
  el.animate(keyframes, { delay, duration, easing: CH_EASE_IOS_CSS, fill: 'backwards' });
}

/** Runs the first view's motion on the root's marked parts. Exported for tests. */
export function playLedger(root: HTMLElement, mode: 'full' | 'fade'): void {
  if (mode === 'fade') {
    run(root, [{ opacity: 0 }, { opacity: 1 }], 0, M.fadeMs);
    return;
  }
  root.querySelectorAll('[data-ch-ledger-card]').forEach((el, i) =>
    run(el, [{ opacity: 0, transform: `translateY(${M.cardRisePx}px)` }, { opacity: 1, transform: 'none' }], M.cardStartMs + i * M.cardStepMs, M.cardMs),
  );
  root.querySelectorAll('[data-ch-ledger-line]').forEach((el) =>
    run(el, [{ strokeDasharray: '1 1', strokeDashoffset: 1 }, { strokeDasharray: '1 1', strokeDashoffset: 0 }], M.lineStartMs, M.lineMs),
  );
  root.querySelectorAll('[data-ch-ledger-pin], [data-ch-ledger-end]').forEach((el) => run(el, [{ opacity: 0 }, { opacity: 1 }], M.pinStartMs, M.pinMs));
  root.querySelectorAll<SVGCircleElement>('[data-ch-ledger-ring]').forEach((el) => {
    const len = parseFloat(el.getAttribute('stroke-dasharray') ?? '0');
    if (len > 0) run(el, [{ strokeDashoffset: len }, { strokeDashoffset: 0 }], M.ringStartMs, M.ringMs);
  });
  root.querySelectorAll<HTMLElement>('[data-ch-ledger-bar]').forEach((el) => {
    const j = Number(el.dataset.chLedgerBar) || 0;
    run(el, [{ transform: 'scaleX(0)' }, { transform: 'scaleX(1)' }], M.barStartMs + j * M.barStepMs, M.barMs);
  });
  root.querySelectorAll<HTMLElement>('[data-ch-ledger-heat-row]').forEach((el) => {
    const r = Number(el.dataset.chLedgerHeatRow) || 0;
    run(el, [{ opacity: 0 }, { opacity: 1 }], M.rowStartMs + r * M.rowStepMs, M.rowMs);
  });
}

/** The ledger root's motion: a ref for its element and whether its figures run this view. */
export function useLedgerMotion<T extends HTMLElement>(): { ref: React.RefObject<T | null>; playing: boolean } {
  const ref = useRef<T | null>(null);
  const mode = useChMotionMode();
  const [playing, setPlaying] = useState(false);
  useIsoLayoutEffect(() => {
    if (playedThisSession || mode === 'off' || !ref.current) return;
    playedThisSession = true;
    playLedger(ref.current, mode);
    if (mode === 'full') setPlaying(true);
    // Decided once, at the first view: later changes of mode or data draw the final frame.
  }, []);
  return { ref, playing };
}
