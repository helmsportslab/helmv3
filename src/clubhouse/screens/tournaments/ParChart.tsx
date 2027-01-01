'use client';

import Link from 'next/link';
import type { CSSProperties, ReactNode } from 'react';
import '../../styles/tournaments-season.css';
import { StatFigure } from '../../ui/Brass';

/**
 * Scores against par, the one way Tournaments draws them: a bar a score from a labelled par line, under par above it and over
 * par below, on one scale with its strokes written down the side. Each figure stands at its bar's end. The newest carries the
 * brass mark. Columns that belong to one event share its name and are one link to it. Drawn in HTML, so the words keep
 * their size at any width, and every figure is read by a screen reader from the column's own name.
 */
export interface ParBar {
  key: string;
  value: number;
  /** As written at the bar's end: "+1.0", "E", "−3". */
  text: string;
  /** The newest, or the one the card is about: the brass mark. */
  mark?: boolean;
}
export interface ParGroup {
  key: string;
  /** Under the columns. */
  name: string;
  sub?: string;
  /** The whole column in words, for a screen reader and the pointer's tip. */
  label: string;
  href?: string;
  /** A control's own id (data-ctl). */
  ctl?: string;
  bars: ParBar[];
}

const STEPS = [0.5, 1, 2, 5, 10, 20, 50];

/** The scale: round strokes, par always on it, at most five lines, and at least one step to read a bar against. */
export function parScale(values: readonly number[]): { lo: number; hi: number; ticks: number[] } {
  const min = Math.min(0, ...values);
  const max = Math.max(0, ...values);
  const span = max - min || 1;
  const step = STEPS.find((s) => Math.ceil(max / s) - Math.floor(min / s) <= 4) ?? Math.ceil(span / 4);
  const lo = Math.floor(min / step) * step;
  const hi = Math.max(Math.ceil(max / step) * step, lo === 0 ? step : 0);
  const ticks: number[] = [];
  for (let v = lo; v <= hi + 1e-9; v += step) ticks.push(Math.round(v * 10) / 10 + 0);
  return { lo, hi, ticks };
}

export const strokes = (v: number) => (v === 0 ? 'Par' : `${v > 0 ? '+' : '−'}${Math.abs(v)}`);

export function ParChart({ label, groups, average, height = 184, figures = true }: { label: string; groups: readonly ParGroup[]; /** A dashed line to read the bars against, with its own words in the key. */ average?: { value: number; label: ReactNode } | null; height?: number; /** The figure at each bar's end; off where the columns are too many to hold one. */ figures?: boolean }) {
  const values = groups.flatMap((g) => g.bars.map((b) => b.value));
  if (!values.length) return null;
  const { lo, hi, ticks } = parScale(average ? [...values, average.value] : values);
  const at = (v: number) => Math.round(((v - lo) / (hi - lo)) * 1000) / 10;
  const zero = at(0);
  return (
    <figure className="ch-tour-par" aria-label={label} style={{ '--ch-tour-par-h': `${height}px` } as CSSProperties}>
      <div className="ch-tour-par__box">
        <div className="ch-tour-par__scale" aria-hidden="true">
          {ticks.map((t) => (
            <span key={t} className={'ch-tour-par__tick ch-num' + (t === 0 ? ' is-par' : '')} style={{ top: `${at(t)}%` }}>
              <i>{strokes(t)}</i>
            </span>
          ))}
          {average && <span className="ch-tour-par__avg" style={{ top: `${at(average.value)}%` }} />}
        </div>
        <ul className="ch-tour-par__cols" style={{ gridTemplateColumns: groups.map((g) => `minmax(0, ${g.bars.length}fr)`).join(' ') }}>
          {groups.map((g) => {
            const body = (
              <>
                <span className="ch-tour-par__bars" aria-hidden="true">
                  {g.bars.map((b) => {
                    const end = at(b.value);
                    const side = b.value < 0 ? 'under' : b.value > 0 ? 'over' : 'even';
                    return (
                      <span key={b.key} className={'ch-tour-par__bar' + (b.mark ? ' is-mark' : '')} data-side={side}>
                        <i style={{ top: `${Math.min(zero, end)}%`, height: `${Math.abs(end - zero)}%` }} />
                        <em className={b.mark ? 'ch-br-pt ch-br-pt--key' : undefined} style={{ top: `${end}%` }} />
                        {figures && (
                          <b className="ch-num" style={{ top: `${end}%` }}>
                            {b.text}
                          </b>
                        )}
                      </span>
                    );
                  })}
                </span>
                <span className="ch-tour-par__x" aria-hidden="true">
                  <b>{g.name}</b>
                  {g.sub && <span className="ch-num">{g.sub}</span>}
                </span>
              </>
            );
            return (
              <li key={g.key}>
                {g.href ? (
                  <Link data-ctl={g.ctl} prefetch={false} href={g.href} className="ch-tour-par__col is-link" aria-label={g.label} title={g.label}>
                    {body}
                  </Link>
                ) : (
                  <span className="ch-tour-par__col" title={g.label}>
                    <span className="ch-sr-only">{g.label}</span>
                    {body}
                  </span>
                )}
              </li>
            );
          })}
        </ul>
      </div>
      {average && (
        <figcaption className="ch-tour-par__key">
          <i aria-hidden="true" />
          {average.label}
        </figcaption>
      )}
    </figure>
  );
}

/** A card's one lead figure, in the shared StatFigure: what it is, the number, and what it is read against. */
export function LeadFigure({ value, unit, children }: { value: string | number | null; unit: ReactNode; children?: ReactNode }) {
  return (
    <div className="ch-tour-fig">
      <StatFigure size="lg" label={unit} value={value} context={children || undefined} />
    </div>
  );
}
