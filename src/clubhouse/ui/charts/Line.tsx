'use client';

import { useId, type CSSProperties, type ReactNode } from 'react';
import { useFirstViewDraw, useGlide } from '../../lib/motion-glide';
import { useChartPin } from '../../lib/use-chart-pin';
import { ChartTable } from './ChartTable';

/**
 * One line chart for Clubhouse (B5): every trend reads the same way. Better is always up (a lower score sits higher with
 * `lowerIsBetter`), a missing value is a gap in the line, never a bridge or a zero, segments are straight, small multiples
 * share one `domain` so the same value sits at the same height in each, and ticks are a few round numbers in tabular
 * figures. A pointer, a finger dragged sideways or the arrow keys read a point in the line above the plot (`useChartPin`),
 * with a scrub tick under the finger (useChartPin's). An early line (`early`) draws its points hollow. No draw-in animation (Q-153), with one
 * opt-in exception: `drawIn` (CoachHelm chat visuals that arrive in a live answer, owner 2026-10-29) gives the path a unit
 * `pathLength` and each point its index, so the caller's stylesheet can draw the line and fade its points in; when the
 * figures change (a new window), the line, its points and its baseline glide to their new heights (useGlide, B9) while the
 * ticks and labels take theirs at once. A second (owner, 2026-12-16, CH_LINE_DRAW): `firstView` names a screen whose first view
 * in a session draws the line in, through the same markup (`useFirstViewDraw`, lib/motion-glide.ts).
 */

export interface ChLinePoint {
  /** What the point is called on the axis and in the readout ("Sep 23"). */
  x: string;
  y: number | null;
  /** When the point happened (epoch ms). With every point dated, the line spaces them by real time, not by index (row 119). */
  at?: number;
}

/** The narrowest gap two dated points may have, as a share of the even gap (`slotPositions`). */
export const MIN_SLOT_GAP = 0.5;

/**
 * Where each of `n` points sits across a plot, as a share of its width: evenly by index (the middle of each of `n` slots),
 * or, given every point's time, by real time between the first slot's middle and the last's, so a two-week gap is twice a
 * one-week gap. Times that are all equal, or missing, fall back to the index.
 *
 * Every point keeps a slot of its own: two rounds on one day (or nearly so) would otherwise sit on one spot, one hiding the
 * other from the eye and from the pointer. No gap is narrower than half the even one (`MIN_SLOT_GAP`); the others keep their
 * real-time proportions, and a line with no such gap is spaced exactly by time. Points on the same time keep their given order.
 */
export function slotPositions(n: number, at?: ReadonlyArray<number | null | undefined>): number[] {
  const even = Array.from({ length: n }, (_, i) => (i + 0.5) / Math.max(n, 1));
  if (!at || n < 2 || at.length !== n || at.some((t) => t == null || !Number.isFinite(t))) return even;
  const times = at as number[];
  const t0 = Math.min(...times);
  const t1 = Math.max(...times);
  if (t1 === t0) return even;
  const order = times.map((t, i) => [t, i] as const).sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const floor = MIN_SLOT_GAP / (n - 1);
  const gaps = order.slice(1).map(([t], k) => Math.max((t - order[k]![0]) / (t1 - t0), floor));
  const total = gaps.reduce((s, g) => s + g, 0);
  const out = new Array<number>(n);
  let run = 0;
  order.forEach(([, i], k) => {
    if (k > 0) run += gaps[k - 1]! / total;
    out[i] = (0.5 + (n - 1) * run) / n;
  });
  return out;
}

/** Room for the value ticks at the left; without them the line runs nearly edge to edge. */
const PAD_AXIS = { l: 34, r: 14, t: 14, b: 24 } as const;
const PAD_BARE = { l: 4, r: 4, t: 10, b: 22 } as const;
/** Bare with no end labels (a small multiple or a row's spark): an eighth of the height above and below, 3 to 8. */
const padMini = (h: number) => {
  const v = Math.min(8, Math.max(3, h / 8));
  return { l: 4, r: 4, t: v, b: v };
};

/**
 * A few round ticks inside [lo, hi]: the finest step of 0.5, 1, 2, 5, 10, 20 or 25 that gives at most `want` of them, so the
 * labels are plain numbers and there are as many as fit.
 */
