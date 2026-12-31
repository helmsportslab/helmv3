'use client';

import { AnimatePresence, m, useIsPresent, type Variants } from 'motion/react';
import { useEffect, useLayoutEffect, useRef, type ReactNode } from 'react';
import { CH_DUR, CH_EASE, CH_EASE_OUT, chSpring } from '../lib/motion';
import { onShotEntryPage } from '../lib/shot-entry-page';
import { useChMotionMode, type ChMotionMode } from '../lib/reduced-motion';

/**
 * A content swap inside a fixed frame (owner, 2026-10-07: "super duper premium" motion). When `swapKey` changes the
 * old content leaves and the new arrives in the same place: `settle` crossfades with a 6px rise (a tab's panel, a
 * chart's mode, a window's figures); `slide` moves 12px in the direction of travel (a pager, the next hole). The
 * incoming copy fades in over base and travels on the settle spring (base, bounce 0.1; CH-1616), the outgoing fades
 * over the quick one, so the new content is always the one being read. First paint never animates
 * (`initial={false}`). Under Reduce Motion the swap is a crossfade over the fade beat (180 ms), opacity only,
 * with nothing rising or sliding and nothing below gliding (3.11: what travels becomes the 180 ms fade; owner, 3 Dec
 * 2026, MO-8); Animations off swaps at once. The leaving copy is hidden from assistive tech and focus while it fades. The frame takes the new content's height at once: no height animates, so a swap never lays the
 * page out per frame. What sits below the frame glides to its new place by a transform (B7, FLIP on the base beat, as
 * Calendar's change note does), so a taller or shorter swap moves the page smoothly instead of jumping.
 */
export function Swap({
  swapKey,
  kind = 'settle',
  dir = 1,
  glideAfter,
  className,
  inline = false,
  children,
}: {
  swapKey: string | number;
  kind?: 'settle' | 'slide';
  /** `slide` only: 1 when moving forward (the next round, the next hole), -1 when moving back. */
  dir?: 1 | -1;
  /** MO-15: a selector for the nearest ancestor whose following siblings glide too (Home's latest round moves the sections under its section). */
  glideAfter?: string;
  className?: string;
  /** A figure inside a line of text (a stat's value): spans, laid out inline. */
  inline?: boolean;
  children: ReactNode;
}) {
  const motion = useChMotionMode();
  const frame = useRef<HTMLElement | null>(null);
  const lastH = useRef<number | null>(null);
  const lastKey = useRef(swapKey);
  useLayoutEffect(() => {
    const el = frame.current;
    if (!el || inline) return;
    const h = el.getBoundingClientRect().height;
    const was = lastH.current;
    const changed = lastKey.current !== swapKey;
    lastH.current = h;
    lastKey.current = swapKey;
    if (!changed || was == null || motion !== 'full') return;
    const dy = was - h;
    if (Math.abs(dy) < 1) return;
    for (let n = el.nextElementSibling; n; n = n.nextElementSibling) {
      if (!(n instanceof HTMLElement) || typeof n.animate !== 'function') continue;
      n.animate([{ transform: `translateY(${dy}px)` }, { transform: 'translateY(0)' }], glideTiming());
    }
  }, [swapKey, inline, motion]);
  useCurrentHeight(frame, lastH, inline);
  const Frame = inline ? 'span' : 'div';
  const Item = inline ? m.span : m.div;
  useGlideAfter(frame, glideAfter, swapKey, inline, motion);
  return (
    <Frame ref={frame as never} className={'ch-swap' + (inline ? ' ch-swap--inline' : '') + (className ? ` ${className}` : '')}>
      <AnimatePresence mode="popLayout" initial={false} custom={dir}>
        <Item
          key={swapKey}
          className="ch-swap__item"
          custom={dir}
          variants={swapVariants(motion, kind)}
          initial="enter"
          animate="shown"
          exit="leave"
        >
          <Leaving inline={inline}>{children}</Leaving>
        </Item>
      </AnimatePresence>
    </Frame>
  );
}

/** Two swaps in one tap can both move the same neighbour: their glides add up instead of the second replacing the first. Shot entry keeps today's. */
function glideTiming(): KeyframeAnimationOptions {
  return { duration: CH_DUR.base * 1000, easing: `cubic-bezier(${CH_EASE.join(',')})`, composite: onShotEntryPage() ? 'replace' : 'add' };
}

