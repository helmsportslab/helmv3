'use client';

import { CH_PHONE_QUERY } from '@/clubhouse/lib/phone-query';
import { CH_EASE_IOS, CH_EASE_IOS_CSS, CH_EASE_OUT, CH_FADE_MS, CH_POP_BACK_MS, CH_PUSH_MS, chBezier } from './motion';
import { chNavPath } from './nav-path';
import { chMotionModeNow } from './reduced-motion';
import { markHandPop, poppedByUA } from './ua-pop';
import { CH_SECTION_LINK, chSectionRoots } from './section-links';
import { captureShare, endShare, flyShare, forgetShare } from './share-morph';

/**
 * Which way a phone navigation moves (native-feel audit 2026-10-08, P1-1 and P1-2; production audit 2026-11-15, S4.1 to
 * S4.8). A drill-in (a row in More, a link from a page into its detail) pushes, as a pushed phone screen does; Back from a
 * pushed page pops; everything else on a phone, a section switch above all, swaps at once. The kind is read here when
 * the tap or the Back happens, before the router starts the navigation, and kept in this module, not on <html> (MOT-20:
 * an attribute on <html> restyled the whole document three to five times a navigation). Desktop never pushes.
 */
export type ChNavKind = 'push' | 'pop' | 'fade';
export { chNavPath };

const strip = (p: string) => {
  const [path = p, search = ''] = (p.split('#')[0] ?? p).split('?');
  return chNavPath(path, search);
};
// `?` too: a page of its own on its parent's route (a player's stats, CoachHelm's read) returns to it as a pop (I-1).
const within = (child: string, parent: string) => parent !== '/' && (child.startsWith(parent + '/') || child.startsWith(parent + '?'));

/**
 * `from` and `to` are paths; `tabRoots` the phone's section roots (lib/section-links.ts). A tap on a section in the
 * section menu always swaps. A
 * Back (or a back link) from a page that is not a tab root pops; Forward onto one pushes. A tap onto a page that is not
 * a tab root pushes, unless it goes up to a page above this one, which pops.
 */
export function classifyNav({ from, to, tabRoots, tabBar = false, back = false }: { from: string; to: string; tabRoots: readonly string[]; tabBar?: boolean; back?: boolean }): ChNavKind {
  const a = strip(from);
  const b = strip(to);
  if (tabBar || a === b) return 'fade';
  const roots = tabRoots.map(strip);
  const isRoot = (p: string) => roots.includes(p);
  if (back) return !isRoot(a) ? 'pop' : !isRoot(b) ? 'push' : 'fade';
  if (within(a, b)) return 'pop';
  return isRoot(b) ? 'fade' : 'push';
}

const PHONE = CH_PHONE_QUERY;
const phoneNow = () => !!window.matchMedia?.(PHONE).matches;
/** How long a kind waits for its navigation to commit before it lapses (a tap that never navigated). */
const LAPSE_MS = 3000;
/** How long after the commit the kind stays: past the push's 520ms. */
const SETTLE_MS = 700;
let shownPath = '';
let shownKey = '';
let lapse = 0;
/** The navigation under way: its kind, and whether it switches section. */
let navKind: ChNavKind = 'fade';
/**
 * A section switch: a tap on a section in the phone's section menu or on a desktop sidebar item (motion pass 2026-10-22, mot-03; S4.4). It
 * swaps the page at once, as a tab bar and a sidebar do on iOS and macOS, with no view transition and no hold onto a
 * skeleton: the route's skeleton is there in the first frame, whole.
 */
let navTab = false;
/** The navigation under way is a sideways switch inside a page (Practice's tabs): old page held, then a crossfade, on any width. */
let navSideways = false;
/** The push under way replaces the history entry (chPushTo `replaced`): nothing is kept beneath it for a swipe back. */
let replacing = false;
/** A tap or a helper below has said how the navigation of this same task moves, so chNavigate leaves it alone. */
let marked = false;
/** Where the tapped link goes, for a link whose own handler navigates later. */
let markedTo = '';

function tabRoots(): string[] {
  return chSectionRoots();
}

function clear() {
  navKind = 'fade';
  navTab = false;
  navSideways = false;
  replacing = false;
  markedTo = '';
  dropHeld();
  forgetShare();
}

function mark(kind: ChNavKind, tab = false) {
  window.clearTimeout(lapse);
  navTab = tab;
  navSideways = false;
  marked = true;
  markedTo = '';
  window.setTimeout(() => {
    marked = false;
  }, 0);
  // A push and a pop slide only on a phone with motion on: under Reduce Motion they crossfade (owner decision 2, OQ-15).
  navKind = kind !== 'fade' && phoneNow() && chMotionModeNow() === 'full' ? kind : 'fade';
  lapse = window.setTimeout(clear, LAPSE_MS);
}

