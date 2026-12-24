'use client';

import { useCallback, useEffect, useLayoutEffect, useRef, useState, type PointerEvent as ReactPointerEvent, type RefObject } from 'react';
import { haptic } from './haptics';
import { hapticPrepare } from './haptic-prepare';
import { chDialogSaving } from './dialog-saving';
import { CH_DUR, CH_EASE_IOS_CSS, chSpringCurve } from './motion';
import { CH_SHEET_FLICK_MIN_PX, CH_SHEET_FLICK_PX_PER_MS, CH_SHEET_MEDIUM_DIM, CH_SHEET_MEDIUM_MIN_PX, CH_SHEET_MEDIUM_SHARE, sheetDragCloses } from './gesture-rules';

/**
 * The settle a dragged sheet closes with: `settle`, a soft elastic landing, not a collision (haptics v2, 13 Dec 2026; it
 * was the medium `commit`). A sheet that follows the finger with its own motion (the quick chat) closes through this, so
 * the landing keeps one owner.
 */
export function sheetSettleHaptic(): void {
  haptic('press');
}

// The close rule and its numbers live with every other gesture's (lib/gesture-rules.ts): 25% of the height or 0.4 px/ms.
export { CH_SHEET_CLOSE_FRACTION, CH_SHEET_CLOSE_PX, CH_SHEET_FLICK_PX_PER_MS, CH_SHEET_MEDIUM_DIM, CH_SHEET_MEDIUM_MIN_PX, CH_SHEET_MEDIUM_SHARE } from './gesture-rules';
/** A finger that stops before it lets go is no longer flicking: its speed fades to nothing over this long. */
const FLICK_MAX_AGE_MS = 80;
/** The release speed is read over the last stretch of the drag, not from its last two events alone. */
const VELOCITY_WINDOW_MS = 60;
/** Past its open position the sheet gives like a UIKit rubber band, (1 − 1 / (x·c / d + 1))·d: firm, and never more than d. */
const BAND_C = 0.55;
const BAND_D = 100;
/** While a sheet is lifted, its own colour reaches this far below it, so no gap ever opens under it. */
const FLOOR_PX = 120;
/** A drag that starts in the body waits for this much travel, so taps and scrolls stay native. */
const BODY_SLOP_PX = 6;
/** The sheet claims a touch from the scroll (iOS can't hand it back) only once it has clearly gone this far down. */
const BODY_CLAIM_PX = 3;
/** …and never starts while the body is still settling from a scroll (Vaul's guard). */
const SCROLL_GUARD_MS = 100;
/** After a drag from the body, the tap it started as never lands on the row underneath. */
const CLICK_GUARD_MS = 300;
const TEXT_ENTRY = 'input, textarea, select, [contenteditable]:not([contenteditable="false"])';
/** A field that raises the text keyboard: a sheet at medium goes to large for it (CB-2). A picker, a switch or a key doesn't. */
const KEYBOARD_ENTRY =
  'input:not([type="checkbox"], [type="radio"], [type="button"], [type="submit"], [type="reset"], [type="range"], [type="color"], [type="file"], [type="date"], [type="time"], [type="datetime-local"], [type="month"], [type="week"], [readonly], [inputmode="none"]), textarea:not([readonly]), [contenteditable]:not([contenteditable="false"])';

/** How far the sheet moves for `over` pixels of finger past its open position. */
export function rubberBand(over: number): number {
  return (1 - 1 / ((over * BAND_C) / BAND_D + 1)) * BAND_D;
}

/** The finger travel that put the sheet `shown` pixels past its open position. */
function unband(shown: number): number {
  return shown >= BAND_D ? 4 * BAND_D : (BAND_D / BAND_C) * (1 / (1 - shown / BAND_D) - 1);
}

/**
 * The Messages sheets' own feel (MSG-407, MOT-X-6): pulled up past rest the sheet gives `sqrt(|d|) * 2.2`, and it closes past one
 * third of its height. Opt-in (`variant: 'messages'`); every other sheet keeps UIKit's band and the 80 px threshold.
 */
export const MS_BAND_K = 2.2;
export const MS_CLOSE_FRACTION = 1 / 3;
export function msRubberBand(over: number): number {
  return Math.sqrt(Math.max(0, over)) * MS_BAND_K;
}
/** The finger travel that put a Messages sheet `shown` pixels past its open position (the inverse of `msRubberBand`). */
function msUnband(shown: number): number {
  return (shown / MS_BAND_K) ** 2;
}

const flings = new WeakMap<Element, { speed: number; at: number }>();
/** A throw is handed to the exit that follows it; one whose close was refused (unsaved changes) lapses after this. */
const FLING_TTL_MS = 1000;

