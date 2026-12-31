import { Component, createElement } from 'react';
import { CH_DUR_MS, CH_EASE_IOS_CSS } from '../../lib/motion';
import { chMotionModeNow } from '../../lib/reduced-motion';

const ID = 'ch-settle';
type Was = { at: Map<HTMLElement, { x: number; y: number }>; h: number } | null;

/** Where each part stands inside `box`, so a scroll or a pop-up centring itself again is not a move. */
function places(box: HTMLElement, of: string) {
  const o = box.getBoundingClientRect();
  return new Map(
    [...box.querySelectorAll<HTMLElement>(of)]
      .map((el) => [el, el.getBoundingClientRect()] as const)
      .filter(([, r]) => r.width > 0)
      .map(([el, r]) => [el, { x: r.left - o.left, y: r.top - o.top }]),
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

/**
 * A press that adds or takes away part of a form or a panel (Weekly's days, a link's question, Accepted): what stays glides
 * to its new place and what is new fades in, so the eye keeps what it was reading. Put the mark inside the box, last, and
 * change `on` only for such a press: typing never moves anything. `within` finds the box when it is not the mark's parent.
 * `frame` lets a pop-up of its own height grow or shrink with it. A second press starts from where things are drawn.
 * Reduce Motion: what is new fades, nothing travels. Animations off: nothing.
 */
export class Settle extends Component<{ on: string; of: string; within?: string; frame?: boolean }> {
  private mark: HTMLElement | null = null;
  private box = () => (this.props.within ? this.mark?.closest<HTMLElement>(this.props.within) : this.mark?.parentElement) ?? null;
  private frame = () => (this.props.frame ? (this.mark?.closest<HTMLElement>('.ch-modal__panel') ?? null) : null);

  override getSnapshotBeforeUpdate(was: { on: string }): Was {
    const box = was.on === this.props.on ? null : this.box();
    return box && { at: places(box, this.props.of), h: this.frame()?.offsetHeight ?? 0 };
  }

  override componentDidUpdate(_p: unknown, _s: unknown, was: Was) {
    const box = was && this.box();
    const mode = chMotionModeNow();
    // A pop-up on its way in is filled as it comes: that is one movement already.
    const panel = this.mark?.closest('.ch-modal__panel');
    if (panel?.getAnimations?.().some((a) => a.id !== ID)) return;
    if (!box || !was || mode === 'off' || typeof box.animate !== 'function') return;
    const duration = beat(box);
    const frame = this.frame();
    for (const el of [frame, ...box.querySelectorAll<HTMLElement>(this.props.of)]) for (const a of el?.getAnimations?.() ?? []) if (a.id === ID) a.cancel();
    const now = places(box, this.props.of);
    const moved = new Map([...now].map(([el, p]) => [el, was.at.has(el) ? { x: was.at.get(el)!.x - p.x, y: was.at.get(el)!.y - p.y } : null]));
    for (const [el, d] of moved) {
      const around = outer(el, moved);
      const by = around && moved.get(around);
      if (!d) {
        // New with what is around it: that fades for both.
        if (!around || by) el.animate([{ opacity: 0 }, { opacity: 1 }], { id: ID, duration: mode === 'fade' ? CH_DUR_MS.fade : duration, easing: CH_EASE_IOS_CSS });
        continue;
      }
      // What holds it carries it part of the way.
      const x = d.x - (by?.x ?? 0);
      const y = d.y - (by?.y ?? 0);
      // Added to a part's own transform (an hour centred on its line), never in its place.
      if (mode === 'full' && Math.hypot(x, y) >= 1) el.animate([{ transform: `translate(${x}px, ${y}px)` }, { transform: 'translate(0, 0)' }], { id: ID, duration, composite: 'add', easing: CH_EASE_IOS_CSS });
    }
    const h = frame?.offsetHeight ?? 0;
    if (mode === 'full' && frame && was.h && Math.abs(h - was.h) >= 1) frame.animate([{ height: `${was.h}px` }, { height: `${h}px` }], { id: ID, duration, easing: CH_EASE_IOS_CSS });
  }

  override render() {
    return createElement('i', { hidden: true, ref: (el: HTMLElement | null) => void (this.mark = el) });
  }
}
