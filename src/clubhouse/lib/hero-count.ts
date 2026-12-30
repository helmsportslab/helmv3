'use client';

import { createContext, useContext, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';
import { CH_EASE_IOS, CH_HERO_COUNT, chBezier } from './motion';
import { formatFixed, formatWhole } from './format';
import { firstView } from './motion-glide';
import { chMotionModeNow } from './reduced-motion';

/**
 * A hero figure's first-view count-up (owner, 2026-12-16: "Alright let's get all the premium shit in there", after asking
 * for "Animated statistics 9/10"; CH_HERO_COUNT in lib/motion.ts; docs/clubhouse/DESIGN_RULES.md). scripts/clubhouse/check.mjs
 * exempts this file alone; `ui/__tests__/HeroCount.test.tsx` pins who may use it.
 *
 * The figure arrives formatted ("74.3", "−1.2", "68%", "1,204"): the first run of digits counts and everything around it
 * stays put. From 0, or from CH_HERO_COUNT.floorShare of the figure for a decimal figure of CH_HERO_COUNT.floorFrom or more,
 * to the figure, over CH_HERO_COUNT.ms from CH_HERO_COUNT.startMs on the app's curve, in the figure's own decimals, and the
 * last frame is the figure itself. A sign shows only once the counting figure is not zero. Text that is not one plain
 * figure (`E`, `—`, "3 of 7") never counts.
 *
 * Once per screen per session (the screen's key, shared by every figure that mounts with it), only on a view the client
 * renders: a page the server drew is already on screen at its final figures, and rewinding them would be first-paint
 * motion, so a hydrated mount does not count, but it does use up the session's one count (never on a revisit). Never
 * under Reduce Motion or Animations off, which spend it too. A new value mid-count stops it on the new value, and a
 * DigitRoll shows that value at once rather than rolling from a figure the count never reached.
 */
export interface ChCountParts {
  head: string;
  value: number;
  decimals: number;
  grouped: boolean;
  tail: string;
}

const FIGURE = /^([^\d]*?)(\d{1,3}(?:,\d{3})+|\d+)(?:\.(\d+))?([^\d]*)$/;
const SIGNS = /[−+-]/g;

/** The counting part of a formatted figure, or null when it is not one plain figure. */
export function countParts(text: string): ChCountParts | null {
  const m = FIGURE.exec(text);
  if (!m) return null;
  const [, head = '', whole = '', frac, tail = ''] = m;
  return { head, value: Number(`${whole.replace(/,/g, '')}${frac ? `.${frac}` : ''}`), decimals: frac?.length ?? 0, grouped: whole.includes(','), tail };
}

/** Where a figure's count starts: 0, or a share of a large decimal figure (a scoring average never counts from 0). */
export function countFloor(parts: ChCountParts): number {
  return parts.decimals > 0 && parts.value >= CH_HERO_COUNT.floorFrom ? parts.value * CH_HERO_COUNT.floorShare : 0;
}

const ease = chBezier(CH_EASE_IOS);

/** The text a count shows at progress p (0..1, already eased or not): the final text exactly at 1. */
export function countFrame(text: string, parts: ChCountParts, p: number): string {
  if (p >= 1) return text;
  const from = countFloor(parts);
  const v = from + (parts.value - from) * ease(Math.max(0, p));
  // v is never negative (the sign lives in head), so formatFixed prints exactly what toFixed would.
  let body = formatFixed(v, parts.decimals);
  if (parts.grouped) body = body.replace(/^\d+/, (w) => formatWhole(Number(w)));
  const zero = Number(body.replace(/,/g, '')) === 0;
  return `${zero ? parts.head.replace(SIGNS, '') : parts.head}${body}${parts.tail}`;
}

const noSubscribe = () => () => {};

/**
 * The text a hero figure shows this frame while its first view counts, or null when it shows its own text (no count, or
 * the count has ended). `screen` names the screen ("home", "stats-team"); undefined never counts.
 */
export const FinalFigures = createContext(false);

export function useHeroCount(text: string, screen: string | undefined): string | null {
  const hydrating = useSyncExternalStore(noSubscribe, () => false, () => true);
  const atMount = useRef(hydrating);
  const [frame, setFrame] = useState<string | null>(null);
  const latest = useRef(text);
  latest.current = text;
  /** The text the count is heading to; a new value ends it. */
  const counting = useRef<string | null>(null);
  const finalOnly = useContext(FinalFigures);
  useLayoutEffect(() => {
    if (finalOnly || !screen) return;
    // Spent first, so a server-drawn or motionless first view still uses up the session's one count.
    const counts = firstView(`count:${screen}`, performance.now());
    if (!counts || atMount.current || chMotionModeNow() !== 'full') return;
    const parts = countParts(text);
    if (!parts || parts.value === 0) return;
    counting.current = text;
    let raf = 0;
    let t0 = 0;
    const tick = (now: number) => {
      if (latest.current !== text) {
        setFrame(null);
        return;
      }
      if (!t0) t0 = now + CH_HERO_COUNT.startMs;
      const p = Math.min(1, Math.max(0, (now - t0) / CH_HERO_COUNT.ms));
      if (p >= 1) {
        setFrame(null);
        return;
      }
      setFrame(countFrame(text, parts, p));
      raf = requestAnimationFrame(tick);
    };
    // The first frame is the floor, before the first paint: the figure never shows final and then rewinds.
    setFrame(countFrame(text, parts, 0));
    raf = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(raf);
      setFrame(null);
    };
    // Decided once, at mount: a later value shows at once (or rolls, in a DigitRoll).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return frame != null && counting.current === text ? frame : null;
}

const ASK_COUNT_MS = 600;

/**
 * Ask's counts (RD-010): the "3" in its home line and each finding's count run from 1 to the value over 600ms, cubic ease-out,
 * once per screen per session. The same first-view rule as the hero figures, so a server-drawn or motionless view spends it.
 * Returns the number to show this frame, or null when the final one stands.
 */
export function useAskCount(value: number | null, screen: string): number | null {
  const hydrating = useSyncExternalStore(noSubscribe, () => false, () => true);
  const atMount = useRef(hydrating);
  const [frame, setFrame] = useState<number | null>(null);
  const finalOnly = useContext(FinalFigures);
  useLayoutEffect(() => {
    if (finalOnly || value === null) return;
    const counts = firstView(`count:${screen}`, performance.now());
    if (!counts || atMount.current || chMotionModeNow() !== 'full' || value <= 1) return;
    let raf = 0;
    let t0 = 0;
    const tick = (now: number) => {
      if (!t0) t0 = now;
      const p = Math.min(1, (now - t0) / ASK_COUNT_MS);
      if (p >= 1) {
        setFrame(null);
        return;
      }
      setFrame(Math.max(1, Math.round(value * (1 - (1 - p) ** 3))));
      raf = requestAnimationFrame(tick);
    };
    setFrame(1);
    raf = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(raf);
      setFrame(null);
    };
    // Decided once, at mount: a later value shows at once.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return frame;
}
