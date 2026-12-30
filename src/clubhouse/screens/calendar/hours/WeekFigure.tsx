'use client';

import { useLayoutEffect, useRef } from 'react';
import { useChangedValue } from '../../../lib/changed-value';
import { CH_DUR_MS, CH_EASE_IOS_CSS } from '../../../lib/motion';
import { useChReducedMotion } from '../../../lib/reduced-motion';
import { DigitRoll } from '../../../ui/DigitRoll';
import { hoursCell, splitWords, type ChHoursRow } from './model';
import { fmtHours, type ChHoursLimits } from './rules';

/** How much of the week's limit a total fills, 0 to 1. */
const share = (total: number, limit: number) => (limit > 0 ? Math.max(0, Math.min(1, total / limit)) : 0);

/**
 * A player's week figure (motion audit 2026-12-03, W12 and W4; `.claude/rules/clubhouse.md`, "Earned change"): the hours
 * roll (DigitRoll) when they change after mount, and, where the week has a limit and `bar` is asked for, a hairline under
 * them fills to the share of it, growing from the share this device last showed for that player's week (useChangedValue
 * with a `persistKey`) over the marks beat on the iOS curve, transform only. First paint, a new week, Reduce Motion and
 * Animations off show it at once. The caller keys it by the week, so stepping weeks is a new figure, not a change.
 */
export function WeekFigure({ r, limits, weekOf, bar = false }: { r: ChHoursRow; limits: ChHoursLimits; weekOf: string; bar?: boolean }) {
  const unknown = r.days.some((d) => d.unknown);
  const hours = hoursCell(r.total, unknown);
  const limit = limits.week;
  const split = splitWords(r);
  const reduced = useChReducedMotion();
  const fill = useRef<HTMLElement>(null);
  const { from, seq } = useChangedValue(r.total, { persistKey: `hrs:${r.id}:${weekOf}` });
  useLayoutEffect(() => {
    const el = fill.current;
    if (!el || seq === 0 || from == null || limit == null || reduced || typeof el.animate !== 'function') return;
    el.animate([{ transform: `scaleX(${share(from, limit)})` }, { transform: `scaleX(${share(r.total, limit)})` }], { duration: CH_DUR_MS.marks, easing: CH_EASE_IOS_CSS });
  }, [seq, from, r.total, limit, reduced]);
  return (
    <>
      {/* One span for the figure, so the hours and "of 20" stay one line beside the bar's grid row. */}
      <span>
        <DigitRoll value={hours} />
        {limit != null && ` of ${fmtHours(limit)}`}
      </span>
      {bar && limit != null && (
        <span className="ch-hrs-fill" aria-hidden="true">
          <i ref={fill} style={{ transform: `scaleX(${share(r.total, limit)})` }} />
        </span>
      )}
      {split && <span className="ch-hrs-split"> {split}</span>}
    </>
  );
}
