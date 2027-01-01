'use client';

import { useState, type CSSProperties, type KeyboardEvent, type MouseEvent } from 'react';
import { avgToPar } from '../../data/course-page-shape';
import { gappedPath } from '../../lib/chart';
import { formatFixed, formatToPar } from '../../lib/format';
import { haptic } from '../../lib/haptics';
import { useGlide } from '../../lib/motion-glide';
import { useChPhone } from '../../lib/use-phone';
import { Segmented } from '../../ui/Segmented';
import { PieceCard } from './PieceCard';
import { flowGeometry, flowKeyStep } from './RoundZones';

/**
 * The round here (design A, 31 Dec 2026): the player's average running score to par after each hole across their full rounds
 * here, over the usual spread from five rounds. The switch draws the best or the last round in its place. It is a slider
 * over the holes, synced with the bars in the masthead. A new window glides the lines and the band to their new places
 * (useGlide: the scale moves with the window, so the drawn places glide, not the data); a line chosen fades in (CSS).
 */

const HOLES = 18;
/** Two words at the chart's edge closer than this share of its height would touch. */
const CLEAR = 7;
/** The holes named under the chart. */
const AXIS = [1, 6, 9, 12, 15, 18] as const;

const spoken = (v: number) => (Math.abs(v) < 0.05 ? 'level' : `${v > 0 ? 'plus' : 'minus'} ${formatFixed(Math.abs(v), 1)}`);

/** "Hole 14, average plus 1.9 through 14", and with the best on, "…, best here plus 1 through 14". */
export function arcValueText(n: number, mean: number, best: number | null): string {
  return `Hole ${n}, average ${spoken(mean)} through ${n}${best == null ? '' : `, best here ${spoken(best)} through ${n}`}`;
}

type Line = 'average' | 'best' | 'last';

