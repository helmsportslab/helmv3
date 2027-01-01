'use client';

import Lenis from 'lenis';
import { useEffect } from 'react';
import { CH_SCROLL_DUR } from './motion';
import { useChReducedMotion } from './reduced-motion';
import { afterRailMove, chRailMoving } from './rail-fold';

/**
 * Smooth scrolling for the desktop canvas (owner, 2026-10-06: "use smooth scroll all around"). Safari on the Mac moves a
 * mouse wheel in raw steps; Lenis eases the canvas (#ch-canvas, the desktop scroller) between them. It drives the
 * canvas's native scrollTop, so the sticky top bar, scroll restoration and overscroll containment keep working.
 *
 * Off on a phone layout or a touch pointer (iOS momentum is already smooth and must stay native), and off with
 * reduced motion or Settings > Animations off (CH-1608: every Clubhouse movement is instant then). A nested scroller
 * inside the canvas (a list, a panel) gets its own wheel owner. Dialogs and menus stay native. A Mac trackpad
 * scrolls natively too (owner-approved 2026-10-08, CH-1621): its momentum is already smooth, so only a notched wheel
 * eases.
 */
let current: Lenis | null = null;

/** The canvas's smooth scroller while one runs, else null: for a jump that has to land at once (a route change). */
export function canvasLenis(): Lenis | null {
  return current;
}

/** Scroll the canvas to `top` at once, stopping any easing in flight (route changes, Back restoring a place). */
export function canvasScrollNow(top: number): void {
  if (current) {
    // Lenis reads the page's height a quarter of a second late: a jump made just after a loading page is replaced would be
    // cut to that shorter page's end.
    current.resize();
    current.scrollTo(top, { immediate: true, force: true });
  } else document.getElementById('ch-canvas')?.scrollTo({ top, behavior: 'instant' });
}

/**
 * P-4: what a calendar drag scrolls. On desktop the canvas; on a phone the canvas is `overflow: visible` and Lenis is
 * off, so the document scrolls (a `#ch-canvas.scrollTo` there does nothing).
 */
export function chDragScroller(): HTMLElement {
  const c = document.getElementById('ch-canvas');
  if (c && getComputedStyle(c).overflowY !== 'visible' && c.scrollHeight > c.clientHeight + 1) return c;
  return (document.scrollingElement as HTMLElement | null) ?? document.documentElement;
}

/**
 * P-4: move a drag's scroller by `dy` without fighting Lenis. canvasScrollNow resets Lenis (an immediate jump that
 * stops its easing), so drag code never calls it: while Lenis glides the step adds to its target, at rest it moves at
 * once in step with Lenis (`programmatic: false` keeps it from reading as a programmatic scroll), and with no Lenis the
 * scroller moves itself.
 */
export function chDragScrollBy(dy: number, { immediate = false }: { immediate?: boolean } = {}): void {
  if (!dy) return;
  if (current) {
    if (current.isScrolling === 'smooth' && !immediate) current.scrollTo(current.targetScroll + dy, { programmatic: false });
    else current.scrollTo(current.animatedScroll + dy, { immediate: true, force: true, programmatic: false });
    return;
  }
  chDragScroller().scrollBy({ top: dy, behavior: 'instant' });
}

/** Scroll an element into view, eased unless motion is off. Goes through the canvas scroller when one runs. */
export function chScrollIntoView(el: Element | null | undefined, reduced: boolean, block: ScrollLogicalPosition = 'start'): void {
  if (!el) return;
  if (current && !reduced && document.getElementById('ch-canvas')?.contains(el)) {
    current.scrollTo(el as HTMLElement, { offset: block === 'start' ? -72 : 0 });
    return;
  }
  el.scrollIntoView({ behavior: reduced ? 'instant' : 'smooth', block });
}

/** Scroll a page back to its top: eased in place, instant when motion is off. */
export function chScrollToTop(reduced: boolean): void {
  if (current && !reduced) current.scrollTo(0);
  else document.getElementById('ch-canvas')?.scrollTo({ top: 0, behavior: reduced ? 'instant' : 'smooth' });
  window.scrollTo({ top: 0, behavior: reduced ? 'instant' : 'smooth' });
}

const DESK = '(min-width: 821px) and (pointer: fine)';

/** A pause longer than this between wheel events starts a new gesture. */
const GESTURE_GAP_MS = 120;

