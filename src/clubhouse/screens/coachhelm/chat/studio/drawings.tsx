'use client';

import { useRef, useState, type CSSProperties } from 'react';
import { haptic } from '../../../../lib/haptics';
import { useChartWidth } from '../../../../ui/charts/use-chart-width';
import { fewCount, fewKey } from '../../../../lib/few-sample';
import { changeTone, formatFixed, formatToPar } from '../../../../lib/format';
import { formatValue, type AskEvidence } from '../../../../data/coachhelm-chat-thread';
import { ChartTable } from '../../../../ui/charts/ChartTable';
import { linePath, lineY } from '../../../../ui/charts/Line';
import { sampleSd } from '../../../../lib/stats-signal';
import { AskKey, type AskTarget } from './ask';
import { askAboutWords } from './ask-words';
import type { StudioLeg } from './types';

/**
 * The studio's two drawings, in the chat's approved look (LOOK.md, "A. The yardage book"; the owner's sheet is drawn by
 * the look study of Nov 2026, since removed, and the hole here is that drawing, path for path).
 *
 *   HolePlan     the hole in plan, tee to green, each part of the game a station on it and, on the same x, a stem above
 *                the baseline for strokes gained or below it for strokes lost. Position on one scale, labelled at the
 *                mark, no legend and no track.
 *   RuledTrend   one measure round by round: ink on ruled paper, the first and the last round named.
 *
 * Label sizes are in drawing units (the drawing is 318 wide and scales with its column, capped by the stylesheet).
 * Neither moves on its own; `drawIn` only marks the trend's path for the live answer's draw (CoachComposition).
 */

/* ---------------------------------------------------------------- the hole */

/** Where on the hole each part of the game is played, in drawing units. */
const STATIONS = { tee: { x: 30, y: 92 }, approach: { x: 123, y: 78 }, around: { x: 222, y: 62 }, putting: { x: 280, y: 45 } } as const;
export type Station = keyof typeof STATIONS;
const STATION_NAME: Record<Station, readonly string[]> = { tee: ['Off the tee'], approach: ['Approach'], around: ['Around', 'the green'], putting: ['Putting'] };
const ORDER: readonly Station[] = ['tee', 'approach', 'around', 'putting'];

const SPINE = 'M30 92C78 104 112 88 142 66S216 30 276 42';
const FAIRWAY = 'M66 97C96 96 120 84 142 66S190 42 218 40';
const TREES: ReadonlyArray<readonly [number, number, number]> = [
  [78, 54, 6.5],
  [91, 45, 5],
  [66, 46, 4.5],
  [184, 92, 6.5],
  [198, 99, 5],
  [171, 101, 4.5],
];

/** The part of the game a leg is, from its metric id and its label; null for a leg that is not one of the four (a total, tee to green). */
export function stationOf(leg: Pick<StudioLeg, 'key' | 'label'>): Station | null {
  const s = `${leg.key} ${leg.label}`.toLowerCase().replace(/[_-]+/g, ' ');
  if (/\btotal\b|tee to green/.test(s)) return null;
  if (/putt/.test(s)) return 'putting';
  if (/around|short game|\barg\b/.test(s)) return 'around';
  if (/approach|\bapp\b/.test(s)) return 'approach';
  if (/\btee\b|\bott\b|driv/.test(s)) return 'tee';
  return null;
}

/** The legs on their stations, tee to green, when every leg is one of the four parts and none is named twice; else null, and the legs are drawn as rows. */
export function onTheHole(legs: readonly StudioLeg[]): Array<{ at: Station; leg: StudioLeg }> | null {
  if (legs.length < 2) return null;
  const placed = new Map<Station, StudioLeg>();
  for (const leg of legs) {
    const at = stationOf(leg);
    if (!at || placed.has(at)) return null;
    placed.set(at, leg);
  }
  return ORDER.flatMap((at) => (placed.has(at) ? [{ at, leg: placed.get(at)! }] : []));
}

