'use client';

import { useCallback, useEffect, useLayoutEffect, useRef, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react';
import Link from 'next/link';
import { AnimatePresence, m, useIsPresent, type Variants } from 'motion/react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import type { ChReviewHole, ChReviewShot } from '../../data/round-review-shape';
import { holeLabel } from '../../data/hole-label';
import { formatFixed } from '../../lib/format';
import { CH_DUR, CH_EASE_OUT, CH_EASE_OUT_CSS, chFade } from '../../lib/motion';
import { plural } from '../../lib/plural';
import { useChMotionMode, type ChMotionMode } from '../../lib/reduced-motion';
import { Icon } from '../../ui/Icon';
import { InlineNotice } from '../../ui/Notices';
import { ScoreMark } from '../../ui/ScoreMark';
import { Tile } from '../../ui/Tile';
import { Tooltip } from '../../ui/Tooltip';
import { CorrectHole } from './CorrectHole';
import { ShotTrail } from './RoundZones';
import { below, shiftOf } from './round-glide';
import { scoreName } from './track/labels';

/** P-7 4.5.4: earlier plays of this hole at this course, and where its history is. */
export interface HereBefore {
  avg: number;
  n: number;
  href: string | null;
  who: string | null;
}

const LIE_WORD: Record<ChReviewShot['lie'], string> = { fairway: 'Fairway', rough: 'Rough', sand: 'Sand', green: 'On the green', hole: 'Holed', penalty: 'Penalty', other: 'Other', tee: 'Tee' };

interface ShotRow {
  key: number;
  mark: string;
  words: string;
  /** Club, miss, a putt's lengths and reads: beside the words, quieter. */
  more: string;
  left: string | null;
  /** For a screen reader: what the shot was and where it started. */
  spoken: string;
  penalty?: boolean;
}

const quiet = (s: string) => (s.charAt(0).toLowerCase() + s.slice(1)).replaceAll(' · ', ', ');

/** The hole's shots as rows: one each, with the putts that finish it folded into one ("2 putts"). */
export function shotRows(shots: readonly ChReviewShot[]): ShotRow[] {
  let end = shots.length;
  while (end > 0 && shots[end - 1]!.kind === 'Putt' && !shots[end - 1]!.penalty) end -= 1;
  const rows = shots.slice(0, end).map((s): ShotRow => {
    if (s.penalty) return { key: s.n, mark: '+1', words: 'Penalty stroke', more: s.miss ?? '', left: null, spoken: '', penalty: true };
    return {
      key: s.n,
      mark: String(s.n),
      words: LIE_WORD[s.lie],
      more: [s.club, s.miss, s.read && quiet(s.read)].filter(Boolean).join(', '),
      left: s.lie === 'hole' || !s.to ? null : `${s.to} left`,
      spoken: [s.kind, s.from && `from ${s.from}`].filter(Boolean).join(' '),
    };
  });
  const putts = shots.slice(end);
  if (putts.length)
    rows.push({
      key: putts[0]!.n,
      mark: String(putts[0]!.n),
      words: plural(putts.length, 'putt'),
      more: putts
        .map((p) => [p.from, p.miss, p.read && quiet(p.read)].filter(Boolean).join(', '))
        .filter(Boolean)
        .join(', then '),
      left: null,
      spoken: '',
    });
  return rows;
}

/** Forward comes in from the right. The way is read as a pane leaves, so a turn back never sends it off the wrong side. */
const paneVariants = (mode: ChMotionMode): Variants =>
  mode === 'full'
    ? {
        enter: (dir: number) => ({ opacity: 0, x: 28 * dir }),
        here: { opacity: 1, x: 0, transition: { duration: CH_DUR.base, ease: CH_EASE_OUT } },
        gone: (dir: number) => ({ opacity: 0, x: -14 * dir, transition: { duration: CH_DUR.quick, ease: CH_EASE_OUT } }),
      }
    : { enter: { opacity: 0 }, here: { opacity: 1, transition: chFade(mode) }, gone: { opacity: 0, transition: chFade(mode) } };

/** One hole. The next slides in from the side it was asked for and the last leaves the other way (CH-11604). */
function Pane({ dir, mode, children }: { dir: number; mode: ChMotionMode; children: ReactNode }) {
  const here = useIsPresent();
  return (
    <m.div className="ch-rv-pane" custom={dir} variants={paneVariants(mode)} initial="enter" animate="here" exit="gone" aria-hidden={here ? undefined : true} inert={!here}>
      {children}
    </m.div>
  );
}

/** Past this much of the card's width, or let go this fast (px a ms, over the last `recent` ms) after at least `flick`, a swipe changes the hole. */
const SWIPE = { slop: 8, flick: 24, edge: 24, commit: 0.42, speed: 0.35, recent: 80, least: 8, soft: 0.25 } as const;

/** A thrown hole is gone in this long, and the next one arrives within the base beat. */
const THROWN_MS = 110;

/**
 * iPhone: the hole follows a sideways finger and changes when let go far or fast enough. It starts after 8px, only when the
 * finger goes more sideways than down, and never from the screen's left edge, which is Back's. At the first and last hole it
 * gives a little and returns. The page still scrolls down under it (`touch-action: pan-y`).
 */
function useHoleSwipe(on: boolean, mode: ChMotionMode, canStep: (d: -1 | 1) => boolean, onStep: (d: -1 | 1) => void) {
  const box = useRef<HTMLDivElement>(null);
  const drag = useRef<{ id: number; x: number; y: number; from: number; at: number; live: boolean; dx: number; trail: { x: number; t: number }[] } | null>(null);
  const back = useRef<Animation | null>(null);
  const rest = useCallback(
    (from: number) => {
      const el = box.current;
      if (!el) return;
      el.style.transform = '';
      if (from && mode === 'full' && typeof el.animate === 'function') back.current = el.animate([{ transform: `translateX(${from}px)` }, { transform: 'none' }], { duration: CH_DUR.quick * 1000, easing: CH_EASE_OUT_CSS });
    },
    [mode],
  );
  if (!on) return { box, handlers: {} };
  const end = (e: ReactPointerEvent, kept: boolean) => {
    const d = drag.current;
    if (!d || d.id !== e.pointerId) return;
    drag.current = null;
    // A finger that only stopped a hole on its way back lets it go on.
    if (!d.live) {
      if (d.at) rest(d.at);
      return;
    }
    const el = box.current;
    const width = el?.offsetWidth ?? 1;
    const dir: -1 | 1 = d.dx < 0 ? 1 : -1;
    // How the finger was moving as it left, not over the whole drag: a slow pull with a flick at its end turns the hole, and
    // one that is on its way back when it leaves does not.
    const at = d.trail.find((p) => e.timeStamp - p.t <= SWIPE.recent && e.timeStamp - p.t >= SWIPE.least) ?? d.trail[0]!;
    const speed = (e.clientX - at.x) / Math.max(1, e.timeStamp - at.t);
    const fast = Math.abs(speed) > SWIPE.speed;
    const on = speed < 0 === d.dx < 0;
    if (kept && canStep(dir) && (fast ? on && Math.abs(d.dx) > SWIPE.flick : Math.abs(d.dx) > width * SWIPE.commit)) {
      if (!el || mode !== 'full' || typeof el.animate !== 'function') {
        rest(0);
        onStep(dir);
        return;
      }
      // The old hole goes on the way it was thrown, then the new one comes in; the copy that leaves is already out of sight.
      const out = el.animate([{ transform: `translateX(${d.dx}px)`, opacity: 1 }, { transform: `translateX(${d.dx - dir * 40}px)`, opacity: 0 }], { duration: THROWN_MS, easing: CH_EASE_OUT_CSS, fill: 'forwards' });
      out.onfinish = () => {
        el.toggleAttribute('data-thrown', true);
        onStep(dir);
        rest(0);
        out.cancel();
      };
    } else rest(mode === 'full' ? (canStep(dir) ? d.dx : d.dx * SWIPE.soft) : 0);
  };
  return {
    box,
    handlers: {
      onPointerDown: (e: ReactPointerEvent) => {
        if (e.pointerType === 'mouse' || !e.isPrimary || e.clientX < SWIPE.edge) return;
        // A hole still springing back stops under the finger and goes on from there.
        const el = box.current;
        const at = el && back.current?.playState === 'running' ? shiftOf(el).x : 0;
        back.current?.cancel();
        back.current = null;
        if (el && at) el.style.transform = `translateX(${at}px)`;
        // At the round's ends the hole is drawn at a part of the finger's way, so it goes on from the whole of it.
        const from = canStep(at < 0 ? 1 : -1) ? at : at / SWIPE.soft;
        drag.current = { id: e.pointerId, x: e.clientX, y: e.clientY, from, at, live: false, dx: from, trail: [{ x: e.clientX, t: e.timeStamp }] };
      },
      onPointerMove: (e: ReactPointerEvent) => {
        const d = drag.current;
        if (!d || d.id !== e.pointerId) return;
        const dx = e.clientX - d.x + d.from;
        d.trail.push({ x: e.clientX, t: e.timeStamp });
        while (d.trail.length > 2 && e.timeStamp - d.trail[1]!.t > SWIPE.recent) d.trail.shift();
        if (!d.live) {
          const dy = Math.abs(e.clientY - d.y);
          const across = Math.abs(e.clientX - d.x);
          if (Math.max(across, dy) <= SWIPE.slop) return;
          // The first move past the slop settles whose it is: the page's, down, or the hole's, sideways.
          if (across <= dy) {
            drag.current = null;
            if (d.at) rest(d.at);
            return;
          }
          d.live = true;
          e.currentTarget.setPointerCapture?.(e.pointerId);
        }
        d.dx = dx;
        const el = box.current;
        if (el && mode === 'full') el.style.transform = `translateX(${Math.round(canStep(dx < 0 ? 1 : -1) ? dx : dx * SWIPE.soft)}px)`;
      },
      onPointerUp: (e: ReactPointerEvent) => end(e, true),
      onPointerCancel: (e: ReactPointerEvent) => end(e, false),
    },
  };
}

/**
 * What follows the card in its column glides to its new place when a hole has more or fewer shots (as ui/Swap does). Holes
 * picked quickly after one another go on from wherever the glide has got to.
 */
function useGlide(card: { current: HTMLElement | null }, key: number, mode: ChMotionMode) {
  const was = useRef<{ key: number; h: number } | null>(null);
  const gliding = useRef(new WeakMap<Element, Animation>());
  useLayoutEffect(() => {
    const el = card.current;
    if (!el) return;
    const h = el.offsetHeight;
    const before = was.current;
    was.current = { key, h };
    if (!before || before.key === key || before.h === h || mode !== 'full') return;
    for (const n of below(el)) {
      if (typeof n.animate !== 'function') continue;
      const last = gliding.current.get(n);
      const from = before.h - h + (last?.playState === 'running' ? shiftOf(n).y : 0);
      last?.cancel();
      gliding.current.set(n, n.animate([{ transform: `translateY(${from}px)` }, { transform: 'none' }], { duration: CH_DUR.base * 1000, easing: CH_EASE_OUT_CSS }));
    }
  });
}

/** One hole of the round: the score, the shots drawn and listed, the way to the next one and to this hole's history. */
export function HoleCard({
  hole,
  nineStart = 1,
  first,
  last,
  dir,
  phone,
  shotsError,
  onStep,
  onRetry,
  retrying,
  before = null,
  bare = false,
  correct = null,
}: {
  hole: ChReviewHole;
  nineStart?: 1 | 10;
  /** The round's first and last holes: the keys stop there. */
  first: boolean;
  last: boolean;
  dir: 1 | -1;
  phone: boolean;
  shotsError: boolean;
  onStep: (d: -1 | 1) => void;
  onRetry: () => void;
  retrying: boolean;
  /** Null under two plays. */
  before?: HereBefore | null;
  /** No hole of the round has a shot, so the card holds no room for them. */
  bare?: boolean;
  /** RND-C18: the player's own posted round, whose tracked holes can be corrected; null for everyone else. */
  correct?: { roundId: string; waits: boolean } | null;
}) {
  const mode = useChMotionMode();
  const card = useRef<HTMLDivElement>(null);
  const { box, handlers } = useHoleSwipe(phone, mode, (d) => (d === 1 ? !last : !first), onStep);
  useGlide(card, hole.n, mode);
  // A hole changed any other way (the scorecard, the chart) leaves no drag behind it.
  useEffect(() => {
    const el = box.current;
    if (!el) return undefined;
    el.style.transform = '';
    const settled = window.setTimeout(() => el.removeAttribute('data-thrown'), CH_DUR.base * 1000);
    return () => window.clearTimeout(settled);
  }, [box, hole.n]);
  const at = holeLabel(hole.n, nineStart);
  const sub = [hole.par != null ? `Par ${hole.par}` : null, hole.yards ? `${hole.yards} yards` : null, hole.penalties ? plural(hole.penalties, 'penalty', 'penalties') : null].filter(Boolean).join(', ');
  const word = hole.score == null ? 'Score not recorded' : hole.par == null ? 'Par not recorded' : scoreName(hole.score, hole.par);
  const fixable = correct && !shotsError && hole.shots.length > 0 ? correct : null;
  return (
    <div ref={card} id="ch-rz-card" className="ch-rv-hole" aria-live="polite">
      <Tile
        title={`Hole ${at}`}
        className="ch-rv-tile"
        action={
          <div className="ch-rv-step">
            <Tooltip>
              <button data-ctl="CTL-P011-035" type="button" data-ch-press="" onClick={() => onStep(-1)} disabled={first} aria-label="Previous hole">
                <Icon icon={ChevronLeft} size={16} />
              </button>
            </Tooltip>
            <Tooltip>
              <button data-ctl="CTL-P011-036" type="button" data-ch-press="" onClick={() => onStep(1)} disabled={last} aria-label="Next hole">
                <Icon icon={ChevronRight} size={16} />
              </button>
            </Tooltip>
          </div>
        }
      >
        {sub && <p className="ch-rv-sub ch-num">{sub}</p>}
        <div className={'ch-rv-stage' + (bare || shotsError ? ' is-bare' : '')} {...handlers}>
          <div ref={box} className="ch-rv-stage__in">
            <AnimatePresence mode="popLayout" initial={false} custom={dir}>
              <Pane key={hole.n} dir={dir} mode={mode}>
                <p className="ch-rv-result">
                  <ScoreMark score={hole.score} par={hole.par} size="sm" hidden />
                  {hole.score != null && <span className="ch-sr-only">{`${hole.score}, `}</span>}
                  <b>{word}</b>
                </p>
                {shotsError ? (
                  <InlineNotice code="CH-11205" title="The shots for this round didn’t load" body="The scorecard is right; only the shot-by-shot detail is missing. Try again." onRetry={onRetry} retrying={retrying} />
                ) : hole.shots.length === 0 ? (
                  <p className="ch-rv-none" data-ch-code="CH-11306">
                    No shots were tracked on this hole. It was scored as a total.
                  </p>
                ) : (
                  <>
                    <ShotTrail hole={hole} />
                    <ol className="ch-rv-shots">
                      {shotRows(hole.shots).map((s) => (
                        <li key={s.key} className={s.penalty ? 'is-pen' : undefined}>
                          <span className="ch-rv-shots__n ch-num">{s.mark}</span>
                          <span className="ch-rv-shots__t">
                            {s.words}
                            {s.spoken && <span className="ch-sr-only">{`, ${s.spoken}`}</span>}
                            {s.more && ' '}
                            {s.more && <small>{s.more}</small>}
                          </span>
                          {s.left && <b className="ch-num">{s.left}</b>}
                        </li>
                      ))}
                    </ol>
                  </>
                )}
                {before && hole.par != null && (
                  <p className="ch-rv-before ch-num">
                    {before.who ? `${before.who} here before` : 'Here before'}: {formatFixed(hole.par + before.avg, 1)} average, {before.n} times
                  </p>
                )}
              </Pane>
            </AnimatePresence>
          </div>
        </div>
        {(before?.href || fixable) && (
          <div className="ch-rv-foot">
            {before?.href && (
              <Link data-ctl="CTL-P011-037" className="ch-rv-foot__go" href={before.href}>
                Hole {at} history
                <Icon icon={ChevronRight} size={14} />
              </Link>
            )}
            {fixable && <CorrectHole key={`fix-${hole.n}`} roundId={fixable.roundId} hole={hole.n} waits={fixable.waits} />}
          </div>
        )}
      </Tile>
    </div>
  );
}