/** Whether a link switches section: a section in the phone's section menu or the desktop sidebar's main list. */
export function isSectionLink(a: Element): boolean {
  return !!a.closest(`${CH_SECTION_LINK}, .ch-nav`);
}

/** The kind of the navigation under way, if any. */
export function chNavKind(): ChNavKind {
  return navKind;
}

/**
 * Whether the navigation under way crossfades: RouteFrame keys its `<ViewTransition>` to the route only then (S4.8). A
 * desktop page change does, and on a phone under Reduce Motion every page change does, a section switch included: a
 * push, a pop and a switch all become the 180 ms opacity fade (MOTION-AND-VISUAL 3.3, 3.11). With motion on, a section
 * switch never does, nor any phone navigation (a push and a pop are drawn on the live page here, anything else swaps at
 * once), nor a Back iOS already played. Mapping the boundary to 'none' by a transition type is not enough: React 19.3
 * starts a document view transition, and snapshots the whole page, for any `<ViewTransition>` that mounts in a
 * transition, whatever its class.
 */
export function chNavCrossfades(): boolean {
  if (typeof window === 'undefined') return true;
  if (poppedByUA()) return false;
  if (navSideways && chMotionModeNow() !== 'off') return true;
  const mode = chMotionModeNow();
  if (phoneNow() && mode === 'fade') return true;
  // A phone section switch crossfades too (owner, 17 Dec 2026, from his iPhone recordings: the old page came back and the
  // new one snapped in). The crossfade holds the old page until the new one, or its skeleton, is drawn, then fades them
  // together. A desktop sidebar item still swaps at once.
  if (navTab) return phoneNow();
  return !(phoneNow() && mode === 'full');
}

/**
 * RouteFrame: the page now showing, and its full key (the team is part of it). A change of page lets the kind play out,
 * then clears it. A drill-in that held a copy of the page it left slides in over it here (playPush), in the commit,
 * before the first frame. A team switch on the same page drops every copy kept beneath.
 */
export function chNavShown(path: string, key: string = path): void {
  const before = shownPath;
  const changed = before !== '' && before !== path;
  if (!changed && shownKey !== '' && key !== shownKey) dropUnders();
  shownPath = path;
  shownKey = key;
  if (!changed) return;
  const copy = held;
  held = null;
  if (copy && !copy.pop && copy.from === before && navKind === 'push') playPush(before, path, copy.layer);
  else if (copy?.pop && copy.from === before && navKind === 'pop') {
    settleUnders(path);
    playPop(takeRunningPush(), copy.layer);
  }
  else {
    copy?.layer.remove();
    settleUnders(path);
  }
  window.clearTimeout(lapse);
  lapse = window.setTimeout(clear, SETTLE_MS);
}

function onClick(e: MouseEvent) {
  if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
  const el = e.target instanceof Element ? e.target : null;
  if (!el?.closest("[data-ui='clubhouse']")) return;
  // A pushed page's back link (PhoneBar) goes up a level, whether by the router's Back or to its parent.
  if (el.closest('.ch-pbar__back')) {
    mark(shownPath ? 'pop' : 'fade');
    // The shell bar's Back leaves the page; a pushed screen's own only takes that screen off it.
    if (el.closest('.ch-topbar')) holdForPop(shownPath);
    return;
  }
  const a = el.closest<HTMLAnchorElement>('a[href]');
  if (!a || (a.target && a.target !== '_self') || a.hasAttribute('download')) return;
  const url = new URL(a.href, location.href);
  if (url.origin !== location.origin) return;
  const from = shownPath || location.pathname;
  const tabBar = !!a.closest(CH_SECTION_LINK);
  // A section item that opens the page already showing (a hash, the same route) is no switch: nothing to swap.
  const tab = isSectionLink(a) && url.pathname.replace(/\/$/, '') !== from.replace(/\/$/, '');
  const kind = classifyNav({ from, to: url.pathname + url.search, tabRoots: tabRoots(), tabBar });
  mark(kind, tab);
  markedTo = strip(url.pathname + url.search);
  // The row's shared figure (E-6), read before the copy of this page is taken, so the copy carries its mark.
  if (navKind === 'push') captureShare(a);
  else forgetShare();
  holdForPush(from);
}

/**
 * MO-1 (owner pick, 2026-12-03): a drill-in the code makes rather than a tap (Round posted opening its review, by itself or
 * from its button), played as a tap on a row would be: a push on a phone with motion on, a crossfade otherwise. The
 * shared figure (E-6) is taken from inside `source` (Round posted's score, which travels into the review's hero), a copy
 * of the page is held, then `go` navigates. `replaced`: `go` replaces the history entry (J-4), so the copy beneath is
 * only the slide's, never kept for a swipe back, and a finger cannot take the push (there is no page to go back to).
 */
