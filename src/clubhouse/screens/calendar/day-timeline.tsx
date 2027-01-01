'use client';

/**
 * P-4 4.7: the phone Day's drag. A coach holds a movable event row: at 450ms it lifts (the peek's one `select` tick), a
 * 10px move unfolds the day into its hours under the finger, and the card follows the finger 1:1 while a landing slot
 * snaps to the quarter it would take. The sticky week strip and the screen's edges carry it to another day. On release
 * the card settles into the slot, the move is held for Undo (Calendar's `useHeldMoves`), and 600ms later the day folds
 * back into its list. "Adjust time" from the peek opens the same timeline with grips and Done / Cancel.
 *
 * Who owns the gesture (P-4 changelog): `DayView` mounts this engine and the timeline layer above its pager and swap,
 * so the row the finger went down on stays in the document for the whole touch (WebKit sends a detached node's
 * touchmoves nowhere), and the day the card is over is local state; the page's own day changes after the fold. A
 * passive `touchmove` on the root reads the finger; a non-passive one on each movable row (`holdCardStill`), registered
 * with the row, keeps iOS from scrolling while that row's card is in hand and never otherwise. On a phone the document
 * scrolls (the canvas is `overflow: visible` there), so unfold, auto-scroll and growth all move the window.
 */
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type PointerEvent as ReactPointerEvent, type RefObject } from 'react';
import { createPortal } from 'react-dom';
import { chFocusQuietly } from '../../lib/focus-quietly';
import { haptic, hapticScrub } from '../../lib/haptics';
import { chSpringCurve, CH_DUR, CH_EASE_IOS_CSS } from '../../lib/motion';
import { chSupportsLinear } from '../../lib/sheet-drag';
import { claimTouch, releaseTouch, touchClaim } from '../../lib/touch-claim';
import { isOffline } from '../../lib/use-action';
import { useChClock } from '../../lib/use-clock';
import type { PeekLift } from '../../ui/Peek';
import { Button } from '../../ui/Button';
import { autoScrollStep, clashesAt, clashSummary, draggable, hourAt, movePill, moveTarget, resizePill, resizeTarget, type ChMoveTarget } from './drag-model';
import { addDays, dayNum, dowOf, fmtHour, isPastEvent, layoutLanes, monthName, type ChCalEvent, type ChCalPerson } from './model';
import { EventBlock, type ChNow } from './views';

/** The unfolded day's hour (a quarter is 16px, a finger-sized step). */
export const PHONE_HH = 64;
/** Auto-scroll zone under the sticky strip and at the screen's foot. */
export const PHONE_ZONE_PX = 64;
/** A hold this close to the screen's side is the edge swipe's (GES-23); a card held here turns the day. */
export const EDGE_PX = 24;

/**
 * Whether a hold that landed at `x` on a screen `width` wide may pick a movable event up (OC-1, OC-11): not in the edge
 * swipe's zone (within 24px of either side) and not offline, where nothing could be written. Asked as the finger lands, so
 * the press-in shows only on a hold that will lift (CB-5), and again at the hold itself.
 */
export function chLiftAllowed(x: number, width: number, offline: boolean): boolean {
  return x >= EDGE_PX && x <= width - EDGE_PX && !offline;
}
/** A card over a strip day this long goes to that day. */
export const STRIP_SPRING_MS = 500;
/** A card at the screen's edge this long turns the day, and again every this long. */
export const EDGE_TURN_MS = 600;
/** The timeline folds back into the list this long after a drop. */
export const FOLD_MS = 600;
/** Ticks no closer than this on top of haptics' own floor. */
const TICK_MS = 80;
/** One more hour every this long while the card holds the timeline's first or last hour. */
const GROW_MS = 400;
/** The most the card gives sideways: held to its column, not railed. */
const SIDE_GIVE_PX = 12;

const sideGive = (dx: number) => Math.sign(dx) * SIDE_GIVE_PX * (1 - 1 / (Math.abs(dx) / 40 + 1));

const easingOf = (curve: { linear: string }) => (chSupportsLinear() ? curve.linear : CH_EASE_IOS_CSS);

/** Each `[data-ev-id]` element's rect under `root`, by event id (the first one wins). */
export function rectsOf(root: ParentNode | null | undefined, selector: string): Map<string, DOMRect> {
  const out = new Map<string, DOMRect>();
  root?.querySelectorAll<HTMLElement>(selector).forEach((el) => {
    const id = el.dataset.evId;
    if (id && !out.has(id)) out.set(id, el.getBoundingClientRect());
  });
  return out;
}

/**
 * P-4 M6, M11: a local FLIP until GES-16's `lib/use-flip.ts` lands. Each element starts at the rect its event
 * had (`from`) and springs on smooth to where it now lays out; `fade` crossfades its contents in over the first 110ms.
 */
