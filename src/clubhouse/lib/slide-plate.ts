'use client';

import { useLayoutEffect, useRef, type RefObject } from 'react';
import { CH_DUR, CH_EASE, CH_EASE_IOS, CH_EASE_IOS_CSS, CH_FADE_MS, chSpringCurve, type ChSpringKind } from './motion';
import { chMotionModeNow } from './reduced-motion';

/**
 * The thumb of every segmented control and the section strip's pill (MOTION-AND-VISUAL 3.3, 4.2's motion line): the base
 * beat on the iOS curve, with no overshoot (production audit 2026-11-15, S3.1, MOT-08: the 360 ms overshooting
 * `(.34, 1.3, .64, 1)` is gone). `tween: 'thumb'`. Under Reduce Motion it fades in at its new place instead (3.11).
 */
export const CH_THUMB = { ms: CH_DUR.base * 1000, ease: CH_EASE_IOS } as const;
export type SlidePlateTween = keyof typeof CH_DUR | 'thumb';

/**
 * A selected plate that slides from the option it left to the one chosen (a segmented chip, the strip's plate, a tab
 * bar's underline). The plate is rendered inside the chosen option only; when `key` changes this reads the new
 * option's box once and plays the move from the old box (WAAPI): a translate, and the width between the two options.
 *
 * It replaces Motion's shared layout (`layoutId`), which measured the plate, its ancestors and the document's scroll
 * on every render of the component, mid-frame, so a section switch re-laid the incoming page out several times on the
 * main thread (owner, 2026-10-15: "super slow and choppy"; 68 frames dropped of 96 at 4x CPU).
 */
