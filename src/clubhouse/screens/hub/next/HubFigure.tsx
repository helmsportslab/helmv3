'use client';

/**
 * Team Hub "Next up": a figure that counts (owner exception 2026-12-13, docs/clubhouse/team-hub/MOTION.md 4;
 * scripts/clubhouse/check.mjs allows the count in this file alone). The page is sent with the real figure, never a 0
 * (HUB-C39); it counts old to new over the marks beat only when it changes in place, and a small change is shown at once.
 * Eased on the iOS curve, whole numbers, tabular figures. Reduce Motion and Animations off show the value at once. The
 * value is the element's name from the first frame; the counting text is hidden from assistive tech.
 */
import { useEffect, useRef, useState } from 'react';
import { CH_DUR_MS, CH_EASE_IOS, chBezier } from '../../../lib/motion';
import { useChMotionMode } from '../../../lib/reduced-motion';

const ease = chBezier(CH_EASE_IOS);

/** A change smaller than this is shown at once: counting from 4 to 5 is only a delay. */
const COUNT_FROM = 3;

/** The shown value: the real one from the first paint, then old to new when it changes by enough to be worth counting. */
export function useHubCountUp(value: number): number {
  const mode = useChMotionMode();
  const [shown, setShown] = useState(value);
  // What is on screen now, so a change that lands mid-count carries on from there.
  const at = useRef(value);
  useEffect(() => {
    const start = at.current;
    if (mode !== 'full' || Math.abs(value - start) < COUNT_FROM) {
      at.current = value;
      setShown(value);
      return;
    }
    let raf = 0;
    let t0 = 0;
    const tick = (now: number) => {
      if (!t0) t0 = now;
      const p = Math.min(1, (now - t0) / CH_DUR_MS.marks);
      at.current = Math.round(start + (value - start) * ease(p));
      setShown(at.current);
      if (p < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [value, mode]);
  return shown;
}

/** A counting figure: `of` adds " of N" (a read margin's "6 of 10"). */
export function HubFigure({ value, of, className }: { value: number; of?: number; className?: string }) {
  const shown = useHubCountUp(value);
  return (
    <span className={'ch-hn-fig ch-num' + (className ? ` ${className}` : '')} role="img" aria-label={of == null ? String(value) : `${value} of ${of}`}>
      <span aria-hidden="true">
        {shown}
        {of == null ? null : <span className="ch-hn-fig__of"> of {of}</span>}
      </span>
    </span>
  );
}