export function chPushTo(source: Element | null, go: () => void, { replaced = false }: { replaced?: boolean } = {}): void {
  const from = shownPath || location.pathname;
  mark('push');
  replacing = replaced && navKind === 'push';
  if (navKind === 'push' && source) captureShare(source);
  else forgetShare();
  holdForPush(from);
  go();
}

/**
 * A sideways switch the code makes rather than a tap on a link (Practice's Plans · Drills · Groups · Templates, each its own
 * address): the page in view stays up, whole, until the next one, or its skeleton, is drawn, and the two crossfade
 * (RouteFrame's held crossfade), at every width. It is not a push: nothing slides, and the header and the tabs, which the
 * skeleton draws as they are, stand still. Animations off swaps at once.
 */
export function chSwitchTo(go: () => void): void {
  mark('fade');
  navSideways = true;
  go();
}

/** A view switch in place that draws its own change (CoachHelm's views, lib use-view-switch): it swaps, never slides. */
export function chStayTo<R>(go: () => R): R {
  mark('fade');
  return go();
}

/**
 * The one navigate helper (motion audit I-1): a navigation the code makes (the frame's router, shell/offline-nav.tsx)
 * moves as a tap on a link would, so every drill-in pushes and every return pops. A tap or one of the helpers above has
 * already spoken for its own; a change of query or hash on the page showing is no navigation.
 */
export function chNavigate(href: string, { replaced = false }: { replaced?: boolean } = {}): void {
  if (typeof window === 'undefined' || marked || !shownPath) return;
  const url = new URL(href, location.href);
  if (url.origin !== location.origin) return;
  const to = strip(url.pathname + url.search);
  const from = shownPath;
  if (to === strip(from) || to === markedTo) return;
  mark(classifyNav({ from, to, tabRoots: tabRoots() }));
  replacing = replaced && navKind === 'push';
  forgetShare();
  if (navKind === 'push') holdForPush(from);
  else holdForPop(from);
}

/**
 * A copy of `el` for the pop's slide without what lies below the window: a block wholly under it can't move anything in
 * view, so it is left out, and the page is cloned and laid out only as far down as the screen reaches. Cloning a long
 * page whole was most of the pop's late start (motion audit 2026-10-12). Blocks are split `depth` levels down; a block
 * that reaches past the window's foot at the last level is copied whole, and everything above the window is kept,
 * since it places what is in view.
 */
export function cloneInView(el: HTMLElement, viewH: number, depth: number): HTMLElement {
  const copy = el.cloneNode(false) as HTMLElement;
  for (const child of Array.from(el.childNodes)) {
    if (!(child instanceof HTMLElement)) {
      copy.appendChild(child.cloneNode(true));
      continue;
    }
    const r = child.getBoundingClientRect();
    const position = getComputedStyle(child).position;
    const inFlow = position !== 'absolute' && position !== 'fixed' && position !== 'sticky';
    if (inFlow && r.height > 0 && r.top > viewH) continue;
    if (depth > 1 && inFlow && r.bottom > viewH) copy.appendChild(cloneInView(child, viewH, depth - 1));
    else copy.appendChild(child.cloneNode(true));
  }
  return copy;
}

/**
 * A push still sliding in when Back comes (motion pass 2026-10-22): how far it had come, from 0 to 1 along its curve,
 * with the page transition ended where it stood so the pop can take over from there. 1 when no push is running. A
 * view transition can't be reversed, and the pop drawn over one still playing showed both at once: the page
 * uncovered slid in from the right as if pushed, under the copy sliding out.
 */
export function takeRunningPush(): number {
  if (typeof document === 'undefined') return 1;
  // The WAAPI push (playPush): stop it where it stands; the pop carries on from there over its own copy.
  const run = pushing;
  if (run) {
    const share = pushShare(run);
    pushing = null;
    endShare();
    for (const a of run.anims) a.cancel();
    run.page.removeAttribute('data-ch-pushing');
    run.page.removeAttribute(CH_ARRIVING);
    if (!run.entry.pinned) run.entry.layer.remove();
    return share;
  }
  if (typeof document.getAnimations !== 'function') return 1;
  const running = document.getAnimations().filter((a) => {
    const pseudo = (a.effect as KeyframeEffect | null)?.pseudoElement ?? '';
    return pseudo.startsWith('::view-transition') && a.playState === 'running';
  });
  // Any other page transition still running (a crossfade or a pop) is finished: a push is no longer a view transition.
  for (const a of running) a.finish();
  return 1;
}

/**
 * A window-sized copy of the page showing now (`#ch-content`), for a layer on <body> outside the tree React is about to
 * change, with the root's scope (its tokens and fonts): the visible part only, holding the page at its scrolled place,
 * not the whole page's height. Inert and hidden from assistive tech. Not yet in the document. Null with no page.
 */