/**
 * Whether a wheel gesture on a Mac comes from a trackpad (CH-1621). A trackpad, like a Magic Mouse, sends whole-pixel
 * deltas that already carry the system's momentum, often with a sideways part; easing them again only makes the page
 * lag the fingers. A notched wheel sends accelerated line steps, which arrive as fractional pixels and never sideways
 * (the data in w3c/uievents#337). The first event decides for the whole gesture, so a stray value mid-scroll never
 * hands it between the two. Off the Mac every wheel eases, as before.
 */
export function chTrackpadGesture(): (event: WheelEvent) => boolean {
  const mac = typeof navigator !== 'undefined' && /Mac/.test(navigator.platform || navigator.userAgent);
  let lastAt = -Infinity;
  let trackpad = false;
  return (event) => {
    if (!mac) return false;
    const now = event.timeStamp || performance.now();
    if (now - lastAt > GESTURE_GAP_MS) trackpad = event.deltaMode === 0 && (event.deltaX !== 0 || Number.isInteger(event.deltaY));
    lastAt = now;
    return trackpad;
  };
}

/**
 * Whether a wheel over `node` belongs to a scroller inside the canvas rather than to the canvas: one that scrolls up and
 * down. A box that only scrolls sideways (a wide table) is not one, though its computed overflow-y is `auto` too: the
 * tables on Stats and Rounds covered most of those pages, so a wheel over them scrolled the canvas with no easing.
 */
export function chScrollsVertically(node: HTMLElement): boolean {
  return /(auto|scroll)/.test(getComputedStyle(node).overflowY) && node.scrollHeight > node.clientHeight;
}

/**
 * Lenis's frame loop, run only while something moves (B8): a wheel, a programmatic glide or a scroll wakes it, and it
 * sleeps once Lenis has been still for two frames, so an idle page asks for no frames at all. `scrollTo` wakes it too,
 * so a glide asked for while it sleeps still runs.
 *
 * Lenis steps a glide by the time since the last frame it saw (`raf`). After a sleep that is the whole pause, longer than
 * any glide, so the first frame finished the glide and the page jumped (auditor on #2361). The first frame after a wake
 * steps one frame, as it would have had the loop never slept: the display's frame, measured while the loop runs.
 */
export function chLenisIdleLoop(lenis: Pick<Lenis, 'raf' | 'isScrolling' | 'on' | 'scrollTo' | 'time'>) {
  let raf = 0;
  let running = false;
  let still = 0;
  let last = 0;
  let frame = 1000 / 60;
  const loop = (time: number) => {
    if (last) frame = Math.min(1000 / 30, Math.max(1000 / 240, time - last));
    else lenis.time = time - frame;
    last = time;
    lenis.raf(time);
    still = lenis.isScrolling ? 0 : still + 1;
    if (still >= 2) {
      running = false;
      last = 0;
      return;
    }
    raf = requestAnimationFrame(loop);
  };
  const wake = () => {
    still = 0;
    if (running) return;
    running = true;
    raf = requestAnimationFrame(loop);
  };
  const offScroll = lenis.on('scroll', wake);
  const offVirtual = lenis.on('virtual-scroll', wake);
  const scrollTo = lenis.scrollTo.bind(lenis);
  lenis.scrollTo = ((...args: Parameters<Lenis['scrollTo']>) => {
    wake();
    return scrollTo(...args);
  }) as Lenis['scrollTo'];
  wake();
  return {
    wake,
    stop: () => {
      cancelAnimationFrame(raf);
      running = false;
      last = 0;
      offScroll?.();
      offVirtual?.();
    },
    /** Whether a frame is wanted (for tests). */
    running: () => running,
  };
}

/**
 * Keeps a scroller's Lenis limit on what it holds (B8: observed, never read every frame). `resize` runs when a direct
 * child of `wrapper` changes size and when one is added or removed, so a page or panel swapped in under the same wrapper
 * is followed too. A child that leaves is let go: observed, it kept a route's detached page alive for the whole session.
 * Not while the sidebar folds: the page reflows on every frame of it, and the limit is read once it settles
 * (lib/rail-fold.ts). Returns the disconnect.
 */
export function chFollowContent(wrapper: HTMLElement, resize: () => void): () => void {
  const read = () => (chRailMoving() ? afterRailMove(resize) : resize());
  const sizes = new ResizeObserver(read);
  for (const child of Array.from(wrapper.children)) sizes.observe(child);
  const kids = new MutationObserver((records) => {
    for (const r of records) {
      for (const n of Array.from(r.removedNodes)) if (n instanceof Element) sizes.unobserve(n);
      for (const n of Array.from(r.addedNodes)) if (n instanceof Element && n.parentNode === wrapper) sizes.observe(n);
    }
    read();
  });
  kids.observe(wrapper, { childList: true });
  return () => {
    kids.disconnect();
    sizes.disconnect();
  };
}

