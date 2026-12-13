"use client";

/**
 * Team Hub "Next up": a figure that counts (owner exception 2026-12-13, docs/clubhouse/team-hub/MOTION.md 4; CH_HUB_NEXT
 * in lib/motion.ts; scripts/clubhouse/check.mjs allows the count in this file alone). 0 to the value over the reveal beat
 * when its tab opens, timed with its card's rise; old to new over the marks beat when it changes in place. Eased on the
 * iOS curve, whole numbers, tabular figures. Reduce Motion and Animations off show the value at once. The final value
 * is the element's name from the first frame; the counting text is hidden from assistive tech.
 */
import { useEffect, useRef, useState } from "react";
import {
  CH_DUR_MS,
  CH_EASE_IOS,
  CH_HUB_NEXT,
  chBezier,
} from "../../../lib/motion";
import { useChMotionMode } from "../../../lib/reduced-motion";

const ease = chBezier(CH_EASE_IOS);

/** The shown value of a counting figure: the count-up itself. */
export function useHubCountUp(value: number, order = 0): number {
  const mode = useChMotionMode();
  const [shown, setShown] = useState(mode === "full" ? 0 : value);
  const from = useRef<number | null>(null);
  useEffect(() => {
    if (mode !== "full") {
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
    const dur = first ? CH_DUR_MS.reveal : CH_DUR_MS.marks;
    const delay = first
      ? CH_HUB_NEXT.riseStartMs +
        Math.min(order, CH_HUB_NEXT.riseMaxSteps - 1) * CH_HUB_NEXT.riseStepMs
      : 0;
    let raf = 0;
    let t0 = 0;
    const tick = (now: number) => {
      if (!t0) t0 = now + delay;
      const p = Math.min(1, Math.max(0, (now - t0) / dur));
      setShown(Math.round(start + (value - start) * ease(p)));
      if (p < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [value, mode, order]);
  return shown;
}

/** A counting figure: `of` adds " of N" (a read margin's "6 of 10"). */
export function HubFigure({
  value,
  of,
  order = 0,
  className,
}: {
  value: number;
  of?: number;
  order?: number;
  className?: string;
}) {
  const shown = useHubCountUp(value, order);
  return (
    <span
      className={"ch-hn-fig ch-num" + (className ? ` ${className}` : "")}
      role="img"
      aria-label={of == null ? String(value) : `${value} of ${of}`}
    >
      <span aria-hidden="true">
        {shown}
        {of == null ? null : <span className="ch-hn-fig__of"> of {of}</span>}
      </span>
    </span>
  );
}