export function flipFrom(els: Iterable<HTMLElement>, from: Map<string, DOMRect>, fade: boolean): Animation[] {
  const curve = chSpringCurve('smooth');
  const out: Animation[] = [];
  for (const el of els) {
    const a = from.get(el.dataset.evId ?? '');
    if (!a || typeof el.animate !== 'function') continue;
    const b = el.getBoundingClientRect();
    if (!b.width || !b.height) continue;
    const dx = a.left - b.left;
    const dy = a.top - b.top;
    const sx = a.width / b.width;
    const sy = a.height / b.height;
    if (Math.abs(dx) < 0.5 && Math.abs(dy) < 0.5 && Math.abs(sx - 1) < 0.01 && Math.abs(sy - 1) < 0.01) continue;
    out.push(el.animate([{ transformOrigin: '0 0', transform: `translate(${dx}px, ${dy}px) scale(${sx}, ${sy})` }, { transformOrigin: '0 0', transform: 'none' }], { duration: curve.ms, easing: easingOf(curve) }));
    if (fade) out.push(el.animate([{ opacity: 0 }, { opacity: 1 }], { duration: CH_DUR.press * 1000, easing: 'linear' }));
  }
  return out;
}

/** A move on a movable row while its card is in hand belongs to the card: the page does not scroll under it. */
const holdStill = (ev: TouchEvent) => {
  if (touchClaim() === 'lifted' && ev.cancelable) ev.preventDefault();
};

/**
 * MOT-02 (S4.6): the one non-passive `touchmove` the drag needs, on a movable row (`ref={lift ? holdCardStill : undefined}`)
 * and nowhere else, so a scroll that starts anywhere else on the day never waits on script. It is registered with the row,
 * before any touch, because WebKit settles at touchstart whether a touch's moves can be cancelled: a listener added at the
 * lift could not hold the page still. It cancels nothing until the hold has lifted the card (`touchClaim`), and the claim
 * ends with the touch.
 */
export function holdCardStill(node: HTMLElement | null): (() => void) | undefined {
  if (!node) return undefined;
  node.addEventListener('touchmove', holdStill, { passive: false });
  return () => node.removeEventListener('touchmove', holdStill);
}

export interface ChPhoneDrag {
  e: ChCalEvent;
  to: ChMoveTarget;
  mode: 'drag' | 'adjust';
  kind: 'move' | 'resize';
  edge?: 'start' | 'end';
  clashes: Set<string>;
}

/**
 * A hold let go opens the peek under the finger, and the click that letting go makes would press whichever action has
 * come up there. It is taken here; the next press, a new touch, is a real one.
 */
const LET_GO_MS = 400;
function swallowLetGo() {
  const take = (ev: Event) => {
    ev.preventDefault();
    ev.stopPropagation();
    done();
  };
  const done = () => {
    window.clearTimeout(timer);
    window.removeEventListener('click', take, true);
    window.removeEventListener('pointerdown', done, true);
  };
  const timer = window.setTimeout(done, LET_GO_MS);
  window.addEventListener('click', take, true);
  window.addEventListener('pointerdown', done, true);
}

/** Adjust time keeps this clear above the event (its pill and top grip) and below it (Cancel and Done). */
const ADJUST_HEAD_PX = 52;
const ADJUST_FOOT_PX = 108;

/** The timeline's hours for a day: TimeGrid's rule, the earlier of 6 AM or an hour before the first event to the later of 9 PM or an hour after the last. */
export function dayBounds(events: ChCalEvent[], date: string, extra: { before: number; after: number } = { before: 0, after: 0 }): { from: number; to: number } {
  const timed = events.filter((e) => e.date === date && !e.allDay && e.start != null && e.end != null);
  const first = Math.min(6, ...timed.map((e) => Math.floor(e.start!) - 1));
  const last = Math.max(21, ...timed.map((e) => Math.ceil(e.end!) + 1));
  return { from: Math.max(0, first - extra.before), to: Math.min(24, last + extra.after) };
}

