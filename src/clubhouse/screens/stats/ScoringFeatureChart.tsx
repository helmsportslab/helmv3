'use client';
import { readTypeK } from '../../lib/type-k';
import { pluralWord } from '../../lib/plural';
import { formatFixed, formatToPar } from '../../lib/format';

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { chMotionModeNow, useChReducedMotion } from '../../lib/reduced-motion';
import { CH_DUR } from '../../lib/motion';
import { useFirstViewDraw, useFirstViewGrow } from '../../lib/motion-glide';
import { hapticScrub } from '../../lib/haptics';
import { meanSeries, parLine, type TrendRound } from './round-trend';
import { dateShares } from '../../lib/chart';
import { straightPath, teamLineDays, type ShsTone } from './shs-figures';

const H = 160;
const BASE_PAD = { l: 4, r: 30, t: 10, b: 26 };
const HOLD_MS = 120;
const SIDEWAYS_PX = 6;
/** On a window change the old line fades out and the new one in, on the browser's own clock (EAR-C82); then the old one is dropped. */
const SWAP_MS = CH_DUR.base * 1000;

/** The marks as last drawn, kept to fade out under the next window's. */
type Drawn = { key: string; width: number; line: string; dots: ReadonlyArray<readonly [number, number]>; colour: string };

/**
 * The feature card's chart (08 criteria 12, 13, 68): 160 tall and never stretched, so its width is measured. Every round a dot, the
 * five-round average through them, par dashed. Press and drag reads the nearest round and tells the card; release restores the
 * average; it never opens the detail (`data-ch-no-open`). One round: one dot and the par rule, not focusable (CP-126).
 */
