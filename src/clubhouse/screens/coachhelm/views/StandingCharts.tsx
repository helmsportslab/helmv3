'use client';

import { useId, useLayoutEffect, useRef, useState } from 'react';
import type { ChStandGroup, ChStandRow, ChStandSense } from '../../../data/coachhelm-standing-shape';
import { useChartWidth } from '../../../ui/charts/use-chart-width';

/** A drawn coordinate, to a tenth of a pixel. */
const px = (n: number) => Math.round(n * 10) / 10;

/**
 * Standing's two drawings (1 Jan 2027, "more widgets and detail"). Each draws the rows beside it and nothing else, so it is hidden
 * from a screen reader: the rows say every figure in words. Neither is drawn with fewer than two distances to compare.
 */

const CURVE = [
  ['putts_made_3_5ft_pct', '3–5 ft'],
  ['putts_made_5_10ft_pct', '5–10'],
  ['putts_made_10_15ft_pct', '10–15'],
  ['putts_made_15_25ft_pct', '15–25'],
  ['putts_made_25_plus_ft_pct', '25+'],
] as const;

const GREENS = [
  ['approach_proximity_50_125ft', '50–125 yd'],
  ['approach_proximity_125_175ft', '125–175 yd'],
  ['approach_proximity_175_plus_ft', '175+ yd'],
] as const;

type Band = { x: string; r: ChStandRow };

const bands = (rows: readonly ChStandRow[], of: ReadonlyArray<readonly [string, string]>): Band[] =>
  of.flatMap(([id, x]) => {
    const r = rows.find((v) => v.id === id);
    return r ? [{ x, r }] : [];
  });

const senseOf = (r: ChStandRow): ChStandSense | 'none' => r.vsTour?.sense ?? 'none';

/** The key under a drawing: the same three marks the rows use. `tour`: the Tour's own name on the page. */
function Key({ you, tour, team, hasTeam, rings = false }: { you: string; tour: string; team: string; hasTeam: boolean; rings?: boolean }) {
  return (
    <div className={'ch-hs-viz__key' + (rings ? ' is-rings' : '')}>
      <span className="is-you">{you}</span>
      <span className="is-tour">{tour}</span>
      {hasTeam && <span className="is-team">{team}</span>}
    </div>
  );
}

const PAD = { l: 38, r: 14, t: 14, b: 28 };

/**
 * How often putts drop, by distance: you, the Tour (brass) and the team on one 0 to 100% scale, the gap to the Tour shaded. The
 * axis starts at zero, so the height of a point is the share of putts made.
 */
