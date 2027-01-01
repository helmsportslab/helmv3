'use client';

import { useLayoutEffect, useRef } from 'react';
import type { ChRecordMark } from '../../data/record-marks';
import { CH_DUR_MS, CH_EASE_IOS_CSS, CH_EASE_OUT } from '../../lib/motion';
import { CH_ARRIVING } from '../../lib/nav-motion';
import { chMotionModeNow, useChReducedMotion } from '../../lib/reduced-motion';

const EASE_OUT_CSS = `cubic-bezier(${CH_EASE_OUT.join(', ')})`;

/**
 * P-7 4.5.1: the records a round holds, as up to two quiet lines under the date ("Season low", "Best at Finley"). Plain
 * text in a list, not controls; the brass glyph says the tier (filled, half, hollow) and is hidden from a screen reader.
 * Never medals. They come with the review's streamed history (routes/round-review.tsx), just after its first paint. Most
 * rounds hold none, so no room is kept for them while it streams.
 *
 * The records moment (decision 2, W13; `.claude/rules/clubhouse.md`, "Earned change"): on the round just posted (`earned`),
 * the chips fade in over the quick beat once the review has landed (the push's `data-ch-arriving` cleared) and each glyph
 * scales 0.8 to 1 over the release beat on the iOS curve. No layout shift, and no haptic of its own: the post's success
 * was the one. A revisit, Reduce Motion and Animations off show the chips still.
 */
export function RecordChips({ marks, earned = false }: { marks: readonly ChRecordMark[]; earned?: boolean }) {
  const reduced = useChReducedMotion();
  const list = useRef<HTMLUListElement>(null);
  const shown = marks.length > 0;
  // Decided once, the first time chips are on screen: a later re-render (a refresh) never replays it.
  const played = useRef(false);

  useLayoutEffect(() => {
    const el = list.current;
    if (!shown || !el || played.current) return undefined;
    played.current = true;
    if (!earned || reduced || chMotionModeNow() !== 'full' || typeof el.animate !== 'function') return undefined;
    const runs: Animation[] = [];
    const chips = [...el.querySelectorAll<HTMLElement>('.ch-rv-rec__chip')];
    const glyphs = [...el.querySelectorAll<HTMLElement>('.ch-rv-rec__g')];
    // Held at the start until it plays (set before the first paint), so nothing flashes in at full strength first.
    for (const c of chips) c.style.opacity = '0';
    const release = () => chips.forEach((c) => c.style.removeProperty('opacity'));
    let started = false;
    const play = () => {
      if (started) return;
      started = true;
      release();
      for (const c of chips) runs.push(c.animate([{ opacity: 0 }, { opacity: 1 }], { duration: CH_DUR_MS.quick, easing: EASE_OUT_CSS }));
      for (const g of glyphs) runs.push(g.animate([{ transform: 'scale(0.8)' }, { transform: 'none' }], { duration: CH_DUR_MS.release, easing: CH_EASE_IOS_CSS }));
    };
    // "After the review settles": a page still sliding in waits until it has landed.
    const page = el.closest<HTMLElement>(`[${CH_ARRIVING}]`);
    if (!page) {
      play();
      return () => runs.forEach((r) => r.cancel());
    }
    const watch = new MutationObserver(() => {
      if (page.hasAttribute(CH_ARRIVING)) return;
      watch.disconnect();
      window.clearTimeout(backstop);
      play();
    });
    watch.observe(page, { attributes: true, attributeFilter: [CH_ARRIVING] });
    // A push lasts the reveal beat; should its mark outlive it, the chips still come in rather than stay hidden.
    const backstop = window.setTimeout(() => {
      watch.disconnect();
      play();
    }, CH_DUR_MS.reveal);
    return () => {
      window.clearTimeout(backstop);
      watch.disconnect();
      release();
      runs.forEach((r) => r.cancel());
    };
  }, [shown, earned, reduced]);

  if (!shown) return null;
  return (
    <ul ref={list} className="ch-rv-rec" aria-label="Records">
      {marks.slice(0, 2).map((m) => (
        <li key={m.id} className="ch-rv-rec__chip">
          <i className={`ch-rv-rec__g is-${m.tier}`} aria-hidden="true" />
          {m.label}
        </li>
      ))}
    </ul>
  );
}