export function usePhoneDayDrag(opts: {
  root: RefObject<HTMLElement | null>;
  events: ChCalEvent[];
  coach: boolean;
  anchor: string;
  reduced: boolean;
  /** The held move: Calendar's `onMove` (series ask, Undo, the one write). */
  onDrop: (e: ChCalEvent, to: ChMoveTarget, kind: 'move' | 'resize') => void;
  /** After the fold: the page's day follows the card's. */
  onDay: (date: string) => void;
  /** A drag landed: the first-run hint goes. */
  onLanded?: () => void;
}) {
  const live = useRef(opts);
  live.current = opts;
  const [lifted, setLifted] = useState<ChCalEvent | null>(null);
  const [drag, setDrag] = useState<ChPhoneDrag | null>(null);
  const [day, setDay] = useState<string | null>(null);
  const [over, setOver] = useState<string | null>(null);
  const [extra, setExtra] = useState({ before: 0, after: 0 });
  const [rail, setRail] = useState(92);
  /** Where Adjust time's bar is drawn, from the first time it opens; the bar itself; and the event it closed on. */
  const [foot, setFoot] = useState<Element | null>(null);
  const bar = useRef<HTMLDivElement | null>(null);
  const closed = useRef<string | null>(null);
  const grid = useRef<HTMLDivElement | null>(null);
  const card = useRef<HTMLDivElement | null>(null);
  /** The gesture in refs: where the finger is, where it took the row, and the timers riding on it. */
  const g = useRef<{
    e: ChCalEvent;
    grabPx: number;
    x0: number;
    x: number;
    y: number;
    to: ChMoveTarget;
    day: string;
    started: boolean;
    tick: number;
    raf: number;
    last: number;
    strip: { date: string; timer: number } | null;
    edge: { dir: -1 | 1; timer: number } | null;
    grow: { edge: 'before' | 'after'; since: number } | null;
    align: boolean;
    /** The finger's vertical speed in px/s (M8: the drop settles with it). */
    vy: number;
    mt: number;
  } | null>(null);
  /** The finger that landed first (`Touch.identifier`): the only one that moves the card or drops it (CAL-C24). */
  const finger = useRef<number | undefined>(undefined);
  const fold = useRef(0);
  /** Adjust time, waiting for its peek to leave. */
  const waiting = useRef(0);
  /** Block rects taken just before the fold (M11), for the list rows to spring from; and the FLIPs in flight. */
  /** Where the page stood when the list unfolded into hours. */
  const liftY = useRef<number | null>(null);
  const foldFrom = useRef<Map<string, DOMRect> | null>(null);
  const flips = useRef<Animation[]>([]);
  /** Adjust time on its way in: where the event's row and the day's other rows stood in the list. */
  const opening = useRef<{ e: ChCalEvent; rowTop: number; rows: Map<string, DOMRect> | null } | null>(null);
  const stopFlips = () => {
    for (const a of flips.current) a.cancel();
    flips.current = [];
  };
  const dragRef = useRef(drag);
  dragRef.current = drag;
  const extraRef = useRef(extra);
  extraRef.current = extra;

  const shownDay = day ?? opts.anchor;
  const bounds = dayBounds(opts.events, shownDay, extra);
  const boundsRef = useRef(bounds);
  boundsRef.current = bounds;

  const stopTimers = () => {
    const s = g.current;
    if (!s) return;
    cancelAnimationFrame(s.raf);
    if (s.strip) window.clearTimeout(s.strip.timer);
    if (s.edge) window.clearInterval(s.edge.timer);
    s.strip = null;
    s.edge = null;
    s.raf = 0;
  };

  const reset = useCallback(() => {
    stopTimers();
    g.current = null;
    setLifted(null);
    setDrag(null);
    setDay(null);
    setOver(null);
    setExtra({ before: 0, after: 0 });
  }, []);

  useEffect(
    () => () => {
      stopTimers();
      window.clearTimeout(fold.current);
      cancelAnimationFrame(waiting.current);
    },
    [],
  );

  /** Where the finger puts the card: the time read against the timeline's current rect (scrolls and growth included). */
  const place = useCallback(() => {
    const s = g.current;
    const el = grid.current;
    if (!s || !el || !s.started) return;
    const r = el.getBoundingClientRect();
    const b = boundsRef.current;
    const e = s.e;
    const len = e.end! - e.start!;
    const grabH = Math.min(len, Math.max(0, s.grabPx / PHONE_HH));
    const span = moveTarget({ start: e.start!, end: e.end! }, hourAt(s.y, r.top, PHONE_HH, b.from), grabH, b);
    const to: ChMoveTarget = { date: s.day, ...span };
    if (card.current) card.current.style.transform = `translate3d(${sideGive(s.x - s.x0)}px, ${s.y - s.grabPx - r.top}px, 0)`;
    const now = performance.now();
    // Growth: the card holding the first or last hour asks for one more every 400ms.
    const edge = span.start <= b.from && b.from > 0 ? 'before' : span.end >= b.to && b.to < 24 ? 'after' : null;
    if (!edge) s.grow = null;
    else if (!s.grow || s.grow.edge !== edge) s.grow = { edge, since: now };
    else if (now - s.grow.since >= GROW_MS) {
      s.grow = { edge, since: now };
      setExtra((x) => ({ ...x, [edge]: x[edge] + 1 }));
      // An hour added on top pushes the grid down: the page follows in the same pass, so the card stays put.
      if (edge === 'before') window.scrollBy(0, PHONE_HH);
    }
    if (s.to.date === to.date && s.to.start === to.start && s.to.end === to.end) return;
    s.to = to;
    if (now - s.tick >= TICK_MS) {
      s.tick = now;
      hapticScrub('step');
    }
    setDrag({ e, to, mode: 'drag', kind: 'move', clashes: clashesAt(e, to, live.current.events) });
  }, []);

  const turnDay = useCallback(
    (date: string) => {
      const s = g.current;
      if (!s || date === s.day) return;
      s.day = date;
      haptic('select');
      setDay(date);
      setExtra({ before: 0, after: 0 });
      place();
    },
    [place],
  );

  /** The other day: a strip day held under the card for 500ms, or the screen's edge for 600ms (and again). */
  const reach = useCallback(() => {
    const s = g.current;
    if (!s) return;
    const hit = typeof document.elementFromPoint === 'function' ? document.elementFromPoint(s.x, s.y) : null;
    const d = (hit?.closest?.('.ch-wks [data-date]') as HTMLElement | null)?.dataset.date ?? null;
    if (d !== (s.strip?.date ?? null)) {
      if (s.strip) window.clearTimeout(s.strip.timer);
      s.strip = d && d !== s.day ? { date: d, timer: window.setTimeout(() => (turnDay(d), setOver(null)), STRIP_SPRING_MS) } : null;
      setOver(s.strip?.date ?? null);
    }
    const dir = s.x < EDGE_PX ? -1 : s.x > window.innerWidth - EDGE_PX ? 1 : 0;
    if (dir !== (s.edge?.dir ?? 0)) {
      if (s.edge) window.clearInterval(s.edge.timer);
      s.edge = dir ? { dir, timer: window.setInterval(() => g.current && turnDay(addDays(g.current.day, dir)), EDGE_TURN_MS) } : null;
    }
  }, [turnDay]);

  /** Auto-scroll near the sticky strip and the tab bar, in px/s; the card is re-placed every step. */
  const loop = useCallback(() => {
    const s = g.current;
    if (!s?.started) return;
    const t = performance.now();
    const dt = s.last ? t - s.last : 16;
    s.last = t;
    const root = live.current.root.current;
    const top = root?.querySelector('.ch-wks')?.getBoundingClientRect().bottom ?? 0;
    // No bottom bar on the phone since the section strip (tokens.css --ch-tabbar-h): the zone sits on the screen's foot.
    const bottom = window.innerHeight;
    const dy = s.y < top + PHONE_ZONE_PX ? -autoScrollStep(s.y - top, PHONE_ZONE_PX, dt) : s.y > bottom - PHONE_ZONE_PX ? autoScrollStep(bottom - s.y, PHONE_ZONE_PX, dt) : 0;
    if (dy) window.scrollBy(0, dy);
    place();
    s.raf = requestAnimationFrame(loop);
  }, [place]);

  const drop = useCallback(
    (cancelled: boolean) => {
      const s = g.current;
      if (!s) return;
      stopTimers();
      releaseTouch();
      if (!s.started) {
        reset();
        return;
      }
      hapticScrub('end');
      // MOT-19: the card is composited only while the finger holds it; its settle is a WAAPI transform of its own.
      if (card.current) card.current.style.willChange = '';
      const e = s.e;
      const to = s.to;
      const moved = !cancelled && (to.date !== e.date || to.start !== e.start || to.end !== e.end);
      if (!moved && live.current.reduced) {
        reset();
        return;
      }
      // The card springs from the finger to its slot, the new one or, when nothing changed, its own (CAL-C42); a move is
      // held for Undo and the day folds after 600ms.
      const el = card.current;
      const gridEl = grid.current;
      if (el && gridEl && !live.current.reduced && typeof el.animate === 'function') {
        const slot = ((moved ? to.start : e.start!) - boundsRef.current.from) * PHONE_HH;
        const now = el.style.transform;
        // M8: the settle starts at the finger's speed, as a share of the distance left per second.
        const dist = slot - (s.y - s.grabPx - gridEl.getBoundingClientRect().top);
        el.style.transform = `translate3d(0, ${slot}px, 0)`;
        const curve = chSpringCurve('settle', { velocity: Math.abs(dist) > 1 ? s.vy / dist : 0 });
        el.animate([{ transform: now }, { transform: el.style.transform }], { duration: curve.ms, easing: easingOf(curve) });
      }
      if (!moved) {
        g.current = null;
        setOver(null);
        setDay(e.date);
        setDrag({ e, to: { date: e.date, start: e.start!, end: e.end! }, mode: 'drag', kind: 'move', clashes: new Set() });
        window.clearTimeout(fold.current);
        fold.current = window.setTimeout(() => {
          foldFrom.current = rectsOf(grid.current, '.ch-tl__col [data-ev-id]');
          reset();
        }, chSpringCurve('settle').ms);
        return;
      }
      // The card snaps into its new slot (`snap`, haptics v2); the peek's hold already played the pick-up's `lift`, and the
      // write's own outcome follows when it lands.
      haptic('snap');
      live.current.onDrop(e, to, 'move');
      live.current.onLanded?.();
      g.current = null;
      const at = live.current.anchor;
      window.clearTimeout(fold.current);
      fold.current = window.setTimeout(() => {
        const date = to.date;
        const from = live.current.reduced ? null : rectsOf(grid.current, '.ch-tl__col [data-ev-id]');
        // The moved event's row springs from the card, not from the footprint it left.
        if (from && card.current) from.set(e.id, card.current.getBoundingClientRect());
        foldFrom.current = from;
        reset();
        // Unless the coach has already turned to another day themselves.
        if (date !== at && live.current.anchor === at) live.current.onDay(date);
      }, FOLD_MS);
    },
    [reset],
  );

  // Mount-time listeners on the root (the touched row stays inside it): a passive touchmove that reads the finger while a
  // card is in hand, and the touch's end as the drop. Holding iOS still is `holdCardStill`'s, on the movable rows only
  // (MOT-02), so a scroll anywhere else on the day never waits on script.
  useEffect(() => {
    const root = opts.root.current;
    if (!root) return;
    const mine = (ev: TouchEvent) => Array.from(ev.touches ?? []).find((t) => t.identifier === finger.current);
    // On the document, since a second finger can land anywhere: with a card in hand it puts the card back.
    const onStart = (ev: TouchEvent) => {
      if (ev.touches.length === 1) finger.current = ev.touches[0]!.identifier;
      else if (g.current?.started) drop(true);
    };
    const onMove = (ev: TouchEvent) => {
      const s = g.current;
      if (!s) return;
      const t = mine(ev);
      if (!t || !s.started) return;
      const at = performance.now();
      if (s.mt) s.vy = 0.8 * (((t.clientY - s.y) / Math.max(1, at - s.mt)) * 1000) + 0.2 * s.vy;
      s.mt = at;
      s.x = t.clientX;
      s.y = t.clientY;
      place();
      reach();
    };
    const onEnd = (ev: TouchEvent) => {
      if (!mine(ev)) drop(false);
    };
    const onCancel = () => drop(true);
    document.addEventListener('touchstart', onStart, { passive: true, capture: true });
    root.addEventListener('touchmove', onMove, { passive: true });
    root.addEventListener('touchend', onEnd);
    root.addEventListener('touchcancel', onCancel);
    return () => {
      document.removeEventListener('touchstart', onStart, { capture: true });
      root.removeEventListener('touchmove', onMove);
      root.removeEventListener('touchend', onEnd);
      root.removeEventListener('touchcancel', onCancel);
    };
  }, [opts.root, place, reach, drop]);

  // The unfold: in the layout pass that draws the timeline, the page scrolls so the event's slot is under the finger
  // (`slotTop - scrollTop = fingerY - grab`); the card doesn't jump.
  useLayoutEffect(() => {
    const s = g.current;
    const el = grid.current;
    if (!s?.align || !el) return;
    s.align = false;
    // MOT-19: the card in hand rides the finger on its own layer from the unfold until the drop.
    if (card.current) card.current.style.willChange = 'transform';
    // The rows where the list stood, read before the page scrolls: after it they are a screen or more away, and the
    // blocks would fly in from there.
    const rows = live.current.reduced ? null : rectsOf(live.current.root.current, '.ch-calm-page:not(.is-side) li[data-ev-id]');
    const slot = el.getBoundingClientRect().top + (s.e.start! - boundsRef.current.from) * PHONE_HH;
    const want = s.y - s.grabPx;
    liftY.current = window.scrollY;
    if (Math.abs(slot - want) > 0.5) window.scrollBy(0, slot - want);
    place();
    // M6: the day's other rows spring from their list rects to their blocks, the list fading out beneath (CSS). The
    // event in hand has its card, so its footprint stands where the event was from the first frame.
    if (!rows) return;
    rows.delete(s.e.id);
    stopFlips();
    flips.current = flipFrom(el.querySelectorAll<HTMLElement>('.ch-tl__col [data-ev-id]'), rows, true);
  });

  // Adjust time opens with the event where its row stood, or as near as the strip above and the bar below allow, and the
  // rest of the day springs from the list as under a drag. Closing puts the page back where it was.
  const adjusting = drag?.mode === 'adjust';
  useLayoutEffect(() => {
    if (!adjusting) return;
    const y0 = window.scrollY;
    const s = opening.current;
    const el = grid.current;
    opening.current = null;
    if (s && el) {
      const { e, rowTop, rows } = s;
      const slot = (e.start! - boundsRef.current.from) * PHONE_HH;
      const strip = live.current.root.current?.querySelector('.ch-wks')?.getBoundingClientRect().bottom ?? 0;
      const lowest = window.innerHeight - ADJUST_FOOT_PX - (e.end! - e.start!) * PHONE_HH;
      window.scrollBy(0, el.getBoundingClientRect().top + slot - Math.max(strip + ADJUST_HEAD_PX, Math.min(rowTop, lowest)));
      if (rows) {
        stopFlips();
        flips.current = flipFrom(el.querySelectorAll<HTMLElement>('.ch-tl__col [data-ev-id]'), rows, true);
        const away = rowTop - (el.getBoundingClientRect().top + slot);
        const curve = chSpringCurve('settle');
        const come = Math.abs(away) > 1 && card.current?.animate?.([{ transform: `translate3d(0, ${slot + away}px, 0)` }, { transform: `translate3d(0, ${slot}px, 0)` }], { duration: curve.ms, easing: easingOf(curve) });
        if (come) flips.current.push(come);
      }
    }
    // Until Cancel or Done the page is this one event's: another day or view under it would leave the time in hand behind.
    const root = live.current.root.current;
    const rest = [...(root?.closest('.ch-calm')?.querySelectorAll<HTMLElement>(':scope > :is(.ch-calm-mast, .ch-calm-today)') ?? []), ...(root?.querySelectorAll<HTMLElement>(':scope > :not(.ch-tl)') ?? []), ...(root?.closest('.ch-calm')?.querySelectorAll<HTMLElement>('.ch-calm-under') ?? [])].filter((x) => !x.inert);
    for (const x of rest) x.inert = true;
    const key = bar.current?.querySelector<HTMLElement>('button:last-child');
    if (key) chFocusQuietly(key);
    return () => {
      for (const x of rest) x.inert = false;
      // Closed here, not left for another page: that one keeps its own place.
      const id = closed.current;
      closed.current = null;
      if (!id) return;
      window.scrollTo(0, y0);
      const row = root?.querySelector<HTMLElement>(`.ch-calm-page:not(.is-side) [data-ev-id="${CSS.escape(id)}"] .ch-calm-ev`);
      if (row) chFocusQuietly(row);
    };
  }, [adjusting]);

  // The hours scrolled the page to put the event under the finger. Folded, the list stands where it was picked up: with
  // the cards under the day the page is long enough to stay down there, past the event just dropped.
  useLayoutEffect(() => {
    if (drag || liftY.current == null) return;
    window.scrollTo(0, liftY.current);
    liftY.current = null;
  }, [drag]);

  // M11: after the fold, the list's rows spring from the blocks they were; a new hold stops it.
  useLayoutEffect(() => {
    const from = foldFrom.current;
    if (!from || drag) return;
    foldFrom.current = null;
    stopFlips();
    flips.current = flipFrom(live.current.root.current?.querySelectorAll<HTMLElement>('.ch-calm-page:not(.is-side) li[data-ev-id]') ?? [], from, false);
  });

  /** The timeline's title column starts where the list's does. */
  const railFrom = (e: ChCalEvent) => {
    const root = live.current.root.current;
    const title = root?.querySelector(`[data-ev-id="${CSS.escape(e.id)}"] .ch-calm-ev__b`);
    if (root && title) setRail(Math.round(title.getBoundingClientRect().left - root.getBoundingClientRect().left));
  };
  /** The list stays where it stood while it fades under the timeline (calendar.css `.is-unfolded`). */
  const holdList = () => {
    const root = live.current.root.current;
    const pager = root?.querySelector<HTMLElement>(':scope > .ch-calm-pager');
    if (root && pager) root.style.setProperty('--ch-tl-pager-top', `${pager.offsetTop}px`);
  };

  const liftFor = useCallback(
    (e: ChCalEvent): PeekLift | undefined => {
      if (draggable(e, live.current.coach) !== 'timed' || e.span) return undefined;
      return {
        // CB-5: the same rule as the lift below, asked as the finger lands, so only a hold that will lift presses in.
        canLift: (at) => chLiftAllowed(at.x, window.innerWidth, isOffline()),
        lift: (at, rect) => {
          // The edge swipe's zone is the edge swipe's; offline, the peek opens as before (nothing could be written).
          if (!chLiftAllowed(at.x, window.innerWidth, isOffline())) return false;
          window.clearTimeout(fold.current);
          cancelAnimationFrame(waiting.current);
          foldFrom.current = null;
          stopFlips();
          railFrom(e);
          // A row taller than the event's own hours (large text): the card is taken as far down as the row was, never
          // past its foot, so it stays under the finger and over the slot it will land in.
          const off = Math.max(0, at.y - rect.top);
          const tall = Math.max((e.end! - e.start!) * PHONE_HH, 22);
          const grabPx = rect.height > tall ? (off / rect.height) * tall : Math.min(off, tall);
          g.current = { e, grabPx, x0: at.x, x: at.x, y: at.y, to: { date: e.date, start: e.start!, end: e.end! }, day: e.date, started: false, tick: -Infinity, raf: 0, last: 0, strip: null, edge: null, grow: null, align: false, vy: 0, mt: 0 };
          claimTouch('lifted');
          hapticScrub('start');
          setLifted(e);
          return true;
        },
        drag: (at) => {
          const s = g.current;
          if (!s) return;
          s.started = true;
          s.x = at.x;
          s.y = at.y;
          s.align = true;
          holdList();
          setDay(s.day);
          setDrag({ e, to: s.to, mode: 'drag', kind: 'move', clashes: clashesAt(e, s.to, live.current.events) });
          s.raf = requestAnimationFrame(loop);
        },
        settle: () => {
          hapticScrub('end');
          g.current = null;
          setLifted(null);
          swallowLetGo();
        },
        cancel: () => releaseTouch(),
      };
    },
    [loop],
  );

  /** "Adjust time": the timeline with the event selected, grips at both ends, Done and Cancel. */
  const adjust = useCallback((e: ChCalEvent) => {
    if (e.start == null || e.end == null) return;
    const { start, end } = e;
    cancelAnimationFrame(waiting.current);
    // The peek this comes from holds the page still until it has gone (lib/overlay-scroll.ts): the hours wait for it, so
    // the row is seen turning into its card, and the page can move to it.
    if (document.body.style.position === 'fixed') {
      waiting.current = requestAnimationFrame(() => adjust(e));
      return;
    }
    window.clearTimeout(fold.current);
    foldFrom.current = null;
    const row = live.current.root.current?.querySelector<HTMLElement>(`.ch-calm-page:not(.is-side) li[data-ev-id="${CSS.escape(e.id)}"]`);
    const rows = live.current.reduced ? null : rectsOf(live.current.root.current, '.ch-calm-page:not(.is-side) li[data-ev-id]');
    rows?.delete(e.id);
    opening.current = { e, rowTop: row?.getBoundingClientRect().top ?? 0, rows };
    railFrom(e);
    holdList();
    setFoot(live.current.root.current?.closest('.ch-calm') ?? null);
    setDay(e.date);
    setDrag({ e, to: { date: e.date, start, end }, mode: 'adjust', kind: 'move', clashes: clashesAt(e, { date: e.date, start, end }, live.current.events) });
  }, []);

  /** A touch on an Adjust grip (`edge`) or on the body: it moves that edge, or the whole event, in quarters. */
  const adjustPointer = useCallback((ev: ReactPointerEvent<HTMLElement>, edge?: 'start' | 'end') => {
    const d = dragRef.current;
    const el = grid.current;
    if (!d || d.mode !== 'adjust' || !el) return;
    ev.stopPropagation();
    ev.preventDefault();
    (ev.currentTarget as HTMLElement).setPointerCapture?.(ev.pointerId);
    const origin = d.to;
    const r0 = el.getBoundingClientRect();
    const b = boundsRef.current;
    const grabH = hourAt(ev.clientY, r0.top, PHONE_HH, b.from) - origin.start;
    let last = origin;
    let tick = -Infinity;
    hapticScrub('start');
    // A finger that lands while the card is still coming in takes it at once.
    stopFlips();
    // MOT-19: composited while the finger is down on it, and only then.
    const held = card.current;
    if (held) held.style.willChange = 'transform';
    const move = (m: PointerEvent) => {
      // Cancel or Done, pressed with another finger, ends it.
      if (dragRef.current?.mode !== 'adjust') return up();
      const r = el.getBoundingClientRect();
      const h = hourAt(m.clientY, r.top, PHONE_HH, b.from);
      const span = edge ? resizeTarget(origin, edge, h, b) : moveTarget(origin, h, grabH, b);
      const to = { date: origin.date, ...span };
      if (to.start === last.start && to.end === last.end) return;
      last = to;
      const now = performance.now();
      if (now - tick >= TICK_MS) {
        tick = now;
        hapticScrub('step');
      }
      const base = d.e;
      const kind = to.end - to.start !== base.end! - base.start! ? 'resize' : 'move';
      setDrag({ e: base, to, mode: 'adjust', kind, edge: kind === 'resize' ? (edge ?? (to.start !== base.start ? 'start' : 'end')) : undefined, clashes: clashesAt(base, to, live.current.events) });
    };
    const up = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', up);
      if (held) held.style.willChange = '';
      hapticScrub('end');
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
  }, []);

  /** Adjust time closes: the list's rows spring from their blocks, the event's from its card. */
  const close = useCallback(() => {
    const d = dragRef.current;
    const from = live.current.reduced ? null : rectsOf(grid.current, '.ch-tl__col [data-ev-id]');
    if (d && from && card.current) from.set(d.e.id, card.current.getBoundingClientRect());
    foldFrom.current = from;
    closed.current = d?.e.id ?? null;
    reset();
  }, [reset]);

  const done = useCallback(() => {
    const d = dragRef.current;
    if (!d) return;
    const { to } = d;
    // An earlier move of the same event may have been saved while the hours were open: the write starts from that save, or
    // it would be turned away as out of date. Moved elsewhere meanwhile, it stays as picked up, and the server says so.
    const cur = live.current.events.find((x) => x.id === d.e.id && x.date === d.e.date);
    const e = cur && cur.start === d.e.start && cur.end === d.e.end ? cur : d.e;
    if (to.start !== e.start || to.end !== e.end) {
      live.current.onDrop(e, to, to.end - to.start !== e.end! - e.start! ? 'resize' : 'move');
      live.current.onLanded?.();
    }
    close();
  }, [close]);

  return { lifted, drag, day: shownDay, over, bounds, rail, grid, card, liftFor, adjust, adjustPointer, done, cancel: close, foot, bar, unfolded: !!drag, reduced: opts.reduced };
}