const NATIVE = '[data-lenis-prevent], [data-lenis-prevent-wheel], [data-lenis-prevent-vertical], dialog, [role="dialog"], [role="menu"], [role="listbox"], [popover], textarea, select, [contenteditable="true"]';

/** Decide before Lenis consumes the event. The window delegate must honor the same exclusions. */
export function chNativeWheel(event: WheelEvent): boolean {
  return event.defaultPrevented || !event.cancelable || event.ctrlKey || event.shiftKey ||
    Math.abs(event.deltaX) >= Math.abs(event.deltaY) ||
    (event.target instanceof Element && !!event.target.closest(NATIVE));
}

// Native navigation, focus scrolling, touch and scrollbar drags take over immediately.
function onTakeover(stop: () => void) {
  const events = ['keydown', 'pointerdown', 'focusin', 'hashchange', 'popstate'];
  for (const name of events) window.addEventListener(name, stop, true);
  return () => {
    for (const name of events) window.removeEventListener(name, stop, true);
  };
}

function drive(lenis: Lenis) {
  const loop = chLenisIdleLoop(lenis);
  const detach = onTakeover(() => {
    if (lenis.isScrolling === 'smooth' && !lenis.isLocked && !lenis.isStopped) {
      lenis.scrollTo(lenis.actualScroll, { immediate: true });
    }
  });
  return () => {
    detach();
    loop.stop();
  };
}

function desktopScroller(wrapper: HTMLElement, duration: number): Lenis {
  const fromTrackpad = chTrackpadGesture();
  const lenis: Lenis = new Lenis({
    wrapper,
    content: wrapper,
    duration,
    easing: (t) => Math.min(1, 1.001 - Math.pow(2, -10 * t)),
    autoRaf: false,
    smoothWheel: true,
    syncTouch: false,
    virtualScroll: ({ event }) => {
      if (!(event instanceof WheelEvent)) return true;
      if (chNativeWheel(event) || !chScrollsVertically(wrapper)) return false;
      if (!fromTrackpad(event)) return true;
      if (lenis.isScrolling === 'smooth' && !lenis.isLocked) lenis.scrollTo(lenis.actualScroll, { immediate: true });
      return false;
    },
    prevent: (node) => node !== wrapper && chScrollsVertically(node),
  });
  return lenis;
}

/** Mount once, in the Clubhouse frame. */
export function useCanvasSmoothScroll(): void {
  const reduced = useChReducedMotion();
  useEffect(() => {
    if (reduced) return;
    const desk = window.matchMedia(DESK);
    let lenis: Lenis | null = null;
    let unfollow = () => {};
    let sleep = () => {};

    const start = () => {
      const wrapper = document.getElementById('ch-canvas');
      if (!wrapper || lenis) return;
      lenis = desktopScroller(wrapper, CH_SCROLL_DUR);
      current = lenis;
      sleep = drive(lenis);
      // The canvas grows as a page streams in or a route changes; the scroll limit follows it.
      unfollow = chFollowContent(wrapper, resizeCanvas);
    };
    const resizeCanvas = () => lenis?.resize();
    const stop = () => {
      sleep();
      unfollow();
      unfollow = () => {};
      lenis?.destroy();
      lenis = null;
      current = null;
    };
    const sync = () => (desk.matches ? start() : stop());
    sync();
    desk.addEventListener('change', sync);
    return () => {
      desk.removeEventListener('change', sync);
      stop();
    };
  }, [reduced]);
}

/** A wheel's movement in pixels, whatever unit the browser sent it in. */
function wheelPixels(event: WheelEvent, page: number): number {
  if (event.deltaMode === 1) return event.deltaY * 16;
  if (event.deltaMode === 2) return event.deltaY * page;
  return event.deltaY;
}

/**
 * The box a wheel at `node` scrolls, going `dir` (1 down, -1 up): the nearest one up the tree that scrolls up and down
 * and has room left that way, else the document. Null where the wheel must go nowhere: a box that has run out of room
 * and contains its overscroll (a modal's body, a sheet) or a dialog's edge, so the page behind never moves.
 */
