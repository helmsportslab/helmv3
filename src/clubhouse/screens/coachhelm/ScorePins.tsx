'use client';

import '../../styles/coachhelm-gap.css';
import type { ChDiveRound } from '../../data/coachhelm-dive-shape';
import { lineY } from '../../ui/charts/Line';
import { useChartWidth } from '../../ui/charts/use-chart-width';
import { MINUS } from '../../lib/format';

export interface ScorePin {
  id: string;
  date: string;
  toPar: number;
  /** "+2", "E", "−1". */
  printed: string;
}

/** A read's own rounds (newest first) as pins, oldest first; a round with no score to par has none. */
export const pinsOf = (list: readonly ChDiveRound[]): ScorePin[] =>
  [...list].reverse().flatMap((r) => (r.toPar18 == null ? [] : [{ id: r.id, date: r.date, toPar: r.toPar18, printed: r.toPar ?? '' }]));

const H = 148;
const L = 28;
const meanOf = (rs: readonly ScorePin[]) => rs.reduce((a, r) => a + r.toPar, 0) / rs.length;

/**
 * Rounds against par, oldest to newest: each one a pin standing off the par line, under par above it, the newest in brass. `fives` draws
 * the last five's average and the five before's. It is a picture with its rounds named; what opens is a row under it, never a pin.
 */
export function ScorePins({ rounds, fives = false }: { rounds: readonly ScorePin[]; fives?: boolean }) {
  const [box, W] = useChartWidth(320, { min: 200, max: 900 });
  const last = rounds.length - 1;
  const all = rounds.map((r) => r.toPar);
  const hi = Math.max(...all, 1);
  const lo = Math.min(...all, -1);
  const y = lineY([lo, hi], 12, H - 32, true);
  const step = (W - L) / rounds.length;
  const x = (i: number) => L + (i + 0.5) * step;
  // A label that would sit on "Par" is left out; the pin still shows the figure.
  const ticks = [...new Set([Math.round(lo), 0, Math.round(hi)])].filter((t) => t === 0 || Math.abs(y(t) - y(0)) >= 16);
  const halves = fives && rounds.length === 10 ? [rounds.slice(0, 5), rounds.slice(5)] : [];
  return (
    <div ref={box} className="ch-pins">
      <svg className="ch-num" viewBox={`0 0 ${W} ${H}`} height={H} role="img" aria-label={`Score against par, oldest to newest: ${rounds.map((r) => `${r.date} ${r.printed}`).join(', ')}`}>
        {ticks.map((t) => (
          <g key={t}>
            <line x1={L} x2={W} y1={y(t)} y2={y(t)} className={t === 0 ? 'ch-pins__par' : 'ch-pins__grid'} />
            <text x={0} y={y(t) + 4}>
              {t === 0 ? 'Par' : t > 0 ? `+${t}` : `${MINUS}${-t}`}
            </text>
          </g>
        ))}
        {halves.map((five, i) => {
          const at = y(meanOf(five));
          const [from, to] = [L + i * 5 * step + 4, L + (i + 1) * 5 * step - 4];
          return (
            <g key={i} className={'ch-pins__five' + (i === 1 ? ' is-new' : '')}>
              <line x1={from} x2={to} y1={at} y2={at} />
            </g>
          );
        })}
        {rounds.map((r, i) => (
          <g key={r.id} className={'ch-pins__pin' + (r.toPar < 0 ? ' is-under' : '') + (i === last ? ' is-new' : '')}>
            <line x1={x(i)} x2={x(i)} y1={y(0)} y2={y(r.toPar)} />
            <circle cx={x(i)} cy={y(r.toPar)} r={i === last ? 5 : 4} />
          </g>
        ))}
        <text x={L} y={H - 4}>
          {rounds[0]?.date}
        </text>
        {last > 0 && (
          <text x={W} y={H - 4} textAnchor="end">
            {rounds[last]?.date}
          </text>
        )}
      </svg>
    </div>
  );
}
