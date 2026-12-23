import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { chNavShown } from '../nav-motion';

/**
 * STAT-C19: Back on a page opened from a link (a message, a notification) goes to its parent, with no copy of a page
 * beneath and no history to go back through, so no pop was drawn and the page swapped. The page leaving is copied at the
 * tap and slides off over its parent in the commit that shows it, over the pop's 312 ms.
 */
const realMatch = window.matchMedia;
let calls: Array<{ el: Element; keyframes: Keyframe[]; options: KeyframeAnimationOptions }> = [];
let reduce = false;
beforeEach(() => {
  calls = [];
  reduce = false;
  window.matchMedia = ((q: string) => ({ matches: q.includes('prefers-reduced-motion') ? reduce : q.includes('max-width'), media: q, addEventListener: () => {}, removeEventListener: () => {}, addListener: () => {}, removeListener: () => {}, onchange: null, dispatchEvent: () => false })) as never;
  HTMLElement.prototype.animate = vi.fn(function (this: Element, keyframes: Keyframe[], options: KeyframeAnimationOptions) {
    calls.push({ el: this, keyframes, options });
    return { finished: new Promise(() => {}), cancel: vi.fn(), pause: vi.fn(), play: vi.fn(), currentTime: 0 } as unknown as Animation;
  }) as never;
  document.body.innerHTML =
    '<div class="ch-root" data-ui="clubhouse"><header class="ch-topbar"><button type="button" class="ch-pbar__back">Stats</button></header><main id="ch-content"><p>Ava</p></main></div>';
});
afterEach(() => {
  window.matchMedia = realMatch;
  document.body.innerHTML = '';
});
const frame = () => new Promise((r) => requestAnimationFrame(r));
const copies = () => document.body.querySelectorAll<HTMLElement>(':scope > .ch-frame-popping');
const PLAYER = '/golf/dashboard/stats/player/p1';

describe('Back to a parent that was never shown (STAT-C19)', () => {
  it('slides the page off over its parent as the parent arrives', async () => {
    chNavShown(PLAYER);
    document.querySelector('button')!.click();
    expect(copies(), 'nothing heavy in the tap frame').toHaveLength(0);
    await frame();
    expect(copies()).toHaveLength(1);
    expect(copies()[0]!.style.visibility).toBe('hidden');
    chNavShown('/golf/dashboard/stats');
    expect(copies()[0]!.style.visibility).toBe('');
    await frame();
    const off = calls.find((c) => c.el === copies()[0]);
    expect(off?.keyframes.at(-1)).toMatchObject({ transform: 'translateX(100%)' });
    expect(off?.options.duration).toBe(312);
  });

  it('under Reduce Motion takes no copy: the page crossfades as every other page does', async () => {
    chNavShown(PLAYER);
    reduce = true;
    document.querySelector('button')!.click();
    await frame();
    expect(copies()).toHaveLength(0);
  });

  it('Back on a screen pushed over the page takes no copy of the page', async () => {
    chNavShown(PLAYER);
    document.querySelector('.ch-topbar')!.className = 'ch-pbar';
    document.querySelector('button')!.click();
    await frame();
    expect(copies()).toHaveLength(0);
  });

  it('a Back through the history draws one pop, not two', async () => {
    chNavShown(PLAYER);
    document.querySelector('button')!.click();
    await frame();
    window.history.replaceState(null, '', '/golf/dashboard/stats');
    window.dispatchEvent(new PopStateEvent('popstate'));
    chNavShown('/golf/dashboard/stats');
    expect(copies()).toHaveLength(1);
  });
});