export function chWheelScroller(node: Element | null, dir: number): HTMLElement | null {
  for (let el = node instanceof HTMLElement ? node : (node?.parentElement ?? null); el && el !== document.body; el = el.parentElement) {
    if (chScrollsVertically(el)) {
      const room = dir > 0 ? el.scrollHeight - el.clientHeight - el.scrollTop > 0.5 : el.scrollTop > 0.5;
      if (room) return el;
      if (/contain|none/.test(getComputedStyle(el).overscrollBehaviorY)) return null;
    }
    if (el.tagName === 'DIALOG' || el.getAttribute('role') === 'dialog') return null;
  }
  const doc = document.scrollingElement as HTMLElement | null;
  if (!doc || doc.scrollHeight <= doc.clientHeight) return null;
  return (dir > 0 ? doc.scrollHeight - doc.clientHeight - doc.scrollTop > 0.5 : doc.scrollTop > 0.5) ? doc : null;
}

/**
 * Remaining desktop lists and the sign-in document share one transient driver.
 * Only the window delegate feeds it, never a second wheel listener on the box.
 * Keep modal scrolling native and never replay an event declined by a persistent owner.
 */
let wheelMounts = 0;
let detachWheel: (() => void) | null = null;

function attachWheel(): () => void {
  const desk = window.matchMedia(DESK);
  const fromTrackpad = chTrackpadGesture();
  const eventsTarget = document.createElement('div');
  let active: Lenis | null = null;
  let timer = 0;
  const release = () => {
    window.clearTimeout(timer);
    active?.destroy();
    active = null;
  };
  const detach = onTakeover(release);
  const onWheel = (event: WheelEvent) => {
    if (!desk.matches || chNativeWheel(event) || fromTrackpad(event)) {
      release();
      return;
    }
    const dy = wheelPixels(event, window.innerHeight);
    const el = chWheelScroller(event.target instanceof Element ? event.target : null, Math.sign(dy));
    if (!el) return;
    if (active?.rootElement !== el) {
      release();
      if (el.classList.contains('lenis')) return;
      const doc = el === document.scrollingElement;
      if (doc && [el, document.body].some((node) => /hidden|clip/.test(getComputedStyle(node).overflowY))) return;
      active = new Lenis({
        wrapper: doc ? window : el,
        content: el,
        eventsTarget,
        autoRaf: true,
        syncTouch: false,
        duration: CH_SCROLL_DUR,
      });
    }
    event.preventDefault();
    active.scrollTo(active.targetScroll + dy, { programmatic: false, duration: CH_SCROLL_DUR });
    window.clearTimeout(timer);
    timer = window.setTimeout(release, CH_SCROLL_DUR * 1000 + 200);
  };
  desk.addEventListener('change', release);
  window.addEventListener('wheel', onWheel, { passive: false });
  return () => {
    window.removeEventListener('wheel', onWheel);
    desk.removeEventListener('change', release);
    detach();
    release();
  };
}

/** Mount where a Clubhouse screen roots (the frame, the sign-in screens). */
export function useSmoothWheelEverywhere(): void {
  const reduced = useChReducedMotion();
  useEffect(() => {
    if (reduced) return;
    wheelMounts += 1;
    if (wheelMounts === 1) detachWheel = attachWheel();
    return () => {
      wheelMounts -= 1;
      if (wheelMounts === 0) {
        detachWheel?.();
        detachWheel = null;
      }
    };
  }, [reduced]);
}

/**
 * A panel that scrolls on its own (the Calendar's details column) eases like the canvas does: the same duration and
 * curve, a trackpad left native, and a nested scroller or open menu left alone. Pass the panel's ref.
 */
export function usePanelSmoothScroll(ref: { current: HTMLElement | null }, { duration = CH_SCROLL_DUR }: { duration?: number } = {}): void {
  const reduced = useChReducedMotion();
  useEffect(() => {
    const wrapper = ref.current;
    if (reduced || !wrapper) return;
    const desk = window.matchMedia(DESK);
    let lenis: Lenis | null = null;
    let unfollow = () => {};
    let sleep = () => {};
    const start = () => {
      if (lenis) return;
      lenis = desktopScroller(wrapper, duration);
      sleep = drive(lenis);
      // Another panel (a class, an event) swaps in under the same wrapper: the limit follows its height.
      unfollow = chFollowContent(wrapper, () => lenis?.resize());
    };
    const stop = () => {
      sleep();
      unfollow();
      unfollow = () => {};
      lenis?.destroy();
      lenis = null;
    };
    const sync = () => (desk.matches ? start() : stop());
    sync();
    desk.addEventListener('change', sync);
    return () => {
      desk.removeEventListener('change', sync);
      stop();
    };
  }, [ref, reduced, duration]);
}
