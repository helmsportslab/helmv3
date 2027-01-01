'use client';

import { useEffect, useRef, useState, type ReactNode, type RefObject } from 'react';
import { createPortal } from 'react-dom';
import { CH_PHONE_QUERY } from '../../../lib/phone-query';
import { useChPhone } from '../../../lib/use-phone';
import '../../../styles/rounds-frame.css';

/** The short bar comes in once the masthead's foot is this far from the top of the window. */
const FOOT_AT = 140;

/**
 * The desktop's short bar, under the app's top bar once the masthead has scrolled away. It is drawn inside the top bar, so
 * it keeps the page's width with the sidebar open or closed, and the keyboard reaches it before the page. Away, it is
 * inert. On the phone layout it does not exist.
 */
export function DeskBar({ head, title, sub, figure, action }: { head: RefObject<HTMLElement | null>; title: string; sub?: string; figure?: ReactNode; action?: ReactNode }) {
  const phone = useChPhone();
  const [bar, setBar] = useState<HTMLElement | null>(null);
  const [on, setOn] = useState(false);
  const self = useRef<HTMLDivElement>(null);
  useEffect(() => setBar(phone ? null : document.querySelector<HTMLElement>('.ch-root .ch-topbar')), [phone]);
  useEffect(() => {
    if (!bar) return;
    const canvas = document.getElementById('ch-canvas');
    let frame = 0;
    const read = () => {
      frame = 0;
      const box = head.current?.getBoundingClientRect();
      const show = !!box && box.bottom < FOOT_AT;
      // Leaving with the focus on its action, it hands the focus to the masthead's own first control.
      if (!show && self.current?.contains(document.activeElement)) head.current?.querySelector<HTMLElement>('a[href], button:not(:disabled)')?.focus({ preventScroll: true });
      setOn(show);
      if (!box || !self.current) return;
      // Its words start where the masthead's do, at any window width.
      const row = bar.getBoundingClientRect();
      self.current.style.setProperty('--ch-rf-left', `${Math.max(0, Math.round(box.left - row.left))}px`);
      self.current.style.setProperty('--ch-rf-right', `${Math.max(0, Math.round(row.right - box.right))}px`);
    };
    const soon = () => {
      if (!frame) frame = requestAnimationFrame(read);
    };
    read();
    canvas?.addEventListener('scroll', soon, { passive: true });
    window.addEventListener('resize', soon);
    const seen = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(soon);
    if (head.current) seen?.observe(head.current);
    return () => {
      canvas?.removeEventListener('scroll', soon);
      window.removeEventListener('resize', soon);
      seen?.disconnect();
      if (frame) cancelAnimationFrame(frame);
    };
  }, [bar, head]);
  if (!bar) return null;
  return createPortal(
    <div ref={self} className={'ch-rf-desk' + (on ? ' is-on' : '')} data-on-green="" inert={!on} aria-hidden={on ? undefined : true}>
      <div className="ch-rf-desk__w">
        <p className="ch-rf-desk__t">{title}</p>
        {sub && <p className="ch-rf-desk__s">{sub}</p>}
      </div>
      {figure != null && figure !== '' && <div className="ch-rf-desk__f ch-num">{figure}</div>}
      {action != null && <div className="ch-rf-desk__a ch-br-seg">{action}</div>}
    </div>,
    bar,
  );
}

/** Where a key is the control's own: a field, a set of options, a slider, a grid, a tab list. */
const OWN_KEYS = 'input, textarea, select, [contenteditable]:not([contenteditable="false"]), [role="radiogroup"], [role="radio"], [role="slider"], [role="spinbutton"], [role="listbox"], [role="combobox"], [role="tablist"], [role="grid"]';
const POPUP = 'dialog[open], [role="dialog"], [role="alertdialog"]';
/** The first of these that is really open: the shell keeps its closed panels in the page, inert or hidden. */
const openOne = (selector: string) => Array.from(document.querySelectorAll<HTMLElement>(selector)).find((el) => !el.closest('[inert], [hidden], [aria-hidden="true"], dialog:not([open])'));
/** A list row the up and down keys stop at, written on the row or on the link inside it. */
const ROW = '[data-rf-row]';
const CARD = '[data-rf-card], .ch-tile';
/** A hole's button: `data-rf-hole` holds its number. */
const HOLE = 'data-rf-hole';

const focusIn = (row: Element) => (row.matches('a[href], button') ? (row as HTMLElement) : row.querySelector<HTMLElement>('a[href], button:not(:disabled)'));

/** The rows of the card `row` is in, without any that are folded away or leaving. */
function rowsBeside(root: HTMLElement, row: Element): Element[] {
  const card = row.closest(CARD) ?? root;
  return Array.from(card.querySelectorAll(ROW)).filter((el) => (el.closest(CARD) ?? root) === card && !el.closest('[inert], [hidden]') && focusIn(el));
}

/**
 * The desktop keys of a Rounds page. Up and down move between the rows of one card (`data-rf-row` on each row or its link;
 * a card is a `Tile`, or `data-rf-card`). Left and right change the chosen hole and stop at the first and the last; put
 * `data-rf-hole` with the hole's number on its button, so focus goes along. With a menu open, Escape and the arrows are
 * the menu's. Nothing happens while typing, in a set of options, with a pop-up open, with a modifier key held, or when
 * something else has answered the key.
 */
export function useDeskKeys({ root, holes, chosen, onHole }: { root: RefObject<HTMLElement | null>; holes?: number; chosen?: number | null; onHole?: (n: number) => void }): void {
  const latest = useRef({ holes, chosen, onHole });
  useEffect(() => {
    latest.current = { holes, chosen, onHole };
  });
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.isComposing || e.metaKey || e.ctrlKey || e.altKey || e.shiftKey) return;
      const vertical = e.key === 'ArrowDown' || e.key === 'ArrowUp';
      const sideways = e.key === 'ArrowLeft' || e.key === 'ArrowRight';
      if (!vertical && !sideways && e.key !== 'Escape') return;
      if (window.matchMedia(CH_PHONE_QUERY).matches) return;
      const page = root.current;
      const target = e.target instanceof Element ? e.target : null;
      if (!page || target?.closest(OWN_KEYS) || openOne(POPUP)) return;
      const menu = openOne('[role="menu"]');
      if (menu) {
        // The menu answers its own keys once it has them; it opened without taking the focus.
        if (!sideways && !menu.contains(target)) {
          e.preventDefault();
          menu.dispatchEvent(new KeyboardEvent('keydown', { key: e.key, bubbles: true, cancelable: true }));
        }
        return;
      }
      if (target && target !== document.body && !page.contains(target)) return;
      if (vertical) {
        const row = target?.closest(ROW);
        if (!row) return;
        const rows = rowsBeside(page, row);
        const to = rows[rows.indexOf(row) + (e.key === 'ArrowDown' ? 1 : -1)];
        e.preventDefault();
        if (to) focusIn(to)?.focus();
        return;
      }
      const { holes: count, chosen: now, onHole: pick } = latest.current;
      if (!sideways || !count || !pick) return;
      e.preventDefault();
      const next = now == null ? 1 : Math.min(count, Math.max(1, now + (e.key === 'ArrowRight' ? 1 : -1)));
      if (next === now) return;
      const along = !!target?.closest(`[${HOLE}]`);
      pick(next);
      if (along) requestAnimationFrame(() => page.querySelector<HTMLElement>(`[${HOLE}="${next}"]`)?.focus());
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [root]);
}