export function lineTicks(lo: number, hi: number, want = 3): number[] {
  const at = (step: number) => {
    const out: number[] = [];
    for (let v = Math.ceil(lo / step - 1e-9) * step; v <= hi + 1e-9; v += step) out.push(Number(v.toFixed(2)));
    return out;
  };
  for (const step of [0.5, 1, 2, 5, 10, 20, 25]) {
    const t = at(step);
    if (t.length <= want) return t;
  }
  return at(50);
}

/** The domain a set of lines shares: their values (and a baseline), padded by an eighth of the span, at least `minPad`. */
export function lineDomain(values: Array<number | null>, baseline: number | null = null, minPad = 0.5): [number, number] {
  const known = values.filter((v): v is number => v != null);
  if (baseline != null) known.push(baseline);
  if (!known.length) return [0, 1];
  const lo = Math.min(...known);
  const hi = Math.max(...known);
  const pad = Math.max((hi - lo) * 0.12, minPad);
  return [lo - pad, hi + pad];
}

/** The plot's y for a value: better higher. With `lowerIsBetter` the low end of the domain is at the top. */
export function lineY(domain: [number, number], top: number, height: number, lowerIsBetter: boolean) {
  const [lo, hi] = domain;
  const span = hi - lo || 1;
  return (v: number) => top + (lowerIsBetter ? (v - lo) / span : (hi - v) / span) * height;
}

/** Straight segments through the points that exist; a null ends one segment and the next value starts another (an `M`). */
export function linePath(values: Array<number | null>, x: (i: number) => number, y: (v: number) => number): string {
  let d = '';
  let open = false;
  values.forEach((v, i) => {
    if (v == null) {
      open = false;
      return;
    }
    d += `${open ? ' L' : d ? ' M' : 'M'}${x(i).toFixed(1)},${y(v).toFixed(1)}`;
    open = true;
  });
  return d;
}

/**
 * The wash under a `linePath`: each segment closed down (or up) to `floor`. A coordinate can carry a sign (stats and charts audit
 * 2026-11-15, CH-23): a value past an explicit domain lands above the plot at a negative y, and a pattern without the sign dropped
 * that segment's wash.
 */
export function washOf(path: string, floor: string): string {
  return path.replace(/M(-?[\d.]+),(-?[\d.]+)((?: L-?[\d.]+,-?[\d.]+)*)/g, (_m, x0: string, y0: string, rest: string) => {
    const xEnd = /L(-?[\d.]+),-?[\d.]+$/.exec(rest)?.[1] ?? x0;
    return `M${x0},${floor} L${x0},${y0}${rest} L${xEnd},${floor} Z`;
  });
}

/** A baseline label's width per character, estimated from the larger (12px phone) tick type. */
const REF_CHAR = 6.6;
/** The least room between two point names under the plot. */
const LABEL_GAP = 8;

/**
 * Which point names a `'spread'` line writes under its plot, and where, so no two ever touch: every name up to six points
 * (else first, middle and last) when they fit, else every second, third… of them, always ending on the newest, else the
 * first and last, else the newest alone. Each name is centred on its point but kept inside the plot's width. `xs` are the
 * points' x in viewBox units (a pixel, since the chart is drawn at its measured width); widths are estimated from the
 * phone's 12px tick type, so a desktop's 11px names only gain room.
 */
export function spreadLabels(xs: number[], labels: string[], width: number): Array<{ i: number; x: number }> {
  const n = xs.length;
  if (n === 0) return [];
  const w = (i: number) => labels[i]!.length * REF_CHAR;
  const at = (i: number) => {
    const half = w(i) / 2;
    return half * 2 >= width ? width / 2 : Math.min(Math.max(xs[i]!, half), width - half);
  };
  const fits = (picked: number[]) =>
    picked.every((i, k) => k === 0 || at(i) - w(i) / 2 - (at(picked[k - 1]!) + w(picked[k - 1]!) / 2) >= LABEL_GAP);
  const base = n <= 6 ? xs.map((_, i) => i) : [...new Set([0, Math.floor((n - 1) / 2), n - 1])];
  const tries: number[][] = [];
  for (let step = 1; step < base.length; step += 1) {
    const picked = base.filter((_, k) => k % step === 0);
    // Always end on the newest: it replaces the last picked name when that one sits too close to it.
    if (picked[picked.length - 1] !== n - 1) {
      if (picked.length > 1 && !fits([picked[picked.length - 1]!, n - 1])) picked.pop();
      picked.push(n - 1);
    }
    tries.push(picked);
  }
  tries.push(n > 1 ? [0, n - 1] : [0], [n - 1]);
  const chosen = tries.find(fits) ?? [n - 1];
  return chosen.map((i) => ({ i, x: at(i) }));
}

