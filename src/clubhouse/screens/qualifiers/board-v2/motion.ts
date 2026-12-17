'use client';

/**
 * Zones + Race motion (docs/clubhouse/qualifier-leaderboard/MOTION.md; CH_QUALIFIER_BOARD in lib/motion.ts, a named
 * exception pending Open decision 4; flag clubhouse_qualifier_board_v2). The board is drawn whole and final on every
 * render; these functions only run Web Animations over it, each held at its start with fill "backwards" and finishing
 * on the drawn frame, so nothing depends on an animation to be right. Transform, opacity and stroke-dashoffset only.
 * Reduce Motion and Animations off (chMotionModeNow() other than 'full'): nothing runs; values and order are final.
 *
 * - First paint (useBoardFirstPaint): once per qualifier per session, never over a page the server drew.
 * - A re-read that changed the board (useBoardReplay): this extends useRankSlide. The same gate decides whether the board
 *   may move (not while scrolling, under a sheet or with reduced motion), rankMovers decides who moves, and the cards
 *   FLIP from where they were drawn: climbers with a lift, the others without, a newly scored card from below. A new
 *   round's dot pops and its card's tint flashes once.
 * - The race dots and the Rounds-in ring tween to new values (useTweenX, useRingTween).
 */
import { useEffect, useLayoutEffect, useRef, useSyncExternalStore, type RefObject } from 'react';
import { CH_DUR_MS, CH_EASE_IOS_CSS, CH_EASE_OUT_CSS, CH_QUALIFIER_BOARD as M } from '../../../lib/motion';
import { chMotionModeNow } from '../../../lib/reduced-motion';
import { rankMovers } from '../rank-slide';

const useIsoLayoutEffect = typeof window === 'undefined' ? useEffect : useLayoutEffect;
const noSubscribe = () => () => {};

type Animatable = Element & { animate?: Element['animate'] };

function run(el: Animatable | null | undefined, keyframes: Keyframe[], duration: number, delay = 0, easing = CH_EASE_OUT_CSS): void {
  if (!el || typeof el.animate !== 'function') return;
  el.animate(keyframes, { delay, duration, easing, fill: 'backwards' });
}

/** True when this moment may move: full motion (not Reduce Motion, not Animations off). */
export const boardMayMove = (): boolean => chMotionModeNow() === 'full';

// ── First paint ──────────────────────────────────────────────────────────────────────────────────────────────────────

const painted = new Set<string>();
/** Tests only: forget which boards have had their first paint this session. */
export function resetBoardMotion(): void {
  painted.clear();
}

const rise = (px: number): Keyframe[] => [{ opacity: 0, transform: `translateY(${px}px)` }, { opacity: 1, transform: 'none' }];

/** MOTION.md, first paint: runs on the marked parts under `root` (the phone qualifier's main). Exported for tests. */
export function playFirstPaint(root: HTMLElement): void {
  root.querySelectorAll<SVGCircleElement>('[data-qv2-ring]').forEach((el) => {
    const len = parseFloat(el.getAttribute('stroke-dasharray') ?? '0');
    const at = parseFloat(el.getAttribute('stroke-dashoffset') ?? '0');
    if (len > 0) run(el, [{ strokeDashoffset: len }, { strokeDashoffset: at }], M.ringMs, M.ringStartMs);
  });
  root.querySelectorAll('.ch-qv2-widget').forEach((el, i) => run(el, rise(M.widgetRisePx), CH_DUR_MS.reveal, i * M.widgetStepMs));
  root.querySelectorAll<HTMLElement>('.ch-qv2-race__dot').forEach((el) => {
    // From the axis's left end (−2) to the dot's place.
    run(el, [{ transform: `translateX(${-(el.offsetLeft + el.offsetWidth / 2)}px)` }, { transform: 'none' }], M.raceMs, M.raceStartMs);
  });
  root.querySelectorAll('.ch-qv2-ins').forEach((el, i) => run(el, rise(M.insightRisePx), M.insightMs, M.insightStartMs + i * M.insightStepMs));
  root.querySelectorAll('.ch-qv2-zhead, .ch-qv2-item, .ch-qv2-cut, .ch-qv2-chip').forEach((el, i) => run(el, rise(M.cardRisePx), M.cardMs, Math.min(i, M.cardMaxSteps - 1) * M.cardStepMs));
  root.querySelectorAll('.ch-qv2-dots i[data-dot="filled"]').forEach((el, i) => run(el, [{ opacity: 0, transform: 'scale(0.4)' }, { opacity: 1, transform: 'none' }], CH_DUR_MS.marks, i * M.dotStepMs, CH_EASE_IOS_CSS));
}

/**
 * The board's first paint, decided once at mount: the first board of this qualifier this session that the client drew
 * itself (a push into it), in full motion. A page the server drew is already on screen, and rewinding it would be motion
 * over content the coach is reading, so a hydrated mount plays nothing (and spends the session's one play).
 */
