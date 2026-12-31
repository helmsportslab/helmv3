'use client';

import { Component, createElement, useCallback, useLayoutEffect, useRef, type RefObject } from 'react';
import { CH_CURVE, CH_DUR_MS } from '../../lib/motion';
import { chMotionModeNow, useChMotionMode } from '../../lib/reduced-motion';
import { useHydrated } from '../../lib/use-hydrated';

/**
 * How things on the Calendar travel from where they were drawn to where they are now (approved design, 30 Dec 2026).
 * Transform and opacity only. Each page hands in its own class names.
 */
const EASE = `cubic-bezier(${CH_CURVE.join(',')})`;
/** Calendar's approved motion (design A, 30 Dec 2026): a row or card glides for --ch-dur-base (tokens.css), and what leaves is gone in 100. */
const GLIDE = 240;
export const LEAVE = 100;
const live = (root: HTMLElement, css: string) => [...root.querySelectorAll<HTMLElement>(css)].find((n) => !n.closest('[inert]') && n.offsetHeight > 0) ?? null;

/** 100 after the page has it; after the editor is out of the way when that is still closing over it. */
export const landAfter = () => (document.querySelector('dialog.ch-modal[open]') ? 260 : 100);

type Box = { x: number; y: number; w: number; h: number };
type Still = { at: Box; node: HTMLElement };
/** Where things stood on the screen, not in the page: a view that opens at its top has scrolled by the time it is drawn. */
type ViewWas = { bottom: number; line: Still | null; side: Still | null };
export type ViewFlight = {
  /** The band's own element, and what carries it further down in some views. */
  head: string;
  foot: string;
  /** What stands in both views at two places. */
  line?: string;
  /** A panel that only some views have. */
  side?: string;
  /** The classes of the travelling band and the travelling line. */
  slabClass: string;
  ghostClass: string;
  /** The custom properties the stylesheet reads: the band's whole height, and its foot's. */
  bandVar: `--${string}`;
  footVar: `--${string}`;
};

/**
 * RD-012: a view change. The green band is one slab behind the page whose bottom edge rolls to the new view's band, the
 * attention line moves from one place to the other, and the rest is ui/Swap. A second change takes over from where the
 * band and the line are drawn. Call `snap()` as the change is asked for, before React draws it. Pass `part` from module
 * scope, so it is the same object every render.
 */