/** The question a leg's key types: "Ask about strokes gained around the green, −0.4". Its label can already say strokes gained, or its short form; the question says it once. */
export function legQuestion(leg: Pick<StudioLeg, 'key' | 'label' | 'display'>): string {
  const at = stationOf(leg);
  const part = at ? STATION_NAME[at].join(' ') : leg.label.replace(/^\s*(?:strokes gained|sg)\b[\s:·,-]*/i, '');
  return askAboutWords(`strokes gained${part ? ` ${part.toLowerCase()}` : ''}, ${leg.display}`);
}

/** The names end here; the soundings start under it. */
const NAMES_END = 152;
/** A stroke in drawing units, as the sheet draws it, and the longest stem the drawing gives room for. */
const PER_STROKE = 54;
const LONGEST = 70;

/** "Approach: loses 0.9 strokes a round, over 8 rounds", for a screen reader: the sign said in words, the minus sign never read as a hyphen. */
function legSaid(leg: StudioLeg): string {
  const tone = changeTone(leg.value, false, 1);
  const n = formatFixed(Math.abs(leg.value), 1);
  const said = tone === 'is-gain' ? `gains ${n} strokes a round` : tone === 'is-loss' ? `loses ${n} strokes a round` : 'is even with the baseline';
  return `${leg.label}: ${said}${leg.sample ? `, ${leg.sample}` : ''}`;
}

