'use client';

/**
 * The shared element of a push (E-6, audit 2026-11-19): a figure the tapped row shows, marked `data-ch-share="<key>"`,
 * travels into the same figure on the page pushed in (a team round's score into the review's hero score), over the push's
 * own 520 ms on the iOS curve, so the eye follows the number instead of losing it under the slide.
 *
 * Drawn here on the Web Animations API, as the push itself is (lib/nav-motion.ts playPush), not by a view transition: a
 * phone page change starts no view transition (S4.4, S4.8), whose snapshots would freeze the page and take away the
 * grab and the reverse. A ghost of the row's figure, fixed to the window over the page and under the bars, moves and
 * scales from the row's place to the target's resting place (where it is once the push has landed); the target hides
 * until the ghost arrives, and the row's figure in the copy beneath hides too, so the number is only ever drawn once.
 * Transform and opacity only. No target on the incoming page (it is still a plain skeleton, or the page has no such
 * figure): the push plays alone. Any interruption (a Back, a finger) ends it at once and shows the target. Never under
 * Reduce Motion or Animations off: those never push.
 */

/** On the page being pushed in while its shared figure is in flight: the figure waits hidden (shell.css). */
/** Geometry for a CSS transform, not a displayed figure (CONS-15 keeps display rounding in lib/format). */
const px = (n: number): number => Math.round(n * 100) / 100;
const ratio = (n: number): number => Math.round(n * 10000) / 10000;

export const CH_SHARING = 'data-ch-sharing';
/** On the row's own figure from the tap until the copy of the page beneath has been taken. */
const FROM = 'data-ch-share-from';
/**
 * On a marked figure of the incoming page that nothing flies to (the roster profile's other figure, the review's course
 * when the row showed none): it stays on show while the others wait (shell.css).
 */
const STAY = 'data-ch-share-stay';

interface Source {
  key: string;
  rect: DOMRect;
  ghost: HTMLElement;
  /** The figure's own type size (px), for a figure that scales by its type (`data-ch-share-fit="type"`). */
  type: number;
}

let source: Source[] | null = null;
let flight: { ghost: HTMLElement; page: HTMLElement; anims: Animation[]; hidden: HTMLElement[] } | null = null;

/**
 * The figure's type and colour, and its plate when it has one (MO-6: a to-par plate travels whole, its ground, corners and
 * padding with it). A bare figure (a round's score) has no ground, no corners and no padding, so it travels as text. A
 * coin (ui/Avatar) travels as its plate: ground, ring and initials. A clipped name keeps its clip (overflow, ellipsis).
 */
const COPIED = [
  'font-family',
  'font-size',
  'font-weight',
  'font-style',
  'line-height',
  'letter-spacing',
  'color',
  'font-variant-numeric',
  'font-feature-settings',
  'font-variation-settings',
  'white-space',
  'background-color',
  'border-radius',
  'box-shadow',
  'padding',
  'display',
  'align-items',
  'justify-items',
  'justify-content',
  'text-align',
  'text-shadow',
  'overflow',
  'text-overflow',
] as const;

/**
 * The tap: every shared figure inside the tapped link, each held as a ghost (not yet in the document). One per key: a
 * round card carries its score and its course, a roster row its figure and its coin (continuity pass, 2026-12-16).
 */
export function captureShare(link: Element): void {
  dropSource();
  const own = Array.from(link.querySelectorAll<HTMLElement>('[data-ch-share]'));
  const els = own.length ? own : scopedShares(link);
  const held: Source[] = [];
  for (const el of els) {
    const key = el.dataset.chShare;
    if (!key || held.some((h) => h.key === key)) continue;
    const { rect, clipped } = shownRect(el);
    if (rect.width === 0 || rect.height === 0) continue;
    el.setAttribute(FROM, '');
    const ghost = ghostOf(el, rect);
    // Cut as the row cuts it: the ghost of a clipped name ends in the same ellipsis.
    if (clipped) Object.assign(ghost.style, { overflow: 'hidden', textOverflow: 'ellipsis' });
    held.push({ key, rect, ghost, type: typeSize(el) });
  }
  source = held.length ? held : null;
}

/**
 * MO-13 (owner pick, 2026-12-03): a control that opens what a card shows but holds no figure itself (Home's "Open recap"
 * under its round's score) takes the card's: the shared figures in the nearest `data-ch-share-scope` around it. A
 * figure in an inert part (a paged card's leaving copy) is not the one on show, so it is passed over.
 */
