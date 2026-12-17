'use client';

import { useState } from 'react';
import { formatFixed, formatSigned } from '../../../lib/format';
import { lineTicks, linePath, slotPositions, washOf } from '../../../ui/charts/Line';
import type { ChLedgerEvent } from '../../../data/stats-ledger';
import { placePinLabels, shortDay } from './ledger-model';

/**
 * The hero's trend (SPEC 3, Hero): the team's strokes gained a round each week against the Tour line at zero, the axis on the
 * right, tournaments as pins on the week they started in. Built on the line chart's own geometry (ui/charts/Line: slots spaced by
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
}: {
  weeks: ReadonlyArray<number | null>;
  starts?: ReadonlyArray<string>;
  labels: ReadonlyArray<string>;
  events: ReadonlyArray<ChLedgerEvent>;
  tourLabel: string;
  label: string;
  height: number;
  hover: boolean;
}) {
  // The phone draws at its own width (SPEC 2: 330 wide) so its 12px labels stay 12px; the desk at 640.
  const W = hover ? 640 : 330;
  const H = height;
  const top = 18;
  const bottom = events.length ? 30 : 20;
  const left = 8;
  const right = 36;
  const known = weeks.filter((v): v is number => v != null);
  const lo = Math.min(-1, Math.floor(Math.min(0, ...known)));
  const hi = Math.max(0, Math.ceil(Math.max(0, ...known)));
  const at = starts?.map((s) => Date.parse(`${s}T00:00:00Z`));
  const slots = slotPositions(weeks.length, at);
  const x = (i: number) => left + (slots[i] ?? 0) * (W - left - right);
  const y = (v: number) => top + ((hi - v) / (hi - lo || 1)) * (H - top - bottom);
  const path = linePath([...weeks], x, y);
  const ticks = lineTicks(lo, hi, Math.min(5, hi - lo + 1)).filter((t) => Number.isInteger(t));
  const lastIdx = weeks.reduce<number>((a, v, i) => (v != null ? i : a), -1);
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
        {ticks.map((t) => (
          <g key={t}>
            <line className={'ch-stl-trend__grid' + (t === 0 ? ' is-zero' : '')} x1={left} x2={W - right} y1={y(t)} y2={y(t)} />
            <text className="ch-stl-trend__tick" x={W - right + 6} y={y(t) + 4}>
              {t === 0 ? '0' : formatSigned(t, 0)}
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
            <circle cx={x(i)} cy={weeks[i] != null ? y(weeks[i]!) : top} r={5} />
          </g>
        ))}
        {pinLabels.map((l) => (
          <text key={l.id} className="ch-stl-trend__pinname" x={l.x} y={H - 8} textAnchor={l.anchor}>
            {l.text}
          </text>
        ))}
        {lastIdx >= 0 && (
          <g className="ch-stl-trend__last" data-ch-ledger-end="">
            <circle className="ch-stl-trend__halo" cx={x(lastIdx)} cy={y(weeks[lastIdx]!)} r={9} />
            <circle cx={x(lastIdx)} cy={y(weeks[lastIdx]!)} r={4} />
          </g>
        )}
        {read != null && weeks[read] != null && <line className="ch-stl-trend__cross" x1={x(read)} x2={x(read)} y1={top} y2={H - bottom} />}
      </svg>
      {read != null && weeks[read] != null && (
        <span className="ch-stl-trend__tip" style={{ left: `${(x(read) / W) * 100}%` }}>
          {[`Week of ${starts?.[read] ? shortDay(starts[read]!) : labels[read]}`, formatFixed(weeks[read])].concat(pinOf(read) ? [pinOf(read)!.name] : []).join(' · ')}
        </span>
      )}
    </figure>
  );
}
