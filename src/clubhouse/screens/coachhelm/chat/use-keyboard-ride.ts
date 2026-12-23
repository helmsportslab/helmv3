'use client';

import { useLayoutEffect, useState, type RefObject } from 'react';
import { publishedKeyboard } from '../../../lib/published-keyboard';
import { useChReducedMotion } from '../../../lib/reduced-motion';

/** How far an element is drawn below where layout puts it, from its transform (a ride in flight). */
export function translateYOf(el: Element): number {
  const t = getComputedStyle(el).transform;
  if (!t || t === 'none' || typeof DOMMatrix === 'undefined') return 0;
  return new DOMMatrix(t).m42;
}

/**
 * RD-007 fix 1: the Ask box rides the iPhone's keyboard. The page's height still changes at once; this makes up the
 * difference with a transform on the dock and on the scroll key's strip, on the keyboard's own beat, so the two travel
 * with the keys. True from the keyboard's change until the ride ends or is skipped. Nothing rides on a desk, under
 * Reduce Motion or with animations off.
 */
export function useKeyboardRide(root: RefObject<HTMLElement | null>, phone: boolean): boolean {
  const reduced = useChReducedMotion();
  const [riding, setRiding] = useState(false);
  useLayoutEffect(() => {
    const main = root.current;
    if (!main || !phone || reduced) return;
    const dockNow = () => main.querySelector<HTMLElement>('.ch-ask-dock');
    const restOf = (el: HTMLElement) => el.getBoundingClientRect().top - translateYOf(el);
    let keyboard = publishedKeyboard();
    let rest: number | null = null;
    let running: Animation[] = [];
    let frame = 0;
    const remember = () => {
      const dock = dockNow();
      if (dock) rest = restOf(dock);
    };
    remember();
    const sizes = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(remember);
    const first = dockNow();
    if (first) sizes?.observe(first);
    window.addEventListener('resize', remember);
    const stop = () => {
      for (const a of running) a.cancel();
      running = [];
    };
    const ride = () => {
      const dock = dockNow();
      if (!dock || rest === null) {
        remember();
        setRiding(false);
        return;
      }
      // Where it is drawn now, mid-ride or not; then where the new layout puts it.
      const from = rest + translateYOf(dock);
      stop();
      rest = restOf(dock);
      const delta = from - rest;
      if (Math.abs(delta) < 1 || typeof dock.animate !== 'function') {
        setRiding(false);
        return;
      }
      const look = getComputedStyle(main);
      const timing = { duration: parseFloat(look.getPropertyValue('--ch-dur-keyboard-ios')) || 0, easing: look.getPropertyValue('--ch-ease-keyboard').trim() || 'ease' };
      const strip = main.querySelector<HTMLElement>('[data-ch-jump]');
      running = [dock, strip].flatMap((el) => (el ? [el.animate([{ transform: `translateY(${delta}px)` }, { transform: 'none' }], timing)] : []));
      const mine = running;
      void Promise.all(mine.map((a) => a.finished)).then(
        () => {
          if (running === mine) setRiding(false);
        },
        () => {},
      );
    };
    const watch = new MutationObserver(() => {
      const next = publishedKeyboard();
      if (next === keyboard) return;
      keyboard = next;
      setRiding(true);
      cancelAnimationFrame(frame);
      // Before the new layout is painted, and after Safari's own fit has been written.
      frame = requestAnimationFrame(ride);
    });
    watch.observe(document.documentElement, { attributes: true, attributeFilter: ['style'] });
    return () => {
      watch.disconnect();
      sizes?.disconnect();
      window.removeEventListener('resize', remember);
      cancelAnimationFrame(frame);
      stop();
      setRiding(false);
    };
  }, [root, phone, reduced]);
  return riding;
}