/** The leaving copy keeps its pixels for the fade but drops out of the accessibility tree and focus order at once. */
function Leaving({ inline, children }: { inline: boolean; children: ReactNode }) {
  const present = useIsPresent();
  const Body = inline ? 'span' : 'div';
  return (
    <Body className="ch-swap__body" aria-hidden={present ? undefined : true} inert={!present}>
      {children}
    </Body>
  );
}

/**
 * MO-15 (owner pick, 2026-12-03): with `glideAfter`, a swap that changes the frame's height also glides the siblings that
 * follow the ancestor it names, as the frame's own siblings glide (B7, FLIP on the base beat by a transform), so a card's
 * swap moves the sections below its section instead of making them jump. Only with motion on.
 */
function useGlideAfter(frame: { current: HTMLElement | null }, selector: string | undefined, swapKey: string | number, inline: boolean, motion: ReturnType<typeof useChMotionMode>) {
  const lastH = useRef<number | null>(null);
  const lastKey = useRef(swapKey);
  useLayoutEffect(() => {
    const el = frame.current;
    if (!el || inline || !selector) return;
    const h = el.getBoundingClientRect().height;
    const was = lastH.current;
    const changed = lastKey.current !== swapKey;
    lastH.current = h;
    lastKey.current = swapKey;
    if (!changed || was == null || motion !== 'full') return;
    const dy = was - h;
    if (Math.abs(dy) < 1) return;
    for (let n = el.parentElement?.closest(selector)?.nextElementSibling; n; n = n.nextElementSibling) {
      if (!(n instanceof HTMLElement) || typeof n.animate !== 'function') continue;
      n.animate([{ transform: `translateY(${dy}px)` }, { transform: 'translateY(0)' }], glideTiming());
    }
  }, [frame, selector, swapKey, inline, motion]);
  useCurrentHeight(frame, lastH, inline || !selector);
}

/** Keeps the last height current between swaps (a refresh, a turn of the phone), so the next one glides from where things are. */
function useCurrentHeight(frame: { current: HTMLElement | null }, lastH: { current: number | null }, off: boolean) {
  useEffect(() => {
    const el = frame.current;
    if (!el || off || typeof ResizeObserver === 'undefined' || onShotEntryPage()) return;
    const watch = new ResizeObserver(() => {
      lastH.current = el.getBoundingClientRect().height;
    });
    watch.observe(el);
    return () => watch.disconnect();
  }, [frame, lastH, off]);
}

const IN = { ...chSpring('settle'), opacity: { duration: CH_DUR.base, ease: CH_EASE } };
const OUT = { duration: CH_DUR.quick, ease: CH_EASE };

// Transform strings, not framer's `x`/`y`: Motion hands them to the compositor (WAAPI), so a swap keeps moving while
// the new content renders (owner, 2026-10-15: "All transitions need fixed").
const SETTLE = {
  enter: { opacity: 0, transform: 'translate(0px, 6px)' },
  shown: { opacity: 1, transform: 'translate(0px, 0px)', transition: IN },
  leave: { opacity: 0, transform: 'translate(0px, -3px)', transition: OUT },
};

const SLIDE = {
  enter: (d: 1 | -1) => ({ opacity: 0, transform: `translate(${12 * d}px, 0px)` }),
  shown: { opacity: 1, transform: 'translate(0px, 0px)', transition: IN },
  leave: (d: 1 | -1) => ({ opacity: 0, transform: `translate(${-12 * d}px, 0px)`, transition: OUT }),
};

/** Reduce Motion: both copies crossfade over the fade beat, opacity only (3.11). */
const FADE_T = { duration: CH_DUR.fade, ease: CH_EASE_OUT };
const FADE = {
  enter: { opacity: 0 },
  shown: { opacity: 1, transition: FADE_T },
  leave: { opacity: 0, transition: FADE_T },
};

/** Animations off: the new copy is simply there. */
const INSTANT = {
  enter: { opacity: 1 },
  shown: { opacity: 1, transition: { duration: 0 } },
  leave: { opacity: 0, transition: { duration: 0 } },
};

/** The variants a swap plays in each motion mode (exported for the tests that pin them). */
export function swapVariants(mode: ChMotionMode, kind: 'settle' | 'slide' = 'settle'): Variants {
  if (mode === 'off') return INSTANT;
  if (mode === 'fade') return FADE;
  return kind === 'slide' ? SLIDE : SETTLE;
}