/**
 * The speed (px per ms, toward closing) of the drag that just closed this sheet, so the throw carries on into the
 * close; 0 when it wasn't thrown. A framer exit reads it with `peek` (framer resolves an exit variant more than once);
 * lib/dialog-lifetime.ts takes it, since a dialog stays mounted and is thrown again later.
 */
export function takeSheetFling(el: Element | null | undefined, { peek = false }: { peek?: boolean } = {}): number {
  const fling = el ? flings.get(el) : undefined;
  if (!el || !fling) return 0;
  if (!peek) flings.delete(el);
  return performance.now() - fling.at <= FLING_TTL_MS ? fling.speed : 0;
}

/** Whether CSS `linear()` easing runs here (Safari 17.2, Chrome 113): the springs below need it, else a curve stands in. */
export function chSupportsLinear(): boolean {
  return typeof CSS !== 'undefined' && typeof CSS.supports === 'function' && CSS.supports('transition-timing-function', 'linear(0, 1)');
}

/** Which way a sheet closes: a bottom sheet down, a drawer left, a drop that hangs from the top bar (the bell) up. */
export type ChSheetDirection = 'down' | 'left' | 'up';

/** A `translate` value's distance toward closing. */
function along(translate: string, direction: ChSheetDirection): number {
  const parts = translate.split(' ').map(parseFloat);
  const v = direction === 'left' ? -(parts[0] ?? 0) : direction === 'up' ? -(parts[1] ?? 0) : (parts[1] ?? 0);
  return Number.isFinite(v) ? v : 0;
}

/** The sheet's offset now, mid spring-back included, so a new drag takes it from where it is. */
function offsetNow(el: HTMLElement, direction: ChSheetDirection): number {
  return along(getComputedStyle(el).translate, direction);
}

/**
 * How far a sheet still is from open while it rises, and the rise stopped there: the finger that lands on it takes it from
 * where it is. The rise is on the sheet itself or on the panel in it, by its own `transform`; 0 once it is up.
 */
function catchRise(el: HTMLElement, direction: ChSheetDirection): number {
  let out = 0;
  for (const n of [el, el.firstElementChild]) {
    if (!(n instanceof HTMLElement) || !n.getAnimations) continue;
    const shift = transformAlong(getComputedStyle(n).transform ?? '', direction === 'left' ? 'x' : 'y');
    if (!shift) continue;
    // A `translate` on its way (a settle, the keyboard's lift) is not the rise: only what moves `transform` stops here.
    const rising = n.getAnimations().filter((a) => a.playState === 'running' && (a.effect as KeyframeEffect | null)?.getKeyframes?.().some((k) => 'transform' in k));
    if (!rising.length) continue;
    for (const a of rising) a.finish();
    out += direction === 'down' ? shift : -shift;
  }
  return out;
}

/**
 * The y of a computed `translate` value, in px. A browser drops a zero y when it serializes (`translate: 0 0px`
 * reads back `0px`), so one value means y = 0, and `none` is no offset. NaN only when there is no value at all.
 */
export function chTranslateY(translate: string | null | undefined): number {
  const t = (translate ?? '').trim();
  if (!t) return Number.NaN;
  if (t === 'none') return 0;
  const parts = t.split(/\s+/);
  return parts.length > 1 ? parseFloat(parts[1]!) : 0;
}

/** The offset along `axis` in a computed `transform` (a matrix in a browser; the authored string in a test DOM), in px. */
function transformAlong(transform: string, axis: 'x' | 'y'): number {
  const t = transform.trim();
  if (!t || t === 'none') return 0;
  const fn = /^(matrix3d|matrix|translate3d|translateX|translateY|translate)\(([^)]*)\)/.exec(t);
  if (!fn) return 0;
  const args = (fn[2] ?? '').split(',').map((n) => parseFloat(n));
  const y = axis === 'y';
  const at: Record<string, number | undefined> = {
    matrix3d: args[y ? 13 : 12],
    matrix: args[y ? 5 : 4],
    translate3d: args[y ? 1 : 0],
    translate: args[y ? 1 : 0],
    translateX: y ? 0 : args[0],
    translateY: y ? args[0] : 0,
  };
  const v = at[fn[1]!];
  return Number.isFinite(v) ? (v as number) : 0;
}

/**
 * Where `el` stands vertically right now, in px: its computed transform (a running animation included, so mid-flight
 * it is where the eye sees it) plus its `translate` (a finger's offset). What a reversal starts from, so a motion caught
 * mid-flight turns from where it is rather than from an end (motion audit 2026-12-03, B3).
 */
export function chLiveY(el: Element | null | undefined): number {
  if (!el) return 0;
  const cs = getComputedStyle(el);
  const parts = cs.translate && cs.translate !== 'none' ? cs.translate.split(' ') : [];
  const t = parts.length > 1 ? parseFloat(parts[1]!) : 0;
  return transformAlong(cs.transform ?? '', 'y') + (Number.isFinite(t) ? t : 0);
}

