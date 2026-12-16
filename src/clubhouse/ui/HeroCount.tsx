'use client';

import { useHeroCount } from '../lib/hero-count';
import { withPointSpan } from './point-span';

/**
 * A hero figure that counts up on its screen's first view in a session (owner, 2026-12-16; CH_HERO_COUNT in lib/motion.ts,
 * lib/hero-count.ts). For a named hero figure that does not already roll its changes (a figure that does is a DigitRoll with
 * `countIn`). `ui/__tests__/HeroCount.test.tsx` pins who may use it.
 */
export function HeroCount({ value, screen, point = false }: { value: string; screen: string; point?: boolean }) {
  const frame = useHeroCount(value, screen);
  if (frame == null) return <>{point ? withPointSpan(value) : value}</>;
  return <CountFace text={value} frame={frame} point={point} />;
}

/**
 * A counting figure's face: the final text for assistive tech, and on screen a hidden copy of it under the counting text in
 * one grid cell, so the figure keeps its final width (tabular figures, `.ch-num`) from the first frame to the last.
 */
export function CountFace({ text, frame, point = false, className }: { text: string; frame: string; point?: boolean; className?: string }) {
  return (
    <span className={'ch-count ch-num' + (className ? ` ${className}` : '')}>
      <span className="ch-sr-only">{text}</span>
      <span className="ch-count__face" aria-hidden="true">
        <span className="ch-count__ghost">{point ? withPointSpan(text) : text}</span>
        <span className="ch-count__run">{point ? withPointSpan(frame) : frame}</span>
      </span>
    </span>
  );
}
