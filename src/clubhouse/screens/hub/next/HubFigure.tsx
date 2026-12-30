'use client';

/**
 * Team Hub "Next up": a figure that counts (owner exception 2026-12-13, docs/clubhouse/team-hub/MOTION.md 4
 * in lib/motion.ts; scripts/clubhouse/check.mjs allows the count in this file alone). 0 to the value over the reveal beat
 * when its tab opens, timed with its card's rise; old to new over the marks beat when it changes in place. Eased on the
 * iOS curve, whole numbers, tabular figures. Reduce Motion and Animations off show the value at once. The final value
 * is the element's name from the first frame; the counting text is hidden from assistive tech.
 */
import { FinalFigures } from '../../../lib/hero-count';
import { useContext, useEffect, useRef, useState } from 'react';
import { CH_CASCADE, CH_DUR_MS, CH_EASE_IOS, CH_EASE_OUT, CH_HUB_SLIPS, chBezier } from '../../../lib/motion';
import { useChMotionMode } from '../../../lib/reduced-motion';

const ease = chBezier(CH_EASE_IOS);
const easeOut = chBezier(CH_EASE_OUT);

/**
 * The board's count (CH_HUB_SLIPS): `tile` is the tile's place on the board (its count starts at
 * tileStartMs + tile x tileStepMs, plus countStartMs: the tiles themselves are on screen from the first frame); `first` is the hub's first view in a
 * session. Off the first view the value shows at once, and a later change counts old to new over the marks beat.
 */
export type HubSlipsCount = { tile: number; first: boolean };

/** The shown value of a counting figure: the count-up itself. */
export function useHubCountUp(value: number, order = 0, slips?: HubSlipsCount): number {
  const motion = useChMotionMode();
  const finalOnly = useContext(FinalFigures);
  const mode = finalOnly ? 'off' : motion;
  const arrive = slips ? slips.first : true;
  const [shown, setShown] = useState(mode === 'full' && arrive ? 0 : value);
  const from = useRef<number | null>(mode === 'full' && arrive ? null : value);
  useEffect(() => {
    if (mode !== 'full') {
      from.current = value;
      setShown(value);
      return;
    }
    const first = from.current == null;
    const start = first ? 0 : from.current!;
    from.current = value;
    if (start === value) {
      setShown(value);
      return;
    }
    const dur = first ? CH_DUR_MS.standard : CH_DUR_MS.marks;
    const delay = !first
      ? 0
      : slips
        ? CH_HUB_SLIPS.tileStartMs + Math.min(slips.tile, CH_HUB_SLIPS.tileMaxSteps - 1) * CH_HUB_SLIPS.tileStepMs + CH_HUB_SLIPS.countStartMs
        : Math.min(order, CH_CASCADE.maxSteps) * CH_CASCADE.stepMs;
    const curve = first && slips ? easeOut : ease;
    let raf = 0;
    let t0 = 0;
    const tick = (now: number) => {
      if (!t0) t0 = now + delay;
      const p = Math.min(1, Math.max(0, (now - t0) / dur));
      setShown(Math.round(start + (value - start) * curve(p)));
      if (p < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
    // `slips` is read once, for the first count: the figure's own tile place does not change while it is mounted.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value, mode, order]);
  return finalOnly ? value : shown;
}

/** A counting figure: `of` adds " of N" (a read margin's "6 of 10"). */
export function HubFigure({ value, of, order = 0, slips, className }: { value: number; of?: number; order?: number; slips?: HubSlipsCount; className?: string }) {
  const shown = useHubCountUp(value, order, slips);
  return (
    <span className={'ch-hn-fig ch-num' + (className ? ` ${className}` : '')} role="img" aria-label={of == null ? String(value) : `${value} of ${of}`}>
      <span aria-hidden="true">
        {shown}
        {of == null ? null : <span className="ch-hn-fig__of"> of {of}</span>}
      </span>
    </span>
  );
}
