import { createContext, useContext, type ReactNode } from 'react';
import type { ChWindow } from '../../data/stats-common';
import type { ChSprayGroup } from '../../data/stats-detail';
import { dateShares } from '../../lib/chart';
import { formatFixed, NO_DATA } from '../../lib/format';
import { ScrollRegion } from '../../ui/ScrollRegion';
import { NoData } from '../../ui/NoData';

/**
 * The parts Game detail's "More detail" and the Rounds tab are built from
 * (the parity pass, PARITY.md): tiles, tables, a line per round, the sectors
 * shots finish in, and the disclosure. Server-safe (no hooks). Every table has
 * a caption and a named scroll region; every chart has its values in words;
 * null is a dash, never a zero, and a panel with nothing behind it says so
 * with its catalog code.
 */

export type Tone = 'gain' | 'loss' | undefined;

/** The round-type chip in the Rounds table and the phone's round rows. */
export const ROUND_TYPE = { practice: 'Practice', qualifier: 'Qualifier', tournament: 'Tournament' } as const;

/** Each window as it heads the line saying which rounds a section counts. */
export const RULE_WINDOW: Record<ChWindow, string> = {
  last10: 'Last 10 rounds',
  season: 'This season',
  qualifiers: 'Qualifier rounds',
};

/**
 * The method behind a figure, kept off the default scan path: one closed disclosure with a name that says what is inside. The phone
 * shows a short line where a screen shows the whole paragraph, and this holds the rest.
 */
export function How({ children }: { children: ReactNode }) {
  return (
    <details className="ch-gm-how">
      <summary data-ctl="CTL-P005-052">How this is measured</summary>
      <p>{children}</p>
    </details>
  );
}

/** A panel of Game detail (a titled block in the two-column body). `how`: the method, behind "How this is measured" (the phone's, where `note` is the one short line). */
/** Every panel opens on the green title bar (look-09 option F); the detail's one green card is its "The figures" card. */
export function Panel({ title, note, how, wide, anchor, children }: { title: string; note?: string; how?: string; wide?: boolean; /** A place a card can land on. */ anchor?: string; children: ReactNode }) {
  return (
    <div className={'ch-gm-p' + (wide ? ' is-wide' : '')} data-ch-anchor={anchor}>
      <div className="ch-gm-p__t">{title}</div>
      {children}
      {note && <p className="ch-gm-p__n">{note}</p>}
      {how && <How>{how}</How>}
    </div>
  );
}

/** What a panel has no data for: one plain line, carrying the catalog code. */
export function Empty({ code, children }: { code: string; children: ReactNode }) {
  return (
    <p className="ch-gm-p__empty" data-ch-code={code}>
      {children}
    </p>
  );
}

/** The window and the rounds a section counts, in one line under its figures. `how`: on the phone, the longer account behind "How this is measured". */
export function Rule({ children, how }: { children: ReactNode; how?: string }) {
  return (
    <>
      <p className="ch-gx-rule">{children}</p>
      {how && <How>{how}</How>}
    </>
  );
}

/** "More detail": a native disclosure (keyboard and screen reader for free), closed on every screen: the figures and the picture are the read. */
/** Inside a pushed detail the page is the "more": its panels show open, with no toggle. */
export const MoreOpen = createContext(false);

export function More({ children }: { children: ReactNode }) {
  const open = useContext(MoreOpen);
  if (open) return <div className="ch-gm__body">{children}</div>;
  return (
    <details className="ch-gx-more">
      <summary data-ctl="CTL-P005-053">More detail</summary>
      <div className="ch-gm__body">{children}</div>
    </details>
  );
}

export interface TileItem {
  label: string;
  value: ReactNode;
  sub?: string | null;
  tone?: Tone;
  /** This tile has nothing behind it: a dash, dimmed, and the catalog code when it is a state. */
  empty?: boolean;
  code?: string;
}

/** A row of figures, each a label, a value and an optional line under it. */
export function Tiles({ label, items }: { label: string; items: TileItem[] }) {
  return (
    <dl className="ch-gx-tiles" aria-label={label}>
      {items.map((it) => (
        <div key={it.label} className={it.empty ? 'is-empty' : undefined} data-ch-code={it.empty ? it.code : undefined}>
          <dt>{it.label}</dt>
          <dd className={`ch-num${it.tone ? ` ch-${it.tone}` : ''}`}>{it.value}</dd>
          {it.sub && <dd className="ch-gx-sub">{it.sub}</dd>}
        </div>
      ))}
    </dl>
  );
}