export function useBoardFirstPaint(root: RefObject<HTMLElement | null>, id: string | null): void {
  const hydrating = useSyncExternalStore(noSubscribe, () => false, () => true);
  const atMount = useRef(hydrating);
  useIsoLayoutEffect(() => {
    if (!id || painted.has(id)) return;
    painted.add(id);
    if (atMount.current || !boardMayMove() || !root.current) return;
    playFirstPaint(root.current);
    // Decided once, at mount.
  }, []);
}

// ── A re-read that changed the board ─────────────────────────────────────────────────────────────────────────────────

export interface ChMove {
  id: string;
  /** How far up (negative) or down the card was drawn before, from where it is now, in px. */
  dy: number;
  /** lift: a climber; slide: moved down or passed; enter: newly on the board (it was yet to post). */
  kind: 'lift' | 'slide' | 'enter';
}

/**
 * Which cards move and how (MOTION.md, new round, step 3 and 4): every mover rankMovers named that is drawn in both
 * frames slides from where it was; a climber (moved up) lifts. A card that is on the board now and was not before
 * (`entered`) enters from below. Rows that kept their order, and moves under a pixel, hold still.
 */
export function movesOf(before: ReadonlyMap<string, number>, after: ReadonlyMap<string, number>, moved: ReadonlyMap<string, number>, entered: ReadonlySet<string>): ChMove[] {
  const out: ChMove[] = [];
  for (const [id, by] of moved) {
    const was = before.get(id);
    const now = after.get(id);
    if (was == null || now == null) continue;
    const dy = was - now;
    if (Math.abs(dy) < 1) continue;
    out.push({ id, dy, kind: by > 0 ? 'lift' : 'slide' });
  }
  for (const id of entered) if (after.has(id) && !before.has(id)) out.push({ id, dy: 0, kind: 'enter' });
  return out;
}

const byRank = (root: HTMLElement, id: string) => root.querySelector<HTMLElement>(`[data-rank-id="${CSS.escape(id)}"]`);

/** Runs the moves (MOTION.md, new round, steps 3 and 4), starting at `start` ms. Exported for tests. */
export function playMoves(root: HTMLElement, moves: readonly ChMove[], start: number = M.moveStartMs): void {
  for (const m of moves) {
    const el = byRank(root, m.id);
    if (!el) continue;
    for (const a of el.getAnimations?.() ?? []) a.cancel();
    const lift = el.querySelector('.ch-qv2-lift');
    if (m.kind === 'slide') {
      run(el, [{ transform: `translateY(${m.dy}px)` }, { transform: 'none' }], M.slideMs, start + M.slideLagMs, CH_EASE_IOS_CSS);
      continue;
    }
    const shadow: Keyframe[] = [{ opacity: 0 }, { opacity: 1, offset: M.liftAt }, { opacity: 0 }];
    if (m.kind === 'lift') {
      run(
        el,
        [
          { transform: `translateY(${m.dy}px)` },
          { transform: `translateY(${m.dy * (1 - M.liftAt)}px) scale(${M.liftScale})`, offset: M.liftAt },
          { transform: 'none' },
        ],
        M.liftMs,
        start,
        CH_EASE_IOS_CSS,
      );
    } else {
      run(
        el,
        [
          { opacity: 0, transform: `translateY(${M.enterRisePx}px) scale(${M.enterScale})` },
          { opacity: 1, transform: `translateY(${-M.enterOverPx}px) scale(${M.liftScale})`, offset: M.liftAt },
          { opacity: 1, transform: 'none' },
        ],
        M.liftMs,
        start,
        CH_EASE_IOS_CSS,
      );
    }
    run(lift, shadow, M.liftMs, start, CH_EASE_IOS_CSS);
  }
}

/** The new round dots (MOTION.md, new round, step 7): each `[player, round]` pops its dot and flashes its card's tint. Exported for tests. */
export function playNewRounds(root: HTMLElement, fresh: ReadonlyArray<readonly [string, number]>): void {
  for (const [id, n] of fresh) {
    const card = byRank(root, id);
    if (!card) continue;
    run(card.querySelector(`.ch-qv2-dots i[data-n="${n}"]`), [{ opacity: 0, transform: 'scale(0.4)' }, { opacity: 1, transform: 'none' }], M.popMs, M.popStartMs, CH_EASE_IOS_CSS);
    run(card.querySelector('.ch-qv2-wash'), [{ opacity: 1 }, { opacity: 0 }], M.flashMs, M.popStartMs);
  }
}

/** Each card's top under `root`, by its rank id, from layout relative to the root (so a scroll changes nothing). */
export function cardTops(root: HTMLElement): Map<string, number> {
  const top = root.getBoundingClientRect().top;
  const out = new Map<string, number>();
  root.querySelectorAll<HTMLElement>('[data-rank-id]').forEach((el) => out.set(el.dataset.rankId!, el.getBoundingClientRect().top - top));
  return out;
}

/** Each card's filled round numbers, by rank id. */
export function filledRounds(root: HTMLElement): Map<string, Set<number>> {
  const out = new Map<string, Set<number>>();
  root.querySelectorAll<HTMLElement>('[data-rank-id]').forEach((el) => {
    out.set(el.dataset.rankId!, new Set([...el.querySelectorAll<HTMLElement>('.ch-qv2-dots i[data-dot="filled"]')].map((d) => Number(d.dataset.n))));
  });
  return out;
}

