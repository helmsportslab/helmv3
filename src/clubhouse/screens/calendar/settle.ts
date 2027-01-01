'use client';

import { Component, createElement } from 'react';
import { CH_DUR_MS, CH_EASE_IOS_CSS } from '../../lib/motion';
import { chMotionModeNow } from '../../lib/reduced-motion';

const ID = 'ch-settle';
const FADE = 'ch-settle-in';
/** A row that leaves is gone before the rest has closed up over it (motion row 36). */
const LEAVE = 100;
type Place = { x: number; y: number; w: number; h: number };
type Was = { at: Map<HTMLElement, Place>; h: number; top: number; held: boolean } | null;

/** Where each part stands inside `box`, so a pop-up centring itself again is not a move. */
function places(box: HTMLElement, of: string) {
  const o = box.getBoundingClientRect();
  return new Map(
    [...box.querySelectorAll<HTMLElement>(of)]
      .map((el) => [el, el.getBoundingClientRect()] as const)
      .filter(([el, r]) => r.width > 0 && !el.hasAttribute('data-ghost'))
      .map(([el, r]) => [el, { x: r.left - o.left, y: r.top - o.top, w: r.width, h: r.height }]),
  );
}

/** `--ch-dur-base` as the page has it: 240, the approved time for something that opens in place. */
function beat(box: HTMLElement) {
  const v = getComputedStyle(box).getPropertyValue('--ch-dur-base').trim();
  const n = parseFloat(v);
  return Number.isFinite(n) ? (v.endsWith('ms') ? n : n * 1000) : CH_DUR_MS.base;
}

/** The nearest part around `el` that is also in `among`. */
function outer<T>(el: HTMLElement, among: Map<HTMLElement, T>) {
  for (let up = el.parentElement; up; up = up.parentElement) if (among.has(up)) return up;
  return null;
}

/** What left, on its way out where it stood. */
function ghost(box: HTMLElement, el: HTMLElement, at: Place) {
  const g = el.cloneNode(true) as HTMLElement;
  g.dataset.ghost = '';
  g.setAttribute('aria-hidden', 'true');
  g.inert = true;
  Object.assign(g.style, { position: 'absolute', left: `${at.x}px`, top: `${at.y}px`, width: `${at.w}px`, height: `${at.h}px`, margin: '0', pointerEvents: 'none' });
  if (getComputedStyle(box).position === 'static') box.style.position = 'relative';
  box.append(g);
  const out = g.animate([{ opacity: 1 }, { opacity: 0 }], { duration: LEAVE, easing: 'linear', fill: 'forwards' });
  out.onfinish = out.oncancel = () => g.remove();
}

interface SettleProps {
  /** Changes with the press, and only then. */
  on: string;
  /** The parts that may move. */
  of: string;
  /** Finds the box when it is not the mark's parent. */
  within?: string;
  /** A pop-up of its own height grows or shrinks with it. */
  frame?: boolean;
  /** Parts that fade where they stood when they leave. */
  out?: string;
  /** Where the keyboard goes when the key that was pressed left with the change. */
  next?: string;
}

/**
 * A press that adds or takes away part of a form or a panel (Weekly's days, a link's question, Accepted): what stays glides
 * to its new place and what is new fades in, so the eye keeps what it was reading. Put the mark inside the box, last. A
 * second press starts from where things are drawn. Reduce Motion: what is new fades, nothing travels. Animations off:
 * nothing moves or fades.
 */
export class Settle extends Component<SettleProps> {
  private mark: HTMLElement | null = null;
  private box = () => (this.props.within ? this.mark?.closest<HTMLElement>(this.props.within) : this.mark?.parentElement) ?? null;
  private frame = () => (this.props.frame ? (this.mark?.closest<HTMLElement>('.ch-modal__panel') ?? null) : null);
  private scrolled = () => this.mark?.closest('.ch-modal__body, .ch-in-wrap')?.scrollTop ?? 0;

  override getSnapshotBeforeUpdate(was: SettleProps): Was {
    const box = was.on === this.props.on ? null : this.box();
    return box && { at: places(box, this.props.of), h: this.frame()?.offsetHeight ?? 0, top: this.scrolled(), held: box.contains(document.activeElement) };
  }

  override componentDidUpdate(_p: unknown, _s: unknown, was: Was) {
    const box = was && this.box();
    if (!box || !was) return;
    const { of, out, next } = this.props;
    if (next && was.held && document.activeElement === document.body) box.querySelector<HTMLElement>(next)?.focus({ preventScroll: true });
    const mode = chMotionModeNow();
    if (mode === 'off' || typeof box.animate !== 'function') return;
    const panel = this.mark?.closest('.ch-modal__panel');
    // A pop-up on its way in is filled as it comes: that is one movement already.
    if (panel?.getAnimations?.().some((a) => a.id !== ID)) return;
    const duration = beat(box);
    const frame = this.frame();
    // A fade under way finishes: only what moves starts again, from where it is drawn.
    for (const el of [frame, box, ...box.querySelectorAll<HTMLElement>(of)]) for (const a of el?.getAnimations?.() ?? []) if (a.id === ID) a.cancel();
    const now = places(box, of);
    // A shorter sheet or panel read at its end gives up some of its scroll, and everything in it drops by that much.
    const lost = was.top - this.scrolled();
    const moved = new Map<HTMLElement, { x: number; y: number } | null>([...now].map(([el, p]) => [el, was.at.has(el) ? { x: was.at.get(el)!.x - p.x, y: was.at.get(el)!.y - p.y } : null]));
    // Added to a part's own transform (an hour centred on its line), never in its place.
    const glide = (el: HTMLElement, x: number, y: number) => {
      if (mode === 'full' && Math.hypot(x, y) >= 1) el.animate([{ transform: `translate(${x}px, ${y}px)` }, { transform: 'translate(0, 0)' }], { id: ID, duration, composite: 'add', easing: CH_EASE_IOS_CSS });
    };
    if (lost >= 1) glide(box, 0, -lost);
    for (const [el, d] of moved) {
      const around = outer(el, moved);
      const by = around && moved.get(around);
      // New with what is around it: that fades for both. What holds a part carries it part of the way.
      if (d) glide(el, d.x - (by?.x ?? 0), d.y - (by?.y ?? 0));
      else if (!around || by) el.animate([{ opacity: 0 }, { opacity: 1 }], { id: FADE, duration: mode === 'fade' ? CH_DUR_MS.fade : duration, easing: CH_EASE_IOS_CSS });
    }
    if (out && mode === 'full') for (const [el, at] of was.at) if (!el.isConnected && el.matches(out)) ghost(box, el, at);
    const h = frame?.offsetHeight ?? 0;
    if (mode === 'full' && frame && was.h && Math.abs(h - was.h) >= 1) frame.animate([{ height: `${was.h}px` }, { height: `${h}px` }], { id: ID, duration, easing: CH_EASE_IOS_CSS });
  }

  override render() {
    return createElement('i', { hidden: true, ref: (el: HTMLElement | null) => void (this.mark = el) });
  }
}
