'use client';

import { useId, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { Check, ChevronDown, Flag, Pencil } from 'lucide-react';
import { animate } from 'motion/react';
import type { DistancePreference } from '@/lib/golf/distance-units';
import { playedBefore } from '@/lib/golf/round-session/play-order';
import type { RoundHole, ShotRecord } from '@/lib/types/golf';
import { formatToPar, toParWords } from '../../../lib/format';
import { haptic } from '../../../lib/haptics';
import { useChMotionMode, useChReducedMotion } from '../../../lib/reduced-motion';
import { Icon } from '../../../ui/Icon';
import { ScoreMark } from '../../../ui/ScoreMark';
import { Swap } from '../../../ui/Swap';
import { centerLine, holeShape, plotShots, pointAlong, ringRadius, shotPath, type ChHoleFrame } from './hole-geometry';
import { CH_DUR, CH_DUR_MS, CH_EASE_IOS_CSS, CH_FADE_MS, CH_MOTION } from '../../../lib/motion';
import { useSlidePlate } from '../../../lib/slide-plate';
import { holeCanJump } from './hole-swipe';
import { distanceText, roundSoFar, shotFinish, shotLine, shotTitle } from './labels';
import { useHScroll } from '../../../ui/use-hscroll';
import { plural, pluralWord } from '../../../lib/plural';

/** A one-of-several choice (radiogroup, CH-11806: named for what it chooses). A `rare` option is drawn quieter; `note` is its small second line. */
export function Seg<T extends string>({
  label,
  value,
  onChange,
  options,
  cols,
}: {
  label: string;
  value: T | null | undefined;
  onChange: (v: T) => void;
  options: Array<{ value: T; label: string; note?: string | null; rare?: boolean }>;
  cols?: number;
}) {
  return (
    <div className={'ch-rt-seg' + (cols ? ' ch-rt-seg--grid' : '')} role="radiogroup" aria-label={label} style={cols ? { gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` } : undefined}>
      {options.map((o) => (
        <button data-ctl="CTL-P011-145"
          key={o.value}
          type="button"
          role="radio"
          aria-checked={value === o.value}
          className={o.rare ? 'is-rare' : undefined}
          onClick={() => {
            // CH-11705: a choice is a selection tick.
            haptic('select');
            onChange(o.value);
          }}
        >
          {o.label}
          {o.note && <em>{o.note}</em>}
        </button>
      ))}
    </div>
  );
}

/** A section of the entry panel, with its label and an optional Optional / Required hint. */
export function Sec({
  label,
  hint,
  aside,
  tint,
  htmlFor,
  reserved = false,
  children,
}: {
  label: string;
  hint?: 'Optional' | 'Required';
  /** What the heading's right end says in place of the hint, once there is something to say (the shot's length). */
  aside?: ReactNode;
  tint?: boolean;
  htmlFor?: string;
  /** Held in the card before it is needed: hidden and inert, keeping its height so nothing jumps when it appears (F-0019). */
  reserved?: boolean;
  children: ReactNode;
}) {
  return (
    <section
      className={'ch-rt-sec' + (tint ? ' is-tint' : '') + (reserved ? ' is-reserved' : '')}
      aria-label={htmlFor ? undefined : label}
      aria-hidden={reserved || undefined}
      inert={reserved || undefined}
    >
      <div className="ch-rt-sec__h">
        {htmlFor ? <label htmlFor={htmlFor}>{label}</label> : <span>{label}</span>}
        {aside ?? (hint && <em className={'ch-rt-hint' + (hint === 'Required' ? ' is-required' : '')}>{hint}</em>)}
      </div>
      {children}
    </section>
  );
}

/**
 * The hole strip under the top bar: each hole's score against par, the current
 * hole lit, the round's score to par at the end. A hole you can go to is a
 * button (any earlier hole, a later one with a score, and the next unplayed);
 * the rest are marks. CH-11805: each is named by hole, score, to par and
 * whether it is the one you're on ("Hole 2, 6, 2 over", "Hole 4, current",
 * "Hole 6"). On the phone each is one compact chip in a 44px hit area: its hole
 * number always, and under it, once played, its score as the scorecard's small
 * mark (owner, 2026-11-11: no chip shows a bare score where a number belongs).
 * The strip keeps the current hole in view.
 */
export function TrackStrip({ holes, current, onJump, startHole = 1 }: { holes: RoundHole[]; current: number; onJump?: (index: number) => void; startHole?: number }) {
  // The strip reads by hole number; where you can go follows play order (a shotgun start's holes before its start are
  // played last, so they are not "earlier" holes until the round wraps to them).
  const soFar = roundSoFar(holes);
  const reduced = useChReducedMotion();
  const stripRef = useRef<HTMLDivElement>(null);
  const stripEdges = useHScroll<HTMLDivElement>(stripRef);
  const placedRef = useRef(false);
  // A strip wider than the screen (18 holes, a round resumed on the back nine) brings the current hole to the middle:
  // placed before the first paint (a layout effect, so a round resumed on the back nine never flashes hole 1), eased
  // after (instant with reduced motion). Only the strip scrolls, never the page.
  useLayoutEffect(() => {
    const strip = stripRef.current;
    const chip = strip?.children[current] as HTMLElement | undefined;
    if (!strip || !chip || strip.scrollWidth <= strip.clientWidth) return;
    const left = Math.max(0, chip.offsetLeft - (strip.clientWidth - chip.offsetWidth) / 2);
    const instant = reduced || !placedRef.current;
    placedRef.current = true;
    if (typeof strip.scrollTo === 'function') strip.scrollTo({ left, behavior: instant ? 'instant' : 'smooth' });
    else strip.scrollLeft = left;
  }, [current, reduced]);
  // MO-2 (owner pick, 2026-12-03): the lit plate is one piece that slides on to the next hole in play order over the base
  // beat on the iOS curve (useSlidePlate's thumb tween), inside the scroller so it rides the strip's own smooth scroll. A
  // wrap in play order (18 to 1 on a shotgun start, the end of a nine) or a tap back to an earlier hole never sweeps it
  // backwards across the strip: it fades in where it lands, as Reduce Motion does everywhere. Animations off: it is there.
  const shownCur = useRef(current);
  const ahead = current > shownCur.current && playedBefore(shownCur.current, current, holes.length, startHole);
  useLayoutEffect(() => {
    shownCur.current = current;
  }, [current]);
  useSlidePlate(stripRef, '.ch-rt-strip__plate', String(current), { reduced: reduced || !ahead, tween: 'thumb' });
  // MO-2: a hole's score lands in its cell (no score, then one, after first paint): the digit rolls up into place over the
  // standard beat, then its ring or square fades in over the quick one (RD-011). A birdie or better pops the whole mark
  // instead, on the celebrate spring, the one motion that overshoots. Under Reduce Motion it fades in over the fade beat;
  // with Animations off it is simply there. A round resumed with its scores in place moves nothing.
  const motion = useChMotionMode();
  const shownScores = useRef<ReadonlyArray<number | null> | null>(null);
  const scores = holes.map((h) => h.score);
  const scoresKey = scores.join(',');
  useLayoutEffect(() => {
    const before = shownScores.current;
    shownScores.current = scores;
    const strip = stripRef.current;
    if (!before || !strip || motion === 'off') return;
    scores.forEach((score, i) => {
      if (score == null || before[i] != null) return;
      const mark = (strip.children[i] as HTMLElement | undefined)?.querySelector<HTMLElement>('.ch-score');
      if (typeof mark?.animate !== 'function') return;
      if (motion === 'fade') mark.animate([{ opacity: 0 }, { opacity: 1 }], { duration: CH_FADE_MS, easing: CH_EASE_IOS_CSS });
      else if (score < holes[i]!.par) animate(mark, { opacity: [0, 1], scale: [0.8, 1] }, { type: 'spring', duration: CH_MOTION.celebrate.spring, bounce: CH_MOTION.celebrate.bounce });
      else {
        mark.querySelector<HTMLElement>('.ch-rt-strip__n')?.animate([{ transform: 'translateY(100%)' }, { transform: 'none' }], { duration: CH_DUR_MS.standard, easing: CH_EASE_IOS_CSS });
        // A double's figure is dark on its filled square: while the square is away it takes the panel's own ink (the
        // current chip stands on the ivory plate, where its own ink already reads).
        const onPanel = score - holes[i]!.par >= 2 && !strip.children[i]!.classList.contains('is-cur');
        mark.animate([{ offset: 0, backgroundColor: 'transparent', boxShadow: 'none', ...(onPanel && { color: 'var(--ch-on-green-ink)' }) }], {
          delay: CH_DUR_MS.standard,
          duration: CH_DUR_MS.quick,
          easing: CH_EASE_IOS_CSS,
          fill: 'backwards',
        });
      }
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- runs when a score changes; `scores` is that render's
  }, [scoresKey, motion]);
  return (
    <div ref={stripEdges} className="ch-hscroll ch-rt-strip" style={{ ['--ch-rt-holes' as string]: holes.length }}>
      {holes.map((h, i) => {
        const score = h.score;
        const cls = 'ch-rt-strip__h' + (i === current ? ' is-cur' : '') + (score != null ? ' is-done' : '') + (score != null && score < h.par ? ' is-under' : '');
        const name = [`Hole ${h.number}`, score != null && `${score}`, score != null && toParWords(score - h.par, { short: true }), i === current && 'current'].filter(Boolean).join(', ');
        const inner = (
          <>
            <em>{h.number}</em>{' '}
            {score != null ? <ScoreMark score={score} par={h.par} size="sm" figure={<i className="ch-rt-strip__n">{score}</i>} /> : <b aria-hidden="true">{i === current ? '•' : ''}</b>}
            {i === current && <i className="ch-rt-strip__plate" aria-hidden="true" />}
          </>
        );
        const canGo = !!onJump && holeCanJump(i, current, scores, startHole);
        return canGo ? (
          <button data-ctl="CTL-P011-146" key={h.number} type="button" className={cls} aria-label={name} onClick={() => onJump!(i)}>
            {inner}
          </button>
        ) : (
          <span key={h.number} className={cls} role="img" aria-label={name} aria-current={i === current ? 'step' : undefined}>
            {inner}
          </span>
        );
      })}
      <div className="ch-rt-strip__tot">
        <em>Thru {soFar.thru}</em>
        <b>{soFar.toPar == null ? 'E' : formatToPar(soFar.toPar)}</b>
      </div>
    </div>
  );
}

const NBSP = '\u00A0';
/**
 * The collapsed log's line for the last shot ("Last: Tee · Driver → fairway · 142 yds left"), spaced so the line can only
 * end between facts or between the words of the shot's name: "Last:" holds its first word, and each mark ("·", "→") holds
 * the fact after it, whose own words hold together. The line shows what fits of it, whole (rounds-track.css, B5).
 */
export function lastShotWords(shot: ShotRecord, pref: DistancePreference): string {
  const fact = (s: string) => s.split(' ').join(NBSP);
  const title = shotTitle(shot).split(' · ').join(` ·${NBSP}`);
  const finish = shot.isPenalty ? '' : ` →${NBSP}${shotFinish(shot, pref).split(' · ').map(fact).join(` ·${NBSP}`)}`;
  return `Last:${NBSP}${title}${finish}`;
}

/** Where a shot finished, as the log and the map colour it. */
export function lieClass(shot: ShotRecord): string {
  if (shot.isPenalty) return 'is-penalty';
  return `is-${shot.result}`;
}

/** A shot's label on the course view: its club or kind, and how far it went when that is in yards. */
function mapLabel(shot: ShotRecord, pref: DistancePreference): string {
  const what = shot.shotType === 'tee' ? (shot.clubType === 'driver' ? 'Driver' : 'Tee shot') : shotTitle(shot);
  return shot.distanceUnitBefore === 'yards' && shot.shotDistance > 0 ? `${what} · ${distanceText(Math.round(shot.shotDistance), 'yards', pref)}` : what;
}

/**
 * The hole, drawn (owner board 3 and 3b): the par's shape, not the course's (Q-72c, the course-factory view is on
 * hold), with every shot so far placed by the yards it left (hole-geometry.ts). A solid line for each shot played, a
 * dashed line from the ball to the pin while the hole is open, and numbered stops: each number is the stroke played
 * from there. `wide` is the shot screen's hero; `tall` is the course view and the desktop side map, which can also draw
 * the 50/100/150 rings from the pin (scaled from the hole's yardage) and each shot's club and distance.
 * CH-11808: named in words.
 */
export function HoleMap({
  hole,
  shots,
  pending,
  frame,
  className,
  rings,
  labels,
  ball,
  play = false,
}: {
  hole: RoundHole;
  shots: ShotRecord[];
  pending: boolean;
  frame: ChHoleFrame;
  className?: string;
  /** The yardage rings, in the player's unit. */
  rings?: DistancePreference;
  /** Each played shot's club and distance, in the player's unit. */
  labels?: DistancePreference;
  /** The ball's distance to the pin while the hole is open ("150 yds"), drawn beside the ball on the tall frame. */
  ball?: string | null;
  /**
   * Play the hole's shots once as it opens (the course view; owner, 2026-10-31): each shot draws along its path on the
   * reveal beat, one after the other, a ball travels it, and the number where it landed pops in. The caller decides it
   * once and never under reduced motion or Animations off; the drawing is final either way.
   */
  play?: boolean;
}) {
  const id = useId().replace(/:/g, '');
  const s = holeShape(hole.par, frame);
  const line = centerLine(s);
  const { plotted, ball: at } = plotShots(s, hole, shots);
  const holed = plotted.length > 0 && plotted[plotted.length - 1]!.shot.result === 'hole';
  const open = pending && !holed;
  const stops = plotted.map((p) => ({ n: p.n, at: p.from }));
  if (open) stops.push({ n: shots.length + 1, at });
  const wide = frame === 'wide';
  // The shots' clock: the first starts once the view has settled (base), each lasts the reveal beat and the next starts
  // when it lands. A stop shows when the shot that reached it lands; the tee's is there from the start.
  const lead = CH_DUR.base;
  const step = CH_DUR.reveal;
  const landsAt = (k: number) => lead + (k + 1) * step;
  const doneAt = landsAt(plotted.length - 1);
  const paths = plotted.map((p) => shotPath(p.from, p.to, p.shot.distanceUnitBefore === 'feet'));
  const timed = (delay: number): CSSProperties | undefined => (play ? ({ '--ch-rt-at': `${delay}s` } as CSSProperties) : undefined);
  const trees = [0.14, 0.32, 0.5, 0.68, 0.84].flatMap((f, i) => {
    const p = pointAlong(s, f);
    const d = s.fairway * (wide ? 1.25 : 1.35);
    const r = (wide ? 13 : 19) + (i % 3) * 3;
    return [
      { x: p.x + p.nx * d, y: p.y + p.ny * d, r },
      { x: p.x - p.nx * (d + 6), y: p.y - p.ny * (d + 6), r: r - 2 },
    ];
  });
  const sand = (f: number, side: number, k: number) => {
    const p = pointAlong(s, f);
    return { cx: p.x + p.nx * side * k, cy: p.y + p.ny * side * k };
  };
  const unit = rings === 'meters' ? 1.0936 : 1;
  const ringList = rings ? [50, 100, 150].map((v) => ({ v, r: ringRadius(s, v * unit, hole.yardage) })).filter((x): x is { v: number; r: number } => x.r != null) : [];
  const flagTop = s.pin.y - (wide ? 24 : 32);
  const flagW = wide ? 13 : 16;
  const name = `Hole ${hole.number}, par ${hole.par}: ${plotted.length === 0 ? 'no shots yet' : `${plural(plotted.length, 'shot')} so far${holed ? ', holed' : ''}`}`;
  return (
    // The wide frame (the shot screen's hero on a phone) fits whole at the right of a box shorter than its shape, never
    // cropped; its ground then runs past the drawing so the smaller hole has no edge. The tall frame fills its box.
    <svg viewBox={`0 0 ${s.w} ${s.h}`} preserveAspectRatio={wide ? 'xMaxYMid meet' : 'xMidYMid slice'} className={'ch-rt-map ch-rt-map--' + frame + (className ? ' ' + className : '')} role="img" aria-label={name}>
      <defs>
        <pattern id={`ch-rt-mow-${id}`} width="14" height="14" patternUnits="userSpaceOnUse" patternTransform={wide ? 'rotate(40)' : 'rotate(8)'}>
          <rect width="14" height="14" className="ch-rt-map__mow-a" />
          <rect width="7" height="14" className="ch-rt-map__mow-b" />
        </pattern>
      </defs>
      <rect x={wide ? -4 * s.w : 0} y={wide ? -s.h : 0} width={wide ? 5 * s.w : s.w} height={wide ? 3 * s.h : s.h} className="ch-rt-map__bg" />
      <g className="ch-rt-map__tree">
        {trees.map((t, i) => (
          <circle key={i} cx={t.x} cy={t.y} r={t.r} />
        ))}
      </g>
      <path d={line} className="ch-rt-map__rough" style={{ strokeWidth: s.fairway * 1.42 }} />
      <path d={line} className="ch-rt-map__fairway" stroke={`url(#ch-rt-mow-${id})`} style={{ strokeWidth: s.fairway }} />
      {hole.par !== 3 && <ellipse {...sand(hole.par === 3 ? 0.8 : 0.58, 1, s.fairway * (wide ? 0.55 : 0.6))} rx={s.fairway * 0.2} ry={s.fairway * 0.13} className="ch-rt-map__sand" />}
      <ellipse {...sand(0.93, -1, s.green.rx * 1.05)} rx={s.fairway * 0.16} ry={s.fairway * 0.11} className="ch-rt-map__sand" />
      <ellipse cx={s.pin.x} cy={s.pin.y} rx={s.green.rx + 6} ry={s.green.ry + 5} className="ch-rt-map__fringe" />
      <ellipse cx={s.pin.x} cy={s.pin.y} rx={s.green.rx} ry={s.green.ry} className="ch-rt-map__green" />
      {ringList.map((r) => (
        <g key={r.v}>
          <circle cx={s.pin.x} cy={s.pin.y} r={r.r} className="ch-rt-map__ring" />
          <text x={s.pin.x - r.r * 0.94} y={s.pin.y + r.r * 0.34} className="ch-rt-map__ringl" textAnchor="middle">
            {r.v}
          </text>
        </g>
      ))}
      <rect x={s.tee.x - 10} y={s.tee.y - 4} width="20" height="8" rx="2.5" className="ch-rt-map__tee" />
      {plotted.map((p, k) =>
        wide ? (
          <line key={p.n} x1={p.from.x} y1={p.from.y} x2={p.to.x} y2={p.to.y} className="ch-rt-map__shot" />
        ) : (
          <path key={p.n} d={paths[k]} pathLength={1} className={'ch-rt-map__shot' + (play ? ' is-play' : '')} style={timed(lead + k * step)} />
        ),
      )}
      {open && <line x1={at.x} y1={at.y} x2={s.pin.x} y2={s.pin.y} className={'ch-rt-map__aim' + (play ? ' is-play' : '')} style={timed(doneAt)} />}
      <line x1={s.pin.x} y1={s.pin.y} x2={s.pin.x} y2={flagTop} className="ch-rt-map__pole" />
      <path d={`M${s.pin.x},${flagTop} l${flagW},4.5 l-${flagW},4.5 z`} className="ch-rt-map__flag" />
      <circle cx={s.pin.x} cy={s.pin.y} r="2.4" className="ch-rt-map__cup" />
      {labels &&
        plotted
          .filter((p) => (p.to.x - p.from.x) ** 2 + (p.to.y - p.from.y) ** 2 > 70 * 70)
          .map((p) => {
            const text = mapLabel(p.shot, labels);
            const w = text.length * 6.6 + 20;
            const mx = (p.from.x + p.to.x) / 2 + 16;
            const my = (p.from.y + p.to.y) / 2;
            return (
              <g key={p.n} className={'ch-rt-map__label' + (play ? ' is-play' : '')} style={timed(landsAt(plotted.indexOf(p)))}>
                <rect x={mx} y={my - 13} width={w} height="26" rx="13" />
                <text x={mx + w / 2} y={my + 4.5} textAnchor="middle">
                  {text}
                </text>
              </g>
            );
          })}
      {play &&
        !wide &&
        plotted.map((p, k) => (
          // The ball in flight: SMIL moves it along the shot's own path; the CSS shows it only while it flies.
          <circle key={`ball-${p.n}`} r="4.5" className="ch-rt-map__ball" style={timed(lead + k * step)}>
            <animateMotion path={paths[k]} begin={`${lead + k * step}s`} dur={`${step}s`} fill="freeze" calcMode="spline" keyTimes="0;1" keySplines="0.22 1 0.36 1" />
          </circle>
        ))}
      {stops.map((st, i) => {
        const cur = open && i === stops.length - 1;
        const r = wide ? (cur ? 7.5 : 7) : 11;
        return (
          <g key={st.n} className={'ch-rt-map__stop' + (cur ? ' is-cur' : '') + (play && i > 0 ? ' is-play' : '')} style={timed(landsAt(i - 1))}>
            {cur && <circle cx={st.at.x} cy={st.at.y} r={r + 7} className="ch-rt-map__halo" />}
            <circle cx={st.at.x} cy={st.at.y} r={r} />
            <text x={st.at.x} y={st.at.y + (wide ? 3.5 : 4.5)} textAnchor="middle" className="ch-rt-map__n">
              {st.n}
            </text>
          </g>
        );
      })}
      {!wide && open && ball && (
        <g className={'ch-rt-map__left' + (play ? ' is-play' : '')} style={timed(doneAt)}>
          <rect x={at.x + 24} y={at.y - 14} width={ball.length * 8.4 + 22} height="28" rx="14" />
          <text x={at.x + 24 + (ball.length * 8.4 + 22) / 2} y={at.y + 5} textAnchor="middle">
            {ball}
          </text>
        </g>
      )}
    </svg>
  );
}

/**
 * The hole's shots so far, folded to one line (dots and the last shot) and
 * opened to every shot. CH-11308: before the first shot it says so. CH-11602:
 * the rows show at once (hidden from a screen reader while folded) and the
 * chevron turns (base, ease-out); it doesn't turn with reduced motion.
 * Marked `data-ch-no-pager`: the hole swipe (RoundTracking) never starts on it.
 */
export function ShotLog({
  shots,
  pref,
  onEdit,
  editDisabled = false,
  saved = null,
  onOpenChange,
}: {
  shots: ShotRecord[];
  pref: DistancePreference;
  /** Told as the log opens and closes, in the same turn (the shot screen holds the stage above it still). */
  onOpenChange?: (open: boolean) => void;
  /**
   * CH-11505 mid-hole: a recorded shot in the open log is tapped to change or delete it (useShotTracking's
   * handleEditShot), as Fairway's shot pills do before the hole is holed. Without it the rows are read-only.
   */
  onEdit?: (shot: ShotRecord) => void;
  /** While an undo or the hole's save runs, the rows can't be opened. */
  editDisabled?: boolean;
  /** The hole before this one has just saved ("Hole 4 saved · Birdie"): said here, in place of "No shots yet", for a few seconds. */
  saved?: string | null;
}) {
  const [open, setOpen] = useState(false);
  const bodyId = useId();
  if (!shots.length)
    return saved ? (
      <div className="ch-rt-log is-empty is-saved" role="status" data-ch-no-pager="">
        <Icon icon={Check} size={14} />
        {saved}
      </div>
    ) : (
      <div className="ch-rt-log is-empty" data-ch-code="CH-11308" data-ch-no-pager="">
        <Icon icon={Flag} size={14} />
        No shots yet on this hole
      </div>
    );
  const last = shots[shots.length - 1]!;
  const penalties = shots.filter((s) => s.isPenalty).length;
  const lastText = lastShotWords(last, pref);
  return (
    <div className={'ch-rt-log' + (open ? ' is-open' : '')} data-ch-no-pager="">
      <button data-ctl="CTL-P011-147"
        type="button"
        className="ch-rt-log__h"
        aria-expanded={open}
        aria-controls={bodyId}
        onClick={() => {
          onOpenChange?.(!open);
          setOpen(!open);
        }}
      >
        <span className="ch-rt-log__dots" aria-hidden="true">
          {shots.map((s, i) => (
            <i key={i} className={lieClass(s)}>
              {s.isPenalty ? 'P' : s.shotNumber}
            </i>
          ))}
        </span>
        <span className="ch-rt-log__t">
          <b>
            {shots.length} {pluralWord(shots.length, 'stroke')}
            {penalties ? ` · ${plural(penalties, 'penalty', 'penalties')}` : ''}
          </b>
          {/* The new line settles in on the next shot instead of swapping in place (F-0020); at once under reduced motion. */}
          <Swap swapKey={shots.length} inline>
            <em>{lastText}</em>
          </Swap>
        </span>
        <Icon icon={ChevronDown} size={16} className="ch-rt-log__chev" />
      </button>
      <div className="ch-rt-log__b" id={bodyId} hidden={!open}>
        <ol>
          {shots.map((s, i) => {
            const row = (
              <>
                <span className={'ch-rt-log__n ' + lieClass(s)} aria-hidden="true">
                  {s.isPenalty ? 'P' : s.shotNumber}
                </span>
                <span className="ch-rt-log__rb">
                  <b>{shotTitle(s)}</b>
                  <em>{shotLine(s, pref)}</em>
                </span>
                {s.isPenalty && <strong>+1</strong>}
              </>
            );
            return onEdit ? (
              <li key={s.id ?? `${s.shotNumber}-${i}`}>
                <button data-ctl="CTL-P011-148"
                  type="button"
                  className="ch-rt-log__r ch-rt-log__r--btn"
                  disabled={editDisabled}
                  aria-label={`Change shot ${s.shotNumber}: ${shotTitle(s)}, ${shotLine(s, pref)}`}
                  onClick={() => onEdit(s)}
                >
                  {row}
                  <Icon icon={Pencil} size={14} className="ch-rt-log__pen" />
                </button>
              </li>
            ) : (
              <li key={i} className="ch-rt-log__r">
                {row}
              </li>
            );
          })}
        </ol>
      </div>
    </div>
  );
}
