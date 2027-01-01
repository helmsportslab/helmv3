'use client';

import { useLayoutEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent } from 'react';
import { holeLabel } from '../../data/hole-label';
import type { ChReviewHole } from '../../data/round-review-shape';
import { gappedPath } from '../../lib/chart';
import { formatToPar } from '../../lib/format';
import { hapticScrub } from '../../lib/haptics';
import { CH_DUR_MS, CH_EASE_OUT_CSS } from '../../lib/motion';
import { useGlide } from '../../lib/motion-glide';
import { useChReducedMotion } from '../../lib/reduced-motion';
import { useOpening } from './course-motion';
import { flowGeometry, flowKeyStep, flowValueText, spokenToPar } from './flow-math';
import { flow, type HoleResult, type turningStretch } from './round-insights';

/**
 * The round as a running score to par, in the masthead (design A, 31 Dec 2026): a cream line that rises when the player gains
 * on par, a dot where a hole moved it, and the chosen hole ringed. It is a slider over the holes: the arrows, Page keys, Home
 * and End pick a hole, a tap picks, and a finger drawn sideways picks each hole it passes. A pointer over it reads a hole out.
 */

const WORD: Record<HoleResult, string> = { eagle: 'Eagle', birdie: 'Birdie', par: 'Par', bogey: 'Bogey', double: 'Double bogey or worse' };

/** Where the stretch that turned the round sits (`turningStretch`); null when no run moved the score by 2. */
export type FlowTurning = ReturnType<typeof turningStretch>;

/** The line is drawn once, as the page opens, and its marks follow it in (plan, section 7). */
const DRAW = { ms: 760, ease: 'cubic-bezier(.4,.25,.3,1)', marks: 180 } as const;
/** At least this many strokes from top to foot, so one bogey is not a cliff. */
const RANGE_MIN = 2;
/** How far a finger goes sideways before it is a scrub and not a tap or a scroll. */
const SCRUB_PX = 6;