export function pageLayer(className: string): HTMLElement | null {
  const frame = typeof document === 'undefined' ? null : document.getElementById('ch-content');
  const root = frame?.closest<HTMLElement>('.ch-root');
  if (!frame || !root) return null;
  const box = frame.getBoundingClientRect();
  const page = cloneInView(frame, window.innerHeight, 4);
  page.removeAttribute('id');
  for (const el of Array.from(page.querySelectorAll('[id]'))) el.removeAttribute('id');
  // A dialog stands on the top layer, not in the page: a copy would draw it inline, so the copy is the page alone.
  for (const el of Array.from(page.querySelectorAll('dialog'))) el.remove();
  page.removeAttribute('data-ch-pushing');
  page.style.translate = '';
  page.style.transform = '';
  Object.assign(page.style, { position: 'absolute', top: `${box.top}px`, left: '0', width: `${box.width}px`, margin: '0' });
  const copy = document.createElement('div');
  copy.className = `${root.className} ${className}`;
  copy.setAttribute('data-ui', 'clubhouse');
  if (root.dataset.motion) copy.dataset.motion = root.dataset.motion;
  // The rest of the root's scope that styles read: without it Home's copy was drawn with other rules as a page slid over it
  // (31 Dec 2026). A copy of shot entry's own page carries only the mark its look hangs on (styles/shot-entry.css).
  if (root.hasAttribute('data-ch-entry')) copy.setAttribute('data-ch-entry', '');
  else {
    for (const mark of ['data-ch-crh', 'data-ch-role', 'data-phone-hero']) {
      const value = root.getAttribute(mark);
      if (value != null) copy.setAttribute(mark, value);
    }
  }
  copy.setAttribute('aria-hidden', 'true');
  copy.inert = true;
  Object.assign(copy.style, { position: 'fixed', top: '0', left: `${box.left}px`, width: `${box.width}px`, height: `${window.innerHeight}px` });
  copy.appendChild(page);
  return copy;
}

/** A push's or a pop's place along its curve: its length, and how far along it is at a share of that length. */
export interface ChNavCurve {
  ms: number;
  ease: (p: number) => number;
}

/** A tapped push (S4.1): 520ms on the iOS curve, as UIKit's own push moves. A released swipe finishes on the same curve
 *  over the share of the way it has left (shell/edge-swipe.ts `swipeFinish`, MOTION-AND-VISUAL 3.3). */
export function chTapTiming(): { curve: ChNavCurve; timing: KeyframeAnimationOptions } {
  return { curve: { ms: CH_PUSH_MS, ease: chBezier(CH_EASE_IOS) }, timing: { duration: CH_PUSH_MS, easing: CH_EASE_IOS_CSS } };
}

/**
 * A tapped Back's pop (motion audit 2026-12-03, decision 7; Article IX, an exit is shorter than its entrance): 0.6 of the
 * push, 312 ms (`CH_POP_BACK_MS`, `--ch-dur-pop-back`), on the same iOS curve. The bar's Back (use-route-swipe.ts) and the
 * browser's (playPop) both ride it; a released swipe keeps its own finish.
 */
export function chPopTiming(): { curve: ChNavCurve; timing: KeyframeAnimationOptions } {
  return { curve: { ms: CH_POP_BACK_MS, ease: chBezier(CH_EASE_IOS) }, timing: { duration: CH_POP_BACK_MS, easing: CH_EASE_IOS_CSS } };
}

/** The page beneath a push: how far it draws back (--ch-push-parallax, S4.1: UIKit's 30%), from tokens.css. */
export function chUnderLook(): { parallax: string } {
  const css = getComputedStyle(document.documentElement);
  return { parallax: css.getPropertyValue('--ch-push-parallax').trim() || '-30%' };
}

/**
 * The dim on the copy beneath a push: a veil over it whose opacity moves, created on first use. A `filter` on the copy repainted it
 * every frame; a veil is compositor-only, so a push animates transform and opacity and nothing else.
 */
export function underVeil(layer: HTMLElement): HTMLElement {
  const had = layer.querySelector<HTMLElement>(':scope > .ch-under-veil');
  if (had) return had;
  const veil = document.createElement('i');
  veil.className = 'ch-under-veil';
  veil.setAttribute('aria-hidden', 'true');
  layer.appendChild(veil);
  return veil;
}

/**
 * The dim over the live page a browser Back uncovers (playPop): the copy's own box, one step under the copy and so over the
 * page, under the bars as the copy is (shell.css .ch-frame-popping). Inert, hidden from assistive tech, in the document.
 */
