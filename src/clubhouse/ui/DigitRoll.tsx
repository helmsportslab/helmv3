'use client';

import { useLayoutEffect, useRef } from 'react';
import { chSeenDiffers, useChangedValue } from '../lib/changed-value';
import { useHeroCount } from '../lib/hero-count';
import { CH_DUR_MS, CH_EASE_IOS_CSS } from '../lib/motion';
import { useChReducedMotion } from '../lib/reduced-motion';
import { CountFace } from './HeroCount';
import { withPointSpan } from './point-span';

/**
 * A named hero figure's digit roll (motion audit 2026-12-03, decision 3, W12; `.claude/rules/clubhouse.md`, "Earned
 * change"): when the figure changes after mount, each changed digit travels once from the old figure to the new one in
 * its own column, 280 ms on the iOS curve, transform only (WAAPI with a cubic, which the compositor runs; never
 * `linear()` or `@property`, which iOS 27.2 runs on the main thread). Only for the named figures: the team scoring
 * average, practice hours, a player's SG total, a standing, and Run's times a move of the rest of practice changed (PRAC-9,
 * `screens/practice/RunTime.tsx`). `ui/__tests__/DigitRoll.test.tsx` pins who may import it.
 *   - First paint is the figure as plain text: nothing rolls until the value changes after mount (`useChangedValue`).
 *   - `still` holds the roll (while a person scrubs a chart): the new figure shows at once.
 *   - Reduce Motion and Animations off show the new figure at once.
 *   - The final figure is always the accessible text; the columns are hidden from assistive tech.
 *   - Signs, separators, `E` and `—` never roll; a digit with no old digit in its place (a figure that grew) shows at once.
 *   - A change mid-roll starts from where the column is, never from the old digit.
 * Pass the figure already formatted (a true minus, `E` for even): the roll compares characters from the right.
 */
export interface DigitRollProps {
  /** The figure as it should read, formatted. A number is shown with String(). */
  value: string | number;
  /** Hold the roll and show changes at once (while scrubbing). */
  still?: boolean;
  className?: string;
  /**
   * Once per new value since the last view (MO-3, the season figures): the last figure this device showed is kept under
   * this key (lib/changed-value.ts), so a client mount that finds a different one rolls from it. A hydrating mount never
   * does. Key it per person.
   */
  persistKey?: string;
  /** Wait this long before rolling (MO-3: the digits roll once the new round has risen into its month). */
  delay?: number;
  /** Set the first decimal point in `.ch-num__pt`, as withPointSpan does for a hero figure. */
  point?: boolean;
  /**
   * The screen whose first view in a session counts this figure up (owner 2026-12-16, CH_HERO_COUNT; lib/hero-count.ts).
   * While it counts, a change since the last view (`persistKey`) does not also roll; after it, changes roll as before.
   */
  countIn?: string;
}

const DIGITS = ['0', '1', '2', '3', '4', '5', '6', '7', '8', '9'] as const;
const isDigit = (c: string | undefined): c is string => c != null && c >= '0' && c <= '9';
/** A column of ten digits stands at digit d when shifted up by d tenths of its height. */
const at = (d: number) => `translateY(${-d * 10}%)`;

export function DigitRoll({ value, still = false, className, persistKey, delay = 0, point = false, countIn }: DigitRollProps) {
  const text = String(value);
  // A change since the last view (MO-3) is the figure's own story: it rolls from the old figure, and the first view's count
  // stands aside. Read once, before useChangedValue records the new value.
  const rollWaits = useRef<boolean | null>(null);
  if (rollWaits.current == null) rollWaits.current = !!persistKey && chSeenDiffers(persistKey, text);
  const { from, seq } = useChangedValue(text, persistKey ? { persistKey } : undefined);
  const frame = useHeroCount(text, rollWaits.current ? undefined : countIn);
  const reduced = useChReducedMotion();
  const root = useRef<HTMLSpanElement>(null);
  /** The last change this has rolled or skipped, so a scrub ending never replays an old one. */
  const done = useRef(0);
  const columns = seq > 0 && !reduced;
  /**
   * The figure a count was heading to and never reached (a new value cut it short): that change shows at once, never
   * rolls from a figure the count never showed. Cleared when a count ends on its figure, or once the cut change is skipped.
   */
  const cutCount = useRef<string | null>(null);

  useLayoutEffect(() => {
    const el = root.current;
    if (!el || seq === done.current) return;
    done.current = seq;
    // The first view's count carries the figure to its value: nothing rolls over it.
    if (cutCount.current != null) {
      cutCount.current = null;
      return;
    }
    if (reduced || still || frame != null) return;
    for (const col of el.querySelectorAll<HTMLElement>('[data-ch-roll-from]')) {
      if (typeof col.animate !== 'function') continue;
      const to = Number(col.dataset.chRollTo);
      let start = at(Number(col.dataset.chRollFrom));
      // Caught mid-roll: start from where it stands, not from the old digit.
      const running = col.getAnimations?.() ?? [];
      if (running.length) {
        const shown = getComputedStyle(col).transform;
        if (shown && shown !== 'none' && typeof DOMMatrixReadOnly === 'function' && col.offsetHeight) {
          start = `translateY(${(new DOMMatrixReadOnly(shown).m42 / col.offsetHeight) * 100}%)`;
        }
        for (const a of running) a.cancel();
      }
      col.animate([{ transform: start }, { transform: at(to) }], { duration: CH_DUR_MS.release, easing: CH_EASE_IOS_CSS, ...(delay > 0 && !running.length ? { delay, fill: 'backwards' as const } : {}) });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- a roll is per change; `delay` is read when it happens
  }, [seq, reduced, still]);
  useLayoutEffect(() => {
    if (frame != null) cutCount.current = text;
    else if (cutCount.current === text) cutCount.current = null;
  });

  // Tabular figures from the shared primitive (CONS-39), so every column is the same width.
  const cls = className ? `ch-digitroll ch-num ${className}` : 'ch-digitroll ch-num';
  const pointAt = point ? text.indexOf('.') : -1;
  if (frame != null) return <CountFace text={text} frame={frame} point={point} className={cls.replace(/(^| )ch-num(?= |$)/, '')} />;
  if (!columns) {
    return (
      <span ref={root} className={cls}>
        {pointAt >= 0 ? withPointSpan(text) : text}
      </span>
    );
  }

  const old = from ?? text;
  const cells = [...text].map((c, i) => {
    const fromRight = text.length - i;
    const was = old[old.length - fromRight];
    if (!isDigit(c)) return <span key={`r${fromRight}`} className={i === pointAt ? 'ch-num__pt' : undefined}>{c}</span>;
    const rolls = isDigit(was) && was !== c;
    return (
      <span key={`r${fromRight}`} className="ch-digitroll__cell">
        <span className="ch-digitroll__ghost">{c}</span>
        <span className="ch-digitroll__col" style={{ transform: at(Number(c)) }} {...(rolls ? { 'data-ch-roll-from': was, 'data-ch-roll-to': c } : {})}>
          {DIGITS.map((d) => (
            <span key={d}>{d}</span>
          ))}
        </span>
      </span>
    );
  });

  return (
    <span ref={root} className={cls}>
      <span className="ch-sr-only">{text}</span>
      <span className="ch-digitroll__face" aria-hidden="true">
        {cells}
      </span>
    </span>
  );
}