/**
 * Where a baseline's label goes so it never sits on the line or a point (P013 D3): above the baseline at the right, else
 * below it, else the same two at the left; when all four would touch the line, `null`, and the label is set as a key under
 * the chart instead. `pts` are the drawn points in viewBox units, `w` the label's estimated width.
 */
export function placeRefLabel(
  pts: Array<{ x: number; y: number }>,
  ry: number,
  w: number,
  width: number,
  pad: { l: number; r: number } = PAD_AXIS,
): { x: number; y: number; anchor: 'start' | 'end' } | null {
  const R = 5; // a point's radius plus its stroke
  const lineSpan = (x0: number, x1: number): [number, number] | null => {
    const ys: number[] = [];
    pts.forEach((p, i) => {
      if (p.x >= x0 && p.x <= x1) ys.push(p.y);
      const q = pts[i + 1];
      if (!q) return;
      for (const x of [x0, x1]) {
        if ((p.x <= x && x <= q.x) || (q.x <= x && x <= p.x)) ys.push(q.x === p.x ? p.y : p.y + ((x - p.x) * (q.y - p.y)) / (q.x - p.x));
      }
    });
    return ys.length ? [Math.min(...ys) - R, Math.max(...ys) + R] : null;
  };
  const right = { x0: width - pad.r - w, x1: width - pad.r, x: width - pad.r, anchor: 'end' as const };
  const left = { x0: pad.l + 4, x1: pad.l + 4 + w, x: pad.l + 4, anchor: 'start' as const };
  for (const side of [right, left]) {
    const span = lineSpan(side.x0, side.x1);
    // The text's box: about 11px above its baseline and 3px below it.
    for (const base of [ry - 5, ry + 15]) {
      if (!span || span[1] < base - 11 || span[0] > base + 3) return { x: side.x, y: base, anchor: side.anchor };
    }
  }
  return null;
}