export function popVeil(copy: HTMLElement, frame: HTMLElement): HTMLElement {
  const root = frame.closest<HTMLElement>('.ch-root');
  const z = (root && getComputedStyle(root).getPropertyValue('--ch-z-sticky').trim()) || '40';
  const veil = document.createElement('i');
  veil.className = 'ch-pop-veil';
  veil.setAttribute('aria-hidden', 'true');
  Object.assign(veil.style, {
    position: 'fixed',
    top: '0',
    left: copy.style.left,
    width: copy.style.width,
    height: copy.style.height,
    zIndex: `calc(${z} - 2)`,
    background: 'var(--ch-push-dim)',
    pointerEvents: 'none',
  });
  copy.before(veil);
  return veil;
}

/**
 * The grabbable push (C1, rows 2 and 89). A drill-in on a phone no longer slides by a view transition, whose snapshots
 * can be neither grabbed nor reversed: the tap holds a copy of the page it leaves (`holdForPush`), the view transition
 * swaps at once (shell.css), and in the commit that shows the new page that page itself (`#ch-content`, under the bars,
 * which never move) slides in from the right edge over the copy, which draws back by the parallax share under a black
 * dim, over 520ms on the iOS curve (S4.1): the copy-and-slide Back already used. Because the live page is what
 * moves, a finger can take it at any point (`grabPush`, use-route-swipe.ts) and a Back can reverse it from where it
 * stands (`takeRunningPush`).
 *
 * The copy stays, out of the document, as the page beneath the one pushed (`unders`, at most four deep), so a swipe back
 * shows what is under the finger. It goes with a Back to its page, with any section switch or crossfade, and with a team
 * switch. Phone only, with motion full: Reduce Motion keeps the crossfade and Animations off the swap.
 */
export interface ChUnder {
  /** The pushed page this copy is beneath. */
  over: string;
  /** The page the copy shows (where Back goes). */
  under: string;
  layer: HTMLElement;
  /** A swipe is still moving the layer: arriving at its page doesn't remove it; the swipe does when it ends. */
  pinned?: boolean;
  /** Called once when its page is showing again (a swipe that let go waits for it before it lets the copy go). */
  onArrive?: () => void;
}
/**
 * The page a tapped push or a Back's pop is bringing in, for its 520 ms (E-2, audit 2026-11-19 F-02): it takes no taps
 * until it has landed, as UIKit turns off interaction during a navigation transition, so a second tap meant for the
 * row cannot open something on the page sliding in. Back, in the top bar outside the page, stays live and can still
 * reverse it. Its own mark, not data-ch-pushing, which a swipe's lift also sets while a finger holds the page.
 * pointer-events (shell.css), not `inert`: focus can still move to the page's title and VoiceOver still reads it.
 */
export const CH_ARRIVING = 'data-ch-arriving';

/** Whether a tapped push or pop is still bringing a page in (CH_ARRIVING on it). */
export function chArriving(doc: Document = document): boolean {
  return doc.querySelector(`[${CH_ARRIVING}]`) != null;
}

/**
 * Runs `run` once no page is arriving (motion audit 2026-12-03, S2/B4): background work a mount starts (a prefetch, a
 * warm cache, an idle preload) waits out the push's 520 ms so the main thread is free while the page moves, instead of
 * landing a long task in its frames. Visible work never goes through here: what the page shows renders as before. At
 * once when nothing is arriving; otherwise when the mark clears (an attribute observer, no polling), or after two
 * pushes' length if the arriving page went away still marked. Returns a cancel.
 */
export function chAfterArrival(run: () => void): () => void {
  if (typeof document === 'undefined' || typeof MutationObserver === 'undefined' || !chArriving()) {
    run();
    return () => {};
  }
  let over = false;
  const stop = () => {
    over = true;
    watch.disconnect();
    window.clearTimeout(timer);
  };
  const go = () => {
    if (over) return;
    stop();
    run();
  };
  const watch = new MutationObserver(() => {
    if (!chArriving()) go();
  });
  watch.observe(document.documentElement, { subtree: true, attributes: true, attributeFilter: [CH_ARRIVING] });
  const timer = window.setTimeout(go, CH_PUSH_MS * 2);
  return stop;
}

const unders: ChUnder[] = [];
const UNDERS_MAX = 4;
/** The copy taken at a tap: of the page a push is about to cover, or (`pop`) of the page a Back is about to leave. */
let held: { layer: HTMLElement; from: string; pop?: boolean } | null = null;
let pushing: { page: HTMLElement; anims: Animation[]; entry: ChUnder; curve: ChNavCurve; replaced?: boolean } | null = null;

let holdFrame = 0;

/**
 * The tap frame stays light: the press state paints first, and the copy of the page (a deep clone, 20 to 35 ms on a long page) is taken in the
 * next frame. The route commits 45 ms or more after the tap even with no network wait (measured 2026-11-07), so the copy is there first; a
 * commit that somehow beat it would show the page without a slide.
 */