/** Where `el` stands sideways right now, in px, as `chLiveY` reads it up and down: what a drag that catches a card on its way home starts from. */
export function chLiveX(el: Element | null | undefined): number {
  if (!el) return 0;
  const cs = getComputedStyle(el);
  const t = cs.translate && cs.translate !== 'none' ? parseFloat(cs.translate.split(' ')[0]!) : 0;
  return transformAlong(cs.transform ?? '', 'x') + (Number.isFinite(t) ? t : 0);
}

/** How far a drag has carried `el` toward closing, from its inline `translate` (what an exit starts from). */
export function sheetDragOffset(el: HTMLElement | null | undefined, direction: ChSheetDirection): number {
  return el ? along(el.style.translate, direction) : 0;
}

/**
 * The sheet's speed toward closing as the finger lets go: over the last stretch of the drag, fading with the time since
 * the finger last moved (a still finger sends no moves), and 0 once it has come to rest.
 */
export function releaseSpeed(samples: ReadonlyArray<readonly [number, number]>, now: number): number {
  const last = samples[samples.length - 1];
  const prev = samples[samples.length - 2];
  if (!last || !prev || now - last[0] > FLICK_MAX_AGE_MS) return 0;
  // Held still for a frame or more before letting go: no longer moving.
  if (last[0] - prev[0] >= 16 && Math.abs(last[1] - prev[1]) < 1) return 0;
  let first = prev;
  for (let i = samples.length - 2; i >= 0; i--) {
    const age = last[0] - samples[i]![0];
    if (age < 0 || age > VELOCITY_WINDOW_MS) break;
    first = samples[i]!;
  }
  const dt = last[0] - first[0];
  const fade = 1 - Math.max(0, now - last[0]) / FLICK_MAX_AGE_MS;
  return dt > 0 ? ((last[1] - first[1]) / dt) * fade : 0;
}

/** An exit starts on the frame after it is asked for; a thrown sheet has already travelled that frame at its speed. */
const EXIT_LEAD_MS = 16;

/**
 * The close after a throw (CH-1611): the smooth spring over `travel` pixels (to out of sight), starting at the throw's
 * `speed` (px per ms), and `lead`, how far the sheet has already gone in the frame the exit waits for, so it never
 * stalls between the finger and the close. The curve ends within a pixel of the mark.
 */
export function chThrownExit(speed: number, travel: number): { lead: number; ms: number; ease: (p: number) => number; linear: string } {
  const lead = Math.min(travel / 4, Math.max(0, speed) * EXIT_LEAD_MS);
  const left = Math.max(1, travel - lead);
  return { lead, ...chSpringCurve('smooth', { velocity: (Math.max(0, speed) * 1000) / left, rest: 1 / left }) };
}

/**
 * The dim behind a dialog (A9): its `::backdrop` opacity is `--ch-scrim-a`, moved here and by the sheet drag, so it fades
 * with the panel, turns round mid-exit and follows a finger, instead of a keyframe that a close could only jump to the end of.
 * `ms` and `easing` set how it travels to `a` (the panel's own), 0 for at once.
 */
export function chSetScrim(dialog: HTMLElement, a: number, ms?: number, easing?: string) {
  if (ms == null) dialog.style.removeProperty('--ch-scrim-dur');
  else dialog.style.setProperty('--ch-scrim-dur', `${Math.max(0, Math.round(ms))}ms`);
  if (easing) dialog.style.setProperty('--ch-scrim-ease', easing);
  else dialog.style.removeProperty('--ch-scrim-ease');
  dialog.style.setProperty('--ch-scrim-a', String(a));
}

/** How dark the dim stands with the sheet `offset` px out of its `size` px: full at rest, half at half way, clear when gone (A9). */
export function chScrimAt(offset: number, size: number): number {
  return size > 0 ? 1 - Math.min(1, Math.max(0, offset / size)) : 1;
}

/**
 * CB-2 (owner pick, 3 Dec 2026): where a sheet `size` px tall rests at its medium detent on a screen `viewHeight` px tall,
 * as its offset down from full height: showing half the screen, as iOS's medium does. Null when that would sit less than
 * 120px below full height: the sheet is short enough already and has only one detent.
 */
export function sheetMediumOffset(size: number, viewHeight: number): number | null {
  const offset = Math.round(size - viewHeight * CH_SHEET_MEDIUM_SHARE);
  return size > 0 && viewHeight > 0 && offset >= CH_SHEET_MEDIUM_MIN_PX ? offset : null;
}

/** The detents a sheet can land on: full height, its medium, or gone. */
export type ChSheetDetent = 'large' | 'medium' | 'close';