export function Line({
  points,
  lowerIsBetter = false,
  domain,
  baseline,
  early = false,
  label,
  format = (v) => String(v),
  readout,
  note,
  size = 'phone',
  axis = true,
  marks = 'all',
  wash = false,
  readAt = 'line',
  ends = true,
  interactive = true,
  table = true,
  drawIn = false,
  firstView,
  width,
  height,
  className,
}: {
  points: ChLinePoint[];
  lowerIsBetter?: boolean;
  /** Shared across small multiples; drawn from the points (and the baseline) when left out. */
  domain?: [number, number];
  /** A reference line and its words ("Par 72", "Tour average"); dashed for a mean the line moves around. */
  baseline?: { value: number; label?: string; dashed?: boolean };
  /** A thin line: its points draw hollow. */
  early?: boolean;
  /** The chart's summary for a screen reader, before the arrow-key hint. */
  label: string;
  format?: (v: number) => string;
  /** What the line above the plot says for a point; the point's name and value when left out. */
  readout?: (i: number) => string;
  /** What the line above the plot says at rest. */
  note?: ReactNode;
  size?: 'phone' | 'desktop';
  /** The value ticks and their rules; off where the page says the figures in words (a phone summary). */
  axis?: boolean;
  /** Every point drawn, only the newest (a dense line), or every point with the older ones hollow (`'trail'`). */
  marks?: 'all' | 'last' | 'trail';
  /** A faint fill under the line, toward the worse edge; or, with `'baseline'`, between the line and the baseline. */
  wash?: boolean | 'baseline';
  /** Where a point reads: a line above the plot, or a tip over its top corner (where the page has no room for a line). */
  readAt?: 'line' | 'tip';
  /**
   * The first and last points' names under the plot; with `'spread'`, every name up to six points, else first, middle and
   * last, thinned to what fits the width without touching (`spreadLabels`).
   */
  ends?: boolean | 'spread';
  /** Off where the chart sits inside a control (a leg card is a button): no readout, no focus, hidden from a screen reader. */
  interactive?: boolean;
  /** The figures as a visually hidden table after the summary (AX-17); off where the page offers its own table of them. */
  table?: boolean;
  /**
   * Opt-in draw-in (CoachHelm chat, a live answer only): the path takes `pathLength={1}` and each point `--ch-i`, and the root
   * `data-draw`, for the caller's CSS. The caller decides once, at mount, and never under reduced motion. Off everywhere else (Q-153).
   */
  drawIn?: boolean;
  /**
   * The screen whose first view in a session draws this line in (owner 2026-12-16, CH_LINE_DRAW): the path draws along its
   * length, the wash fades in with it and each point as the line reaches it. Decided at mount; never under reduced motion,
   * on a revisit or over a page the server drew.
   */
  firstView?: string;
  /** The plot's width in its own units: 340 on a phone, 680 on a desktop, or about its drawn width for a small multiple. */
  width?: number;
  /** The plot's height in its own units; the chart scales to fit its width. */
  height?: number;
  className?: string;
}) {
  const W = width ?? (size === 'phone' ? 340 : 680);
  const H = height ?? (size === 'phone' ? 168 : 184);
  const PAD = axis ? PAD_AXIS : ends ? PAD_BARE : padMini(H);
  const plotW = W - PAD.l - PAD.r;
  const plotH = H - PAD.t - PAD.b;
  const n = points.length;
  const slots = slotPositions(n, points.map((p) => p.at));
  const pin = useChartPin(n, 'x', [PAD.l / W, 1 - PAD.r / W], slots);
  const values = points.map((p) => p.y);
  const dom = domain ?? lineDomain(values, baseline?.value ?? null);
  const y = lineY(dom, PAD.t, plotH, lowerIsBetter);
  const x = (i: number) => PAD.l + slots[i]! * plotW;
  const ticks = axis ? lineTicks(dom[0], dom[1]) : [];
  const newest = values.reduce<number>((at, v, i) => (v != null ? i : at), -1);
  // The heights drawn, gliding from the old ones on a change (the baseline's last), so the path and the points move together.
  const drawn = useGlide([...values.map((v) => (v == null ? null : y(v))), baseline ? y(baseline.value) : null]);
  const py = (i: number) => drawn[i]!;
  const baseY = drawn[n] ?? 0;
  const path = linePath(drawn.slice(0, n), x, (v) => v);
  // The wash closes each segment down to the worse edge of the plot (the bottom, since better is up), or to the baseline.
  const floor = wash === 'baseline' && baseline ? baseY.toFixed(1) : String(PAD.t + plotH);
  const washPath = wash ? washOf(path, floor) : '';
  // A baseline's words go beside it where the line leaves room, else in a key under the chart.
  const refText = baseline?.label ?? '';
  const refAt = refText
    ? placeRefLabel(
        values.flatMap((v, i) => (v == null ? [] : [{ x: x(i), y: y(v) }])),
        y(baseline!.value),
        refText.length * REF_CHAR,
        W,
        PAD,
      )
    : null;
  const read = (i: number | null) => (i == null ? null : readout ? readout(i) : `${points[i]!.x} · ${points[i]!.y == null ? 'No figure' : format(points[i]!.y!)}`);

  const washId = `ch-line-wash-${useId().replace(/:/g, '')}`;
  const shown = read(pin.active);
  const draws = drawIn || firstView != null;
  const drawRef = useFirstViewDraw<SVGSVGElement>(firstView);
  const plot = (
    <svg
      ref={drawRef}
      viewBox={`0 0 ${W} ${H}`}
      className="ch-line__svg"
      focusable="false"
      {...(interactive ? { role: 'img', 'aria-label': label, ...pin.area } : { 'aria-hidden': true })}
    >
      {ticks.map((t) => (
        <g key={t}>
          <line x1={PAD.l} x2={W - PAD.r} y1={y(t)} y2={y(t)} className="ch-line__grid" />
          <text x={PAD.l - 6} y={y(t) + 3.5} textAnchor="end" className="ch-line__t">
            {format(t)}
          </text>
        </g>
      ))}
      {baseline && (
        <g>
          <line x1={PAD.l} x2={W - PAD.r} y1={baseY} y2={baseY} className={'ch-line__ref' + (baseline.dashed ? ' is-dashed' : '')} />
          {refAt && (
            <text x={refAt.x} y={refAt.y} textAnchor={refAt.anchor} className="ch-line__t ch-line__ref-t">
              {refText}
            </text>
          )}
        </g>
      )}
      {wash === 'baseline' && baseline ? (
        <path d={washPath} className="ch-line__wash is-flat" data-ch-draw-fade={firstView != null ? '' : undefined} />
      ) : wash && (
        <>
          <defs>
            <linearGradient id={washId} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" className="ch-line__wash-top" />
              <stop offset="1" className="ch-line__wash-end" />
            </linearGradient>
          </defs>
          <path d={washPath} className="ch-line__wash" fill={`url(#${washId})`} data-ch-draw-fade={firstView != null ? '' : undefined} />
        </>
      )}
      {pin.active != null && <line x1={x(pin.active)} x2={x(pin.active)} y1={PAD.t - 4} y2={H - PAD.b} className="ch-line__guide" />}
      <path d={path} className="ch-line__path" fill="none" {...(draws ? { pathLength: 1 } : {})} data-ch-draw={firstView != null ? '' : undefined} />
      {points.map((p, i) =>
        p.y == null || (marks === 'last' && i !== newest && i !== pin.active) ? null : (
          <circle
            key={`${p.x}-${i}`}
            cx={x(i)}
            cy={py(i)}
            r={i === pin.active ? 5 : marks === 'trail' && i === newest ? 4 : 3}
            className={'ch-line__dot' + (early || (marks === 'trail' && i !== newest) ? ' is-hollow' : '') + (i === pin.active ? ' is-active' : '')}
            style={drawIn ? ({ '--ch-i': i, '--ch-n': n } as CSSProperties) : undefined}
            data-ch-draw-at={firstView != null ? slots[i] : undefined}
          />
        ),
      )}
      {ends === 'spread' &&
        spreadLabels(
          points.map((_, i) => x(i)),
          points.map((p) => p.x),
          W,
        ).map(({ i, x: at }) => (
          <text key={`x-${i}`} x={at} y={H - 6} textAnchor="middle" className="ch-line__t">
            {points[i]!.x}
          </text>
        ))}
      {ends === true && n > 0 && (
        <>
          <text x={PAD.l} y={H - 6} className="ch-line__t">
            {points[0]!.x}
          </text>
          <text x={W - PAD.r} y={H - 6} textAnchor="end" className="ch-line__t">
            {points[n - 1]!.x}
          </text>
        </>
      )}
    </svg>
  );
  // A span, since this chart sits inside a button or a span (phrasing content only); .ch-line makes it a block.
  if (!interactive)
    return (
      <span className={'ch-line' + (className ? ` ${className}` : '')} aria-hidden="true">
        {plot}
      </span>
    );
  return (
    <div
      className={'ch-line' + (className ? ` ${className}` : '')}
      data-draw={drawIn ? '' : undefined}
      role="group"
      // eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex -- focusable so the arrow keys can read each point, as a scroll region is focusable to scroll
      tabIndex={0}
      aria-label={`${label} Use the arrow keys to read each point.`}
      {...pin.container}
    >
      {readAt === 'line' ? (
        <p className={'ch-line__read' + (shown ? ' is-on' : '')} aria-hidden="true">
          {shown ?? note}
        </p>
      ) : (
        shown && (
          <p className="ch-line__tip ch-num" aria-hidden="true">
            {shown}
          </p>
        )
      )}
      <p className="ch-sr-only" aria-live="polite">
        {read(pin.pinned)}
      </p>
      {plot}
      {refText && !refAt && (
        <p className="ch-line__key" aria-hidden="true">
          <i />
          {refText}
        </p>
      )}
      {/* The figures, for a screen reader that asks for them after the summary (AX-17). */}
      {table && <ChartTable caption={label} columns={['Point', 'Value']} rows={points.map((p) => [p.x, p.y == null ? 'No figure' : format(p.y)])} />}
    </div>
  );
}
