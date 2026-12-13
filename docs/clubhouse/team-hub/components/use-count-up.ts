'use client';

/**
 * Team Hub "Next up": a figure that counts (MOTION.md §4, owner exception 2026-12-13). Proposal: not compiled. Paths are
 * as they would be under src/clubhouse/lib/. 0 → value over 520 ms on entrance, old → new over 360 ms on a change,
 * eased on CH_EASE_IOS by a cubic-bezier solver. Fade and off modes show the value at once.
 *
 * The caller renders the returned text `aria-hidden` beside the final value in an aria-label, so VoiceOver never hears
 * the count.
 */
import { useEffect, useRef, useState } from 'react';
import { CH_DUR_MS, CH_EASE_IOS } from './motion';
import { useChMotionMode } from './reduced-motion';

/** y for x on a cubic-bezier(x1, y1, x2, y2), by Newton's method with a bisection fallback. */
export function bezierAt([x1, y1, x2, y2]: readonly [number, number, number, number], x: number): number {
  const cx = 3 * x1, bx = 3 * (x2 - x1) - cx, ax = 1 - cx - bx;
  const cy = 3 * y1, by = 3 * (y2 - y1) - cy, ay = 1 - cy - by;
  const sx = (t: number) => ((ax * t + bx) * t + cx) * t;
  const dx = (t: number) => (3 * ax * t + 2 * bx) * t + cx;
  let t = x;
  for (let i = 0; i < 6; i++) {
    const err = sx(t) - x;
    const d = dx(t);
    if (Math.abs(err) < 1e-5) break;
    if (Math.abs(d) < 1e-6) break;
    t -= err / d;
  }
  if (t < 0 || t > 1 || Math.abs(sx(t) - x) > 1e-3) {
    let lo = 0, hi = 1;
    t = x;
    for (let i = 0; i < 24; i++) {
      if (sx(t) < x) lo = t; else hi = t;
      t = (lo + hi) / 2;
    }
  }
  return ((ay * t + by) * t + cy) * t;
}

export function useCountUp(value: number, opts: { delayMs?: number } = {}): number {
  const mode = useChMotionMode();
  const [shown, setShown] = useState(mode === 'full' ? 0 : value);
  const from = useRef<number | null>(null);
  const frame = useRef(0);

  useEffect(() => {
    if (mode !== 'full') {
      setShown(value);
      from.current = value;
      return;
    }
    const first = from.current == null;
    const start = first ? 0 : from.current!;
    const dur = first ? CH_DUR_MS.reveal : CH_DUR_MS.marks;
    const delay = first ? opts.delayMs ?? 0 : 0;
    from.current = value;
    if (start === value) {
      setShown(value);
      return;
    }
    let t0 = 0;
    const tick = (now: number) => {
      if (!t0) t0 = now + delay;
      const p = Math.min(1, Math.max(0, (now - t0) / dur));
      setShown(Math.round(start + (value - start) * bezierAt(CH_EASE_IOS, p)));
      if (p < 1) frame.current = requestAnimationFrame(tick);
    };
    frame.current = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame.current);
  }, [value, mode, opts.delayMs]);

  return shown;
}