export function useViewFlight(root: RefObject<HTMLElement | null>, key: string, part: ViewFlight) {
  const mode = useChMotionMode();
  const snapped = useRef<ViewWas | null>(null);
  const lastKey = useRef(key);
  const slab = useRef<HTMLElement | null>(null);
  const ghost = useRef<HTMLElement | null>(null);
  const bandOf = useCallback(
    (r: HTMLElement) => {
      const el = r.querySelector<HTMLElement>(part.head);
      if (!el) return null;
      const o = r.getBoundingClientRect();
      const a = el.getBoundingClientRect();
      const f = live(r, part.foot)?.getBoundingClientRect();
      return { left: a.left - o.left, width: a.width, top: a.top - o.top, bottom: Math.max(a.bottom, f?.bottom ?? 0) - o.top, seen: a.bottom > 0, el };
    },
    [part],
  );
  const snap = useCallback(() => {
    const r = root.current;
    const b = r && bandOf(r);
    if (!r || !b) return;
    const o = r.getBoundingClientRect();
    const still = (el: HTMLElement | null): Still | null => {
      if (!el) return null;
      const a = el.getBoundingClientRect();
      return { at: { x: a.left, y: a.top, w: a.width, h: a.height }, node: el.cloneNode(true) as HTMLElement };
    };
    snapped.current = {
      bottom: slab.current ? slab.current.getBoundingClientRect().bottom : b.bottom + o.top,
      line: still(ghost.current ?? (part.line ? live(r, part.line) : null)),
      side: still(part.side ? live(r, part.side) : null),
    };
  }, [root, bandOf, part]);
  useLayoutEffect(() => {
    const r = root.current;
    const seen = snapped.current;
    snapped.current = null;
    const o = r?.getBoundingClientRect() ?? { left: 0, top: 0 };
    const here = (s: Still | null): Still | null => s && { ...s, at: { ...s.at, x: s.at.x - o.left, y: s.at.y - o.top } };
    const was: ViewWas | null = seen && { bottom: seen.bottom - o.top, line: here(seen.line), side: here(seen.side) };
    // The desk's band is one gradient over the masthead and the week's day row: sized to the two together, in the same frame.
    const head = r?.querySelector<HTMLElement>(part.head);
    const foot = r && live(r, part.foot);
    // Their own heights, not the space from one to the other: the day row stays on screen as the masthead scrolls away.
    if (r && head && foot) r.style.setProperty(part.bandVar, `${head.getBoundingClientRect().height + foot.getBoundingClientRect().height}px`);
    if (lastKey.current === key) return;
    lastKey.current = key;
    slab.current?.parentElement?.remove();
    ghost.current?.remove();
    slab.current = ghost.current = null;
    if (r) delete r.dataset.flight;
    const pane = r && part.side ? live(r, part.side) : null;
    // Reduce Motion: a panel that comes in only fades, with the page.
    if (was && mode === 'fade' && !was.side) pane?.animate([{ opacity: 0 }, { opacity: 1 }], { duration: CH_DUR_MS.fade, easing: EASE });
    if (!r || !was || mode !== 'full') return;
    const b = bandOf(r);
    if (b?.seen) {
      const el = document.createElement('i');
      const box = document.createElement('i');
      const h = Math.max(b.bottom, was.bottom) - b.top;
      el.style.height = `${h}px`;
      box.className = part.slabClass;
      Object.assign(box.style, { left: `${b.left}px`, width: `${b.width}px`, top: `${b.top}px`, height: `${h}px` });
      box.append(el);
      r.prepend(box);
      const under = live(r, part.foot)?.offsetHeight ?? 0;
      r.style.setProperty(part.footVar, `${under || Math.round(was.bottom - b.bottom)}px`);
      if (!under) el.style.borderRadius = getComputedStyle(b.el).borderRadius;
      r.dataset.flight = '';
      slab.current = el;
      const at = (bottom: number) => `translateY(${bottom - b.top - h}px)`;
      const go = el.animate([{ transform: at(was.bottom) }, { transform: at(b.bottom) }], { duration: CH_DUR_MS.quick, easing: EASE, fill: 'both' });
      go.onfinish = () => {
        if (slab.current !== el) return;
        box.remove();
        slab.current = null;
        delete r.dataset.flight;
      };
    } else delete r.dataset.flight;
    if (!was.side) pane?.animate([{ opacity: 0, transform: 'translateX(28px)' }, { opacity: 1, transform: 'none' }], { duration: CH_DUR_MS.quick, easing: EASE });
    // The new view has no panel: a still copy goes with the old page, out in 100, so it doesn't blink away.
    if (was.side && !pane) {
      const { node: g, at: s } = was.side;
      g.setAttribute('aria-hidden', 'true');
      g.inert = true;
      g.dataset.leaving = '';
      Object.assign(g.style, { position: 'absolute', left: `${s.x}px`, top: `${s.y}px`, width: `${s.w}px`, height: `${s.h}px`, margin: '0', zIndex: '3', overflow: 'hidden', pointerEvents: 'none' });
      r.append(g);
      const out = g.animate([{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'translateX(9px)' }], { duration: LEAVE, easing: 'linear', fill: 'forwards' });
      out.onfinish = out.oncancel = () => g.remove();
    }
    const to = part.line ? live(r, part.line) : null;
    if (to && was.line) {
      const { node: g, at: s } = was.line;
      const t = to.getBoundingClientRect();
      const y = t.top - r.getBoundingClientRect().top;
      g.classList.add(part.ghostClass);
      g.setAttribute('aria-hidden', 'true');
      g.inert = true;
      // The old line's own left edge: the new view is still to one side as this runs.
      Object.assign(g.style, { left: `${s.x}px`, top: `${y}px`, width: `${t.width}px`, height: `${t.height}px`, opacity: '' });
      r.append(g);
      ghost.current = g;
      to.style.transition = 'none';
      to.style.opacity = '0';
      const go = g.animate([{ transform: `translateY(${s.y - y}px)` }, { transform: 'none' }], { duration: CH_DUR_MS.quick, easing: EASE });
      go.onfinish = go.oncancel = () => {
        to.style.opacity = '';
        void to.offsetWidth;
        to.style.transition = '';
        g.remove();
        if (ghost.current === g) ghost.current = null;
      };
    }
  }, [key, mode, root, bandOf, part]);
  // A step that stays in the same view flies nothing: its picture must not start the next change from the wrong place.
  useLayoutEffect(() => {
    snapped.current = null;
  });
  return snap;
}

