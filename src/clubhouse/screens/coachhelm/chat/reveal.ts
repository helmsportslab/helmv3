'use client';

import { useEffect, useRef, useState } from 'react';

/**
 * How an answer's words are released to the page while it streams (MOTION, "The benchmark": text arriving).
 *
 * `burst`: every flush of the stream paints as it arrives (the hook flushes every 50 ms), each burst fading in.
 * `smooth`: the stream fills a backlog and a frame clock releases it, whole words at a time, at a rate that follows the
 * backlog, so an uneven stream reads as an even one and the newest words are always the soft ones. Nothing is held once the
 * stream ends: the moment the turn is not live, everything that arrived is on the page. With `drain` (option A, whose
 * figures sit under the words) the last lines run out in well under a second instead of landing at once and pushing them down.
 *
 * One switch, set once by the surface that mounts the thread. The default is the one the measurements chose (MOTION).
 */
export type RevealMode = 'burst' | 'smooth';
let MODE: RevealMode = 'smooth';
export const setRevealMode = (mode: RevealMode): void => {
  MODE = mode;
};
export const revealMode = (): RevealMode => MODE;

/** The backlog is cleared in about this long: long enough to even out the stream's flushes, short enough that the page is never far behind it. */
export const REVEAL_CLEAR_MS = 200;
/** Never slower than this many characters a second, so the last few words of a pause are not rationed. */
export const REVEAL_FLOOR_CPS = 40;

/**
 * Option A's ceiling (docs/clubhouse/coachhelm-ask/MOTION.md, Words: at most 40 words a second), in characters at the
 * English average of six to a word with its space. Today's look has no ceiling.
 */
export const REVEAL_CEIL_CPS_A = 40 * 6;

/** Where the release point is after `dt` ms: it closes on the end at a rate that follows the backlog, never above `ceilCps` when given. Pure. */
export function advance(pos: number, length: number, dt: number, ceilCps: number | null = null): number {
  const backlog = length - pos;
  if (backlog <= 0) return length;
  const follow = Math.max(REVEAL_FLOOR_CPS / 1000, backlog / REVEAL_CLEAR_MS);
  const perMs = ceilCps === null ? follow : Math.min(follow, ceilCps / 1000);
  return Math.min(length, pos + perMs * Math.max(0, dt));
}

/** Whole words only: the last word boundary at or before the release point (the end itself is always a boundary). Pure. */
export function wordEdge(text: string, pos: number): number {
  if (pos >= text.length) return text.length;
  let i = Math.floor(pos);
  while (i > 0 && !/\s/.test(text[i - 1]!)) i -= 1;
  return i;
}

/** The part of `text` to draw now. With `on` false (burst mode, or a turn that is not live) it is all of it. */
export function useReveal(text: string, on: boolean, /** The block being written: a new one starts from its first word. */ id: string | null = null, /** Characters a second at most (option A); null for none. */ ceilCps: number | null = null, /** When the stream ends, let what is left run out with no ceiling; a page in the background is given it at once. */ drain = false): string {
  // Words there when the answer is first drawn were read before it was: a finished answer, or one quick chat was part-way through
  // when it was opened in Ask. Only what comes after them is released.
  const [shown, setShown] = useState(text.length);
  const pos = useRef(text.length);
  const target = useRef(text);
  target.current = text;
  const ceil = useRef(ceilCps);
  ceil.current = on ? ceilCps : null;
  // Only words that were being released can still be running out; a restored answer, or a later change to a finished one, is whole.
  const flowed = useRef(on);
  if (on) flowed.current = true;
  const running = on || (drain && flowed.current && shown < text.length);
  if (!running) flowed.current = false;
  const block = useRef(id);
  if (block.current !== id) {
    block.current = id;
    pos.current = 0;
  }
  useEffect(() => {
    if (!running) return;
    if (!on && document.hidden) {
      pos.current = target.current.length;
      setShown(target.current.length);
      return;
    }
    let frame = 0;
    let last = performance.now();
    const tick = (now: number) => {
      const t = target.current;
      // Words taken back (a discard) are gone at once.
      if (pos.current > t.length) pos.current = t.length;
      pos.current = advance(pos.current, t.length, now - last, ceil.current);
      last = now;
      const edge = wordEdge(t, pos.current);
      setShown((s) => (s === edge ? s : edge));
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [on, running]);
  return running ? text.slice(0, Math.min(shown, text.length)) : text;
}
