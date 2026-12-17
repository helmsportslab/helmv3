'use client';

import { useLayoutEffect, useRef, useState, type CSSProperties } from 'react';
import { HelmGlyph } from '../../../ui/HelmGlyph';

/** One cycle of the wheel's turn (`ch-th-turn`): it turns one spoke, then holds. Matches `--ch-dur-typing`, the working beat. */
const TURN_MS = 1200;

/**
 * CoachHelm's avatar: the brass Glyph (ui/HelmGlyph), the same wheel as the top bar's logo, on no disc. Owner 2026-12-17:
 * the dark green disc with a mint wheel is banned ("use the brass wheel, not that one"); coachmark-brass.test.ts holds the line.
 * While CoachHelm works the wheel (ring and spokes, not the ball) turns one spoke at a time, on the compositor (transform only).
 *
 * Two things keep the turn smooth: every wheel on the page shares one phase (a negative delay taken from the document
 * clock), so the placeholder's wheel handing over to the answer's never jumps; and when the work ends the wheel finishes
 * its current turn before it stops, at a spoke, where the 8-fold wheel looks exactly as it did at rest.
 */
export function CoachMark({ working = false, size = 30 }: { working?: boolean; size?: number }) {
  const [turning, setTurning] = useState(working);
  const [delay, setDelay] = useState<string | undefined>(undefined);
  const workingRef = useRef(working);
  workingRef.current = working;

  useLayoutEffect(() => {
    if (working) {
      setTurning(true);
      setDelay(`-${Math.round(performance.now() % TURN_MS)}ms`);
    }
  }, [working]);

  return (
    <span
      className={'ch-th-mark' + (turning ? ' is-working' : '')}
      aria-hidden="true"
      style={{ ...(turning && delay ? { '--ch-th-delay': delay } : {}), '--ch-th-mark-size': `${size}px` } as CSSProperties}
      onAnimationIteration={() => {
        if (!workingRef.current) setTurning(false);
      }}
    >
      <HelmGlyph size={size} className="ch-th-mk" />
    </span>
  );
}
