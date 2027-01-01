'use client';

import { LIVE_COPY } from '../../live/copy';
import { paceOf, resultsOf, roundSoFar } from '../../live/insights';
import { orderedHoles, toParText, toParWords, type LiveLane } from '../../live/model';
import { formatClock } from '../../lib/dates';
import { plural } from '../../lib/plural';
import { useChClockText } from '../../lib/use-clock';
import { useHydrated } from '../../lib/use-hydrated';
import { ChartText } from '../../ui/charts/ChartText';
import { useChartWidth } from '../../ui/charts/use-chart-width';

/**
 * A round so far (CH-16632): to par after every hole played, in the order played. Under par is up, as a leaderboard is read. The
 * axis is whole shots, the line along even par is the one drawn darker, and the last hole carries its figure.
 */
const H = 148;
const PAD = { left: 30, right: 30, top: 14, bottom: 24 } as const;

/** Whole-shot gridlines from the best to the worst the round has been, never more than five. */
function ticksOf(values: readonly number[]): number[] {
  const lo = Math.min(0, ...values);
  const hi = Math.max(0, ...values, lo + 2);
  const step = Math.max(1, Math.ceil((hi - lo) / 4));
  const from = Math.floor(lo / step) * step;
  const out: number[] = [];
  for (let v = from; ; v += step) {
    out.push(v);
    if (v >= hi) return out;
  }
}

export function RoundLine({ lane }: { lane: LiveLane }) {
  const pts = roundSoFar(lane);
  const [ref, w] = useChartWidth(320, { min: 220, max: 720 });
  if (pts.length < 3) return null;
  const ticks = ticksOf(pts.map((p) => p.toPar));
  const lo = ticks[0]!;
  const hi = ticks.at(-1)!;
  const slots = Math.max(pts.length, lane.holesPlanned);
  const x = (i: number) => PAD.left + (i / (slots - 1)) * (w - PAD.left - PAD.right);
  const y = (v: number) => PAD.top + ((v - lo) / (hi - lo)) * (H - PAD.top - PAD.bottom);
  const last = pts.at(-1)!;
  const end = pts.length - 1;
  const r = resultsOf(lane);
  // The last hole still to play closes the axis, so the line shows how much of the round is left.
  const final = orderedHoles(lane).at(-1)?.n;
  const best = pts.reduce((a, p) => (p.toPar < a.toPar ? p : a));
  // First, every third, and always the last hole's own number.
  const labelled = pts.map((_, i) => i).filter((i) => i === end || (i % 3 === 0 && end - i >= 2));
  return (
    <section className="ch-lv-rl" aria-label={LIVE_COPY.roundTitle} data-ch-code="CH-16632">
      <h3>{LIVE_COPY.roundTitle}</h3>
      <p className="ch-lv-note">{LIVE_COPY.roundMix(r)}</p>
      <div ref={ref} className="ch-lv-rl__box">
        <svg viewBox={`0 0 ${w} ${H}`} width="100%" role="img" aria-label={`${toParWords(last.toPar)} after ${plural(pts.length, 'hole')}. Best was ${toParWords(best.toPar)}, after hole ${best.n}.`}>
          {ticks.map((t) => (
            <g key={t} className="ch-lv-rl__tick">
              <line className={t === 0 ? 'ch-br-ref' : undefined} x1={PAD.left} x2={w - PAD.right} y1={y(t)} y2={y(t)} />
              <ChartText size={12} x={PAD.left - 8} y={y(t) + 4} textAnchor="end">
                {toParText(t)}
              </ChartText>
            </g>
          ))}
          {labelled.map((i) => (
            <ChartText key={i} size={12} className="ch-lv-rl__hole" x={x(i)} y={H - 6} textAnchor="middle">
              {pts[i]!.n}
            </ChartText>
          ))}
          {final != null && slots - 1 - end >= 2 && (
            <ChartText size={12} className="ch-lv-rl__hole" x={x(slots - 1)} y={H - 6} textAnchor="middle">
              {final}
            </ChartText>
          )}
          <path className="ch-lv-rl__line" d={pts.map((p, i) => `${i ? 'L' : 'M'}${Math.round(x(i))} ${Math.round(y(p.toPar))}`).join('')} />
          {pts.slice(0, -1).map((p, i) => {
            const d = p.toPar - (pts[i - 1]?.toPar ?? 0);
            return d === 0 ? null : <circle key={p.n} className="ch-lv-rl__dot" data-side={d < 0 ? 'under' : 'over'} cx={x(i)} cy={y(p.toPar)} r={3} />;
          })}
          <circle className="ch-lv-rl__last" cx={x(end)} cy={y(last.toPar)} r={5} />
          <ChartText size={14} className="ch-lv-rl__now" x={x(end) + 10} y={y(last.toPar) + 5}>
            {toParText(last.toPar)}
          </ChartText>
        </svg>
      </div>
    </section>
  );
}

/** When the round began, its pace and when it should be in (CH-16633): only from a round scored as it was played. */
export function PaceLine({ lane, now }: { lane: LiveLane; now: number | null }) {
  const text = useChClockText();
  const on = useHydrated();
  const pace = now == null || !on ? null : paceOf(lane, now);
  if (!pace || !lane.startedAt) return null;
  const clock = (at: number | string) => text(formatClock(at));
  return (
    <p className="ch-lv-note" data-ch-code="CH-16633">
      {LIVE_COPY.pace(clock(lane.startedAt), pace.minutes, pace.inAt == null ? null : clock(Math.round(pace.inAt / 300_000) * 300_000))}
    </p>
  );
}
