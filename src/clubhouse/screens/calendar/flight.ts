import { Component, createElement } from 'react';
import { CH_CURVE } from '../../lib/motion';

/** How things on the Calendar travel from where they were drawn to where they are now. Transform and opacity only. */
const EASE = `cubic-bezier(${CH_CURVE.join(',')})`;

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
  getSnapshotBeforeUpdate(): ListWas | null {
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
  componentDidUpdate(_props: unknown, _state: unknown, was: ListWas | null) {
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
      const out = ghost.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 100, easing: 'linear', fill: 'forwards' });
      out.onfinish = out.oncancel = () => ghost.remove();
    }
    const glide = (el: HTMLElement, dy: number) => {
      if (Math.abs(dy) >= 1) el.animate([{ transform: `translateY(${dy}px)` }, { transform: 'none' }], { duration: 300, easing: EASE });
    };
    for (const el of now) {
      const a = was.rows.find((w) => w.el === el) ?? was.rows.find((w) => w.text === el.textContent);
      if (a) glide(el, a.y - (el.getBoundingClientRect().top - o.top));
      else el.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 240, delay: 60, easing: EASE, fill: 'backwards' });
    }
    for (const u of was.under) if (u.el.isConnected) glide(u.el, u.y - u.el.getBoundingClientRect().top);
  }
  render() {
    return createElement(this.props.as ?? 'i', { hidden: true, ref: this.mark });
  }
}