/**
 * CB-2: where a sheet with a medium detent lands as the finger lets go, `offset` px down from full height (`medium` is its
 * medium's offset, `from` where the drag started), moving at `speed` px/ms toward closing. A flick faster than 0.4 px/ms
 * moves it one detent the way it was thrown: down from above medium to medium, down from medium or below it away; up from
 * medium or above it to full height, up from below medium back to medium. Otherwise it closes past a quarter of the
 * height it shows at medium (the same 25% rule as every sheet, measured from medium), and else lands on the nearer detent.
 */
export function sheetDetentLands({ offset, size, medium, speed, from }: { offset: number; size: number; medium: number; speed: number; from: number }): ChSheetDetent {
  const moved = Math.abs(offset - from) > CH_SHEET_FLICK_MIN_PX;
  if (moved && speed > CH_SHEET_FLICK_PX_PER_MS) return offset < medium ? 'medium' : 'close';
  if (moved && speed < -CH_SHEET_FLICK_PX_PER_MS) return offset <= medium ? 'large' : 'medium';
  if (sheetDragCloses({ offset: offset - medium, size: size - medium, speed: 0 })) return 'close';
  return offset < medium / 2 ? 'large' : 'medium';
}

/**
 * CB-2: the dim behind a sheet with a medium detent, `offset` px down from full height: full at large, 0.4 at medium (the
 * day behind reads as context), and from there clearing as the sheet leaves, as every sheet's does (A9).
 */
export function chDetentScrimAt(offset: number, size: number, medium: number): number {
  if (medium <= 0) return chScrimAt(offset, size);
  if (offset <= 0) return 1;
  if (offset <= medium) return 1 - (1 - CH_SHEET_MEDIUM_DIM) * (offset / medium);
  return CH_SHEET_MEDIUM_DIM * chScrimAt(offset - medium, size - medium);
}

/** A sheet's detents while it has a medium (CB-2): its medium's offset, and the detent it rests on now (0 is full height). */
type Detents = { medium: number; rest: number };
const detents = new WeakMap<Element, Detents>();
/** Sheets a finger is dragging now: a resize or a focus never moves one under the finger. */
const held = new WeakSet<Element>();

/** The dim a dialog rests at: lighter while its sheet rests at medium (CB-2), else full. lib/dialog-lifetime.ts raises it to this. */
export function chScrimRest(dialog: Element): number {
  return detents.get(dialog)?.rest ? CH_SHEET_MEDIUM_DIM : 1;
}

/** The part of a sheet that stays on screen at medium (its footer: Cancel and Publish), marked `data-ch-sheet-pin`. */
function pinOf(el: HTMLElement): HTMLElement | null {
  const home = el.closest('dialog');
  return Array.from(el.querySelectorAll<HTMLElement>('[data-ch-sheet-pin]')).find((n) => n.closest('dialog') === home) ?? null;
}

/** The pinned footer's counter-move for a sheet `offset` px down: it holds the foot of the screen until the sheet goes past medium. */
function pinAt(offset: number, medium: number): string {
  const lift = Math.min(Math.max(offset, 0), medium);
  return lift ? `0 ${-lift}px` : '';
}

/** A `translate` for `offset` px toward closing; at rest at full height none at all, as before detents. */
function translateAt(offset: number, direction: ChSheetDirection): string {
  if (!offset) return '';
  return direction === 'left' ? `${-offset}px 0` : direction === 'up' ? `0 ${-offset}px` : `0 ${offset}px`;
}

/** Puts a sheet at `offset`, with its pinned footer. */
function placeAt(el: HTMLElement, offset: number, direction: ChSheetDirection) {
  el.style.translate = translateAt(offset, direction);
  const d = detents.get(el);
  const pin = d ? pinOf(el) : null;
  if (pin && d) pin.style.translate = pinAt(offset, d.medium);
}

/** The dim for a sheet `offset` px out of its `size`, with its medium if it has one. */
function scrimFor(el: HTMLElement, offset: number, size: number): number {
  const d = detents.get(el);
  return d ? chDetentScrimAt(offset, size, d.medium) : chScrimAt(offset, size);
}

/**
 * Takes a sheet from `from` to the detent `to` (0, full height, for every sheet without one) on the smooth spring, starting at
 * the `speed` it was moving (px/ms toward closing), its dim and pinned footer with it; at once under Reduce Motion (F-0018).
 * `floor` is called when the spring would carry a sheet past full height; `done` once it has settled. Returns the settle,
 * which a new drag calls to take the sheet from where it is.
 */