type Spot = { x: number; y: number };
/**
 * Desk Week and Day: reads where every block is drawn right before React changes the page (getSnapshotBeforeUpdate, so a
 * second change starts from where things are), then moves each from there. A drop goes on from the card in hand, Undo goes
 * back the way it came, a new event lands. `scope` is the dates shown: a step to another week is the page's own motion.
 */
export class Landing extends Component<{ root: RefObject<HTMLElement | null>; scope: string; sig: string; keys: Map<string, string>; reduced: boolean; /** The block held in a drag, and the card in hand. */ held: string; card: string }> {
  override getSnapshotBeforeUpdate(prev: Readonly<{ scope: string; sig: string }>): Map<string, Spot> | null {
    const root = this.props.root.current;
    if (!root || prev.scope !== this.props.scope || prev.sig === this.props.sig) return null;
    const o = root.getBoundingClientRect();
    const spot = (el: HTMLElement): Spot => {
      const r = el.getBoundingClientRect();
      return { x: r.left - o.left, y: r.top - o.top };
    };
    const was = new Map([...root.querySelectorAll<HTMLElement>('[data-ev-id]')].map((el) => [el.dataset.evId!, spot(el)]));
    const held = root.querySelector<HTMLElement>(this.props.held);
    const card = root.querySelector<HTMLElement>(this.props.card);
    if (held?.dataset.evId && card) was.set(held.dataset.evId, spot(card));
    return was;
  }
  override componentDidUpdate(prev: Readonly<{ keys: Map<string, string> }>, _state: unknown, was: Map<string, Spot> | null) {
    const root = this.props.root.current;
    // Animations off: every block is at its place at once. Reduce Motion alone still fades a new one in.
    if (!was || !root || typeof root.animate !== 'function' || chMotionModeNow() === 'off') return;
    const o = root.getBoundingClientRect();
    // A saved event trades its draft's id for its own: the same event, so it doesn't land twice.
    const here = new Set(prev.keys.values());
    for (const el of root.querySelectorAll<HTMLElement>('[data-ev-id]')) {
      const a = was.get(el.dataset.evId!);
      if (!a) {
        if (here.has(this.props.keys.get(el.dataset.evId!) ?? '')) continue;
        el.animate(this.props.reduced ? [{ opacity: 0 }, { opacity: 1 }] : [{ opacity: 0, transform: 'scale(.96)' }, { opacity: 1, transform: 'none' }], { duration: this.props.reduced ? CH_DUR_MS.fade : GLIDE, delay: landAfter(), easing: EASE, fill: 'backwards' });
        continue;
      }
      if (this.props.reduced) continue;
      el.getAnimations().forEach((x) => x.id === 'glide' && x.cancel());
      const r = el.getBoundingClientRect();
      const [dx, dy] = [a.x - (r.left - o.left), a.y - (r.top - o.top)];
      const far = Math.abs(dx) + Math.abs(dy);
      if (far < 1) continue;
      const lift = far > 24 ? { zIndex: 6 } : {};
      el.animate([{ translate: `${dx}px ${dy}px`, ...lift }, { translate: '0 0', ...lift }], { id: 'glide', duration: GLIDE, easing: EASE });
    }
  }
  override render() {
    return null;
  }
}

/** The page's first view this visit: its events rise 8 and fade in, column by column. Never again on a return. */
const firstView = { met: false };
/** `of`: what rises. `not`: what holds things already counted once (a day's list, a side panel). Nothing the server already drew. */
export function useFirstView(root: RefObject<HTMLElement | null>, of: string, not: string) {
  const full = useChMotionMode() === 'full';
  const drawnHere = useHydrated();
  useLayoutEffect(() => {
    const el = root.current;
    if (!el || firstView.met) return;
    firstView.met = true;
    if (!full || !drawnHere || typeof el.animate !== 'function') return;
    const wide = innerWidth > 820;
    const seen = [...el.querySelectorAll<HTMLElement>(of)]
      .map((x) => ({ x, r: x.getBoundingClientRect() }))
      .filter(({ x, r }) => r.width > 0 && r.left < innerWidth && r.right > 0 && r.top < innerHeight && r.bottom > 0 && !x.parentElement?.closest(not))
      .sort((a, b) => (wide ? a.r.left - b.r.left : 0) || a.r.top - b.r.top);
    seen.forEach(({ x }, i) => x.animate([{ opacity: 0, transform: 'translateY(8px)' }, { opacity: 1, transform: 'none' }], { duration: GLIDE, delay: Math.min(i * (wide ? 16 : 30), 240), easing: EASE, fill: 'backwards' }));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the first view only, whatever changes after it
  }, []);
}