function scopedShares(link: Element): HTMLElement[] {
  const scope = link.closest('[data-ch-share-scope]');
  if (!scope) return [];
  return Array.from(scope.querySelectorAll<HTMLElement>('[data-ch-share]')).filter((el) => !el.closest('[inert]'));
}

/**
 * The figure's box as drawn: a name inside a parent that clips it (a ledger row's title, cut with an ellipsis) is only
 * as wide as what shows, so its ghost does not spill past the row on the first frame.
 */
function shownRect(el: HTMLElement): { rect: DOMRect; clipped: boolean } {
  const rect = el.getBoundingClientRect();
  const parent = el.parentElement;
  const overflow = parent ? getComputedStyle(parent).overflowX : '';
  if (!parent || !overflow || overflow === 'visible') return { rect, clipped: false };
  const clip = parent.getBoundingClientRect();
  if (!(clip.width > 0) || clip.right >= rect.right) return { rect, clipped: false };
  const width = Math.max(0, clip.right - rect.left);
  const cut = { left: rect.left, top: rect.top, width, height: rect.height, right: rect.left + width, bottom: rect.bottom, x: rect.left, y: rect.top, toJSON: () => ({}) } as DOMRect;
  return { rect: cut, clipped: true };
}

const typeSize = (el: HTMLElement): number => parseFloat(getComputedStyle(el).fontSize) || 0;

/** A key as an attribute value in a selector (a coin's key holds an id). */
const quoted = (key: string): string => `"${key.replace(/["\\]/g, '\\$&')}"`;

/** The captured figures go; the mark comes off the live page (a copy beneath keeps its own until its flight ends). */
function dropSource() {
  document.getElementById('ch-content')?.querySelectorAll(`[${FROM}]`).forEach((e) => e.removeAttribute(FROM));
  source = null;
}

/** Whether a figure was captured at the tap and waits for its push. */
export function shareHeld(): boolean {
  return !!source;
}

/**
 * The push has started (its first frame, once the new page has laid out and scrolled to the top): each ghost flies to
 * its target on `page` over `timing`. `layer` is the copy of the page beneath, whose own copies of the row's figures
 * hide. `pageShift` is how far right the page stands this frame (the push's start, its own width).
 *
 * MO-11 (owner pick, 2026-12-03): a pushed phone screen (shell/PhoneScreen.tsx `share`) flies the same way. The page
 * beneath it is the live page, not a copy, so `layer` is that page and its own row figures are the ones hidden, and `z`
 * stands the ghosts over the screen (a screen stands over the bars, at --ch-z-dock).
 */