function glide(el: HTMLElement, from: number, to: number, speed: number, o: { reduced: boolean; direction: ChSheetDirection; floor?: () => void; done?: () => void }): () => void {
  const dialog = el.closest('dialog');
  const pin = detents.has(el) ? pinOf(el) : null;
  const size = o.direction === 'left' ? el.offsetWidth : el.offsetHeight;
  const dim = to ? scrimFor(el, to, size) : 1;
  let timer = 0;
  const settle = () => {
    window.clearTimeout(timer);
    el.removeEventListener('transitionend', onEnd);
    o.done?.();
  };
  const onEnd = (e: TransitionEvent) => {
    if (e.target === el && e.propertyName === 'translate') settle();
  };
  if (o.reduced) {
    // Reduce Motion: there at once (F-0018).
    el.style.transition = 'none';
    if (pin) pin.style.transition = 'none';
    placeAt(el, to, o.direction);
    if (dialog) chSetScrim(dialog, dim, 0);
    settle();
    return settle;
  }
  let ms = CH_DUR.release * 1000;
  // Under half a pixel out: home over the release beat on the iOS curve, the dim on the same curve (A9).
  let transition = `translate var(--ch-dur-release) ${CH_EASE_IOS_CSS}`;
  const dist = from - to;
  if (Math.abs(dist) >= 0.5) {
    // Toward the detent from wherever it is, at the speed it was moving (progress per second), cut within half a pixel,
    // starting in this pointerup's own frame. Thrown back hard, a sheet carries on past its open position as when pulled
    // there, over its floor; a drawer stops at its open edge, so thrown back too hard to stop there it starts slower
    // instead. chSpringCurve picks the settle the engine runs on the compositor (the iOS curve at a velocity-matched
    // length on WebKit before 27.3, B1), and an engine with no linear() gets a curve, so there is no separate fallback.
    const curve = chSpringCurve('smooth', { velocity: (-speed * 1000) / dist, rest: 0.5 / Math.abs(dist), hold: o.direction !== 'down' });
    if (o.floor && to === 0 && o.direction === 'down' && dist > 0 && Array.from({ length: 49 }, (_, i) => curve.ease(i / 48)).some((p) => p > 1)) o.floor();
    ms = curve.ms;
    transition = `translate ${curve.ms}ms ${curve.linear}`;
    // The dim comes back with the panel, on its spring (A9).
    if (dialog) chSetScrim(dialog, dim, curve.ms, curve.linear);
  } else if (dialog) chSetScrim(dialog, dim, CH_DUR.release * 1000, CH_EASE_IOS_CSS);
  el.style.transition = transition;
  if (pin) pin.style.transition = transition;
  placeAt(el, to, o.direction);
  el.addEventListener('transitionend', onEnd);
  timer = window.setTimeout(settle, ms + 80);
  return settle;
}

/**
 * A phone sheet follows the finger down, and closes past a quarter of its height or on a flick faster than 0.4 px/ms
 * (motion spec 15 Nov 3.4) with the soft `settle` haptic, and a drag that lands it on the other detent snaps (`snap`);
 * let go sooner and it springs back on the smooth spring, starting at the speed it was moving, and a finger can catch
 * it on the way. Pulled up past its open position it gives like a rubber band, its own colour reaching under it, and
 * thrown back up hard it carries on a little past that position over the same floor. Its body drags it too, once that is
 * scrolled to the top and the finger's first move is down; a scroll, a sideways move or a tap stays the body's, and
 * the row a drag started on doesn't open. A closing throw hands its speed to the exit (takeSheetFling). With reduced
 * motion (`reduced`) the drag is the same and only its settle changes (F-0018): a let-go short of closing puts it back at
 * once, and a close leaves through the dialog's reduced fade. Close, the scrim and Esc close it as ever. CH-1611.
 *
 * The sheet moves by the CSS `translate` property, which composes with the `transform` its open and close
 * animations use, so a closing sheet leaves from where the finger let go. Spread the returned handler on the parts
 * that always start a drag (the grab and the header, with `touch-action: none` there); a press on a control inside
 * them is left alone.
 */