export function HolePlan({ placed, target, baseline, highlight = null }: { placed: ReadonlyArray<{ at: Station; leg: StudioLeg }>; target: AskTarget; /** What zero is: "Baseline". */ baseline: string; /** The leg the answer is about. */ highlight?: string | null }) {
  const values = placed.map((p) => p.leg.value);
  const up = Math.max(0, ...values);
  const down = Math.max(0, ...values.map((v) => -v));
  const k = Math.min(PER_STROKE, LONGEST / Math.max(up, down, 0.1));
  // Room over the baseline for the tallest gain and its figure; the sheet's own baseline (186) when the gain is its 0.2.
  const zero = Math.max(170, Math.round(NAMES_END + 23 + (placed.some(({ leg }) => leg.few && leg.value >= 0) ? 18 : 0) + up * k));
  // A part that rests on too few rounds prints its count past its figure, on the side the stem points.
  const thin = placed.some(({ leg }) => leg.few && leg.value < 0) ? 14 : 0;
  const height = Math.round(Math.max(zero + 24, zero + down * k + 26 + thin));
  const tee = placed.find((p) => p.at === 'tee');
  // The baseline's name sits at the left, on the side of the line the tee's stem is not.
  const nameAbove = !!tee && changeTone(tee.leg.value, false, 1) === 'is-loss';
  return (
    <div className="ch-aks-hole" role="group" aria-label="Strokes gained from tee to green">
      <svg className="ch-aks-hole__svg" viewBox={`-2 0 322 ${height}`} aria-hidden="true" focusable="false">
        {/* The hole in plan, as a yardage book draws it: rough, fairway, the green and its fringe, sand, trees, the tee and the pin. */}
        <path className="ch-aks-hole__rough is-edge" d={SPINE} />
        <path className="ch-aks-hole__rough" d={SPINE} />
        <path className="ch-aks-hole__fairway is-edge" d={FAIRWAY} />
        <path className="ch-aks-hole__fairway" d={FAIRWAY} />
        <ellipse className="ch-aks-hole__fringe" cx="276" cy="42" rx="37" ry="28" />
        <ellipse className="ch-aks-hole__green" cx="276" cy="42" rx="30" ry="21.5" />
        <ellipse className="ch-aks-hole__sand" cx="100" cy="70" rx="9" ry="5" transform="rotate(-20 100 70)" />
        <ellipse className="ch-aks-hole__sand" cx="234" cy="76" rx="10.5" ry="5.5" transform="rotate(-26 234 76)" />
        <ellipse className="ch-aks-hole__sand" cx="243" cy="19" rx="8.5" ry="4.5" transform="rotate(20 243 19)" />
        {TREES.map(([cx, cy, r]) => (
          <circle key={`${cx}-${cy}`} className="ch-aks-hole__tree" cx={cx} cy={cy} r={r} />
        ))}
        <rect className="ch-aks-hole__tee" x="20" y="86" width="20" height="12" rx="2" transform="rotate(10 30 92)" />
        <path className="ch-aks-hole__line" d="M30 92C78 104 112 88 142 66S216 30 290 37" />
        <path className="ch-aks-hole__pole" d="M290 37V15" />
        <path className="ch-aks-hole__flag" d="M290 15l11.5 4.2-11.5 4.2z" />
        <ellipse className="ch-aks-hole__cup" cx="290" cy="37" rx="2.2" ry="1.1" />

        {/* The soundings: one stem per part of the game, on the plan's own axis. Above the baseline it gains, below it loses. */}
        <path className="ch-aks-hole__zero" d={`M0 ${zero}H318`} />
        <text className="ch-aks-hole__base" x="0" y={nameAbove ? zero - 6 : zero + 15}>
          {baseline}
        </text>
        {placed.map(({ at, leg }) => {
          const p = STATIONS[at];
          const tone = changeTone(leg.value, false, 1);
          const end = tone ? zero - leg.value * k : zero;
          const name = STATION_NAME[at];
          const nameX = at === 'tee' ? 8 : p.x;
          return (
            <g key={at} className={'ch-aks-hole__part' + (tone ? ` ${tone}` : '') + (highlight === leg.key ? ' is-on' : '') + (leg.few ? ' is-few' : '')}>
              <circle className="ch-aks-hole__station" cx={p.x} cy={p.y} r="3.5" />
              <path className="ch-aks-hole__lead" d={`M${p.x} ${p.y + 7}V${name.length > 1 ? 121 : 135}`} />
              <text className="ch-aks-hole__name" x={nameX} y={name.length > 1 ? 134 : 148} textAnchor={at === 'tee' ? 'start' : 'middle'}>
                {name.map((line, i) => (
                  <tspan key={line} x={nameX} dy={i === 0 ? 0 : 14}>
                    {line}
                  </tspan>
                ))}
              </text>
              {tone && <path className="ch-aks-hole__stem" d={`M${p.x} ${zero}V${end}`} />}
              <circle className="ch-aks-hole__end" cx={p.x} cy={end} r="4" />
              <text className="ch-num ch-aks-hole__value" x={p.x} y={tone === 'is-loss' ? end + 19 : end - 9} textAnchor="middle">
                {leg.display}
              </text>
              {leg.few && leg.sample && (
                <text className="ch-num ch-aks-ruled__n" x={p.x} y={tone === 'is-loss' ? end + 33 : end - 25} textAnchor="middle">
                  {leg.sample.replace(/^(?:over|from) /, '')}
                </text>
              )}
            </g>
          );
        })}
      </svg>
      {/* The same figures as words, in tee-to-green order: what a screen reader reads, and the keys a tap asks with. */}
      <ul className="ch-aks-hole__keys">
        {placed.map(({ at, leg }) => (
          <li key={at} style={{ left: `${((STATIONS[at].x + 2) / 322) * 100}%` }}>
            <AskKey target={target} id={leg.key} className="ch-aks-hole__key" words={legQuestion(leg)}>
              <span className="ch-sr-only">{legSaid(leg)}</span>
            </AskKey>
          </li>
        ))}
      </ul>
    </div>
  );
}

/* ---------------------------------------------------------------- the trend */

type TrendBlock = Extract<AskEvidence, { kind: 'trend' }>;

/** The paper's width before it is measured (the drawing it always was); once measured it is the column's own width in pixels. */
const DEFAULT_W = 318;
const LEFT = 40;
const TOP = 30;
/** The rules' own depth, and the room under them for the dates. Paper across a desktop card is deeper, or the same rounds would read as a flat line. */
const plotDepth = (W: number) => (W >= 520 ? 176 : 154);
const FOOT = 38;

