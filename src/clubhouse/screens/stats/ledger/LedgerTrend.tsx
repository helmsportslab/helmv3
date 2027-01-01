'use client';

import { useState } from 'react';
import { formatSigned } from '../../../lib/format';
import { lineTicks, linePath, slotPositions, washOf } from '../../../ui/charts/Line';
import type { ChLedgerEvent, ChLedgerUsual } from '../../../data/stats-ledger';
import { placePinLabels, shortDay } from './ledger-model';

/**
 * The hero's trend (SPEC 3, Hero): the team's strokes gained a round each week against the Tour line at zero, the axis on the
 * right, tournaments as brass flags on the week they started in, at the foot of the chart. Built on the line chart's own geometry (ui/charts/Line: slots spaced by
 * real time, the path, the wash). Desktop reads a week under the pointer in a tip; the phone has no hover. The summary it is
 * named by is the caller's (start, end and change).
 */
export function LedgerTrend({
  weeks,
  starts,
  labels,
  events,
  tourLabel,
  label,
  height,
  hover,
  usual,
  thin,
  best = null,
  format = formatSigned,
}: {
  weeks: ReadonlyArray<number | null>;
  starts?: ReadonlyArray<string>;
  labels: ReadonlyArray<string>;
  events: ReadonlyArray<ChLedgerEvent>;
  tourLabel: string;
  label: string;
  height: number;
  hover: boolean;
  /** The team's usual week, drawn as a band behind the line. */
  usual?: ChLedgerUsual;
  /** The weeks that rest on too few rounds: drawn as open dots. */
  thin?: ReadonlyArray<boolean>;
  /** The best week, marked in brass; the fact under the chart names it. */
  best?: number | null;
  /** How a value prints. A to-par trend hands its weeks in negated, so lower scores sit higher, and prints them back. */
  format?: (v: number, digits?: number) => string;
}) {
  // The phone draws at its own width (SPEC 2: 330 wide) so its 12px labels stay 12px; the desk at 640.
  const W = hover ? 640 : 330;
  const H = height;
  const top = 18;
  // The foot holds the tournaments' names, then the first and last week's dates.
  const dated = !!starts?.length && weeks.length > 1;
  const bottom = (events.length ? 30 : 12) + (dated ? 18 : 8);
  const left = 8;
  const right = 36;
  const known = weeks.filter((v): v is number => v != null);
  const lo = Math.min(-1, Math.floor(Math.min(0, usual?.lo ?? 0, ...known)));
  const hi = Math.max(0, Math.ceil(Math.max(0, usual?.hi ?? 0, ...known)));
  const at = starts?.map((s) => Date.parse(`${s}T00:00:00Z`));
  const slots = slotPositions(weeks.length, at);
  const x = (i: number) => left + (slots[i] ?? 0) * (W - left - right);
  const y = (v: number) => top + ((hi - v) / (hi - lo || 1)) * (H - top - bottom);
  const path = linePath([...weeks], x, y);
  const ticks = lineTicks(lo, hi, Math.min(5, hi - lo + 1)).filter((t) => Number.isInteger(t));
  const lastIdx = weeks.reduce<number>((a, v, i) => (v != null ? i : a), -1);
  // The usual week is drawn from the first week there is one to compare.
  const firstIdx = Math.max(0, weeks.findIndex((v) => v != null));
  const [read, setRead] = useState<number | null>(null);
  // An event sits on the week it started in: the last week whose first day is on or before it.
  const pins = events.flatMap((e) => {
    if (!starts?.length) return [];
    let i = -1;
    starts.forEach((s, k) => {
      if (s <= e.startDate) i = k;
    });
    return i >= 0 ? [{ e, i }] : [];
  });
  const pinOf = (i: number) => pins.find((p) => p.i === i)?.e;
  // Names that would run off the chart or over the one before are left out; their pins stay (SPEC 3, phone width).
  const pinLabels = placePinLabels(pins.map(({ e, i }) => ({ id: e.id, name: e.name, x: x(i) })), { minX: 0, maxX: W });
  const onMove = (clientX: number, box: DOMRect) => {
    const px = ((clientX - box.left) / box.width) * W;
    let best = -1;
    let dist = Infinity;
    weeks.forEach((v, i) => {
      if (v == null) return;
      const d = Math.abs(x(i) - px);
      if (d < dist) {
        dist = d;
        best = i;
      }
    });
    setRead(best >= 0 ? best : null);
  };
  return (
    <figure className="ch-stl-trend" aria-label={label} role="img">
      <svg
        viewBox={`0 0 ${W} ${H}`}
        className="ch-stl-trend__svg"
        aria-hidden="true"
        focusable="false"
        onPointerMove={hover ? (ev) => onMove(ev.clientX, ev.currentTarget.getBoundingClientRect()) : undefined}
        onPointerLeave={hover ? () => setRead(null) : undefined}
      >
        {dated &&
          [0, weeks.length - 1].map((i) => (
            <text key={i} className="ch-stl-trend__week" x={x(i)} y={H - 6} textAnchor={i === 0 ? 'start' : 'end'}>
              {shortDay(starts![i]!)}
            </text>
          ))}
        {usual && <rect className="ch-stl-trend__usual" data-ch-ledger-usual="" x={x(firstIdx)} width={W - right - x(firstIdx)} y={y(usual.hi)} height={y(usual.lo) - y(usual.hi)} />}
        {ticks.map((t) => (
          <g key={t}>
            <line className={'ch-stl-trend__grid' + (t === 0 ? ' is-zero' : '')} x1={left} x2={W - right} y1={y(t)} y2={y(t)} />
            <text className="ch-stl-trend__tick" x={W - right + 6} y={y(t) + 4}>
              {t === 0 ? '0' : format(t, 0)}
            </text>
          </g>
        ))}
        <text className="ch-stl-trend__tour" x={left} y={y(0) - 6}>
          {tourLabel}
        </text>
        {path && <path className="ch-stl-trend__wash" d={washOf(path, String(H - bottom))} />}
        {path && <path className="ch-stl-trend__line" data-ch-ledger-line="" pathLength={1} d={path} />}
        {pins.map(({ e, i }) => (
          <g key={e.id} className="ch-stl-trend__pin" data-ch-ledger-pin="">
            <line x1={x(i)} x2={x(i)} y1={weeks[i] != null ? y(weeks[i]!) : top} y2={H - bottom} />
            <path d={`M${x(i)} ${H - bottom - 13}l9 3.5 -9 3.5z`} />
          </g>
        ))}
        {pinLabels.map((l) => (
          <text key={l.id} className="ch-stl-trend__pinname" x={l.x} y={H - (dated ? 26 : 8)} textAnchor={l.anchor}>
            {l.text}
          </text>
        ))}
        {weeks.map((v, i) => v != null && thin?.[i] && <circle key={i} className="ch-stl-trend__thin" data-ch-ledger-thin="" cx={x(i)} cy={y(v)} r={4} />)}
        {lastIdx >= 0 && !thin?.[lastIdx] && (
          <g className="ch-stl-trend__last" data-ch-ledger-end="">
            <circle className="ch-stl-trend__halo" cx={x(lastIdx)} cy={y(weeks[lastIdx]!)} r={9} />
            <circle cx={x(lastIdx)} cy={y(weeks[lastIdx]!)} r={4} />
          </g>
        )}
        {best != null && weeks[best] != null && <circle className="ch-stl-trend__best" data-ch-ledger-best="" cx={x(best)} cy={y(weeks[best]!)} r={5} />}
        {read != null && weeks[read] != null && <line className="ch-stl-trend__cross" x1={x(read)} x2={x(read)} y1={top} y2={H - bottom} />}
      </svg>
      {read != null && weeks[read] != null && (
        <span className="ch-stl-trend__tip" style={{ left: `${(x(read) / W) * 100}%` }}>
          {[`Week of ${starts?.[read] ? shortDay(starts[read]!) : labels[read]}`, format(weeks[read]!)].concat(thin?.[read] ? ['few rounds'] : [], pinOf(read) ? [pinOf(read)!.name] : []).join(' · ')}
        </span>
      )}
    </figure>
  );
}