export function useSheetDrag(
  sheet: RefObject<HTMLElement | null>,
  onClose: () => void,
  { enabled = true, direction = 'down', reduced = false, variant = 'default' }: { enabled?: boolean; direction?: ChSheetDirection; reduced?: boolean; variant?: 'default' | 'messages' } = {},
) {
  const reducedRef = useRef(reduced);
  reducedRef.current = reduced;
  const stop = useRef<(() => void) | null>(null);
  const settling = useRef<(() => void) | null>(null);
  const fromBody = useRef(false);
  /** The grab and header this sheet's handler is spread on: the body never starts a drag inside them. */
  const handles = useRef(new WeakSet<Element>());
  const close = useRef(onClose);
  useEffect(() => {
    close.current = onClose;
  }, [onClose]);
  // A sheet that mounts only while open (More, the bell) arrives after the hook: follow the element itself. It runs
  // after every render on purpose, since a ref changing is no dependency React can see; it settles once it matches.
  const [host, setHost] = useState<HTMLElement | null>(null);
  // eslint-disable-next-line react-hooks/exhaustive-deps -- see above: no list can name the element's arrival
  useLayoutEffect(() => {
    if (sheet.current !== host) setHost(sheet.current);
  });
  useEffect(() => {
    if (!enabled) {
      stop.current?.();
      settling.current?.();
      // A sheet at medium stays at medium while its work runs (CB-2); every other sheet goes back to rest as before.
      if (sheet.current) placeAt(sheet.current, detents.get(sheet.current)?.rest ?? 0, direction);
    }
    return () => {
      stop.current?.();
      settling.current?.();
    };
  }, [enabled, sheet, direction]);

  const begin = useCallback(
    (el: HTMLElement, pointerId: number, at: number, timeStamp: number, capture: Element | null) => {
      const coordinate = (event: { clientX: number; clientY: number }) => (direction === 'left' ? -event.clientX : direction === 'up' ? -event.clientY : event.clientY);
      flings.delete(el);
      // From where it is: mid rise, mid spring-back, or resting at medium (CB-2), not from full height.
      const rested = detents.get(el);
      const shown = (settling.current ? offsetNow(el, direction) : (rested?.rest ?? 0)) + catchRise(el, direction);
      settling.current?.();
      held.add(el);
      // Mid spring-back above its open position, the finger takes it from where the band had it.
      const messages = variant === 'messages';
      const from = shown >= 0 ? shown : -(messages ? msUnband(-shown) : unband(-shown));
      let floored = false;
      /** Above its open position: the sheet's own colour reaches under it, so no gap opens at the foot of the screen. */
      const floor = () => {
        if (floored) return;
        floored = true;
        const face = [el, el.firstElementChild].find((n): n is Element => !!n && getComputedStyle(n).backgroundColor !== 'rgba(0, 0, 0, 0)');
        const shadow = getComputedStyle(el).boxShadow;
        // First in the list, so the sheet's own elevation blur never draws a seam across it.
        el.style.boxShadow = `0 ${FLOOR_PX}px 0 ${face ? getComputedStyle(face).backgroundColor : 'var(--ch-sheet-bg)'}${shadow && shadow !== 'none' ? `, ${shadow}` : ''}`;
      };
      // The dim follows the finger, at once, as a sheet's does on iOS (A9): lighter as the sheet goes, back as it returns.
      const dialog = el.closest('dialog');
      const size = direction === 'left' ? el.offsetWidth : el.offsetHeight;
      const pin = rested ? pinOf(el) : null;
      const put = (offset: number) => {
        if (offset < 0 && direction === 'down') floor();
        el.style.translate = direction === 'left' ? `${-offset}px 0` : direction === 'up' ? `0 ${-offset}px` : `0 ${offset}px`;
        // At medium its footer holds the foot of the screen until the sheet goes past medium (CB-2).
        if (pin && rested) pin.style.translate = pinAt(offset, rested.medium);
        if (dialog) chSetScrim(dialog, scrimFor(el, offset, size), 0);
      };
      el.style.transition = 'none';
      if (pin) pin.style.transition = 'none';
      // The landing's generator wakes as the drag starts, so the settle is not late.
      hapticPrepare('settle');
      // Caught mid rise or mid spring-back, it stays under the finger (dropping its transition would jump it to rest).
      if (shown) put(shown);
      let dy = shown;
      const start = shown;
      const samples: Array<[number, number]> = [[timeStamp, dy]];
      const move = (ev: PointerEvent) => {
        if (ev.pointerId !== pointerId) return;
        const raw = from + coordinate(ev) - at;
        // Only a sheet rising from the bottom has a floor to stretch over; a drawer or a drop stops at its open edge.
        dy = raw >= 0 ? raw : direction === 'down' ? -(messages ? msRubberBand(-raw) : rubberBand(-raw)) : 0;
        put(dy);
        samples.push([ev.timeStamp, dy]);
        if (samples.length > 12) samples.shift();
      };
      const springBack = (speed: number, to = detents.get(el)?.rest ?? 0) => {
        let settled = false;
        const settle = glide(el, dy, to, speed, {
          reduced: reducedRef.current,
          direction,
          floor,
          done: () => {
            settled = true;
            if (floored) el.style.boxShadow = '';
            settling.current = null;
          },
        });
        if (!settled) settling.current = settle;
      };
      const end = (ev: PointerEvent) => {
        if (ev.pointerId !== pointerId) return;
        stop.current?.();
        const speed = releaseSpeed(samples, ev.timeStamp);
        const d = detents.get(el);
        // A cancel (the browser taking the touch) never closes it; a release past a quarter of the height (a third for
        // Messages) or a flick does (lib/gesture-rules.ts). With a medium (CB-2) it lands on a detent or closes
        // (sheetDetentLands); a cancel goes back to the detent it was on, and so does a sheet whose key is saving.
        const lands: ChSheetDetent | null = ev.type !== 'pointerup' || chDialogSaving(dialog) ? null : d ? sheetDetentLands({ offset: dy, size, medium: d.medium, speed, from: start }) : sheetDragCloses({ offset: dy, size, speed, fraction: messages ? MS_CLOSE_FRACTION : undefined }) ? 'close' : null;
        if (lands === 'close') {
          if (floored) el.style.boxShadow = '';
          flings.set(el, { speed: Math.max(0, speed), at: performance.now() });
          sheetSettleHaptic();
          close.current();
          // A close the sheet's owner refuses (unsaved changes: it asks first; a save in flight) leaves it open: it goes back
          // to where it was, full height or the detent it was on (CB-2), with its dim, rather than hanging where the finger
          // let go. Only a <dialog> can say it is still open: a drop or a viewer that closes some other way is left alone.
          requestAnimationFrame(() =>
            requestAnimationFrame(() => {
              if (!dialog?.open || !el.isConnected || el.closest('[data-closing]') || stop.current || held.has(el)) return;
              flings.delete(el);
              dy = sheetDragOffset(el, direction);
              springBack(0);
            }),
          );
          return;
        }
        if (d && lands) {
          const rest = lands === 'medium' ? d.medium : 0;
          // A drag that lands the sheet on the other detent taps as it reaches the stop (light, RD-011); one that returns
          // to its detent, or a programmatic present, plays nothing.
          if (rest !== d.rest) haptic('press');
          d.rest = rest;
        }
        springBack(speed);
      };
      stop.current = () => {
        window.removeEventListener('pointermove', move);
        window.removeEventListener('pointerup', end);
        window.removeEventListener('pointercancel', end);
        if (capture?.hasPointerCapture?.(pointerId)) capture.releasePointerCapture(pointerId);
        held.delete(el);
        stop.current = null;
        fromBody.current = false;
      };
      window.addEventListener('pointermove', move);
      window.addEventListener('pointerup', end);
      window.addEventListener('pointercancel', end);
    },
    [direction, variant],
  );

  const onPointerDown = useCallback(
    (e: ReactPointerEvent<HTMLElement>) => {
      handles.current.add(e.currentTarget);
      const el = sheet.current;
      if (!enabled || !el || el.closest('[data-closing]') || e.button !== 0) return;
      if (e.isPrimary === false || stop.current) return;
      if ((e.target as Element).closest('button, a, input, textarea, select')) return;
      if (typeof e.pointerId === 'number') e.currentTarget.setPointerCapture?.(e.pointerId);
      begin(el, e.pointerId, direction === 'left' ? -e.clientX : direction === 'up' ? -e.clientY : e.clientY, e.timeStamp, e.currentTarget);
    },
    [sheet, enabled, direction, begin],
  );

  // The body: a press there drags the sheet once the content under it is at the top and the finger's first move is down.
  useEffect(() => {
    const el = host;
    if (!enabled || !el || direction !== 'down') return;
    let pending: { id: number; x: number; y: number; target: Element } | null = null;
    let scrolledAt = -Infinity;
    let guard: ((c: MouseEvent) => void) | null = null;
    const unguard = () => {
      if (guard) window.removeEventListener('click', guard, { capture: true });
      guard = null;
    };
    const inside = (target: Element, test: (n: Element) => boolean) => {
      for (let n: Element | null = target; n; n = n === el ? null : n.parentElement) if (test(n)) return true;
      return false;
    };
    const down = (e: PointerEvent) => {
      pending = null;
      if (stop.current || e.button !== 0 || e.isPrimary === false || el.closest('[data-closing]')) return;
      const target = e.target as Element;
      if (target.closest(TEXT_ENTRY) || inside(target, (n) => n.scrollTop > 0) || performance.now() - scrolledAt < SCROLL_GUARD_MS) return;
      pending = { id: e.pointerId, x: e.clientX, y: e.clientY, target };
    };
    const move = (e: PointerEvent) => {
      if (!pending || e.pointerId !== pending.id) return;
      // The grab or the header owns this press (their handler runs after this listener, so check on the first move).
      if (stop.current || inside(pending.target, (n) => handles.current.has(n))) {
        pending = null;
        return;
      }
      const dx = e.clientX - pending.x;
      const dy = e.clientY - pending.y;
      if (Math.max(Math.abs(dx), Math.abs(dy)) < BODY_SLOP_PX) return;
      pending = null;
      if (dy <= 0 || Math.abs(dx) > dy) return;
      fromBody.current = true;
      unguard();
      guard = (c: MouseEvent) => {
        c.preventDefault();
        c.stopPropagation();
        unguard();
      };
      window.addEventListener('click', guard, { capture: true });
      begin(el, e.pointerId, e.clientY, e.timeStamp, null);
    };
    const up = (e: PointerEvent) => {
      if (pending && e.pointerId === pending.id) pending = null;
      if (guard) window.setTimeout(unguard, CLICK_GUARD_MS);
    };
    // A downward move at the top belongs to the sheet, not to an overscroll: claim it before the browser starts panning
    // (within iOS's own slop), but not on a pixel or two of jitter at the start of a scroll up.
    const touchMove = (e: TouchEvent) => {
      const t = e.touches[0];
      if (!t || !e.cancelable) return;
      const down = pending ? t.clientY - pending.y : 0;
      if (fromBody.current || (pending && down >= BODY_CLAIM_PX && down >= Math.abs(t.clientX - pending.x))) e.preventDefault();
    };
    const scrolled = () => {
      scrolledAt = performance.now();
    };
    el.addEventListener('pointerdown', down);
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
    el.addEventListener('touchmove', touchMove, { passive: false });
    el.addEventListener('scroll', scrolled, { capture: true, passive: true });
    return () => {
      unguard();
      el.removeEventListener('pointerdown', down);
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', up);
      el.removeEventListener('touchmove', touchMove);
      el.removeEventListener('scroll', scrolled, { capture: true });
    };
  }, [host, enabled, direction, begin]);

  return { onPointerDown };
}