function MakeCurve({ list, you, tour }: { list: Band[]; you: string; tour: string }) {
  const [ref, w] = useChartWidth(420, { min: 240, max: 720 });
  const fill = useId();
  // The scale's own words set the plot's left edge, so "100%" is never cut off when the text is larger.
  const top = useRef<SVGTextElement>(null);
  const [left, setLeft] = useState(PAD.l);
  useLayoutEffect(() => {
    const wide = top.current?.getComputedTextLength?.() ?? 0;
    setLeft(Math.max(PAD.l, Math.ceil(wide) + 10));
  }, [w]);
  const H = w > 400 ? 296 : 232;
  const iw = w - left - PAD.r;
  const ih = H - PAD.t - PAD.b;
  const x = (i: number) => left + (iw * (i + 0.5)) / list.length;
  const y = (v: number) => PAD.t + ih * (1 - Math.min(100, Math.max(0, v)) / 100);
  const path = (get: (r: ChStandRow) => number | null) => {
    let d = '';
    let open = false;
    list.forEach(({ r }, i) => {
      const v = get(r);
      if (v == null) {
        open = false;
        return;
      }
      d += `${open ? 'L' : 'M'}${px(x(i))},${px(y(v))}`;
      open = true;
    });
    return d;
  };
  const toured = list.every(({ r }) => r.at.tour != null);
  const gap = toured
    ? `M${list.map(({ r }, i) => `${px(x(i))},${px(y(r.at.you))}`).join('L')}L${[...list.entries()].reverse().map(([i, { r }]) => `${px(x(i))},${px(y(r.at.tour!))}`).join('L')}Z`
    : null;
  return (
    <figure className="ch-hs-viz" aria-hidden="true">
      <figcaption>Putts made by distance</figcaption>
      <div ref={ref} className="ch-hs-viz__plot">
        <svg width={w} height={H} viewBox={`0 0 ${w} ${H}`}>
          <defs>
            <pattern id={fill} width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
              <line x1="0" y1="0" x2="0" y2="6" className="ch-hs-viz__hatch" />
            </pattern>
          </defs>
          {[0, 25, 50, 75, 100].map((t) => (
            <g key={t}>
              <line x1={left} x2={w - PAD.r} y1={y(t)} y2={y(t)} className={'ch-hs-viz__grid' + (t === 0 ? ' is-zero' : '')} />
              {t % 50 === 0 && (
                <text ref={t === 100 ? top : undefined} x={left - 8} y={y(t) + 4} textAnchor="end" className="ch-hs-viz__tick">
                  {t}%
                </text>
              )}
            </g>
          ))}
          {gap && <path d={gap} fill={`url(#${fill})`} />}
          <path d={path((r) => r.at.team)} className="ch-hs-viz__line is-team" />
          <path d={path((r) => r.at.tour)} className="ch-hs-viz__line is-tour" />
          <path d={path((r) => r.at.you)} className="ch-hs-viz__line is-you" />
          {list.map(({ x: label, r }, i) => (
            <g key={r.id} className={'is-' + senseOf(r)}>
              {r.at.tour != null && <circle cx={x(i)} cy={y(r.at.tour)} r={3.5} className="ch-hs-viz__dot is-tour" />}
              <circle cx={x(i)} cy={y(r.at.you)} r={5.5} className="ch-hs-viz__dot is-you" />
              <text x={x(i)} y={H - 8} textAnchor="middle" className="ch-hs-viz__tick">
                {label}
              </text>
            </g>
          ))}
        </svg>
      </div>
      <Key you={you} tour={tour} team="Team" hasTeam={list.some(({ r }) => r.at.team != null)} />
    </figure>
  );
}

const G = 132;

/** How close approaches finish, from each yardage, on three greens drawn to one scale: your average distance from the pin and the Tour's ring. */
function Greens({ list, you, tour }: { list: Band[]; you: string; tour: string }) {
  const max = Math.max(...list.flatMap(({ r }) => [r.at.you, r.at.tour ?? 0, r.at.team ?? 0]));
  const c = G / 2;
  const at = (ft: number) => (ft / max) * (c - 10);
  return (
    <figure className="ch-hs-viz" aria-hidden="true">
      <figcaption>Average distance from the pin</figcaption>
      <ol className="ch-hs-greens">
        {list.map(({ x, r }) => (
          <li key={r.id} className={'is-' + senseOf(r)}>
            <svg width={G} height={G} viewBox={`0 0 ${G} ${G}`}>
              <circle cx={c} cy={c} r={c - 1} className="ch-hs-greens__turf" />
              <circle cx={c} cy={c} r={at(r.at.you)} className="ch-hs-greens__you" />
              {r.at.team != null && <circle cx={c} cy={c} r={at(r.at.team)} className="ch-hs-greens__team" />}
              {r.at.tour != null && <circle cx={c} cy={c} r={at(r.at.tour)} className="ch-hs-greens__tour" />}
              <path d={`M${c},${c}V${c - 24}`} className="ch-hs-greens__pin" />
              <path d={`M${c},${c - 24}l12,4.5l-12,4.5z`} className="ch-hs-greens__flag" />
              <circle cx={c} cy={c} r={2} className="ch-hs-greens__cup" />
            </svg>
            <b className="ch-num">{r.you}</b>
            <span className="ch-num">{x}</span>
          </li>
        ))}
      </ol>
      <Key rings you={you} tour={tour} team="Team" hasTeam={list.some(({ r }) => r.at.team != null)} />
    </figure>
  );
}

/** The drawing a group of stats opens with: putting its make-rate curve, approach its greens; null for the rest. */
export function groupChart(g: ChStandGroup, you: string, tour: string) {
  if (g.id === 'putting') {
    const list = bands(g.rows, CURVE);
    return list.length > 1 ? <MakeCurve list={list} you={you} tour={tour} /> : null;
  }
  if (g.id === 'approach') {
    const list = bands(g.rows, GREENS);
    return list.length > 1 ? <Greens list={list} you={you} tour={tour} /> : null;
  }
  return null;
}