function holdForPush(from: string) {
  dropHeld();
  if (navKind !== 'push') return;
  holdFrame = requestAnimationFrame(() => {
    holdFrame = 0;
    if (navKind === 'push' && (shownPath || location.pathname) === from) takeHold(from);
  });
}

/**
 * A tapped Back with no copy of the page beneath (the page was opened from a link, or put there by code) that goes to its
 * parent rather than back in the history: no popstate comes, so nothing drew the pop and the page swapped (STAT-C19).
 * The page leaving is copied a frame after the tap, and slides off over its parent in the commit that shows it
 * (chNavShown). A Back through the history draws its own pop (onPopState) and lets this copy go.
 */
function holdForPop(from: string) {
  dropHeld();
  if (navKind !== 'pop' || underFor(from)) return;
  holdFrame = requestAnimationFrame(() => {
    holdFrame = 0;
    if (navKind === 'pop' && shownPath === from) takeHold(from, true);
  });
}

function takeHold(from: string, pop = false) {
  const layer = pageLayer(pop ? 'ch-frame-popping' : 'ch-frame-under');
  if (!layer) return;
  // In the document now, hidden, so its style and layout run while the page is fetched rather than in the commit that
  // shows it, beside the new page's first layout (F-0006). playPush only shows it and starts the slide.
  layer.style.visibility = 'hidden';
  document.body.appendChild(layer);
  held = { layer, from, pop };
}

/** A held copy that no push used goes. */
function dropHeld() {
  if (holdFrame) cancelAnimationFrame(holdFrame);
  holdFrame = 0;
  held?.layer.remove();
  held = null;
}

function dropUnders() {
  for (const u of unders.splice(0)) if (!u.pinned) u.layer.remove();
}

/** A page shown by anything but a push: Back to the page under the top copy lets that copy go; anything else, all of them. */
function settleUnders(path: string) {
  const top = unders[unders.length - 1];
  if (top && top.under === path) {
    unders.pop();
    if (!top.pinned) top.layer.remove();
    top.onArrive?.();
    top.onArrive = undefined;
    return;
  }
  if (top && top.over === path) return;
  dropUnders();
}

function endPush(run: NonNullable<typeof pushing>) {
  if (pushing !== run) return;
  pushing = null;
  endShare();
  run.page.removeAttribute('data-ch-pushing');
  run.page.removeAttribute(CH_ARRIVING);
  if (!run.entry.pinned) run.entry.layer.remove();
}

function playPush(from: string, to: string, layer: HTMLElement) {
  const page = document.getElementById('ch-content');
  if (!page || typeof page.animate !== 'function' || !phoneNow() || chMotionModeNow() !== 'full') {
    // Held at the tap, in the document: no slide, so it goes.
    layer.remove();
    forgetShare();
    return;
  }
  const entry: ChUnder = { over: to, under: from, layer };
  const top = unders[unders.length - 1];
  const replaced = replacing;
  replacing = false;
  if (replaced) {
    // The page left is gone from the history, so the copies beneath it are stale (a library from before the round began):
    // they all go, as a plain replace lets them go, and this copy is the slide's only.
    dropUnders();
  } else {
    // Pushed from a page that is itself pushed: the copies stack. From anywhere else, this is the first.
    if (!top || top.over !== from) dropUnders();
    unders.push(entry);
    while (unders.length > UNDERS_MAX) unders.shift()?.layer.remove();
  }
  if (!layer.isConnected) document.body.appendChild(layer);
  layer.style.visibility = '';
  const { curve, timing } = chTapTiming();
  const { parallax } = chUnderLook();
  page.setAttribute('data-ch-pushing', '');
  page.setAttribute(CH_ARRIVING, '');
  // Both ends are in place from this frame (fill backwards), but the clock starts a frame later (S4.1): this commit's
  // frame lays out the whole new page, and a slide started inside it lost its first frames to that work.
  const anims = [
    page.animate([{ transform: 'translateX(100%)' }, { transform: 'none' }], { ...timing, fill: 'backwards' }),
    layer.animate([{ transform: 'none' }, { transform: `translateX(${parallax})` }], { ...timing, fill: 'both' }),
    underVeil(layer).animate([{ opacity: 0 }, { opacity: 1 }], { ...timing, fill: 'both' }),
  ];
  for (const a of anims) a.pause();
  const run = { page, anims, entry, curve, replaced };
  pushing = run;
  requestAnimationFrame(() => {
    if (pushing !== run) return forgetShare();
    // The shared figure (E-6) leaves with the slide, measured now that the page has laid out at the top, standing its
    // own width to the right.
    flyShare(page, layer, timing, page.getBoundingClientRect().width);
    for (const a of anims) a.play();
  });
  anims[0]?.finished.then(
    () => endPush(run),
    () => {},
  );
}