export function useSlidePlate(
  container: RefObject<HTMLElement | null>,
  plate: string,
  key: string | null,
  {
    reduced = false,
    still,
    kind = 'settle',
    tween,
    ink,
    offset,
  }: {
    ink?: string;
    reduced?: boolean;
    still?: () => boolean;
    kind?: ChSpringKind;
    tween?: SlidePlateTween;
    /** How far a finger had carried the old plate sideways (a tab swipe, lib/tab-swipe.ts): the move starts from there. */
    offset?: () => number;
  } = {},
): void {
  const last = useRef<Box | null>(null);
  // The move in flight, so a choice mid-glide starts from where the plate is, at its speed (F-0017).
  const running = useRef<{ anim: Animation; from: Box; to: Box; ms: number; ease: (p: number) => number; done?: () => void } | null>(null);
  useLayoutEffect(() => {
    const el = container.current?.querySelector<HTMLElement>(plate);
    const host = el?.parentElement;
    if (!el || !host) {
      last.current = null;
      return undefined;
    }
    const box = () => ({ x: host.offsetLeft, y: host.offsetTop, w: host.offsetWidth, h: host.offsetHeight });
    const from = last.current;
    // Nothing to slide from yet (it has just mounted, or came back): where it sits is read a frame later, once the page
    // has been laid out anyway. Read here, it forced the arriving page's whole layout inside React's commit, the largest
    // part of a section switch's script (27ms of 165 at 4x CPU, a switch to Stats; Chromium, production build, 2026-10-15).
    // Held still (the strip shut as a section's page arrives): nothing moves, so its new place is read a frame later too.
    if (!from || still?.()) {
      last.current = null;
      const frame = requestAnimationFrame(() => {
        if (host.isConnected) last.current = box();
      });
      return () => cancelAnimationFrame(frame);
    }
    const to = box();
    last.current = to;
    // A glide still running is read before it goes: where the plate is now, and how fast it is moving.
    const live = liveOf(running.current);
    running.current?.anim.cancel?.();
    // A plate widened for a glide (below) goes back to its own width before anything is read from it.
    running.current?.done?.();
    running.current = null;
    const carried = offset?.() ?? 0;
    const start = live?.box ?? (carried ? { ...from, x: from.x + carried } : from);
    const inkAt = (leaving: number, arriving: number) => {
      if (!ink) return;
      for (const option of container.current?.querySelectorAll<HTMLElement>(ink) ?? []) {
        for (const a of option.getAnimations?.() ?? []) {
          if ((a as CSSTransition).transitionProperty === 'color') a.effect?.updateTiming({ delay: option === host ? arriving : leaving });
        }
      }
    };
    const moved = !!to.w && !!to.h && !(start.x === to.x && start.y === to.y && start.w === to.w && start.h === to.h);
    if (reduced || !moved) {
      inkAt(0, 0);
      // Reduce Motion (MOTION-AND-VISUAL 3.11): the plate does not travel; it fades in where it now is over the quick beat,
      // so the change still reads. Animations off: it is simply there.
      if (reduced && moved && chMotionModeNow() !== 'off') el.animate?.([{ opacity: 0 }, { opacity: 1 }], { duration: CH_FADE_MS, easing: CH_EASE_IOS_CSS });
      return undefined;
    }
    // Its speed toward the new mark, in progress per second over the distance left (chSpringCurve's units).
    const dx = to.x - start.x;
    const dy = to.y - start.y;
    const left = Math.hypot(dx, dy);
    const velocity = live && left > 0 ? (live.vx * dx + live.vy * dy) / (left * left) : 0;
    // A tween where the plate's design gives one (CH_DUR on CH_EASE), otherwise the spring.
    const curve = tween
      ? tween === 'thumb'
        ? { ms: CH_THUMB.ms, linear: `cubic-bezier(${CH_THUMB.ease.join(', ')})`, ease: bezierEase(CH_THUMB.ease) }
        : { ms: CH_DUR[tween] * 1000, linear: `cubic-bezier(${CH_EASE.join(', ')})`, ease: tweenEase }
      : chSpringCurve(kind, { velocity });
    // Transform and clip only (F-29, audit 2026-11-19): the glide changes no layout. A scale squashed the pill's rounded
    // corners mid-glide (owner, 2026-11-07), and animating `width` laid the control out on every frame. So the plate keeps its
    // own box and shows the width between the two options through a rounded clip on its trailing edge, while a translate
    // carries it across. Going to a narrower option it is widened once, for the glide only, to the width it leaves from
    // (it is absolutely placed: nothing else moves), and given back its own width when the glide ends or is retargeted.
    // The plate may be narrower than its option (an underline), so its widths go by the options' ratio.
    const plateW = el.offsetWidth;
    const fromW = (plateW * start.w) / to.w;
    const translate = `translate(${start.x - to.x}px, ${start.y - to.y}px)`;
    const resize = Math.abs(fromW - plateW) >= 0.5;
    const widened = resize && fromW > plateW;
    const boxW = widened ? fromW : plateW;
    if (widened) el.style.width = `${fromW}px`;
    const look = getComputedStyle(el);
    const height = el.offsetHeight;
    const clip = (w: number) =>
      plateClip({ cut: Math.max(0, boxW - w), width: w, height, round: look.borderTopRightRadius || '0px', shadow: look.boxShadow });
    const anim = el.animate?.(
      resize
        ? [
            { transform: translate, clipPath: clip(fromW) },
            { transform: 'none', clipPath: clip(plateW) },
          ]
        : [{ transform: translate }, { transform: 'none' }],
      // Held at its last frame while widened, so the frame between the end and the width coming back still shows the clip.
      { duration: curve.ms, easing: curve.linear, ...(widened ? { fill: 'forwards' as const } : {}) },
    );
    let restored = !widened;
    const done = () => {
      if (restored) return;
      restored = true;
      el.style.width = '';
      anim?.cancel?.();
    };
    if (widened) {
      if (anim?.finished) anim.finished.then(done, done);
      else done();
    }
    if (anim) running.current = { anim, from: start, to, ms: curve.ms, ease: curve.ease, done };
    // Each label takes its new ink as the plate crosses it, so it reads on the ground under it the whole way (at least 4.5:1).
    const cross = plateCrossing(curve.ease, curve.ms, Math.hypot(start.x + start.w / 2 - (to.x + to.w / 2), start.y + start.h / 2 - (to.y + to.h / 2)), start.w, to.w);
    inkAt(cross.leaving, cross.arriving);
    return undefined;
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the move is per choice; `still` is read when it happens
  }, [key, reduced]);
}

type Box = { x: number; y: number; w: number; h: number };

/** How far a box-shadow reaches past the top, bottom and left of its box, from the computed value. An inset layer reaches nowhere. */
export function shadowReach(shadow: string): { top: number; bottom: number; left: number } {
  const reach = { top: 0, bottom: 0, left: 0 };
  // The colour functions go first, so their commas and numbers are read as neither layers nor lengths.
  for (const layer of shadow.replace(/[a-z-]+\((?:[^()]|\([^()]*\))*\)/gi, '').split(',')) {
    if (/\binset\b/.test(layer)) continue;
    const [x = 0, y = 0, blur = 0, spread = 0] = (layer.match(/-?[\d.]+(?=px)/g) ?? []).map(Number);
    reach.top = Math.max(reach.top, blur + spread - y);
    reach.bottom = Math.max(reach.bottom, blur + spread + y);
    reach.left = Math.max(reach.left, blur + spread - x);
  }
  return reach;
}