/**
 * CB-2 (owner pick, 3 Dec 2026): a phone sheet with two detents, medium and large, that opens at medium, so the page
 * behind it stays readable above it (Calendar's event editor: the day the new event lands on). At medium it shows half
 * the screen (sheetMediumOffset), its footer (`data-ch-sheet-pin`) holds the foot of the screen, and the dim is lighter
 * (chScrimRest, which the dialog's rise reads). Dragging up from its grab or header, or focusing a field that raises the
 * keyboard, takes it to large; a drag lands on a detent or closes (sheetDetentLands), and a close its owner refuses
 * (unsaved changes) goes back to where it was. A sheet too short for a medium has only large. `enabled` is the phone;
 * off, it is the dialog it always was. Call it after useDialogLifetime, whose open resets the translate this sets.
 */
export function useSheetMedium(sheet: RefObject<HTMLElement | null>, { open, enabled, reduced = false }: { open: boolean; enabled: boolean; reduced?: boolean }) {
  const reducedRef = useRef(reduced);
  reducedRef.current = reduced;
  useLayoutEffect(() => {
    const el = sheet.current;
    if (!el || !open) return;
    const clear = () => {
      if (!el.hasAttribute('data-ch-medium')) return;
      el.removeAttribute('data-ch-medium');
      el.style.translate = '';
      const pin = pinOf(el);
      if (pin) pin.style.translate = '';
    };
    const medium = enabled ? sheetMediumOffset(el.offsetHeight, window.innerHeight) : null;
    if (medium == null) {
      clear();
      return;
    }
    const d: Detents = { medium, rest: medium };
    detents.set(el, d);
    el.setAttribute('data-ch-medium', '');
    const pin = pinOf(el);
    if (pin) pin.style.transition = 'none';
    placeAt(el, medium, 'down');
    // Its rise raises the dim to chScrimRest two frames from now; one reopened mid-exit (no rise) turns round to it here.
    const dialog = el.closest('dialog');
    if (dialog?.open && !dialog.hasAttribute('data-ch-hold')) chSetScrim(dialog, CH_SHEET_MEDIUM_DIM);
    let settle: (() => void) | null = null;
    // A field that raises the keyboard takes it to large, so the keyboard never covers what is being typed.
    const onFocus = (e: FocusEvent) => {
      if (!d.rest || held.has(el) || !(e.target instanceof Element) || !e.target.matches(KEYBOARD_ENTRY)) return;
      const from = sheetDragOffset(el, 'down');
      d.rest = 0;
      settle?.();
      settle = glide(el, from, 0, 0, { reduced: reducedRef.current, direction: 'down', done: () => (settle = null) });
    };
    el.addEventListener('focusin', onFocus);
    // Its content grows or shrinks (a clash line comes in, the keyboard caps it): medium stays at half the screen.
    const fit = typeof ResizeObserver === 'undefined'
      ? null
      : new ResizeObserver(() => {
          if (held.has(el) || !detents.has(el)) return;
          const next = sheetMediumOffset(el.offsetHeight, window.innerHeight);
          if (next == null || next === d.medium) return;
          const atMedium = d.rest === d.medium;
          d.medium = next;
          if (atMedium) {
            d.rest = next;
            placeAt(el, next, 'down');
          }
        });
    fit?.observe(el);
    return () => {
      // Closing: it leaves from where it is (lib/dialog-lifetime.ts), so the translate stays; the next open resets it.
      el.removeEventListener('focusin', onFocus);
      fit?.disconnect();
      settle?.();
      detents.delete(el);
    };
  }, [open, enabled, sheet]);
}