export function flyShare(page: HTMLElement, layer: HTMLElement | null, timing: KeyframeAnimationOptions, pageShift: number, { z }: { z?: number } = {}): void {
  endShare();
  const from = source;
  source = null;
  if (!from) return;
  const pairs = from.flatMap((f) => {
    const target = page.querySelector<HTMLElement>(`[data-ch-share=${quoted(f.key)}]`);
    const to = target?.getBoundingClientRect();
    return target && to && to.width > 0 && to.height > 0 ? [{ f, target, to }] : [];
  });
  // The row's figures that fly hide in the copy beneath; any other loses its mark there.
  const hidden: HTMLElement[] = [];
  layer?.querySelectorAll<HTMLElement>(`[${FROM}]`).forEach((e) => {
    if (pairs.some((p) => p.f.key === e.dataset.chShare)) hidden.push(e);
    else e.removeAttribute(FROM);
  });
  if (!pairs.length) return;
  // Its own fixed layer over the page and under the bars (the page sliding in stands at --ch-z-sticky − 1). Every style
  // a figure needs was copied onto its ghost, so the layer takes nothing from the root's scope.
  const host = document.createElement('div');
  host.className = 'ch-share-host';
  host.setAttribute('aria-hidden', 'true');
  host.inert = true;
  const sticky = parseInt(getComputedStyle(page).getPropertyValue('--ch-z-sticky'), 10);
  Object.assign(host.style, { position: 'fixed', inset: '0', pointerEvents: 'none', zIndex: String(z ?? (Number.isFinite(sticky) ? sticky - 1 : 1)) });
  const opts = { ...timing, fill: 'forwards' as const };
  const anims: Animation[] = [];
  for (const { f, target, to } of pairs) {
    // Where the target rests once the page has landed: this frame's place, less the push's shift.
    const left = to.left - pageShift;
    const top = to.top;
    const sx = to.width / f.rect.width;
    const sy = to.height / f.rect.height;
    // One scale for both axes (a number keeps its shape). From the heights, the type's size being what changes; a name
    // that may wrap or sit in a taller line (`data-ch-share-fit="type"`) scales by its type size instead.
    const byType = target.dataset.chShareFit === 'type' && f.type > 0 ? typeSize(target) / f.type : NaN;
    const s = Number.isFinite(byType) && byType > 0 ? byType : Number.isFinite(sy) && sy > 0 ? sy : Number.isFinite(sx) && sx > 0 ? sx : 1;
    // The row's figure leaves as the page's arrives: the ghost of the one fades out as it travels and grows, a ghost of
    // the other, in the page's own type and colour, fades in over the same path, so the figure lands crisp and in its
    // final colour with no pop.
    const arrive = ghostOf(target, { left, top, width: to.width, height: to.height });
    host.append(f.ghost, arrive);
    const dx = left - f.rect.left;
    const dy = top - f.rect.top;
    const go = `translate(${px(dx)}px, ${px(dy)}px) scale(${ratio(s)})`;
    // The arriving ghost starts where the leaving one does: a translate before a scale is not scaled, so it is −dx, −dy.
    const back = `translate(${px(-dx)}px, ${px(-dy)}px) scale(${ratio(1 / s)})`;
    if (typeof f.ghost.animate === 'function') {
      anims.push(f.ghost.animate([{ transform: 'none', opacity: 1 }, { transform: go, opacity: 0 }], opts));
      anims.push(arrive.animate([{ transform: back, opacity: 0 }, { transform: 'none', opacity: 1 }], opts));
    }
  }
  document.body.appendChild(host);
  for (const e of hidden) e.style.visibility = 'hidden';
  // The page's marked figures wait hidden while theirs fly (shell.css); one nothing flies to stays on show.
  page.querySelectorAll<HTMLElement>('[data-ch-share]').forEach((e) => {
    if (!pairs.some((p) => p.target === e)) e.setAttribute(STAY, '');
  });
  page.setAttribute(CH_SHARING, '');
  const run = { ghost: host, page, anims, hidden };
  flight = run;
  if (!anims.length) return endShare();
  // Every ghost runs on the one timing: the last to start lands with the rest.
  anims.at(-1)!.finished.then(
    () => flight === run && endShare(),
    () => {},
  );
}

/** A figure's ghost: its text in its own computed type and colour, fixed at `box`, scaled from its top left. */
function ghostOf(el: HTMLElement, box: { left: number; top: number; width: number; height: number }): HTMLElement {
  const ghost = document.createElement('span');
  // The figure as it reads: `data-ch-share-text` where the element draws more than its figure (a digit roll's columns).
  ghost.textContent = el.dataset.chShareText ?? el.textContent;
  const css = getComputedStyle(el);
  for (const p of COPIED) ghost.style.setProperty(p, css.getPropertyValue(p));
  // The box measured is the border box, so the ghost is sized as one, its padding inside.
  Object.assign(ghost.style, { position: 'fixed', left: `${box.left}px`, top: `${box.top}px`, width: `${box.width}px`, height: `${box.height}px`, margin: '0', boxSizing: 'border-box', transformOrigin: '0 0' });
  return ghost;
}

/** The flight ends (landed, or a Back or a finger took the push): the targets show, the ghosts go. */
export function endShare(): void {
  const run = flight;
  flight = null;
  if (!run) return;
  for (const a of run.anims) a.cancel();
  run.ghost.remove();
  run.page.removeAttribute(CH_SHARING);
  run.page.querySelectorAll(`[${STAY}]`).forEach((e) => e.removeAttribute(STAY));
  for (const e of run.hidden) {
    e.style.visibility = '';
    e.removeAttribute(FROM);
  }
}

/** Whether a figure is flying onto `page` now (a pushed screen ends only its own flight when it leaves). */
export function shareFlying(page: Element | null): boolean {
  return !!page && flight?.page === page;
}

/** A tap that did not push (it swapped, it lapsed): the captured figure goes. */
export function forgetShare(): void {
  dropSource();
}