export function ScoringFeatureChart({ rounds, tone, onRead }: { rounds: readonly TrendRound[]; tone: ShsTone; onRead: (i: number | null) => void }) {
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(320);
  const [read, setRead] = useState<number | null>(null);
  // The axis type follows Text Size, so its gutters do too: fixed ones clip the figures at large sizes (STATS-9).
  const [k, setK] = useState(1);
  useEffect(() => setK(readTypeK(document.documentElement)), []);
  const PAD = { ...BASE_PAD, r: BASE_PAD.r * k, b: BASE_PAD.b * k };
  const pending = useRef<{ x0: number; timer: number } | null>(null);
  const cancelPending = () => {
    if (pending.current) window.clearTimeout(pending.current.timer);
    pending.current = null;
  };
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const measure = () => setWidth(Math.max(240, el.clientWidth));
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const shown = rounds.filter((r): r is TrendRound & { value: number } => r.value != null);
  const n = shown.length;
  const scores = shown.map((r) => r.value);
  const par = parLine(shown);
  // Par sits inside the range on both sides (CH-16): a player under par in every round shown still sees the line they beat.
  const marks = par == null ? scores : [...scores, par];
  let lo = Math.min(...marks) - 1;
  let hi = Math.max(...marks) + 1;
  const step = hi - lo > 10 ? 4 : hi - lo > 6 ? 2 : 1;
  lo = Math.floor(lo / step) * step;
  hi = Math.ceil(hi / step) * step;
  // Rounds sit by the day they were played (CH-11): three rounds in a week then a month off never draw as one even slope.
  const share = dateShares(shown.map((r) => (r.at == null ? null : new Date(r.at).toISOString())));
  const x = (i: number) => PAD.l + (n <= 1 ? 0.5 : share[i]!) * (width - PAD.l - PAD.r);
  const y = (v: number) => PAD.t + ((v - lo) / (hi - lo || 1)) * (H - PAD.t - PAD.b);
  const ticks: number[] = [];
  for (let v = lo; v <= hi; v += step) ticks.push(v);
  const avg = meanSeries(shown)
    .map((v, i) => (v == null ? null : ([x(i), y(v)] as const)))
    .filter((p): p is readonly [number, number] => p != null);
  // Straight segments between the rounds (CH-15): a curve drew averages between rounds that were never measured.
  const line = straightPath(avg);
  const area = line ? `${line}L${avg[avg.length - 1]![0]},${H - PAD.b}L${avg[0]![0]},${H - PAD.b}Z` : '';
  const colour = tone === 'gain' ? 'var(--ch-shs-s-gain-fill)' : tone === 'loss' ? 'var(--ch-shs-s-loss-fill)' : 'var(--ch-shs-s-flat)';

  // A new set of rounds is written once, at rest, and the marks it replaces fade out beside it. A new width only redraws: the card is
  // measured after its first paint, so old marks at the first guess would fade out in the wrong place. Reduce Motion and Animations
  // off swap at once.
  const reduced = useChReducedMotion();
  // The player scoring trend draws in on the screen's first view in a session (owner 2026-12-16, CH_LINE_DRAW).
  const drawRef = useFirstViewDraw<SVGSVGElement>('stats-player');
  const roundsKey = shown.map((r) => r.id).join();
  const drawn = useRef<Drawn | null>(null);
  const [gone, setGone] = useState<Drawn | null>(null);
  useLayoutEffect(() => {
    const was = drawn.current;
    drawn.current = { key: roundsKey, width, line, dots: shown.map((r, i) => [x(i), y(r.value)] as const), colour };
    const fades = was != null && was.key !== roundsKey && was.width === width && was.dots.length > 0 && !reduced && chMotionModeNow() === 'full';
    setGone((g) => (fades ? was : g && g.width !== width ? null : g));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the geometry is read from this render; the keys say when it changed
  }, [roundsKey, reduced, width]);
  // Off a timer, not the animation's end: with Animations off nothing animates, so nothing would say it finished.
  useEffect(() => {
    if (!gone) return;
    const t = window.setTimeout(() => setGone(null), SWAP_MS + 100);
    return () => window.clearTimeout(t);
  }, [gone]);

  const set = useCallback(
    (i: number | null) => {
      setRead((was) => {
        if (was !== i && i != null) hapticScrub('step');
        return i;
      });
      onRead(i);
    },
    [onRead],
  );
  // Takes the chart and the finger's x, not the event: a hold reads it from a timer, where an event's `currentTarget` is gone
  // (0822e4af: every touch hold threw, so a still finger never read a round).
  const pick = (el: HTMLElement, clientX: number) => {
    const left = el.getBoundingClientRect().left;
    let best = 0;
    let bd = Infinity;
    for (let i = 0; i < n; i++) {
      const d = Math.abs(x(i) - (clientX - left));
      if (d < bd) {
        bd = d;
        best = i;
      }
    }
    set(best);
  };

  if (!n) return null;
  const first = shown[0]!;
  const last = shown[n - 1]!;
  const interactive = n > 1;
  return (
    // eslint-disable-next-line jsx-a11y/no-static-element-interactions -- a scrubbed chart has no native element; role and keys are on it
    <div data-ctl="CTL-P004-003"
      ref={box}
      className="ch-shs-chart"
      data-ch="stats-hero-chart"
      data-ch-no-open=""
      // A press here scrubs the chart: the card under it never presses (its 0.98 scale, owner 2026-12-16) or washes.
      data-ch-nopress=""
      role={interactive ? 'slider' : 'img'}
      tabIndex={interactive ? 0 : undefined}
      aria-label={`Scores for ${n} ${pluralWord(n, 'round', 'rounds')}, from ${Math.round(first.value)} on ${first.label} to ${Math.round(last.value)} on ${last.label}. Use the arrow keys to read each round.`}
      aria-valuemin={interactive ? 1 : undefined}
      aria-valuemax={interactive ? n : undefined}
      aria-valuenow={interactive ? (read ?? n - 1) + 1 : undefined}
      aria-valuetext={interactive ? (read == null ? `Latest ${Math.round(last.value)}, ${last.label}` : `${Math.round(shown[read]!.value)}, ${shown[read]!.label}`) : undefined}
      onPointerDown={(e) => {
        if (!interactive) return;
        // A scroll that starts here isn't a read: nothing lights and nothing buzzes until a hold or a sideways move (MOB-STATS-4).
        if (e.pointerType !== 'touch') {
          e.currentTarget.setPointerCapture(e.pointerId);
          hapticScrub('start');
          pick(e.currentTarget, e.clientX);
          return;
        }
        const el = e.currentTarget;
        const id = e.pointerId;
        const x0 = e.clientX;
        pending.current = {
          x0,
          timer: window.setTimeout(() => {
            pending.current = null;
            el.setPointerCapture(id);
            hapticScrub('start');
            pick(el, x0);
          }, HOLD_MS),
        };
      }}
      onPointerMove={(e) => {
        const wait = pending.current;
        if (wait && Math.abs(e.clientX - wait.x0) >= SIDEWAYS_PX) {
          window.clearTimeout(wait.timer);
          pending.current = null;
          e.currentTarget.setPointerCapture(e.pointerId);
          hapticScrub('start');
          pick(e.currentTarget, e.clientX);
          return;
        }
        if (interactive && e.currentTarget.hasPointerCapture(e.pointerId)) pick(e.currentTarget, e.clientX);
      }}
      onPointerUp={() => {
        cancelPending();
        if (read == null) return;
        hapticScrub('end');
        set(null);
      }}
      onPointerCancel={() => {
        cancelPending();
        set(null);
      }}
      onBlur={() => set(null)}
      onKeyDown={(e) => {
        if (!interactive) return;
        if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
          e.preventDefault();
          e.stopPropagation();
          const cur = read ?? (e.key === 'ArrowLeft' ? n : -1);
          set(Math.max(0, Math.min(n - 1, cur + (e.key === 'ArrowRight' ? 1 : -1))));
        } else if (e.key === 'Escape' && read != null) {
          e.preventDefault();
          e.stopPropagation();
          set(null);
        }
      }}
    >
      <svg ref={drawRef} viewBox={`0 0 ${width} ${H}`} height={H} aria-hidden="true">
        <defs>
          <linearGradient id="ch-shs-hg" x1="0" x2="0" y1="0" y2="1">
            <stop offset="0" stopColor={colour} stopOpacity=".28" />
            <stop offset="1" stopColor={colour} stopOpacity="0" />
          </linearGradient>
        </defs>
        {ticks.map((v) => (
          <g key={v}>
            <line className="ch-shs-grid" x1={PAD.l} x2={width - PAD.r + 4} y1={y(v)} y2={y(v)} />
            <text className="ch-shs-ax" x={width} y={y(v) + 4} textAnchor="end">
              {v}
            </text>
          </g>
        ))}
        {par != null && <line className="ch-shs-parline" x1={PAD.l} x2={width - PAD.r + 4} y1={y(par)} y2={y(par)} />}
        {gone && (
          <g key={`out-${gone.key}`} className="ch-shs-swap-out">
            {gone.line && <path className="ch-shs-avgline" d={gone.line} stroke={gone.colour} />}
            {gone.dots.map(([cx, cy], i) => (
              <circle key={i} className="ch-shs-rdot" cx={cx} cy={cy} r={i === gone.dots.length - 1 ? 5 : 3.6} />
            ))}
          </g>
        )}
        <g key={`in-${roundsKey}`} className={gone ? 'ch-shs-swap-in' : undefined}>
          {area && <path d={area} fill="url(#ch-shs-hg)" data-ch-draw-fade="" />}
          {line && <path className="ch-shs-avgline" d={line} stroke={colour} pathLength={1} data-ch-draw="" />}
          {shown.map((r, i) => (
            <circle key={r.id} className={'ch-shs-rdot' + (r.toPar != null && r.toPar < 0 ? ' is-under' : '')} cx={x(i)} cy={y(r.value)} r={read === i ? 6 : i === n - 1 ? 5 : 3.6} data-ch-draw-at={n <= 1 ? 1 : share[i]} />
          ))}
        </g>
        {read != null && (
          <>
            <line className="ch-shs-scrub" x1={x(read)} x2={x(read)} y1={PAD.t - 4} y2={H - PAD.b + 2} />
            <circle className="ch-shs-scrub-ring" cx={x(read)} cy={y(shown[read]!.value)} r="10" />
          </>
        )}
        <text className="ch-shs-ax" x={PAD.l} y={H - 6}>
          {first.label}
        </text>
        {n > 1 && (
          <text className="ch-shs-ax" x={width - PAD.r} y={H - 6} textAnchor="end">
            {last.label}
          </text>
        )}
      </svg>
    </div>
  );
}

