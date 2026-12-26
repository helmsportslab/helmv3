'use client';

import { useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react';
import type { ScoreLinePoint } from './ScoreLine';

const r2 = (n: number) => Math.round(n * 100) / 100;

/** A curve through every point that never overshoots one (monotone cubic), so no dip is drawn that nobody scored. */
function curve(xs: readonly number[], ys: readonly number[]): string {
  const n = xs.length;
  const m = ys.slice(1).map((y, i) => (y - ys[i]!) / (xs[i + 1]! - xs[i]!));
  const t = ys.map((_, i) => {
    if (i === 0) return m[0]!;
    if (i === n - 1) return m[n - 2]!;
    const [a, b] = [m[i - 1]!, m[i]!];
    return a * b <= 0 ? 0 : (2 * a * b) / (a + b);
  });
  let d = `M${r2(xs[0]!)} ${r2(ys[0]!)}`;
  for (let i = 1; i < n; i++) {
    const h = (xs[i]! - xs[i - 1]!) / 3;
    d += `C${r2(xs[i - 1]! + h)} ${r2(ys[i - 1]! + t[i - 1]! * h)} ${r2(xs[i]! - h)} ${r2(ys[i]! - t[i]! * h)} ${r2(xs[i]!)} ${r2(ys[i]!)}`;
  }
  return d;
}

/**
 * The team's scoring as a hillside that runs to the card's edges. A finger or the pointer along it reads any round day: the big
 * figure above becomes that day's average, and goes back when it lifts. The arrow keys do the same.
 */
export function ScoreScrub({ points, format, label, children }: { points: readonly ScoreLinePoint[]; format: (v: number) => string; label: string; children: ReactNode }) {
  const plot = useRef<HTMLDivElement>(null);
  const [at, setAt] = useState<number | null>(null);
  const n = points.length;
  const values = points.map((p) => p.value);
  const lo = Math.min(...values);
  const span = Math.max(...values) - lo || 1;
  const xs = points.map((_, i) => (i / (n - 1)) * 100);
  const ys = values.map((v) => 100 - ((v - lo) / span) * 100);
  const line = curve(xs, ys);
  const read = (e: PointerEvent) => {
    const box = plot.current?.getBoundingClientRect();
    if (!box?.width) return;
    setAt(Math.max(0, Math.min(n - 1, Math.round(((e.clientX - box.left) / box.width) * (n - 1)))));
  };
  const keys = (e: KeyboardEvent) => {
    const from = at ?? n - 1;
    const to = e.key === 'ArrowLeft' ? from - 1 : e.key === 'ArrowRight' ? from + 1 : e.key === 'Home' ? 0 : e.key === 'End' ? n - 1 : null;
    if (e.key === 'Escape') setAt(null);
    if (to == null) return;
    e.preventDefault();
    setAt(Math.max(0, Math.min(n - 1, to)));
  };
  const p = at == null ? null : points[at]!;
  const i = at ?? n - 1;
  return (
    <div className="ch-h-scrub" data-reading={p ? '' : undefined}>
      <div className="ch-h-scrub__top">
        {children}
        {p && (
          <div className="ch-h-scrub__read" aria-hidden="true">
            <p className="ch-h-avg">
              <b className="ch-num">{format(p.value)}</b>
              <span>average</span>
            </p>
            <p className="ch-h-verdict">{p.label || `Round day ${i + 1} of ${n}`}</p>
          </div>
        )}
      </div>
      <div data-ctl="CTL-P002-112"
        className="ch-h-scrub__plot"
        role="slider"
        tabIndex={0}
        aria-label={label}
        aria-valuemin={1}
        aria-valuemax={n}
        aria-valuenow={i + 1}
        aria-valuetext={`${points[i]!.label ? `${points[i]!.label}, ` : ''}${format(points[i]!.value)}`}
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture?.(e.pointerId);
          read(e);
        }}
        onPointerMove={(e) => (e.pointerType === 'mouse' || at != null) && read(e)}
        onPointerUp={(e) => e.pointerType !== 'mouse' && setAt(null)}
        onPointerCancel={() => setAt(null)}
        onPointerLeave={() => setAt(null)}
        onBlur={() => setAt(null)}
        onKeyDown={keys}
      >
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true" focusable="false">
          <defs>
            <linearGradient id="ch-h-hill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" />
              <stop offset="1" />
            </linearGradient>
          </defs>
          <path className="ch-h-scrub__hill" d={`${line}L120 ${r2(ys[n - 1]!)}L120 150L0 150Z`} />
          <path className="ch-h-scrub__line" d={line} />
        </svg>
        <div ref={plot} className="ch-h-scrub__pts" aria-hidden="true">
          {points.map((_, k) => (
            <i key={k} style={{ left: `${xs[k]}%`, top: `${ys[k]}%` } as CSSProperties} data-on={k === i ? '' : undefined} />
          ))}
          {p && <u style={{ left: `${xs[i]}%` }} />}
        </div>
      </div>
      <div className="ch-h-scrub__axis ch-num" aria-hidden="true">
        <span>{points[0]!.label}</span>
        <span>{points[n - 1]!.label}</span>
      </div>
    </div>
  );
}