export function CourseArc({ arc, lines, selected, onSelect }: {
  arc: { mean: number[]; sd: number[] | null; rounds: number };
  lines: { best: { cum: number[]; score: number } | null; last: { cum: number[]; score: number } | null };
  selected: number;
  onSelect: (n: number) => void;
}) {
  const phone = useChPhone();
  const [asked, setAsked] = useState<Line>('average');
  // The hole's marker shows once the reader has used the chart; until then the bars above say which hole is chosen.
  const [used, setUsed] = useState(false);
  const show: Line = (asked === 'best' && lines.best) || (asked === 'last' && lines.last) ? asked : 'average';
  const { mean, sd } = arc;
  const { best, last } = lines;
  // One scale for every line it can draw, so choosing one never moves the others.
  const all = [...mean, ...(sd ? mean.flatMap((v, i) => [v - sd[i]!, v + sd[i]!]) : []), ...(best?.cum ?? []), ...(last?.cum ?? []), 0];
  const { x, y } = flowGeometry({ x0: 0, x1: 100, top: 0, height: 100, holes: HOLES, lo: Math.min(...all), hi: Math.max(...all, Math.min(...all) + 1) });
  // What is drawn, in one array: the average, the band's two edges, the best, the last.
  const parts = [mean, sd ? mean.map((v, i) => v - sd[i]!) : [], sd ? mean.map((v, i) => v + sd[i]!) : [], best?.cum ?? [], last?.cum ?? []];
  const ys = useGlide([y(0), ...parts.flat().map(y)]) as number[];
  let from = 1;
  const [meanY, lowY, highY, bestY, lastY] = parts.map((p) => ys.slice(from, (from += p.length))) as [number[], number[], number[], number[], number[]];
  // Straight segments hole to hole (CH-15): a curve drew running scores between holes that were never measured.
  const path = (vals: readonly number[]) => gappedPath(vals, (i) => x(i + 1), (v) => v);
  const edge = (vals: readonly number[]) => vals.map((v, i) => `${x(i + 1)},${v}`);
  const shown = show === 'best' ? { cum: best!.cum, at: bestY } : show === 'last' ? { cum: last!.cum, at: lastY } : { cum: mean, at: meanY };
  const end = shown.cum[HOLES - 1]!;
  const par = Math.abs(shown.at[HOLES - 1]! - ys[0]!) > CLEAR;
  // The best and the last stay behind the average as thin lines, named where there is room.
  const quiet: { key: 'best' | 'last'; at: number[]; named: boolean }[] = [];
  const taken = [shown.at[HOLES - 1]!, ...(par ? [ys[0]!] : [])];
  for (const q of [{ key: 'best' as const, at: best ? bestY : null }, { key: 'last' as const, at: last ? lastY : null }]) {
    if (!q.at || q.key === show) continue;
    const y18 = q.at[HOLES - 1]!;
    const named = taken.every((t) => Math.abs(t - y18) > CLEAR);
    if (named) taken.push(y18);
    quiet.push({ key: q.key, at: q.at, named });
  }
  const i = selected - 1;
  const pick = (n: number) => {
    setUsed(true);
    if (n !== selected) onSelect(n);
  };
  const onKey = (e: KeyboardEvent) => {
    const to = flowKeyStep(e.key, i, HOLES);
    if (to == null) return;
    e.preventDefault();
    pick(to + 1);
  };
  const onClick = (e: MouseEvent<HTMLElement>) => {
    const r = e.currentTarget.querySelector('svg')!.getBoundingClientRect();
    if (!r.width) return;
    haptic('select');
    pick(Math.max(1, Math.min(HOLES, Math.round(((e.clientX - r.left) / r.width) * (HOLES - 1)) + 1)));
  };
  const at = (left: number, top: number) => ({ '--ch-carc-x': `${left}%`, '--ch-carc-y': `${top}%` }) as CSSProperties;
  const options = [
    { value: 'average' as const, label: 'Average' },
    ...(best ? [{ value: 'best' as const, label: `Best, ${best.score}`, data: { 'data-ctl': 'CTL-P011-016' } }] : []),
    ...(last ? [{ value: 'last' as const, label: `Last, ${last.score}`, data: { 'data-ctl': 'CTL-P011-017' } }] : []),
  ];
  return (
    <PieceCard className="ch-carc-card" title="The round here" sub={`Average running score, ${arc.rounds} rounds. ${sd ? 'The band is the usual spread.' : 'Spread shows from 5 rounds.'}`}>
      <div
        data-ctl="CTL-P011-015"
        className={'ch-carc' + (used ? ' is-used' : '')}
        role="slider"
        tabIndex={0}
        aria-label="Average running score to par"
        aria-valuemin={1}
        aria-valuemax={HOLES}
        aria-valuenow={selected}
        aria-valuetext={arcValueText(selected, mean[i]!, show === 'best' ? best!.cum[i]! : null)}
        onKeyDown={onKey}
        onClick={onClick}
      >
        <div className="ch-carc__plot" aria-hidden="true">
          <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="ch-carc__svg">
            {sd && <polygon className="ch-carc__band" points={[...edge(lowY), ...edge(highY).reverse()].join(' ')} />}
            <line className="ch-carc__par" x1={0} x2={100} y1={ys[0]} y2={ys[0]} />
            {quiet.map((q) => (
              <path key={q.key} className={`ch-carc__quiet is-${q.key}`} d={path(q.at)} />
            ))}
            <path className={'ch-carc__mean ch-carc__ov' + (show === 'average' ? '' : ' is-off')} d={path(meanY)} />
            {best && <path className={'ch-carc__best ch-carc__ov' + (show === 'best' ? '' : ' is-off')} d={path(bestY)} />}
            {last && <path className={'ch-carc__last ch-carc__ov' + (show === 'last' ? '' : ' is-off')} d={path(lastY)} />}
          </svg>
          <span className="ch-carc__at" style={at(x(selected), shown.at[i]!)} />
          {/* The end's own label stands clear of "Par" when the round finished close to it. */}
          {quiet.map(
            (q) =>
              q.named && (
                <span key={q.key} className="ch-carc__lab" style={at(100, q.at[HOLES - 1]!)}>
                  {q.key === 'best' ? 'Best' : 'Last'}
                </span>
              ),
          )}
          {par && (
            <span className="ch-carc__lab" style={at(100, ys[0]!)}>
              Par
            </span>
          )}
          <span className="ch-carc__lab is-end ch-num" style={at(100, shown.at[HOLES - 1]!)}>
            {show === 'average' ? avgToPar(end) : formatToPar(end)}
          </span>
          {AXIS.map((n) => (
            <span key={n} className="ch-carc__n ch-num" style={at(x(n), 100)}>
              {n}
            </span>
          ))}
        </div>
      </div>
      {options.length > 1 && (
        <div className="ch-carc__pick ch-br-seg">
          <Segmented label="Which line" block={phone} value={show} onChange={setAsked} options={options} />
        </div>
      )}
    </PieceCard>
  );
}
