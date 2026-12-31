'use client';

/**
 * Zones + Race motion (docs/clubhouse/qualifier-leaderboard/MOTION.md; CH_QUALIFIER_BOARD in lib/motion.ts, a named
 * exception pending Open decision 4). The board is drawn whole and final on every
 * render; these functions only run Web Animations over it, each held at its start with fill "backwards" and finishing
 * on the drawn frame, so nothing depends on an animation to be right. Transform, opacity and stroke-dashoffset only.
 * Reduce Motion and Animations off (chMotionModeNow() other than 'full'): nothing runs; values and order are final.
 *
 * - No first-paint entrance: the board is on screen whole on its first frame (src/clubhouse/AGENTS.md: content is visible
 *   on the first frame, no first-paint stagger). Only a change the coach is watching moves.
 * - A re-read that changed the board (useBoardReplay): this extends useRankSlide. The same gate decides whether the board
 *   may move (not while scrolling, under a sheet or with reduced motion), rankMovers decides who climbed, and every card
 *   whose place changed FLIPs from where it was drawn: climbers with a lift, over the others, which slide to make room; a
 *   newly scored card from below. A new
 *   round's dot pops and its card's tint flashes once.
 * - The race dots and the Rounds-in ring tween to new values (useTweenX, useRingTween).
 */
import { useEffect, useLayoutEffect, useRef, type RefObject } from 'react';
import { CH_DUR_MS, CH_EASE_IOS_CSS, CH_EASE_OUT_CSS, CH_QUALIFIER_BOARD as M } from '../../../lib/motion';
import { chMotionModeNow } from '../../../lib/reduced-motion';
import { drawnOffset } from '../../../lib/drawn-offset';
import { rankMovers } from '../rank-slide';

const useIsoLayoutEffect = typeof window === 'undefined' ? useEffect : useLayoutEffect;

type Animatable = Element & { animate?: Element['animate'] };

function run(el: Animatable | null | undefined, keyframes: Keyframe[], duration: number, delay = 0, easing = CH_EASE_OUT_CSS): void {
  if (!el || typeof el.animate !== 'function') return;
  el.animate(keyframes, { delay, duration, easing, fill: 'backwards' });
}

/** True when this moment may move: full motion (not Reduce Motion, not Animations off). */
export const boardMayMove = (): boolean => chMotionModeNow() === 'full';

// ── A re-read that changed the board ─────────────────────────────────────────────────────────────────────────────────

export interface ChMove {
  id: string;
  /** How far up (negative) or down the card was drawn before, from where it is now, in px. */
  dy: number;
  /** lift: a climber; slide: moved down or passed; enter: newly on the board (it was yet to post). */
  kind: 'lift' | 'slide' | 'enter';
  /** The card was still moving when the board changed again: `dy` is from where it was drawn, at this scale, and it goes on at once. */
  from?: number;
}

/**
 * Which cards move and how (MOTION.md, new round, step 3 and 4): every mover rankMovers named that is drawn in both
 * frames slides from where it was; a climber (moved up) lifts. A card that is on the board now and was not before
 * (`entered`) enters from below. The cards it passed slide to make room; moves under a pixel hold still. `drawn` holds the
 * cards still moving from the update before: each goes on from where it is drawn.
 */
export function movesOf(before: ReadonlyMap<string, number>, after: ReadonlyMap<string, number>, moved: ReadonlyMap<string, number>, entered: ReadonlySet<string>, drawn: ReadonlyMap<string, { y: number; scale: number }> = new Map()): ChMove[] {
  const out: ChMove[] = [];
  for (const [id, by] of moved) {
    const was = before.get(id);
    const now = after.get(id);
    if (was == null || now == null) continue;
    const mid = drawn.get(id);
    const dy = was + (mid?.y ?? 0) - now;
    if (Math.abs(dy) < 1) continue;
    out.push({ id, dy, kind: by > 0 ? 'lift' : 'slide', ...(mid ? { from: mid.scale } : {}) });
  }
  // Not a mover, but its place shifted: it makes room in step, never in one jump under the climber.
  for (const [id, now] of after) {
    const was = before.get(id);
    const mid = drawn.get(id);
    if (moved.has(id) || was == null || Math.abs(was - now) < 1) continue;
    out.push({ id, dy: was + (mid?.y ?? 0) - now, kind: 'slide', ...(mid ? { from: mid.scale } : {}) });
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
    // A card already on its way doesn't stop to wait for the beat.
    const running = m.from != null;
    const first = `translateY(${m.dy}px)${running && m.from !== 1 ? ` scale(${m.from})` : ''}`;
    if (m.kind === 'slide') {
      run(el, [{ transform: first }, { transform: 'none' }], M.slideMs, running ? 0 : start + M.slideLagMs, CH_EASE_IOS_CSS);
      continue;
    }
    const shadow: Keyframe[] = [{ opacity: 0 }, { opacity: 1, offset: M.liftAt }, { opacity: 0 }];
    if (m.kind === 'lift') {
      run(
        el,
        [
          // Over the cards it passes, which are later in the list and on their way too.
          { transform: first, zIndex: 1 },
          { transform: `translateY(${m.dy * (1 - M.liftAt)}px) scale(${M.liftScale})`, zIndex: 1, offset: M.liftAt },
          { transform: 'none', zIndex: 1 },
        ],
        M.liftMs,
        running ? 0 : start,
        CH_EASE_IOS_CSS,
      );
    } else {
      run(
        el,
        [
          { opacity: 0, transform: `translateY(${M.enterRisePx}px) scale(${M.enterScale})` },
          { opacity: 1, offset: M.liftAt },
          { opacity: 1, transform: 'none' },
        ],
        M.liftMs,
        start,
        CH_EASE_IOS_CSS,
      );
    }
    run(lift, shadow, M.liftMs, running ? 0 : start, CH_EASE_IOS_CSS);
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

type Drawn = ReturnType<typeof drawnOffset>;

/**
 * Each card's top under `root`, by its rank id, relative to the root (so a scroll changes nothing), and the cards a running
 * move holds away from it. A rect includes that move, so it is taken back out: a scale is about the centre, so the centre
 * less the drawn offset is the layout's own.
 */
export function cardTops(root: HTMLElement): { tops: Map<string, number>; drawn: Map<string, Drawn> } {
  const top = root.getBoundingClientRect().top;
  const tops = new Map<string, number>();
  const drawn = new Map<string, Drawn>();
  root.querySelectorAll<HTMLElement>('[data-rank-id]').forEach((el) => {
    const id = el.dataset.rankId!;
    const mid = drawnOffset(el);
    const rect = el.getBoundingClientRect();
    tops.set(id, rect.top + (rect.height - rect.height / mid.scale) / 2 - mid.y - top);
    if (Math.abs(mid.y) >= 1) drawn.set(id, mid);
  });
  return { tops, drawn };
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
    const { tops: after, drawn } = cardTops(el);
    const afterDots = filledRounds(el);
    tops.current = after;
    dots.current = afterDots;
    if (!before || !boardMayMove()) return;
    if (latest.current.go) {
      const entered = new Set([...after.keys()].filter((id) => !before.has(id)));
      playMoves(el, movesOf(before, after, latest.current.moved, entered, drawn));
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
  const { tops } = cardTops(root);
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