/** The rounds filled now that were not before, for cards drawn in both frames or newly on the board. */
export function newRounds(before: ReadonlyMap<string, ReadonlySet<number>>, after: ReadonlyMap<string, ReadonlySet<number>>): Array<[string, number]> {
  const out: Array<[string, number]> = [];
  for (const [id, now] of after) {
    const was = before.get(id) ?? new Set<number>();
    for (const n of now) if (!was.has(n)) out.push([id, n]);
  }
  return out;
}

/**
 * MOTION.md, new round, while the screen is open (steps 3 to 7, no banner). `signature` changes when the board does
 * (the order and each player's rounds); `go` is useRankSlide's answer for this render (the order changed and the board
 * may move); `moved` is useRankMovers'. The first layout only records where everything is.
 */
export function useBoardReplay(root: RefObject<HTMLElement | null>, signature: string, go: boolean, moved: ReadonlyMap<string, number>): void {
  const tops = useRef<Map<string, number> | null>(null);
  const dots = useRef<Map<string, Set<number>>>(new Map());
  const latest = useRef({ go, moved });
  latest.current = { go, moved };
  useIsoLayoutEffect(() => {
    const el = root.current;
    if (!el) return;
    const before = tops.current;
    const beforeDots = dots.current;
    const after = cardTops(el);
    const afterDots = filledRounds(el);
    tops.current = after;
    dots.current = afterDots;
    if (!before || !boardMayMove()) return;
    if (latest.current.go) {
      const entered = new Set([...after.keys()].filter((id) => !before.has(id)));
      playMoves(el, movesOf(before, after, latest.current.moved, entered));
    }
    playNewRounds(el, newRounds(beforeDots, afterDots));
    // Runs when the board changes; `go` and `moved` are read on that render.
  }, [signature]);
}

// ── New since last seen (last-seen.ts) ──────────────────────────────────────────────────────────────────────────────

/**
 * MOTION.md, new round since last seen, step 1 and 3 to 7, from the order the coach last saw. Slot i of that order is
 * where the card now in slot i is drawn, so each mover rankMovers names starts from its old slot; a player newly scored
 * enters from below; the new rounds pop and flash. Returns the moves, for the rank chips. Exported for tests.
 */
export function playSeenReplay(root: HTMLElement, before: readonly string[], fresh: ReadonlyArray<readonly [string, number]>): Map<string, number> {
  const tops = cardTops(root);
  const now = [...tops.keys()];
  const was = before.filter((id) => tops.has(id));
  const moved = rankMovers(was, now);
  if (!boardMayMove()) return moved;
  const from = new Map<string, number>();
  was.forEach((id, i) => {
    const slot = tops.get(now[i]!);
    if (slot != null) from.set(id, slot);
  });
  const entered = new Set(now.filter((id) => !was.includes(id)));
  playMoves(root, movesOf(from, tops, moved, entered));
  playNewRounds(root, fresh);
  return moved;
}

/** MOTION.md, new round since last seen, step 2: the banner drops in. Still under Reduce Motion. Exported for tests. */
export function playBanner(el: HTMLElement | null): void {
  if (!boardMayMove()) return;
  run(el, [{ opacity: 0, transform: `translateY(${-M.bannerDropPx}px) scale(${M.bannerScale})` }, { opacity: 1, transform: 'none' }], CH_DUR_MS.reveal, M.bannerStartMs, CH_EASE_IOS_CSS);
}

/** MOTION.md, new round, step 6: marks positioned by `left` (the race dots) glide from where they were drawn. */
export function useTweenX(root: RefObject<HTMLElement | null>, selector: string, signature: string): void {
  const lefts = useRef<Map<string, number> | null>(null);
  useIsoLayoutEffect(() => {
    const el = root.current;
    if (!el) return;
    const now = new Map<string, number>();
    const marks = [...el.querySelectorAll<HTMLElement>(selector)];
    for (const m of marks) now.set(m.dataset.playerId ?? '', m.offsetLeft);
    const before = lefts.current;
    lefts.current = now;
    if (!before || !boardMayMove()) return;
    for (const m of marks) {
      const was = before.get(m.dataset.playerId ?? '');
      const dx = was == null ? 0 : was - m.offsetLeft;
      if (Math.abs(dx) >= 1) run(m, [{ transform: `translateX(${dx}px)` }, { transform: 'none' }], M.tweenMs);
    }
  }, [signature]);
}

/** MOTION.md, new round, step 6: the Rounds-in ring fills from the share it showed to the new one. */
export function useRingTween(ring: RefObject<SVGCircleElement | null>, offset: number): void {
  const was = useRef<number | null>(null);
  useIsoLayoutEffect(() => {
    const before = was.current;
    was.current = offset;
    if (before == null || before === offset || !boardMayMove()) return;
    run(ring.current, [{ strokeDashoffset: before }, { strokeDashoffset: offset }], M.tweenMs);
  }, [offset]);
}
