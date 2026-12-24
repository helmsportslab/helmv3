'use client';

import { CH_CASCADE, CH_DRAW_ID, CH_DUR_MS, CH_EASE_IOS_CSS } from './motion';
import { firstView } from './motion-glide';
import { chMotionModeNow } from './reduced-motion';

/**
 * The first-view card cascade (RD-011, "Cascade, count-up and chart draw"; CH_CASCADE in lib/motion.ts). On a page's
 * first view in a session, the cards on the first screenful rise 8px and fade in on the standard beat, 30ms apart, top
 * to bottom then left to right; card 6 onward goes with card 5. Any touch or scroll jumps to the final frame.
 * The route frame decides whether a view qualifies (not server-drawn, not a push or a return, no placeholder shown).
 */
const CARD = /(^|-)(card|tile|panel)$/;

function isCard(el: Element): boolean {
  return el.hasAttribute('data-ch-card') || [...el.classList].some((c) => c.startsWith('ch-') && CARD.test(c.slice(3)));
}

/** The outermost cards on the first screenful, in reading order. */
function firstScreenCards(root: HTMLElement): HTMLElement[] {
  const found = [...root.querySelectorAll<HTMLElement>('[data-ch-card], [class*="card"], [class*="tile"], [class*="panel"]')].filter(isCard);
  const outer = found.filter((el) => !found.some((other) => other !== el && other.contains(el)));
  return outer
    .map((el) => ({ el, box: el.getBoundingClientRect() }))
    .filter(({ box }) => box.height > 0 && box.top < window.innerHeight && box.bottom > 0)
    .sort((a, b) => a.box.top - b.box.top || a.box.left - b.box.left)
    .map(({ el }) => el);
}

/** A chart in a card starts its draw after that card does: its draws already run (child effects first), so push them back. */
function holdDraws(card: HTMLElement, by: number): void {
  if (!by || typeof card.getAnimations !== 'function') return;
  for (const draw of card.getAnimations({ subtree: true })) {
    if (draw.id !== CH_DRAW_ID || !draw.effect) continue;
    draw.effect.updateTiming({ delay: Number(draw.effect.getTiming().delay ?? 0) + by });
  }
}

/** Run the cascade over `root` if this is `page`'s first view. The first view is spent whether or not it plays. */
export function runCascade(root: HTMLElement | null, page: string, { plays }: { plays: boolean }): () => void {
  const first = firstView(`cascade:${page}`, performance.now());
  if (!first || !plays || !root || chMotionModeNow() !== 'full') return () => {};
  const runs = firstScreenCards(root)
    .filter((el) => typeof el.animate === 'function')
    .map((el, i) => {
      const delay = Math.min(i, CH_CASCADE.maxSteps) * CH_CASCADE.stepMs;
      holdDraws(el, delay);
      return el.animate(
        [
          { opacity: 0, translate: `0 ${CH_CASCADE.risePx}px` },
          { opacity: 1, translate: '0 0' },
        ],
        { delay, duration: CH_DUR_MS.standard, easing: CH_EASE_IOS_CSS, fill: 'backwards' },
      );
    });
  if (!runs.length) return () => {};
  const events = ['pointerdown', 'touchstart', 'wheel', 'scroll'] as const;
  const stop = () => events.forEach((e) => window.removeEventListener(e, finish, true));
  function finish() {
    runs.forEach((a) => a.finish?.());
    // Charts jump with their cards.
    root!.getAnimations?.({ subtree: true }).forEach((a) => a.id === CH_DRAW_ID && a.finish?.());
    stop();
  }
  events.forEach((e) => window.addEventListener(e, finish, { capture: true, passive: true }));
  return () => {
    stop();
    runs.forEach((a) => a.cancel());
  };
}