export interface Cell {
  v: string;
  /** A second, quieter line under the figure: the sample behind it ("96 putts"), so a cell never holds two numbers side by side. */
  sub?: string;
  tone?: Tone;
  dim?: boolean;
}

/** A table with a caption, a row header and a named scroll region for a narrow screen. */
export function DataTable({
  label,
  cols,
  rows,
  note,
  keyCol,
}: {
  label: string;
  cols: string[];
  /** `total`: the row that sums the others ("All distances"), set apart under a firmer rule. */
  rows: Array<{ key: string; head: string; cells: Array<Cell | string>; total?: boolean }>;
  note?: string;
  /** The summary column ("All lies"), by its index in `cells`: drawn as one quiet well down the table. */
  keyCol?: number;
}) {
  return (
    <>
      <ScrollRegion label={`${label}, scrolls sideways`} className="ch-gx-scroll">
        <table className="ch-gx-tbl">
          <caption className="ch-sr-only">{label}</caption>
          <thead>
            <tr>
              {cols.map((c, i) => (
                <th key={c} scope="col" className={i ? `r${keyCol != null && i - 1 === keyCol ? ' is-key' : ''}` : undefined}>
                  {c}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.key} className={r.total ? 'is-total' : undefined}>
                <th scope="row">{r.head}</th>
                {r.cells.map((c, i) => {
                  const cell = typeof c === 'string' ? { v: c } : c;
                  const fig = cell.tone ? <span className="ch-gx-tone">{cell.v}</span> : cell.v;
                  return (
                    <td key={i} className={`r ch-num${cell.tone ? ` ch-${cell.tone}` : ''}${cell.dim ? ' is-dim' : ''}${i === keyCol ? ' is-key' : ''}${cell.sub ? ' has-sub' : ''}`}>
                      {cell.sub ? (
                        <>
                          <span className="ch-gx-v">{fig}</span>
                          <span className="ch-gx-sub ch-num">{cell.sub}</span>
                        </>
                      ) : (
                        fig
                      )}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </ScrollRegion>
      {note && <p className="ch-gm-p__n">{note}</p>}
    </>
  );
}

/**
 * One figure per round, oldest first, on a line with its average dashed; the values are in the label for a screen reader.
 * `lowerIsBetter` (scores): the axis turns over so a lower score sits higher, and the chart says so ("Lower is better"),
 * the one scoring-axis convention across Stats and Home (P004-D1, P005-D1). Rounds sit by their dates when every point has one
 * (stats and charts audit 2026-11-15, CH-11), and the dashed average is the window's own figure when the caller passes it (`avg`,
 * CH-12: a pooled rate or a per-18 mean, never a mean of each round's percentage).
 */
export function RoundLine({
  points,
  unit = '',
  digits = 0,
  label,
  lowerIsBetter = false,
  refLine,
  avg: given,
}: {
  points: Array<{ label: string; value: number; at?: string }>;
  unit?: string;
  digits?: number;
  label: string;
  lowerIsBetter?: boolean;
  /** A dashed reference (Par, or a Tour figure that is loaded) with its label at the right end. Left out, the chart is main's. */
  refLine?: { value: number; label: string };
  /** The window's own figure for the dashed average, as the headline works it out; left out, the mean of the points. */
  avg?: number | null;
}) {
  const w = 690;
  const h = 150;
  const pad = 26;
  const vals = points.map((p) => p.value);
  const avg = given ?? vals.reduce((a, b) => a + b, 0) / vals.length;
  const lo = Math.min(...vals, avg, ...(refLine ? [refLine.value] : []));
  const hi = Math.max(...vals, avg, ...(refLine ? [refLine.value] : []));
  const span = hi - lo || 1;
  const share = dateShares(points.map((p) => p.at));
  const x = (i: number) => (points.length <= 1 ? w / 2 : pad + share[i]! * (w - pad * 2));
  const y = (v: number) => 30 + ((lowerIsBetter ? v - lo : hi - v) / span) * (h - 62);
  const f = (v: number) => `${formatFixed(v, digits)}${unit}`;
  const all = points.length <= 12;
  const labelled = points.map((p, i) => ({ x: x(i), y: y(p.value), text: f(p.value), shown: all || i === 0 || i === points.length - 1 }));
  const mean = meanLabelSpot(labelled, y(avg), `avg ${f(avg)}`, w, pad);
  return (
    <svg viewBox={`0 0 ${w} ${h}`} className="ch-gx-line" role="img" aria-label={`${label}${lowerIsBetter ? ', lower is better' : ''}: ${points.map((p) => `${p.label} ${f(p.value)}`).join(', ')}`}>
      <line x1={pad} x2={w - pad} y1={y(avg)} y2={y(avg)} stroke="var(--ch-st-mean-rule)" strokeDasharray="2 3" />
      <text x={mean.x} y={mean.y} textAnchor={mean.anchor} className="ch-ax ch-num">
        avg {f(avg)}
      </text>
      {refLine && (
        <g data-ch-ref-line="">
          <line x1={pad} x2={w - pad} y1={y(refLine.value)} y2={y(refLine.value)} stroke="var(--ch-chart-zero)" strokeDasharray="3 4" />
          <text x={w - pad} y={y(refLine.value) - 5} textAnchor="end" className="ch-ax ch-num">
            {refLine.label}
          </text>
        </g>
      )}
      <path d={points.map((p, i) => `${i ? 'L' : 'M'}${x(i)},${y(p.value)}`).join(' ')} fill="none" stroke="var(--ch-green-700)" strokeWidth={2} strokeLinejoin="round" />
      {points.map((p, i) => {
        const last = i === points.length - 1;
        return (
          <g key={i}>
            <circle cx={x(i)} cy={y(p.value)} r={last ? 4.5 : 3.5} fill={last ? 'var(--ch-green-700)' : 'var(--ch-ivory-25)'} stroke="var(--ch-green-700)" strokeWidth={1.75} />
            {labelled[i]!.shown && (
              <text x={x(i)} y={y(p.value) - 9} textAnchor="middle" className="ch-ax ch-num">
                {f(p.value)}
              </text>
            )}
          </g>
        );
      })}
      <text x={pad} y={h - 6} className="ch-ax ch-num">
        {points[0]!.label}
      </text>
      {lowerIsBetter && (
        <text x={w / 2} y={h - 6} textAnchor="middle" className="ch-ax ch-num">
          Lower is better
        </text>
      )}
      <text x={w - pad} y={h - 6} textAnchor="end" className="ch-ax ch-num">
        {points[points.length - 1]!.label}
      </text>
    </svg>
  );
}

/**
 * Where a chart's mean label goes (P005-D1: "avg 74" sat on the end point's "74"): the first of the right end above the
 * dashed line, below it, the left end above, below, whose box clears every drawn value label and every point. Sizes are
 * the phone's (the .ch-ax step there is 24 units), so a spot that clears on the phone clears on desktop.
 */
export function meanLabelSpot(
  pts: Array<{ x: number; y: number; text: string; shown: boolean }>,
  meanY: number,
  text: string,
  w: number,
  pad: number,
): { x: number; y: number; anchor: 'start' | 'end' } {
  const fh = 24;
  const cw = 13;
  const boxW = text.length * cw;
  const boxes = pts.flatMap((p) => {
    const dot = { x0: p.x - 6, x1: p.x + 6, y0: p.y - 6, y1: p.y + 6 };
    if (!p.shown) return [dot];
    const tw = p.text.length * cw;
    return [dot, { x0: p.x - tw / 2, x1: p.x + tw / 2, y0: p.y - 9 - fh, y1: p.y - 9 }];
  });
  const spots = [
    { end: true, above: true },
    { end: true, above: false },
    { end: false, above: true },
    { end: false, above: false },
  ].map(({ end, above }) => {
    const ty = above ? meanY - 5 : meanY + fh;
    const x0 = end ? w - pad - boxW : pad;
    const box = { x0, x1: x0 + boxW, y0: ty - fh, y1: ty };
    const hits = boxes.filter((b) => b.x0 < box.x1 && b.x1 > box.x0 && b.y0 < box.y1 && b.y1 > box.y0).length;
    return { x: end ? w - pad : pad, y: ty, anchor: (end ? 'end' : 'start') as 'start' | 'end', hits };
  });
  return spots.find((s) => s.hits === 0) ?? [...spots].sort((a, b) => a.hits - b.hits)[0]!;
}

const SECTORS: Array<[string, string]> = [
  ['long_left', 'Long left'],
  ['long', 'Long'],
  ['long_right', 'Long right'],
  ['left', 'Left'],
  ['center', 'Center'],
  ['right', 'Right'],
  ['short_left', 'Short left'],
  ['short', 'Short'],
  ['short_right', 'Short right'],
];

/** A tee shot records a side or none: each sector's side. Short, long and none read as center (Nick, 12 Nov). */
const SIDE_OF: Readonly<Record<string, 'left' | 'center' | 'right'>> = {
  left: 'left',
  short_left: 'left',
  long_left: 'left',
  center: 'center',
  short: 'center',
  long: 'center',
  right: 'right',
  short_right: 'right',
  long_right: 'right',
};
const SIDES: ReadonlyArray<readonly ['left' | 'center' | 'right', string]> = [
  ['left', 'Left'],
  ['center', 'Center'],
  ['right', 'Right'],
];

/** Whole-number shares of `counts` that add to exactly 100 (largest remainder); all zero when there is nothing. */
export function wholeShares(counts: readonly number[]): number[] {
  const total = counts.reduce((a, b) => a + b, 0);
  if (total <= 0) return counts.map(() => 0);
  const raw = counts.map((c) => (c / total) * 100);
  const out = raw.map(Math.floor);
  const order = raw.map((r, i) => ({ i, rem: r - Math.floor(r) })).sort((a, b) => b.rem - a.rem || a.i - b.i);
  let short = 100 - out.reduce((a, b) => a + b, 0);
  for (let k = 0; short > 0; k++, short--) {
    const i = order[k % order.length]!.i;
    out[i] = (out[i] ?? 0) + 1;
  }
  return out;
}

/**
 * Tee shots on one row: Left, Center, Right. The logger records a tee shot's side only, so the long and short rows
 * of the grid were always empty. A shot that an older edit logged as short or long counts as center, a diagonal as
 * its side, so every shot is counted once and the shares add to 100.
 */
export function teeSides(g: ChSprayGroup): Array<{ key: 'left' | 'center' | 'right'; label: string; count: number; pct: number }> {
  const counts = { left: 0, center: 0, right: 0 };
  for (const b of g.bands) {
    const side = SIDE_OF[b.sector];
    if (side) counts[side] += b.count;
  }
  const shares = wholeShares(SIDES.map(([k]) => counts[k]));
  return SIDES.map(([key, label], i) => ({ key, label, count: counts[key], pct: shares[i]! }));
}

/**
 * Where shots finish, by sector: a grid (the target is the middle), each cell its count and share, then the
 * averages and the outcomes. Counts, not a scatter: production's dots are placed from the sector and the distance,
 * so they show no measured dispersion. `sides` draws tee shots on one row (Left, Center, Right); approaches keep the
 * grid, since an approach records long and short.
 */
export function SectorGrid({ g, unit, sides = false }: { g: ChSprayGroup; unit: string; sides?: boolean }) {
  const n = (v: number | null) => (v == null ? NO_DATA : `${Math.round(v)} yds`);
  const by = new Map(g.bands.map((b) => [b.sector, b]));
  const cells = sides
    ? teeSides(g)
    : SECTORS.map(([k, l]) => ({ key: k, label: l, count: by.get(k)?.count ?? 0, pct: Math.round(by.get(k)?.pct ?? 0) }));
  const total = cells.reduce((a, c) => a + c.count, 0);
  const topKey = total > 0 ? [...cells].sort((a, b) => b.count - a.count)[0]!.key : null;
  const summary = cells.map((c) => `${c.label} ${c.count}`).join(', ');
  return (
    <>
      <div className={'ch-gx-sec' + (sides ? ' ch-gx-sec--sides' : '')} role="img" aria-label={`${g.shots} ${unit} by ${sides ? 'side' : 'sector'}: ${summary}`}>
        {cells.map((c) => (
          <span key={c.key} className={'ch-gx-sec__c' + (c.count ? '' : ' is-zero') + (c.key === topKey ? ' is-top' : '')}>
            <b className="ch-num">{c.count}</b>
            <i className="ch-num">{g.shots ? `${c.pct}%` : <NoData />}</i>
            <em>{c.label}</em>
          </span>
        ))}
      </div>
      <Tiles
        label={`${unit}: distances and outcomes`}
        items={[
          { label: 'Average shot', value: n(g.avgForward) },
          { label: 'Average left to hole', value: n(g.avgRemaining) },
          { label: 'Playable', value: String(g.playable) },
          { label: 'Trouble', value: String(g.trouble) },
          { label: 'Penalty', value: String(g.penalty) },
        ]}
      />
    </>
  );
}