/** The finest round step that rules the span in seven lines or fewer, and the rules the span runs between. */
export function ruledSpan(lo: number, hi: number): { step: number; from: number; to: number } {
  const span = (step: number) => ({ step, from: Math.floor(lo / step + 1e-9) * step, to: Math.ceil(hi / step - 1e-9) * step });
  for (const step of [0.5, 1, 2, 5, 10, 20, 25, 50, 100]) {
    const s = span(step);
    if (Math.round((s.to - s.from) / step) + 1 <= 7) return s;
  }
  const step = 10 ** Math.ceil(Math.log10((hi - lo) / 6));
  return span(step);
}

/** How a trend prints a value: a to-par score signed with E for even, anything else in its unit. */
export function trendFormat(block: Pick<TrendBlock, 'toPar' | 'unit'>): (v: number) => string {
  return (v) => (block.toPar ? formatToPar(v, Number.isInteger(v) ? 0 : 1) : formatValue(v, block.unit));
}

/** The reference in words, for the section's head: "Average +2". */
export function trendReference(block: TrendBlock): string | null {
  const ref = block.reference;
  if (!ref) return null;
  return ref.label.startsWith('Team') ? ref.label : `${ref.label} ${trendFormat(block)(ref.value)}`;
}

/**
 * Whether the newest round sits clearly on the good or the wrong side of the reference, for a measure whose direction is known:
 * green or amber on the last point, never red. One round is noisy (stats and charts audit 2026-11-15, CH-24), so the point is
 * coloured only when it sits further from the reference than the shown rounds usually spread (one standard deviation of them, from
 * three rounds); inside that, an unknown direction, or level with it: plain ink.
 */
export function trendTone(block: TrendBlock): '' | 'is-gain' | 'is-loss' {
  const ref = block.reference;
  const values = block.points.map((p) => p.value);
  const last = values[values.length - 1];
  // A newest round that rests on too few to read is not good or bad news.
  if (!ref || !block.goodDirection || last == null || values.length < 3 || block.points[values.length - 1]!.few) return '';
  const spread = sampleSd(values) ?? 0;
  if (Math.abs(last - ref.value) <= spread) return '';
  return (block.goodDirection === 'up' ? last > ref.value : last < ref.value) ? 'is-gain' : 'is-loss';
}

/** The round under a pointer at `px` across a plot `left` to `right` holding `n` rounds: the nearest one, clamped. */
export function roundAt(px: number, left: number, right: number, n: number): number {
  if (n <= 1) return 0;
  const t = (px - left) / Math.max(1, right - left);
  return Math.max(0, Math.min(n - 1, Math.round(t * (n - 1))));
}

/**
 * Where the newest round's figure goes: left of its point, on the side its line does not come from. Where the line before it runs
 * through that place (rounds a few pixels apart), clear over the highest of it, or under the lowest where the paper has no room.
 * `y` is each round's height on the paper, `at` its place across, `wide` the figure's own width.
 */
export function lastFigure({ x, y, at, wide, above }: { x: number; y: readonly number[]; at: (i: number) => number; wide: number; above: boolean }): { x: number; y: number } {
  const last = y.length - 1;
  const base = above ? y[last]! - 3 : y[last]! + 14;
  const from = x - 14 - wide;
  // The rounds behind the figure, and the one before them: the line between those two crosses its left edge.
  const behind = y.filter((_, i) => i < last && at(i + 1) > from && (i + 1 < last || at(i) > from));
  const hit = behind.some((v) => v > base - 24 && v < base + 8);
  if (!hit) return { x: x - 10, y: base };
  const top = Math.min(y[last]!, ...behind) - 14;
  return { x: x + 10, y: top >= 18 ? top : Math.max(y[last]!, ...behind) + 28 };
}