/** How far the running push has come, 0 to 1 along its curve, read from its page's animation. */
function pushShare(run: NonNullable<typeof pushing>): number {
  const at = Number(run.anims[0]?.currentTime ?? run.curve.ms);
  return run.curve.ease(Math.min(1, Math.max(0, at / run.curve.ms)));
}

/** A number for a CSS value (geometry, not a displayed figure: CONS-15), rounded on `Math.round` to `places`. */
export function cssNum(n: number, places = 2): string {
  const k = 10 ** places;
  return String(Math.round(n * k) / k);
}

/**
 * A finger takes the push in flight (use-route-swipe.ts): the slide stops where it stands, and the page and the copy
 * beneath are left there, inline, for the finger to move. Null when no push is running.
 */
export function grabPush(): { entry: ChUnder; offset: number; share: number } | null {
  const run = pushing;
  // A push that replaced its history entry has no page beneath to go back to: it finishes on its own.
  if (!run || run.replaced) return null;
  pushing = null;
  endShare();
  const share = pushShare(run);
  const width = run.page.getBoundingClientRect().width || window.innerWidth;
  const { parallax } = chUnderLook();
  for (const a of run.anims) a.cancel();
  // The finger has the page now: it is no longer arriving on its own.
  run.page.removeAttribute(CH_ARRIVING);
  run.page.style.translate = `${cssNum((1 - share) * width)}px 0`;
  run.entry.layer.style.transform = `translateX(calc(${parallax} * ${cssNum(share, 4)}))`;
  underVeil(run.entry.layer).style.opacity = cssNum(share, 4);
  return { entry: run.entry, offset: (1 - share) * width, share };
}

/** The copy beneath the page showing, when it was pushed and a swipe back can uncover it. */
export function underFor(path: string = shownPath): ChUnder | null {
  const top = unders[unders.length - 1];
  return top && top.over === path ? top : null;
}

/** The page showing, as RouteFrame last reported it. */
export function chShownPath(): string {
  return shownPath;
}

/**
 * A swipe let go past its mark (use-route-swipe.ts): the Back it is about to press was already drawn by the hand, so
 * neither the pop below nor the view transition plays it again (lib/ua-pop.ts).
 */
export function chHandPop(): void {
  markHandPop();
}

/**
 * Back from a pushed page (P1-2) that came by the browser's own Back, not the bar's (the bar's is drawn on live layers,
 * shell/use-route-swipe.ts). React commits a Back synchronously inside the popstate event, and a synchronous commit
 * never starts a view transition (the "React skips view transitions on popstate" gap, motion research 2026-12-03,
 * section 1: closed here, not by a view transition), so the pop is drawn here: a copy of the leaving page, taken before
 * the router acts, slides off to the right edge on top while the page it uncovers comes in from the parallax mark, both
 * on the pop's 312 ms (chPopTiming). The copy is inert, hidden from assistive tech, under the bars, and gone when the slide ends. Not when iOS already
 * played the Back with its edge swipe (data-ch-ua-pop), with Animations off, or on desktop. Transform only; under the OS
 * Reduce Motion setting the copy fades out over the quick beat instead, in opacity only, and the page beneath stays
 * still (owner decision 2, 2026-10-24, OQ-15).
 */
function playPop(from = 1, taken?: HTMLElement) {
  const frame = document.getElementById('ch-content');
  const mode = chMotionModeNow();
  if (!frame || poppedByUA() || mode === 'off') return taken?.remove();
  // `taken`: the copy a tapped Back took before its page was replaced (holdForPop).
  const copy = taken ?? pageLayer('ch-frame-popping');
  if (!copy) return;
  copy.style.visibility = '';
  if (!copy.isConnected) document.body.appendChild(copy);
  const { timing } = chPopTiming();
  const { parallax } = chUnderLook();
  // The next frame, once the router's synchronous commit has put the page beneath in place.
  requestAnimationFrame(() => {
    if (mode === 'fade') {
      const gone = copy.animate?.([{ opacity: 1 }, { opacity: 0 }], { duration: CH_FADE_MS, easing: CH_EASE_IOS_CSS });
      if (!gone) return copy.remove();
      gone.finished.then(() => copy.remove(), () => copy.remove());
      return;
    }
    const under = document.getElementById('ch-content');
    // From where a push still sliding in had it (takeRunningPush): the page goes back the way it came, without a jump.
    const share = Math.min(1, Math.max(0, from));
    const back = under?.animate?.([{ transform: `translateX(calc(${parallax} * ${share}))` }, { transform: 'none' }], timing);
    // Its dim lifts with it, as a tapped Back's does (use-route-swipe.ts popOff): the push laid the page beneath under
    // --ch-push-dim, and this pop used to drop it in one frame. A veil over the page, under the copy, opacity only.
    const veil = popVeil(copy, frame);
    const lift = veil.animate?.([{ opacity: share }, { opacity: 0 }], { ...timing, fill: 'forwards' });
    if (!lift) veil.remove();
    else lift.finished.then(() => veil.remove(), () => veil.remove());
    // The page coming back takes no taps until it has landed (E-2), as a pushed one doesn't.
    if (under && back) {
      under.setAttribute(CH_ARRIVING, '');
      const landed = () => under.removeAttribute(CH_ARRIVING);
      back.finished.then(landed, landed);
    }
    const out = copy.animate?.([{ transform: `translateX(${((1 - share) * 100).toFixed(2)}%)` }, { transform: 'translateX(100%)' }], timing);
    if (!out) return copy.remove();
    out.finished.then(() => copy.remove(), () => copy.remove());
  });
}

