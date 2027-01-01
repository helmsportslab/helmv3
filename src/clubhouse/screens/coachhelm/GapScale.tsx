'use client';

import '../../styles/coachhelm-gap.css';
import type { CSSProperties } from 'react';
import { formatFixed } from '../../lib/format';
import { gapLabel } from './gap-marks';

export interface GapMark {
  id: 'you' | 'team' | 'tour';
  label: string;
  /** A second line under the label: the window a figure reads ("all time"). */
  sub?: string | null;
  value: number;
  /** The value as it prints. */
  figure: string;
}

/** The ends of the line: a share runs 0 to 100, a figure with a sign runs evenly either side of zero, anything else starts at zero. */
function domainOf(values: readonly number[], percent: boolean): [number, number] {
  if (percent) return [0, 100];
  const top = Math.max(...values.map(Math.abs)) * 1.15 || 1;
  return values.some((v) => v < 0) ? [-top, top] : [0, top];
}

/** How close two labels under the line may stand, as a share of it, and how near its ends. */
const LABEL_GAP = 24;
const LABEL_EDGE = 11;

/** Labels that would touch step apart evenly; their ticks stay where the figures are. */
export function labelPlaces(at: readonly number[]): number[] {
  const keep = (x: number) => Math.min(100 - LABEL_EDGE, Math.max(LABEL_EDGE, x));
  if (at.length !== 2) return at.map(keep);
  const [a, b] = at as [number, number];
  const short = LABEL_GAP - Math.abs(a - b);
  const dir = a <= b ? 1 : -1;
  let x = keep(short > 0 ? a - (dir * short) / 2 : a);
  let y = keep(short > 0 ? b + (dir * short) / 2 : b);
  // At an end the one that could not move leaves the whole step to the other.
  if (Math.abs(x - y) < LABEL_GAP) {
    if (x === keep(0) || x === keep(100)) y = x + dir * LABEL_GAP;
    else x = y - dir * LABEL_GAP;
  }
  return [x, y];
}

/**
 * Where a figure stands between the team and the Tour: one line from the figure's own zero, better always to the right, the player
 * over it in brass and the others under it, with the distance to the Tour drawn. Words and figures are plain text in reading order;
 * only the line is hidden from a screen reader. Under it the brass run is named ("0.8 to close on the Tour"), with which way is better.
 * With nobody to compare with it is the figure alone.
 */
export function GapScale({ marks, higherBetter, percent = false, cue = true }: { /** Say which way is better; off where the head over it already does. */ cue?: boolean; marks: readonly GapMark[]; higherBetter: boolean; percent?: boolean }) {
  const you = marks.find((m) => m.id === 'you');
  if (!you) return null;
  const rest = marks.filter((m) => m.id !== 'you');
  const [lo, hi] = domainOf(marks.map((m) => m.value), percent);
  const at = (v: number) => {
    const share = ((Math.min(hi, Math.max(lo, v)) - lo) / (hi - lo)) * 100;
    return higherBetter ? share : 100 - share;
  };
  const me = at(you.value);
  const anchor = rest.find((m) => m.id === 'tour') ?? rest[0];
  const to = anchor ? at(anchor.value) : me;
  const places = labelPlaces(rest.map((m) => at(m.value)));
  const x = (v: number) => ({ '--ch-x': `${formatFixed(v, 2)}%` }) as CSSProperties;
  if (rest.length === 0)
    return (
      <div className="ch-gap is-alone" data-ch-gap="">
        <p className="ch-gap__m is-you">
          <b className="ch-num">{you.figure}</b>
          <span>{you.label}</span>
        </p>
      </div>
    );
  const run = gapLabel({ marks: [...marks], higherBetter, percent });
  return (
    <div className="ch-gap" data-ch-gap="">
      <p className="ch-gap__m is-you" style={x(Math.min(100 - LABEL_EDGE, Math.max(LABEL_EDGE, me)))}>
        <b className="ch-num">{you.figure}</b>
        <span>{you.label}</span>
      </p>
      <div className="ch-gap__l" aria-hidden="true">
        <i className="ch-gap__run" style={{ left: `${formatFixed(Math.min(me, to), 2)}%`, width: `${formatFixed(Math.abs(me - to), 2)}%` }} />
        {rest.map((m) => (
          <i key={m.id} className={`ch-gap__tick is-${m.id}`} style={x(at(m.value))} />
        ))}
        <i className="ch-gap__you" style={x(me)} />
      </div>
      <div className="ch-gap__rest">
        {rest.map((m, i) => (
          <p key={m.id} className="ch-gap__m" style={x(places[i]!)}>
            <b className="ch-num">{m.figure}</b>
            <span>
              {m.label}
              {m.sub && (
                <>
                  <span className="ch-sr-only">, </span>
                  <small>{m.sub}</small>
                </>
              )}
            </span>
          </p>
        ))}
      </div>
      <p className="ch-gap__cap">
        {run && <b className="ch-num">{run}</b>}
        {cue && <span aria-hidden="true">Better to the right</span>}
      </p>
    </div>
  );
}
