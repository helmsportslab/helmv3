'use client';

import { useLayoutEffect, useRef, useState, useSyncExternalStore, type RefObject } from 'react';
import { CH_DUR_MS } from '../../lib/motion';
import { firstView } from '../../lib/motion-glide';
import { chMotionModeNow } from '../../lib/reduced-motion';

/**
 * RD-004 THE DELIBERATE EXCEPTION (owner, Nick, 17 Dec 2026; docs/clubhouse/DESIGN_RULES.md, the ninth exception): Team rounds
 * is the one page whose first view cascades in. Each block of the page rises 8px and fades in, top to bottom, `stepMs` apart,
 * the delay capped at `capMs` (the block after the fifth waits the cap), over --ch-dur-marks on --ch-ease-out, first block
 * without a delay. The keyframe is the existing `ch-arrive` (styles/motion.css) and the rules live in rounds.css; this file
 * only decides WHEN it plays and each block's delay. Under Reduce Motion the same blocks take one 180 ms opacity fade (`ch-in`
 * over --ch-dur-quick, no transform, no delay); under Animations off nothing plays. The figures' count-up is `ui/HeroCount`
 * (CH_HERO_COUNT), on the same view.
 *
 * The rule, once: the cascade plays on the page's first view in a session that the client renders (the same decision as the
 * count, `firstView`, `lib/motion-glide.ts`). Never over a page the server drew (hydration), never on a revisit, never on a
 * tab change, a player pick or a filter (those are `ui/Swap`s), and it ends once it has played: the attribute comes off the
 * page, so nothing that mounts later can replay it.
 */
export const TEAM_CASCADE = { stepMs: 40, capMs: 200 } as const;

/** The delay of the block at `index` (0 is the first block): `stepMs` apart, never more than `capMs`. */
export const cascadeDelayMs = (index: number): number => Math.min(Math.max(0, index) * TEAM_CASCADE.stepMs, TEAM_CASCADE.capMs);

/** The blocks that arrive, in the order the page draws them: the title, the figures, the tools, the main column's blocks (inside the swaps) and the rail. */
export const TEAM_CASCADE_BLOCKS = ':scope > .ch-rd-h, :scope > .ch-trb-figs, :scope > .ch-trb-tools, :scope .ch-trb-main > .ch-swap > .ch-swap__item > .ch-swap__body > :not(.ch-swap), :scope .ch-trb-main > .ch-swap > .ch-swap__item > .ch-swap__body > .ch-swap > .ch-swap__item > .ch-swap__body > :not(.ch-swap), :scope .ch-trb-rail';

export type TeamCascade = 'rise' | 'fade' | null;

const noSubscribe = () => () => {};

/**
 * Which cascade this mount plays: `rise` (full motion), `fade` (Reduce Motion), or null (a server-drawn view, a revisit,
 * Animations off, or once it has played). Put the result on the page as `data-ch-cascade` and the ref on the page's root.
 */
export function useTeamCascade(root: RefObject<HTMLElement | null>): TeamCascade {
  const hydrating = useSyncExternalStore(noSubscribe, () => false, () => true);
  const atMount = useRef(hydrating);
  const [cascade, setCascade] = useState<TeamCascade>(null);
  useLayoutEffect(() => {
    // Spent first, so a server-drawn or motionless first view still uses up the session's one cascade.
    const first = firstView('cascade:team-rounds', performance.now());
    const mode = chMotionModeNow();
    const el = root.current;
    if (!first || atMount.current || mode === 'off' || !el) return;
    const rise = mode === 'full';
    el.querySelectorAll<HTMLElement>(TEAM_CASCADE_BLOCKS).forEach((block, i) => {
      block.setAttribute('data-ch-blk', '');
      block.style.animationDelay = rise ? `${cascadeDelayMs(i)}ms` : '0ms';
    });
    setCascade(rise ? 'rise' : 'fade');
    const done = setTimeout(() => {
      el.querySelectorAll<HTMLElement>('[data-ch-blk]').forEach((block) => {
        block.removeAttribute('data-ch-blk');
        block.style.removeProperty('animation-delay');
      });
      setCascade(null);
    }, CH_DUR_MS.marks + TEAM_CASCADE.capMs);
    return () => clearTimeout(done);
    // Decided once, at mount.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return cascade;
}