/**
 * One measure round by round, ink on ruled paper, drawn at the column's real width so every label prints at its type size
 * (useChartWidth). The reference the head names (the average, or a benchmark the read carried) is the one dashed rule, with
 * no words on it (DESIGN_LANGUAGE S2.2: the mean is an unlabelled dashed line named in the legend, here the head).
 *
 * A round is read by touching or pointing at the line: a hairline drops to the nearest round and its date and figure print
 * at the top of the paper, the way a finger runs along a column of a yardage book. The keyboard does the same with the
 * arrow keys (a slider over the rounds), and a screen reader still has every round in the table under it.
 *
 * A round that rests on too few to read (lib/few-sample.ts) is a hollow point with its count beside it, reached by a dashed line, and
 * the key under the paper says what hollow means: a fall to 0% on two putts looks like what it is.
 *
 * One round is not a trend: it is said as its figure and its date, with what a line needs.
 */
export function RuledTrend({ block, drawIn = false }: { block: TrendBlock; drawIn?: boolean }) {
  const fmt = trendFormat(block);
  const values = block.points.map((p) => p.value);
  const n = values.length;
  const [box, W] = useChartWidth(DEFAULT_W, { min: 240, max: 960 });
  const [at, setAt] = useState<number | null>(null);
  const ticked = useRef<number | null>(null);
  if (n === 0) return null;
  const down = block.goodDirection === 'down';
  const thin = block.points.filter((p) => p.few).length;
  const summary = `${block.summary}${down ? ' Lower is better.' : ''}${thin > 0 && n > 1 ? ` ${thin} of them rest on too few to read.` : ''}`;
  if (n === 1) {
    const only = block.points[0]!;
    return (
      <div className="ch-aks-ruled is-one">
        <p className="ch-aks-ruled__one" role="img" aria-label={summary}>
          <b className="ch-num">{fmt(only.value)}</b>
          <span className="ch-num">{only.label}</span>
        </p>
        <p className="ch-aks-ruled__need">One round so far. A line needs at least two to draw.</p>
        <ChartTable caption={block.table.caption} columns={block.table.columns} rows={block.table.rows} />
      </div>
    );
  }
  const right = W - 19;
  const PLOT_H = plotDepth(W);
  const H = TOP + PLOT_H + FOOT;
  // The paper is ruled around the figures and the reference: a line is read by its position between named rules, not from a zero.
  const ref = block.reference;
  const span = ref ? [...values, ref.value] : values;
  let lo = Math.min(...span);
  let hi = Math.max(...span);
  if (hi === lo) {
    hi += 1;
    lo -= 1;
  }
  // The ruled lines are round numbers, and the paper runs from the rule at or under the figures to the one at or over them.
  const { step, from, to } = ruledSpan(lo, hi);
  const lines: number[] = [];
  for (let v = from; v <= to + 1e-9; v += step) lines.push(Math.round(v * 100) / 100);
  // Every other rule is named and solid; the ones between are dotted. With three or fewer, each is named.
  const named = (v: number) => lines.length <= 3 || Math.round(v / step) % 2 === 0;
  // A lower-is-better measure (a score, putts) is drawn with lower values higher, so better is always up.
  const y = lineY([from, to], TOP, PLOT_H, down);
  const x = (i: number) => LEFT + (i / (n - 1)) * (right - LEFT);
  const last = n - 1;
  const tone = trendTone(block);
  // The first figure goes under its point unless the line leaves downward; the last goes left of its point, on the side the line does not come from.
  const firstBelow = y(values[1]!) <= y(values[0]!);
  const lastAbove = y(values[last - 1]!) >= y(values[last]!);
  // Where rounds stand close together the points before the last run under that place: its figure then goes clear over them, or under where the paper has no room.
  const lastSpot = lastFigure({ x: x(last), y: values.map(y), at: x, wide: fmt(values[last]!).length * 13 + (block.points[last]!.few ? 40 : 0), above: lastAbove });
  // The dates between the first and the last: every round's where each has the room, else the middle one's on wide paper.
  const between = n > 2 && (right - LEFT) / last >= 84 ? values.map((_, i) => i).slice(1, -1) : W >= 440 && n >= 5 ? [Math.round(last / 2)] : [];
  const point = (clientX: number, el: Element, pointerType: string) => {
    const r = el.getBoundingClientRect();
    if (!(r.width > 0)) return;
    const next = roundAt(((clientX - r.left) / r.width) * W, LEFT, right, n);
    // A finger scrubbing ticks once at each new point (RD-010, haptics); a mouse never does.
    if (pointerType !== 'mouse' && next !== ticked.current) haptic('select');
    ticked.current = next;
    setAt(next);
  };
  const inspected = at === null ? null : block.points[at] ?? null;
  const rate = block.unit === 'percent';
  const countOf = (i: number) => fewCount(values[i]!, block.points[i]!.n, rate);
  const isThin = (i: number) => !!block.points[i]!.few;
  // The line runs solid between rounds that can be read, and dashed to and from one that cannot.
  const runs = thin === 0 ? null : values.slice(1).map((_, i) => ({ d: linePath([values[i]!, values[i + 1]!], (k) => x(i + k), y), thin: isThin(i) || isThin(i + 1) }));
  // A count is printed where a round has room for one; every count is in the reading, the title and the table regardless.
  const counted = (right - LEFT) / (n - 1) >= 34;
  // On the open side of its point: under a low one, over a high one.
  const countBelow = (i: number) => y(values[i]!) >= (y(values[i - 1]!) + y(values[i + 1]!)) / 2;
  return (
    <div className={'ch-aks-ruled' + (tone ? ` ${tone}` : '')} data-draw={drawIn ? '' : undefined} data-reading={inspected ? '' : undefined} ref={box}>
      <div className="ch-aks-ruled__plate">
        <svg className="ch-aks-ruled__svg" viewBox={`0 0 ${W} ${H}`} width={W} height={H} role="img" aria-label={summary} focusable="false">
          {lines.map((v) => (
            <path key={v} className={'ch-aks-ruled__rule' + (named(v) ? '' : ' is-minor')} d={`M24 ${Math.round(y(v) * 10) / 10}H${W}`} />
          ))}
          {lines.filter(named).map((v) => (
            <text key={v} className="ch-num ch-aks-ruled__axis" x="0" y={y(v) + 4}>
              {fmt(v)}
            </text>
          ))}
          {ref && <path className="ch-aks-ruled__mean" d={`M${LEFT - 8} ${Math.round(y(ref.value) * 10) / 10}H${right + 8}`} />}
          {inspected && <path className="ch-aks-ruled__guide" d={`M${x(at!)} ${TOP - 6}V${TOP + PLOT_H + 6}`} />}
          <path className="ch-aks-ruled__path" d={runs ? runs.filter((r) => !r.thin).map((r) => r.d).join(' ') : linePath(values, x, y)} {...(drawIn ? { pathLength: 1 } : {})} />
          {runs && <path className="ch-aks-ruled__path is-few" d={runs.filter((r) => r.thin).map((r) => r.d).join(' ')} />}
          {block.points.map((p, i) =>
            // A long run keeps its line and its newest round; a point for every round would be a second, dotted line.
            n > 24 && i !== last && i !== at ? null : (
              <circle key={`${p.label}-${i}`} className={'ch-aks-ruled__pt' + (p.few ? ' is-few' : '') + (i === last ? ' is-last' : '') + (i === at ? ' is-on' : '')} cx={x(i)} cy={y(p.value)} r={i === at ? 4.5 : 4}>
                <title>{`${p.label}: ${fmt(p.value)}${p.few ? `, ${countOf(i)}` : ''}`}</title>
              </circle>
            ),
          )}
          {counted &&
            block.points.map((p, i) =>
              !p.few || i === 0 || i === last ? null : (
                <text key={`n-${p.label}-${i}`} className="ch-num ch-aks-ruled__n" x={x(i)} y={countBelow(i) ? y(p.value) + 17 : y(p.value) - 9} textAnchor="middle">
                  {countOf(i)}
                </text>
              ),
            )}
          {/* With its count beside it the figure starts at its point: centred, the two ran back over the rules' own names. */}
          <text className="ch-num ch-aks-ruled__first" x={isThin(0) ? x(0) - 6 : x(0)} y={firstBelow ? y(values[0]!) + 18 : y(values[0]!) - 9} textAnchor={isThin(0) ? 'start' : 'middle'}>
            {fmt(values[0]!)}
            {isThin(0) && <tspan className="ch-aks-ruled__n" dx="5">{countOf(0)}</tspan>}
          </text>
          <text className="ch-num ch-aks-ruled__last" x={lastSpot.x} y={lastSpot.y} textAnchor="end">
            {isThin(last) && <tspan className="ch-aks-ruled__n">{countOf(last)}</tspan>}
            {isThin(last) ? <tspan dx="5">{fmt(values[last]!)}</tspan> : fmt(values[last]!)}
          </text>
          <text className="ch-num ch-aks-ruled__axis" x={x(0)} y={H - 4} textAnchor="middle">
            {block.points[0]!.label}
          </text>
          {between.map((i) => (
            <text key={`d-${i}`} className="ch-num ch-aks-ruled__axis" x={x(i)} y={H - 4} textAnchor="middle">
              {block.points[i]!.label}
            </text>
          ))}
          <text className="ch-num ch-aks-ruled__axis" x={W} y={H - 4} textAnchor="end">
            {block.points[last]!.label}
          </text>
        </svg>
        {/* The touch layer over the paper: a finger or a pointer reads a round, the arrow keys step through them. A sibling
            of the drawing, not its parent, so the drawing keeps its own name (a slider's children are presentational). */}
        <div data-ctl="CTL-P013-304"
            className="ch-aks-ruled__touch"
          role="slider"
          tabIndex={0}
          aria-label={`${block.title}: read a round`}
          aria-valuemin={1}
          aria-valuemax={n}
          aria-valuenow={(at ?? last) + 1}
          aria-valuetext={`${block.points[at ?? last]!.label}: ${fmt(values[at ?? last]!)}${isThin(at ?? last) ? `, ${countOf(at ?? last)}` : ''}`}
          onPointerDown={(e) => point(e.clientX, e.currentTarget, e.pointerType)}
          onPointerMove={(e) => {
            if (e.pointerType === 'mouse' || e.buttons > 0) point(e.clientX, e.currentTarget, e.pointerType);
          }}
          onPointerLeave={(e) => {
            if (e.pointerType === 'mouse') setAt(null);
          }}
          onBlur={() => setAt(null)}
          onKeyDown={(e) => {
            const from = at ?? last;
            const next = e.key === 'ArrowLeft' || e.key === 'ArrowDown' ? from - 1 : e.key === 'ArrowRight' || e.key === 'ArrowUp' ? from + 1 : e.key === 'Home' ? 0 : e.key === 'End' ? last : e.key === 'Escape' ? null : undefined;
            if (next === undefined) return;
            e.preventDefault();
            setAt(next === null ? null : Math.max(0, Math.min(last, next)));
          }}
        />
        {/* The round under the finger, at the top of the paper; hidden (never removed) between reads, so nothing jumps. */}
        <p className="ch-aks-ruled__read ch-num" aria-hidden="true">
          {inspected && (
            <>
              <span>{inspected.label}</span> <b>{fmt(inspected.value)}</b>
              {inspected.few && <span>{` ${countOf(at!)}`}</span>}
            </>
          )}
        </p>
      </div>
      <FewKey found={block.points.map((p) => p.few)} />
      {/* Every round's figure, for a screen reader that asks for them after the summary (AX-17): the "Table" key's table, kept out of sight. */}
      <ChartTable caption={block.table.caption} columns={block.table.columns} rows={block.table.rows} />
    </div>
  );
}