/**
 * A duration token in ms, from <html> where the page crossfade's tokens live (tokens.css), or `fallback`. The unit is read:
 * a token in seconds (`0.12s`, as WebKit returned the desk's tokens) was taken as 0.12 ms, so Back and Forward on the desk
 * swapped at once in Safari (E-8, 2026-11-19).
 */
export function msToken(css: Pick<CSSStyleDeclaration, 'getPropertyValue'>, name: string, fallback: number): number {
  const m = /^\s*(-?[\d.]+)\s*(ms|s)?\s*$/i.exec(css.getPropertyValue(name));
  if (!m) return fallback;
  const v = Number(m[1]) * (m[2]?.toLowerCase() === 's' ? 1000 : 1);
  return Number.isFinite(v) ? v : fallback;
}

/**
 * Back and Forward on the desk crossfade as a tap does (E-8, audit 2026-11-19): the page left fades out over
 * --ch-dur-vt-out while the page come back to fades in over --ch-dur-vt-in, together, on their own curves (owner
 * decision 3, A10). A history move commits synchronously inside popstate, so React starts no view transition for it
 * (it swapped at once before); the fade is drawn here instead, with a window-sized copy of the page leaving over the
 * live page, under the sidebar and the bar, taking no taps. Under Reduce Motion both sides take --ch-dur-vt-fade (3.11);
 * Animations off swaps. Should a view transition run after all, it alone plays: the copy goes at once.
 */
function playDeskHistory() {
  const mode = chMotionModeNow();
  const frame = document.getElementById('ch-content');
  if (!frame || mode === 'off' || typeof frame.animate !== 'function') return;
  const copy = pageLayer('ch-frame-fading');
  if (!copy) return;
  document.body.appendChild(copy);
  const css = getComputedStyle(document.documentElement);
  const fade = mode === 'fade';
  const out = { duration: msToken(css, fade ? '--ch-dur-vt-fade' : '--ch-dur-vt-out', fade ? CH_FADE_MS : 120), easing: css.getPropertyValue('--ch-ease-vt-out').trim() || `cubic-bezier(${CH_EASE_OUT.join(', ')})` };
  const into = { duration: msToken(css, fade ? '--ch-dur-vt-fade' : '--ch-dur-vt-in', 180), easing: css.getPropertyValue('--ch-ease-vt-in').trim() || 'ease-out' };
  // The next frame, once the router's synchronous commit has put the page come back to in place.
  requestAnimationFrame(() => {
    // Only the page's own crossfade counts: the root's snapshot also runs a theme keyframe on a Back (WebKit, 2026-11-19),
    // and stepping aside for it left the Back with no fade at all.
    const vt = typeof document.getAnimations === 'function' && document.getAnimations().some((a) => ((a.effect as KeyframeEffect | null)?.pseudoElement ?? '').includes('(ch-page)'));
    if (vt) return copy.remove();
    const page = document.getElementById('ch-content');
    page?.animate([{ opacity: 0 }, { opacity: 1 }], into);
    const gone = copy.animate([{ opacity: 1 }, { opacity: 0 }], { ...out, fill: 'forwards' });
    gone.finished.then(
      () => copy.remove(),
      () => copy.remove(),
    );
  });
}

function onPopState() {
  if (!shownPath) return;
  if (!phoneNow()) {
    const kind = classifyNav({ from: shownPath, to: location.pathname + location.search, tabRoots: tabRoots(), back: true });
    mark(kind);
    if (strip(location.pathname + location.search) !== strip(shownPath)) playDeskHistory();
    return;
  }
  const kind = classifyNav({ from: shownPath, to: location.pathname + location.search, tabRoots: tabRoots(), back: true });
  // Drawn here rather than by a view transition (playPop), so the keyframes never run as well.
  if (kind === 'pop' && phoneNow()) {
    const from = takeRunningPush();
    mark('fade');
    playPop(from);
  } else mark(kind);
}

// Capture, so the kind is known before Next's Link handler and the router's popstate start the navigation.
if (typeof window !== 'undefined') {
  document.addEventListener('click', onClick, true);
  window.addEventListener('popstate', onPopState, true);
}