export function ScoreFlow({ holes, outScore, outToPar, inScore, inToPar, selected = null, turning = null, ghost = null, onPick, on }: {
  holes: ChReviewHole[];
  outScore: number | null;
  outToPar: number | null;
  inScore: number | null;
  inToPar: number | null;
  /** The hole picked on the scorecard; the slider's value. */
  selected?: number | null;
  turning?: FlowTurning;
  /** P-7: another round drawn under this one: its running score to par by hole number (1..18) and what it is. */
  ghost?: { cum: readonly number[]; spoken: string } | null;
  /** `via` is 'key' when the pick came from the keyboard or a finger still moving, so the caller keeps the page where it is. */
  onPick?: (n: number, via: 'pointer' | 'key') => void;
  /** Drawn on the green masthead. Without it the line brings a green plate of its own. */
  on?: 'green';
}) {
  const reduced = useChReducedMotion();
  const opening = useOpening();
  const [hover, setHover] = useState<number | null>(null);
  // While the slider has keyboard focus the chosen hole is read out like a hovered one.
  const [focused, setFocused] = useState(false);
  // The card keeps the last hole it read, and the ghost its last round, while they fade out.
  const [last, setLast] = useState<number | null>(null);
  const [under, setUnder] = useState(ghost);
  if (ghost && ghost !== under) setUnder(ghost);

  const plot = useRef<HTMLDivElement>(null);
  const mark = useRef<HTMLSpanElement>(null);
  const scrub = useRef<{ x: number; at: number; last: number; on: boolean } | null>(null);
  const scrubbed = useRef(false);
  const draw = useRef<Animation[]>([]);

  const pts = flow(holes);
  const n = Math.max(1, ...holes.map((h) => h.n));
  const ghostVals = ghost ? ghost.cum.slice(0, n) : [];
  const lo = Math.min(0, ...pts.map((p) => p.cum), ...ghostVals);
  // Par is always inside the drawing: a round under par on every hole left its line and word below the chart.
  const hi = Math.max(0, lo + RANGE_MIN, ...pts.map((p) => p.cum), ...ghostVals);
  const { x, y } = flowGeometry({ x0: 0, x1: 100, top: 0, height: 100, holes: n, lo, hi });
  // The scale moves with what is drawn, so the drawn places glide, not the scores.
  const ys = useGlide([y(0), ...pts.map((p) => y(p.cum))], pts.map((p) => p.n).join()) as number[];
  const par = ys[0]!;
  const at = (n: number) => {
    const i = pts.findIndex((p) => p.n === n);
    return i < 0 ? null : { left: x(n), top: ys[i + 1] ?? y(pts[i]!.cum) };
  };

  const chosen = pts.findIndex((p) => p.n === selected);
  const valueAt = Math.max(0, chosen);
  const value = pts[valueAt];

  useLayoutEffect(() => {
    const el = plot.current;
    if (!opening || !el || typeof el.animate !== 'function') return undefined;
    const run = (q: string, from: Keyframe, o: KeyframeAnimationOptions) => Array.from(el.querySelectorAll<HTMLElement>(q)).map((e) => e.animate([from, { transform: 'none', opacity: 1 }], { fill: 'backwards', ...o }));
    // The window opens to the right while the line inside it holds still.
    draw.current = [
      ...run('.ch-rzl__wipe', { transform: 'translateX(-100%)', opacity: 1 }, { duration: DRAW.ms, easing: DRAW.ease }),
      ...run('.ch-rzl__hold', { transform: 'translateX(100%)', opacity: 1 }, { duration: DRAW.ms, easing: DRAW.ease }),
      ...run('.ch-rzl__marks', { opacity: 0 }, { duration: DRAW.marks, delay: DRAW.ms, easing: CH_EASE_OUT_CSS }),
    ];
    return () => draw.current.forEach((r) => r.cancel());
  }, [opening]);

  // The ring rides the line to the hole that was picked. Under a finger it is already there.
  const rode = useRef(valueAt);
  useLayoutEffect(() => {
    const from = rode.current;
    rode.current = valueAt;
    const el = mark.current;
    const box = el?.offsetParent;
    if (from === valueAt || reduced || scrub.current?.on || !el || !box || typeof el.animate !== 'function') return undefined;
    const step = from < valueAt ? 1 : -1;
    const way: { left: number; top: number }[] = [];
    for (let i = from; i !== valueAt + step; i += step) {
      const p = pts[i] && at(pts[i]!.n);
      if (p) way.push(p);
    }
    const end = way[way.length - 1];
    if (!end || way.length < 2) return undefined;
    const run = el.animate(
      way.map((p) => ({ transform: `translate(${((p.left - end.left) / 100) * box.clientWidth}px, ${((p.top - end.top) / 100) * box.clientHeight}px)` })),
      { duration: CH_DUR_MS.base, easing: CH_EASE_OUT_CSS },
    );
    return () => run.cancel();
    // Only a new hole rides.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [valueAt, reduced]);

  if (pts.length < 2 || !value) return <p className="ch-znmiss">The running score needs two holes with scores.</p>;

  const pick = (to: number, via: 'pointer' | 'key') => {
    draw.current.forEach((r) => r.finish());
    // A tap on the chosen hole still counts: the page takes the reader to its card.
    if (via === 'pointer' || to !== selected) onPick?.(to, via);
  };
  const near = (clientX: number): number => {
    const r = plot.current!.getBoundingClientRect();
    const px = r.width ? ((clientX - r.left) / r.width) * 100 : 0;
    return pts.reduce((a, b) => (Math.abs(x(b.n) - px) < Math.abs(x(a.n) - px) ? b : a)).n;
  };
  const read = (h: number) => {
    setHover(h);
    setLast(h);
  };
  const onKey = (e: KeyboardEvent) => {
    const to = flowKeyStep(e.key, valueAt, pts.length);
    if (to == null) return;
    e.preventDefault();
    pick(pts[to]!.n, 'key');
  };
  const onDown = (e: PointerEvent) => {
    scrubbed.current = false;
    scrub.current = e.pointerType === 'touch' ? { x: e.clientX, at: e.timeStamp, last: value.n, on: false } : null;
  };
  const onMove = (e: PointerEvent) => {
    const s = scrub.current;
    if (!s) {
      if (e.pointerType !== 'touch') read(near(e.clientX));
      return;
    }
    if (!s.on && Math.abs(e.clientX - s.x) < SCRUB_PX) return;
    if (!s.on) {
      s.on = scrubbed.current = true;
      hapticScrub('start');
    }
    const to = near(e.clientX);
    read(to);
    if (to === s.last) return;
    s.last = to;
    if (e.timeStamp - s.at >= 40) {
      s.at = e.timeStamp;
      hapticScrub('step');
    }
    pick(to, 'key');
  };
  const onUp = () => {
    if (scrub.current?.on) hapticScrub('end');
    scrub.current = null;
  };
  const leave = () => {
    onUp();
    setHover(null);
  };

  const active = hover ?? (focused ? value.n : null);
  const shown = pts.find((p) => p.n === (active ?? last)) ?? null;
  const place = (n: number) => {
    const p = at(n)!;
    return { left: `${p.left}%`, top: `${p.top}%` } as CSSProperties;
  };
  // One value a hole, so a hole with no score is a gap in the line.
  const line = Array.from({ length: n }, (_, i) => at(i + 1)?.top ?? null);
  const spoken = [
    n > 9 && outScore != null && outToPar != null ? `Out in ${outScore}, ${spokenToPar(outToPar)}.` : null,
    n > 9 && inScore != null && inToPar != null ? `In in ${inScore}, ${spokenToPar(inToPar)}.` : null,
    turning ? `${turning.words}.` : null,
  ]
    .filter(Boolean)
    .join(' ');
  const nines = [
    { label: 'Out', score: outScore, toPar: outToPar },
    { label: 'In', score: inScore, toPar: inToPar },
  ].filter((s): s is { label: string; score: number; toPar: number } => n > 9 && s.score != null && s.toPar != null);
  // Half a hole each side of the stretch that turned it. One that wraps past the last hole is only said.
  const turn =
    turning && turning.from < turning.to
      ? (({ l, r }) => ({ left: `${l}%`, width: `${r - l}%` }))({ l: (x(turning.from) + x(Math.max(1, turning.from - 1))) / 2, r: (x(turning.to) + x(Math.min(n, turning.to + 1))) / 2 })
      : null;
  const kind = (delta: number) => (delta < 0 ? 'is-under' : delta > 0 ? 'is-over' : 'is-par');

  return (
    <div className={'ch-rzl' + (on === 'green' ? '' : ' is-plate')}>
      <div
        data-ctl="CTL-P011-044"
        className="ch-rzl__hit"
        role="slider"
        tabIndex={0}
        aria-label="Running score to par"
        aria-valuemin={pts[0]!.n}
        aria-valuemax={pts[pts.length - 1]!.n}
        aria-valuenow={value.n}
        aria-valuetext={flowValueText(value) + (ghost && ghost.cum[value.n - 1] != null ? `, ${ghost.spoken} ${spokenToPar(ghost.cum[value.n - 1]!)} through ${holeLabel(value.n)}` : '')}
        onKeyDown={onKey}
        onFocus={(e) => setFocused(e.currentTarget.matches(':focus-visible'))}
        onBlur={() => setFocused(false)}
        onPointerDown={onDown}
        onPointerMove={onMove}
        onPointerUp={onUp}
        onPointerCancel={leave}
        onPointerLeave={leave}
        onClick={(e) => {
          // The click that ends a scrub is not a pick of its own.
          if (scrubbed.current) scrubbed.current = false;
          else pick(near(e.clientX), 'pointer');
        }}
      >
        <div className="ch-rzl__plot" ref={plot} aria-hidden="true">
          {turn && <span className="ch-rzl__turn" style={turn} />}
          <span className="ch-rzl__par" style={{ top: `${par}%` }} />
          <span className={'ch-rzl__parl' + (pts[0]!.cum < 0 ? ' is-below' : '')} style={{ top: `${par}%` }}>
            Par
          </span>
          {under && (
            <svg className={'ch-rzl__svg ch-rzghost' + (ghost ? '' : ' is-off')} viewBox="0 0 100 100" preserveAspectRatio="none">
              <path d={gappedPath(under.cum.slice(0, n), (i) => x(i + 1), y)} />
            </svg>
          )}
          <div className="ch-rzl__wipe">
            <div className="ch-rzl__hold">
              <svg className="ch-rzl__svg" viewBox="0 0 100 100" preserveAspectRatio="none">
                <path className="ch-rzl__line" d={gappedPath(line, (i) => x(i + 1), (v) => v)} />
              </svg>
            </div>
          </div>
          <div className="ch-rzl__marks">
            {pts.map((p) => p.delta !== 0 && <span key={p.n} className={`ch-rzl__dot ${kind(p.delta)}`} style={place(p.n)} />)}
            {active != null && active !== value.n && <span className="ch-rzl__see" style={{ left: `${x(active)}%` }} />}
            {chosen >= 0 && <span ref={mark} className={`ch-rzl__ring ${kind(value.delta)}`} style={place(value.n)} />}
          </div>
          {shown && (
            <div className={'ch-rzl__tip' + (active != null ? ' is-shown' : '') + (at(shown.n)!.top > 50 ? ' is-above' : '')} style={{ ...place(shown.n), '--ch-rz-x': `${x(shown.n)}%` } as CSSProperties}>
              <b>
                Hole {holeLabel(shown.n)} · Par {shown.par}
              </b>
              <span>
                {shown.score} · {WORD[shown.result]}
              </span>
              <span className="ch-num">
                {formatToPar(shown.cum)} through {holeLabel(shown.n)}
              </span>
            </div>
          )}
        </div>
        <div className="ch-rzl__ns ch-num" aria-hidden="true">
          {pts.map((p) => (
            <span key={p.n} className={p.delta !== 0 || p.n === value.n ? 'is-strong' : undefined} style={{ left: `${x(p.n)}%` }}>
              {holeLabel(p.n)}
            </span>
          ))}
        </div>
      </div>
      {(nines.length > 0 || turning) && (
        <div className="ch-rzl__foot" aria-hidden="true">
          {nines.map((s) => (
            <span key={s.label} className="ch-num">
              {s.label} <b>{s.score}</b> {formatToPar(s.toPar)}
            </span>
          ))}
          {turning && (
            <span className="ch-rzl__turned ch-num">
              {turn && <i />}
              {turning.words}
            </span>
          )}
        </div>
      )}
      {spoken && <p className="ch-sr-only">{spoken}</p>}
    </div>
  );
}