/* ---------------------------------------------------------------- too few to read */

/** The one line under a chart that says what its hollow marks mean; nothing when every mark is filled. */
export function FewKey({ found }: { found: Parameters<typeof fewKey>[0] }) {
  const words = fewKey(found);
  return words ? (
    <p className="ch-aks-few">
      <svg width="10" height="10" viewBox="-5 -5 10 10" aria-hidden="true" focusable="false">
        <circle r="4" />
      </svg>
      {words}
    </p>
  ) : null;
}

/* ---------------------------------------------------------------- a value as a bar */

/**
 * Where a set of values sits on one axis, as percents of a bar lane: zero's place, and each value's start and end. A set
 * with a value under zero is centred on zero with the largest size either side (gain right, loss left, one scale), so
 * a gain and a loss of the same size are the same length; a set at or over zero runs from zero at the left edge to its
 * largest value, or to `ceiling` (100 for a rate) when one is given. Honest by construction: every bar starts at zero.
 */
export function barAxis(values: readonly number[], ceiling: number | null = null): { zero: number; span: (v: number) => { from: number; to: number } } {
  const finite = values.filter((v) => Number.isFinite(v));
  const signed = finite.some((v) => v < 0);
  const most = Math.max(1e-9, ...finite.map((v) => Math.abs(v)));
  const lo = signed ? -most : 0;
  const hi = signed ? most : Math.max(most, ceiling ?? 0);
  const at = (v: number) => Math.max(0, Math.min(100, ((v - lo) / (hi - lo)) * 100));
  const zero = at(0);
  return {
    zero,
    span: (v) => {
      const p = at(v);
      return { from: Math.round(Math.min(zero, p) * 10) / 10, to: Math.round(Math.max(zero, p) * 10) / 10 };
    },
  };
}

