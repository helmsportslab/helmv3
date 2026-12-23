'use client';

import { useLayoutEffect, useRef, type ReactNode } from 'react';
import { useChangedValue } from '../../lib/changed-value';
import { CH_DUR_MS, CH_EASE_IOS_CSS } from '../../lib/motion';
import { useChMotionMode } from '../../lib/reduced-motion';
import { DigitRoll } from '../../ui/DigitRoll';

/**
 * PRAC-9 (owner pick A, 3 Dec 2026; a named figure in `.claude/rules/clubhouse.md`): when the rest of practice moves, Run's times
 * that changed roll to their new figures and the end time is washed, so the coach sees that everything after now slid without
 * reading it. Earned change only (`lib/changed-value.ts`): on a change after mount, never on first paint or a revisit.
 *
 * - A changed time rolls its changed digits (`ui/DigitRoll`, transform only, 280 ms on the iOS curve); unchanged rows stay still.
 * - Reduce Motion: the new time crossfades in over the quick beat (180 ms), and the end is not washed.
 * - Animations off: the new time at once, nothing washed.
 * No haptic: the publish's own toast is the success. Distinct from MO-8's block handoff; both may land together.
 */
export function RunTime({ value, className }: { value: string; className?: string }) {
  const mode = useChMotionMode();
  const { seq } = useChangedValue(value);
  const ref = useRef<HTMLSpanElement>(null);
  const done = useRef(0);
  useLayoutEffect(() => {
    if (seq === done.current) return undefined;
    done.current = seq;
    const el = ref.current;
    if (mode !== 'fade' || !el || typeof el.animate !== 'function') return undefined;
    const run = el.animate([{ opacity: 0 }, { opacity: 1 }], { duration: CH_DUR_MS.fade, easing: CH_EASE_IOS_CSS });
    return () => run.cancel();
  }, [seq, mode]);
  if (mode === 'full') return <DigitRoll value={value} className={className} />;
  return (
    <span ref={ref} className={className ? `ch-num ${className}` : 'ch-num'}>
      {value}
    </span>
  );
}

/**
 * The end time's wash: the linen selection (`--ch-sel`) in and out on the iOS curve over the reveal beat (520 ms, in then out), once per change after
 * mount, with motion on only. A background on a few words of text: nothing moves, nothing reflows.
 */
export function RunEnds({ value, children }: { value: string; children: ReactNode }) {
  const mode = useChMotionMode();
  const { seq } = useChangedValue(value);
  const ref = useRef<HTMLSpanElement>(null);
  const done = useRef(0);
  useLayoutEffect(() => {
    if (seq === done.current) return undefined;
    done.current = seq;
    const el = ref.current;
    if (mode !== 'full' || !el || typeof el.animate !== 'function') return undefined;
    // The token's value, read here: a keyframe holds a colour, not a reference to one.
    const sel = getComputedStyle(el).getPropertyValue('--ch-sel').trim();
    if (!sel) return undefined;
    const run = el.animate(
      [
        { backgroundColor: 'transparent', offset: 0 },
        { backgroundColor: sel, offset: 0.35 },
        { backgroundColor: 'transparent', offset: 1 },
      ],
      { duration: CH_DUR_MS.reveal, easing: CH_EASE_IOS_CSS },
    );
    return () => run.cancel();
  }, [seq, mode]);
  return (
    <span ref={ref} className="ch-num ch-prl-ends" data-ch="run-ends">
      {children}
    </span>
  );
}