/**
 * The glide's clip: the plate shows `width` of its box, `cut` px short on the trailing side, with its own corners. A plate with a shadow
 * gets room for it above, below and on the leading side (a flat `inset(0 …)` cut it off for the glide). No room on the trailing side:
 * the plate's own body lies there. The two trailing corners are ellipses that start above and below the plate and still follow its
 * corner inside it.
 */
export function plateClip({ cut, width, height, round, shadow }: { cut: number; width: number; height: number; round: string; shadow: string }): string {
  const { top, bottom, left } = shadowReach(shadow || 'none');
  if (!(top || bottom || left) || round.includes('%')) return `inset(0px ${cut}px 0px 0px round ${round})`;
  const r = Math.max(0, Math.min(parseFloat(round) || 0, height / 2));
  const trail = (room: number) => {
    if (!r || !room) return r;
    const rx = r / (1 - Math.sqrt(1 - (r / (r + room)) ** 2));
    return Math.round(Math.min(rx, Math.max(r, width - r)) * 100) / 100;
  };
  const out = (n: number) => (n ? `-${n}px` : '0px');
  return `inset(${out(top)} ${cut}px ${out(bottom)} ${out(left)} round ${r + left}px ${trail(top)}px ${trail(bottom)}px ${r + left}px / ${r + top}px ${r + top}px ${r + bottom}px ${r + bottom}px)`;
}

/**
 * When a plate on `ease` over `ms`, travelling `distance` from a mark `fromW` wide to one `toW` wide, covers half of each label: it has
 * left the old one after half the two widths' mean, and reaches the new one that far short of the end. Next-door options cross at the
 * halfway point; farther ones leave sooner and arrive later.
 */
export function plateCrossing(ease: (p: number) => number, ms: number, distance: number, fromW: number, toW: number): { leaving: number; arriving: number } {
  const share = distance > 0 ? Math.min(0.5, (fromW + toW) / 4 / distance) : 0.5;
  const at = (target: number) => {
    const steps = 64;
    for (let i = 1; i <= steps; i++) if (ease(i / steps) >= target) return Math.round((ms * i) / steps);
    return Math.round(ms);
  };
  return { leaving: at(share), arriving: at(1 - share) };
}

/** CH_EASE as a function, close enough to place a tweened plate mid-move: a cubic bezier solved for x by bisection. */
function tweenEase(p: number): number {
  return bezierEase(CH_EASE)(p);
}

/** A cubic bezier `(x1, y1, x2, y2)` as a function of progress: solved for x by bisection (x is monotonic, y may overshoot 1). */
export function bezierEase([x1, y1, x2, y2]: readonly [number, number, number, number]): (p: number) => number {
  const at = (a: number, b: number, t: number) => 3 * a * t * (1 - t) ** 2 + 3 * b * t * t * (1 - t) + t ** 3;
  return (p: number) => {
    let lo = 0;
    let hi = 1;
    for (let i = 0; i < 24; i++) {
      const mid = (lo + hi) / 2;
      if (at(x1, x2, mid) < p) lo = mid;
      else hi = mid;
    }
    return at(y1, y2, (lo + hi) / 2);
  };
}

/** Where a running glide has the plate now, and its velocity in pixels per second; null when none is running. */
function liveOf(r: { anim: Animation; from: Box; to: Box; ms: number; ease: (p: number) => number } | null): { box: Box; vx: number; vy: number } | null {
  if (!r || r.anim.playState !== 'running') return null;
  const t = Number(r.anim.currentTime ?? 0);
  if (!(t > 0) || t >= r.ms) return null;
  const p = r.ease(t / r.ms);
  const lerp = (a: number, b: number) => a + (b - a) * p;
  const box = { x: lerp(r.from.x, r.to.x), y: lerp(r.from.y, r.to.y), w: lerp(r.from.w, r.to.w), h: lerp(r.from.h, r.to.h) };
  // The spring's slope at t, from two samples 4 ms either side, in progress per second.
  const dp = (r.ease(Math.min(1, (t + 4) / r.ms)) - r.ease(Math.max(0, (t - 4) / r.ms))) / 0.008;
  return { box, vx: (r.to.x - r.from.x) * dp, vy: (r.to.y - r.from.y) * dp };
}