/**
 * A set whose bars from zero would all be nearly the same length (scoring averages of 71 to 76, putts per round): their
 * differences are what is read, so each is a dot on an axis fitted to the set, not a bar. A bar cut short of zero would
 * lie about the sizes; a dot claims only a position. Null when bars read well (a signed set, a rate, a wide spread).
 */
export function dotAxis(values: readonly number[], { signed = false, rate = false }: { signed?: boolean; rate?: boolean } = {}): ((v: number) => number) | null {
  const finite = values.filter((v) => Number.isFinite(v));
  if (signed || rate || finite.length < 2) return null;
  const lo = Math.min(...finite);
  const hi = Math.max(...finite);
  if (!(lo > 0) || lo / hi <= 0.5) return null;
  const pad = Math.max((hi - lo) * 0.08, 1e-9);
  return (v) => Math.round(Math.max(0, Math.min(100, ((v - (lo - pad)) / (hi - lo + 2 * pad)) * 100)) * 10) / 10;
}

/**
 * One value as a bar on its rows' shared axis: ink from zero, no track behind it (LOOK.md, direction A). Gain and loss take
 * their fills; the row the answer is about is set in the primary ink; a figure resting on too small a sample is drawn
 * hollow (CAPABILITIES D6). `zero` draws the axis's zero where the set has values either side of it. `dot` draws the value
 * as a dot at `to` instead (dotAxis).
 */
export function ValueBar({ from, to, zero = null, tone, on = false, hollow = false, dot = false }: { from: number; to: number; zero?: number | null; tone?: 'gain' | 'loss' | null; on?: boolean; hollow?: boolean; dot?: boolean }) {
  return (
    <span className="ch-aks-bar" aria-hidden="true" data-tone={tone ?? undefined} data-on={on ? '' : undefined} data-hollow={hollow ? '' : undefined} data-dot={dot ? '' : undefined} data-ch-grow={from >= (zero ?? 0) ? 'left' : 'right'} style={{ '--ch-bar-from': `${dot ? to : from}%`, '--ch-bar-to': `${to}%`, '--ch-bar-zero': zero === null ? undefined : `${zero}%` } as CSSProperties}>
      <span className="ch-aks-bar__fill" />
      {zero !== null && <span className="ch-aks-bar__axis" />}
    </span>
  );
}