/**
 * The unfolded day: hours down the list's time column, the day's events as blocks in the 4.1 materials from the list's
 * title column, the now line, the event in hand as a footprint where it was, a landing slot where it will go, and the
 * card on the finger with its pill. In Adjust time the event sits in its slot with two grips and a bar of Cancel and Done.
 */
export function DayTimeline({
  engine,
  events,
  people,
  now,
  viewerId,
  range,
}: {
  engine: ReturnType<typeof usePhoneDayDrag>;
  events: ChCalEvent[];
  people: Map<string, ChCalPerson>;
  now: ChNow;
  viewerId: string | null;
  range: { from: string; to: string };
}) {
  const clock = useChClock();
  const { drag, day, bounds, rail, reduced } = engine;
  // M7 (CH-6606): another day's blocks come in 12px the way the day went, as the pager's slide does.
  const dayEl = useRef<HTMLDivElement | null>(null);
  const shownDay = useRef(day);
  useLayoutEffect(() => {
    const was = shownDay.current;
    shownDay.current = day;
    const el = dayEl.current;
    if (!el || was === day || reduced || typeof el.animate !== 'function') return;
    const dir = day > was ? 1 : -1;
    el.animate([{ transform: `translateX(${12 * dir}px)`, opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: CH_DUR.base * 1000, easing: CH_EASE_IOS_CSS });
  }, [day, reduced]);
  // M4: the landing slot springs to each new quarter on settle; a CSS transition retargets from where it is.
  const slotCurve = drag && !reduced ? chSpringCurve('settle') : null;
  // At the screen's foot, from the page itself: a view that has slid in keeps a transform, and would hold the bar at its
  // own end. Once opened it stays, out of reach, so it can leave as it came.
  const open = drag?.mode === 'adjust';
  const foot =
    engine.foot &&
    createPortal(
      <div ref={engine.bar} className="ch-tl__bar" data-on={open ? '' : undefined} inert={!open} role="group" aria-label={open ? `Adjust ${drag.e.title}` : 'Adjust time'}>
        <Button data-ctl="CTL-P006-042" variant="ghost" onClick={engine.cancel}>
          Cancel
        </Button>
        <Button data-ctl="CTL-P006-043" variant="primary" onClick={engine.done}>
          Done
        </Button>
      </div>,
      engine.foot,
    );
  if (!drag) return foot;
  const { from, to } = bounds;
  const { e } = drag;
  const waiting = day < range.from || day > range.to;
  const laid = waiting ? [] : layoutLanes(events.filter((x) => x.date === day && !x.allDay && x.start != null && x.end != null && x.id !== e.id));
  const target = drag.to;
  const slotTop = (target.start - from) * PHONE_HH;
  const slotH = Math.max((target.end - target.start) * PHONE_HH, 22);
  const adjusting = drag.mode === 'adjust';
  const pill = drag.kind === 'resize' && drag.edge ? resizePill(drag.edge, target, clock) : movePill(e, target, clock);
  const clash = clashSummary(e, drag.clashes, events, people).line;
  const nowVisible = day === now.date && now.hour >= from && now.hour <= to;
  return (
    <>
    <section className={'ch-tl' + (adjusting ? ' is-adjust' : '')} aria-label={`${dowOf(day)}, ${monthName(day)} ${dayNum(day)}, by the hour`} style={{ '--ch-tl-rail': `${rail}px` } as CSSProperties}>
      <div className="ch-calm-dayk">
        <h3>
          {dowOf(day)}, {monthName(day)} {dayNum(day)}
        </h3>
      </div>
      <div ref={engine.grid} className="ch-tl__grid" style={{ height: (to - from) * PHONE_HH }}>
        {Array.from({ length: to - from }, (_, i) => (
          <span key={i} className="ch-tl__h" style={{ top: i * PHONE_HH }} aria-hidden="true">
            {i > 0 && <em className="ch-num">{fmtHour(from + i, true, clock)}</em>}
          </span>
        ))}
        <div className="ch-tl__col">
          <div ref={dayEl} className="ch-tl__day">
          {laid.map((l) => (
            <EventBlock key={`${l.e.id}${l.e.date}`} e={l.e} lane={l.lane} lanes={l.lanes} sel={false} flagged={false} people={people} viewerId={viewerId} onSelect={() => {}} from={from} to={to} hh={PHONE_HH} state={drag.clashes.has(l.e.id) ? 'clash' : undefined} past={isPastEvent(l.e, now)} />
          ))}
          {e.date === day && <EventBlock e={e} lane={0} lanes={1} sel={false} flagged={false} people={people} viewerId={viewerId} onSelect={() => {}} from={from} to={to} hh={PHONE_HH} state="held" />}
          </div>
          {!adjusting && <span className="ch-tl__slot" aria-hidden="true" style={{ transform: `translateY(${slotTop}px)`, height: slotH, transition: slotCurve ? `transform ${slotCurve.ms}ms ${easingOf(slotCurve)}` : 'none' }} />}
          {nowVisible && <div className="ch-wk__now" role="separator" aria-label={`Now, ${fmtHour(now.hour, true, clock)}`} style={{ top: (now.hour - from) * PHONE_HH }} />}
          <div data-ctl="CTL-P006-039"
            ref={engine.card}
            className={'ch-dd-card ch-tl__card' + (slotH < 60 ? ' is-short' : '')}
            aria-hidden={adjusting ? undefined : true}
            style={{ height: slotH, '--ch-tl-half': `${slotH / 2}px`, ...(adjusting ? { transform: `translate3d(0, ${slotTop}px, 0)` } : {}) } as CSSProperties}
            onPointerDown={adjusting ? (ev) => engine.adjustPointer(ev) : undefined}
          >
            <EventBlock e={{ ...e, date: target.date, start: target.start, end: target.end }} lane={0} lanes={1} sel={adjusting} flagged={false} people={people} viewerId={viewerId} onSelect={() => {}} from={target.start} to={target.end} hh={PHONE_HH} state="card" />
            <span className={'ch-dd-pill ch-num' + (clash ? ' is-clash' : '')}>
              <span>{pill}</span>
              {clash && <span className="ch-dd-pill__clash">{clash}</span>}
            </span>
            {adjusting && (
              <>
                <span data-ctl="CTL-P006-040" className="ch-tl__grip is-top" aria-hidden="true" onPointerDown={(ev) => engine.adjustPointer(ev, 'start')}>
                  <i />
                </span>
                <span data-ctl="CTL-P006-041" className="ch-tl__grip is-bottom" aria-hidden="true" onPointerDown={(ev) => engine.adjustPointer(ev, 'end')}>
                  <i />
                </span>
              </>
            )}
          </div>
        </div>
      </div>
    </section>
    {foot}
    </>
  );
}