type RowWas = { text: string; x: number; y: number; w: number; h: number; el: HTMLElement };
type ListWas = { rows: RowWas[]; under: { el: HTMLElement; y: number }[] };

/**
 * Rows that leave a short list fade, and what stands under them moves up. Put it last inside the list (a rule of the list
 * looks at its first child): `<RowFlow of=".ch-in__need" reduced={…} />`. Rows are told apart by their words.
 */
export class RowFlow extends Component<{ of: string; reduced: boolean; /** The mark's own element: `li` inside a `ul`. */ as?: 'i' | 'li' }> {
  private at: HTMLElement | null = null;
  private mark = (el: HTMLElement | null) => void (this.at = el);
  private rows(box: HTMLElement) {
    return [...box.querySelectorAll<HTMLElement>(`:scope > ${this.props.of}:not([data-ghost])`)];
  }
  /** What stands under the rows: the list's own last line, then what follows it in its card, then the sections after that. */
  private under(box: HTMLElement) {
    const out = [...box.children].filter((el) => !el.matches(this.props.of) && !el.hasAttribute('hidden') && !el.hasAttribute('data-ghost')) as HTMLElement[];
    for (const from of [box, box.parentElement]) for (let n = from?.nextElementSibling; n; n = n.nextElementSibling) out.push(n as HTMLElement);
    return out;
  }
  override getSnapshotBeforeUpdate(): ListWas | null {
    const box = this.at?.parentElement;
    if (!box || this.props.reduced) return null;
    const o = box.getBoundingClientRect();
    return {
      rows: this.rows(box).map((el) => {
        const r = el.getBoundingClientRect();
        return { text: el.textContent ?? '', x: r.left - o.left, y: r.top - o.top, w: r.width, h: r.height, el };
      }),
      under: this.under(box).map((el) => ({ el, y: el.getBoundingClientRect().top })),
    };
  }
  override componentDidUpdate(_props: unknown, _state: unknown, was: ListWas | null) {
    const box = this.at?.parentElement;
    if (!box || !was?.rows.length || typeof box.animate !== 'function') return;
    const now = this.rows(box);
    // Only a row that came or went moves anything: words that change in place ("Accept", "Accepted") don't.
    const stay = new Set(now);
    const same = (w: RowWas) => stay.has(w.el) || now.some((el) => el.textContent === w.text);
    if (now.length === was.rows.length && was.rows.every(same)) return;
    const o = box.getBoundingClientRect();
    for (const w of was.rows.filter((x) => !same(x))) {
      const ghost = w.el.cloneNode(true) as HTMLElement;
      ghost.dataset.ghost = '';
      ghost.setAttribute('aria-hidden', 'true');
      ghost.inert = true;
      Object.assign(ghost.style, { position: 'absolute', left: `${w.x}px`, top: `${w.y}px`, width: `${w.w}px`, height: `${w.h}px`, pointerEvents: 'none', margin: '0' });
      if (getComputedStyle(box).position === 'static') box.style.position = 'relative';
      box.append(ghost);
      const out = ghost.animate([{ opacity: 1 }, { opacity: 0 }], { duration: LEAVE, easing: 'linear', fill: 'forwards' });
      out.onfinish = out.oncancel = () => ghost.remove();
    }
    const glide = (el: HTMLElement, dy: number) => {
      if (Math.abs(dy) >= 1) el.animate([{ transform: `translateY(${dy}px)` }, { transform: 'none' }], { duration: GLIDE, easing: EASE });
    };
    for (const el of now) {
      const a = was.rows.find((w) => w.el === el) ?? was.rows.find((w) => w.text === el.textContent);
      if (a) glide(el, a.y - (el.getBoundingClientRect().top - o.top));
      else el.animate([{ opacity: 0 }, { opacity: 1 }], { duration: GLIDE, delay: 60, easing: EASE, fill: 'backwards' });
    }
    for (const u of was.under) if (u.el.isConnected) glide(u.el, u.y - u.el.getBoundingClientRect().top);
  }
  override render() {
    return createElement(this.props.as ?? 'i', { hidden: true, ref: this.mark });
  }
}
