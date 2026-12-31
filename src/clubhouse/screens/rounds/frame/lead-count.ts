'use client';

import { useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';
import { formatFixed } from '../../../lib/format';
import { countParts } from '../../../lib/hero-count';
import { CH_EASE_OUT, CH_HERO_COUNT, chBezier } from '../../../lib/motion';
import { chReturning } from '../../../lib/pop-mark';
import { chMotionModeNow } from '../../../lib/reduced-motion';

const ease = chBezier(CH_EASE_OUT);
/** The design's own time for the lead number (plan, section 7). No shared beat is this long: the nearest is 525. */
const LEAD_COUNT_MS = 460;
const noSubscribe = () => () => {};

/** The figure's text at progress `p`: from 90% of `to` up to it, in the printed value's own decimals and signs. */
export function leadFrame(value: string, to: number, p: number): string {
  const parts = countParts(value);
  if (!parts || p >= 1) return value;
  const from = CH_HERO_COUNT.floorShare;
  return `${parts.head}${formatFixed(Math.abs(to) * (from + (1 - from) * ease(p)), parts.decimals)}${parts.tail}`;
}

/**
 * The lead number settling as the page lands (Rounds plan, section 7): from 90% of itself, over 460ms, once.
 * Null means it shows its own text. Never over a page the server drew (its figure is already on screen), on Back, under
 * Reduce Motion or with Animations off, and a value that changes later is simply shown.
 */
export function useLeadCount(value: string | undefined, to: number | undefined): string | null {
  const hydrating = useSyncExternalStore(noSubscribe, () => false, () => true);
  /** The number that was counted; '' once one has landed without counting, or settled. */
  const counted = useRef<string | null>(hydrating ? '' : null);
  const [frame, setFrame] = useState<{ of: string; text: string } | null>(null);
  useLayoutEffect(() => {
    if (value === undefined) return;
    // The first number to land is the only one that counts, whether or not it was allowed to move.
    // React's development double run comes back with the same number while it still counts, and may start it again.
    const mayCount = counted.current === null || counted.current === value;
    if (!mayCount || to === undefined || !countParts(value) || chReturning() || chMotionModeNow() !== 'full') {
      counted.current = '';
      return;
    }
    counted.current = value;
    let raf = 0;
    let start = 0;
    const tick = (now: number) => {
      start ||= now;
      const p = (now - start) / LEAD_COUNT_MS;
      if (p < 1) {
        setFrame({ of: value, text: leadFrame(value, to, p) });
        raf = requestAnimationFrame(tick);
        return;
      }
      counted.current = '';
      setFrame(null);
    };
    // Before the first paint, so the number never shows final and then goes back.
    setFrame({ of: value, text: leadFrame(value, to, 0) });
    raf = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(raf);
      setFrame(null);
    };
  }, [value, to]);
  return frame && frame.of === value ? frame.text : null;
}