/** A team round day as the phone draws it: the day's average in strokes, and against par per 18 when the loader has it. */
export type TeamDay = { label: string; score: number | null; n?: number; date?: string; toPar?: number | null };

/** Whether the round days draw against par: only when every day drawn has a figure against par (CH-01). */
export const teamDaysVsPar = (days: ReadonlyArray<TeamDay>): boolean => days.length > 0 && days.every((d) => d.toPar != null);

/** The least height the team preview's scale spans, in strokes. */
const TEAM_MIN_SPAN = 4;

/**
 * The least depth the team's bars from par span, in strokes. The bars stand on par, so their lengths are already true to one another;
 * the floor only keeps a team within a stroke of par from filling the drawing, where +0.2 and +0.4 would look like a big change.
 */
const TEAM_BAR_MIN_SPAN = 3;

/** A team preview's measured width and Text Size: the drawing is laid out in pixels, so it follows its card and iPhone Text Size. */
function useTeamChartBox() {
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(320);
  const [k, setK] = useState(1);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const measure = () => {
      setWidth(Math.max(240, el.clientWidth));
      setK(readTypeK(el));
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return { box, width, k };
}

/** Rounded at the data end, square where the bar meets par: from par at `y0` to `y1`, `x` to `x + w`. */
export function parBarPath(x: number, w: number, y0: number, y1: number): string {
  const len = Math.abs(y1 - y0);
  const r = Math.min(4, w / 2, len);
  const xr = x + w;
  const f = (q: number) => Math.round(q * 100) / 100;
  if (y1 >= y0) {
    return `M${f(x)},${f(y0)}H${f(xr)}V${f(y1 - r)}A${f(r)},${f(r)} 0 0 1 ${f(xr - r)},${f(y1)}H${f(x + r)}A${f(r)},${f(r)} 0 0 1 ${f(x)},${f(y1 - r)}Z`;
  }
  return `M${f(x)},${f(y0)}V${f(y1 + r)}A${f(r)},${f(r)} 0 0 1 ${f(x + r)},${f(y1)}H${f(xr - r)}A${f(r)},${f(r)} 0 0 1 ${f(xr)},${f(y1 + r)}V${f(y0)}Z`;
}

/**
 * The team's feature chart (08 criterion 50): a preview, as Health's trend cards are, with the full chart one tap away in Scoring
 * detail. Against par when every round day has it (CH-01), each day is a bar from par; in strokes otherwise, the line. Neither draws
 * axis numbers, gridlines or a second average: the card's figure is the average, and a loose number beside it read as a second average
 * that disagreed with it (W26, F-0009, STATS-P-04; owner's screenshot, 27 Nov 2026). Each bar does carry its own day's score against
 * par at its end (STAT-C32): bars with no figures could not be read. Not interactive: the card is the tap.
 */
export function TeamFeatureChart({ days }: { days: ReadonlyArray<TeamDay> }) {
  const known = days.filter((d): d is TeamDay & { score: number } => d.score != null);
  if (!known.length) return null;
  return teamDaysVsPar(known) ? <TeamParBars days={known} /> : <TeamTrendLine days={known} />;
}

/**
 * Round days as bars from par (owner, 27 Nov 2026: "Now I want it completely redesigned"). The length of a bar is the day's strokes
 * against par per 18, so a shorter bar is better golf: a day over par hangs below the line, a day under par rises above it in the
 * gain fill, and the newest day is drawn bright. Bars, not a line, because each day is its own sum and the eye compares lengths from
 * one zero (Apple HIG, Charts); a small change draws small, so the drawing cannot argue with "No clear change". The scale spans at
 * least TEAM_BAR_MIN_SPAN strokes. Days stand in even slots: a bar's width carries no time, and a slot each keeps every day the same mark
 * (CH-11 spaces the line's points by date; the line keeps that). A one-round day is hollow (W26). Par is named at its left end.
 */
function TeamParBars({ days }: { days: ReadonlyArray<TeamDay & { score: number }> }) {
  const { box, width, k } = useTeamChartBox();
  // A bar chart's first view grows its bars from par (MOTION-AND-VISUAL 3.7, useFirstViewGrow).
  const grow = useFirstViewGrow<SVGSVGElement>('stats-team-bars');
  const n = days.length;
  const v = days.map((d) => d.toPar!);
  const fs = 13 * k;
  // Par's word in the footnote role, in a gutter at the line's left end, so no bar ever runs through it.
  const G = Math.ceil(3 * fs * 0.62) + 8;
  const up = Math.max(0, -Math.min(...v));
  const down = Math.max(0, Math.max(...v));
  // A line of room past the bars on each side they take, for the figures at their ends.
  const V = Math.ceil(fs) + 6;
  const T = Math.max(Math.ceil(fs * 0.6), up > 0 ? V : 0);
  const B = Math.ceil(fs * 1.4) + 8 + (down > 0 || up === 0 ? V : 0);
  const plot = H - T - B;
  const span = Math.max(up + down, TEAM_BAR_MIN_SPAN);
  // The room the floor adds goes on the side the bars already take, so par sits at the top when every day is over it.
  const above = up === 0 ? 0 : down === 0 ? span : up + ((span - up - down) * up) / (up + down);
  const unit = plot / span;
  // Par to the hundredth, as the bars' paths are written, so every bar meets the line exactly.
  const par = Math.round((T + above * unit) * 100) / 100;
  const slot = (width - G) / n;
  const bw = Math.max(2, Math.min(28, Math.max(6, slot * 0.5), slot - 2));
  const cx = (i: number) => G + slot * (i + 0.5);
  const one = teamLineDays(days).one;
  // The figures share one line only when each has its slot: a crowded window prints every second, third or fourth day, newest always.
  const figs = v.map((q) => formatToPar(q, 1));
  const every = Math.max(1, Math.ceil((Math.max(...figs.map((t) => t.length)) * fs * 0.58 + 4) / slot));
  const half = (label: string) => Math.ceil(label.length * fs * 0.3);
  const first = days[0]!.label;
  const last = days[n - 1]!.label;
  // Each end date centred under its bar, kept inside the drawing; par's word sits on its line, never on the date row.
  const dateX = (i: number, label: string) => Math.min(Math.max(cx(i), half(label)), width - half(label));
  const say = (q: number) => (formatToPar(q, 1) === 'E' ? 'level par' : formatToPar(q, 1));
  const label =
    `Team score against par, per 18 holes, by round day, from ${say(v[0]!)} on ${first} to ${say(v[n - 1]!)} on ${last}. ` +
    'Bars hang below par for days over par and rise above it for days under par.' +
    (one.size ? ` ${one.size} ${pluralWord(one.size, 'day', 'days')} with one round ${one.size === 1 ? 'is' : 'are'} drawn hollow.` : '');
  return (
    <div className="ch-shs-tbars">
      <div ref={box} className="ch-shs-chart" role="img" aria-label={label}>
        <svg ref={grow} viewBox={`0 0 ${width} ${H}`} height={H} aria-hidden="true">
          {v.map((q, i) => {
            const len = Math.max(3, Math.abs(q) * unit);
            const under = q < 0;
            const cls = 'ch-shs-tbar' + (under ? ' is-under' : '') + (i === n - 1 ? ' is-last' : '') + (one.has(i) ? ' is-one' : '');
            return <path key={i} className={cls} d={parBarPath(cx(i) - bw / 2, bw, par, under ? par - len : par + len)} data-ch-grow={`0 ${par}px`} />;
          })}
          {v.map((q, i) => {
            if ((n - 1 - i) % every !== 0) return null;
            const len = Math.max(3, Math.abs(q) * unit);
            return (
              <text key={i} className="ch-shs-ax ch-shs-tbars__v" x={cx(i)} y={q < 0 ? par - len - 5 : par + len + fs} textAnchor="middle">
                {figs[i]}
              </text>
            );
          })}
          <line className="ch-shs-tbars__par" x1={G} x2={width} y1={par} y2={par} />
          <text className="ch-shs-ax" x={0} y={par} dy="0.35em">
            Par
          </text>
          <text className="ch-shs-ax" x={dateX(0, first)} y={H - 5} textAnchor="middle">
            {first}
          </text>
          {n > 1 && (
            <text className="ch-shs-ax" x={dateX(n - 1, last)} y={H - 5} textAnchor="middle">
              {last}
            </text>
          )}
        </svg>
      </div>
      {/* The hollow bars say what they are on screen too, not only to VoiceOver (Article XXV, iPhone pass 12 Dec 2026). */}
      <p className="ch-shs-mean-key">Each bar is a round day, against par{one.size ? ' · hollow: one round that day' : ''}</p>
    </div>
  );
}

/**
 * Round days as a line, in strokes, when a day has no figure against par: 160 tall, the line in the gain fill, a dot each round day,
 * the newest a size up, and the first and last dates under them. Better rounds sit higher, as on every Clubhouse score chart, and the
 * line under the drawing says so. Straight segments through every day in the window (S2.4); a one-round day is hollow (W26).
 */
function TeamTrendLine({ days: known }: { days: ReadonlyArray<TeamDay & { score: number }> }) {
  const { box, width, k } = useTeamChartBox();
  // The team trend draws in on the screen's first view in a session (owner 2026-12-16, CH_LINE_DRAW).
  const drawRef = useFirstViewDraw<SVGSVGElement>('stats-team');
  const n = known.length;
  const v = known.map((d) => d.score);
  // Dates in the footnote role, centred under the end dots: room for half of each, and for the newest dot's ring.
  const fs = 13 * k;
  const half = (label: string) => Math.ceil(label.length * fs * 0.3);
  const L = Math.max(8, half(known[0]!.label));
  const R = Math.max(8, half(known[n - 1]!.label));
  const T = 8;
  const B = Math.ceil(fs * 1.4) + 8;
  const min = Math.min(...v);
  const max = Math.max(...v);
  // At least TEAM_MIN_SPAN strokes tall, centred on the days: with no axis numbers, a 1.7-stroke drift drawn edge to edge read as a big
  // change beside "No clear change" (owner's screenshot, 27 Nov 2026). Four strokes is the span the axis'd chart drew (72 to 76).
  const pad = Math.max(0.25, (max - min) * 0.08);
  const mid = (min + max) / 2;
  const lo = Math.min(min - pad, mid - TEAM_MIN_SPAN / 2);
  const hi = Math.max(max + pad, mid + TEAM_MIN_SPAN / 2);
  // Round days sit by their dates when every day has one (CH-11), evenly otherwise.
  const share = dateShares(known.map((d) => d.date));
  const x = (i: number) => L + (n === 1 ? 0.5 : share[i]!) * (width - L - R);
  const y = (q: number) => T + ((q - lo) / (hi - lo || 1)) * (H - T - B);
  const pts = v.map((q, i) => [x(i), y(q)] as const);
  const joined = teamLineDays(known);
  const linePts = joined.line.map((i) => pts[i]!);
  const line = straightPath(linePts);
  const x0 = pts[0]![0];
  const xn = pts[n - 1]![0];
  return (
    <>
    <div ref={box} className="ch-shs-chart" role="img" aria-label={`Team scoring average by round day, from ${formatFixed(v[0]!, 1)} to ${formatFixed(v[n - 1]!, 1)}. Lower scores sit higher.${joined.one.size ? ` ${joined.one.size} ${pluralWord(joined.one.size, 'day', 'days')} with one round ${joined.one.size === 1 ? 'is' : 'are'} marked as hollow points.` : ''}`}>
      <svg ref={drawRef} viewBox={`0 0 ${width} ${H}`} height={H} aria-hidden="true">
        {line && <path className="ch-shs-avgline" d={line} stroke="var(--ch-shs-s-gain-fill)" pathLength={1} data-ch-draw="" />}
        {pts.map((p, i) => (
          <circle key={i} className={'ch-shs-rdot' + (joined.one.has(i) ? ' is-one' : '')} cx={p[0]} cy={p[1]} r={i === n - 1 ? 5 : 3.4} data-ch-draw-at={n <= 1 ? 1 : share[i]} />
        ))}
        <text className="ch-shs-ax" x={x0} y={H - 5} textAnchor="middle">
          {known[0]!.label}
        </text>
        {n > 1 && (
          <text className="ch-shs-ax" x={xn} y={H - 5} textAnchor="middle">
            {known[n - 1]!.label}
          </text>
        )}
      </svg>
    </div>
    {/* Which way is better, in words, under the drawing: no axis numbers say it on a preview (owner's screenshot, 27 Nov 2026). */}
    <p className="ch-shs-mean-key">Lower scores sit higher{joined.one.size ? ' · hollow: one round that day' : ''}</p>
    </>
  );
}
