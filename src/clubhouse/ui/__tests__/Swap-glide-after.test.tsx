/**
 * MO-15 (owner pick, 2026-12-03): `glideAfter` glides the sections under the frame's section, not only its own siblings,
 * when a page changes the frame's height. Swap's Reduce Motion fade is pinned in swap-reduce-motion.test.tsx.
 */
import { cleanup, render } from '@testing-library/react';
import { LazyMotion, domMax } from 'motion/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const prefs = vi.hoisted(() => ({ showAnimations: true }));
vi.mock('@/hooks/golf/use-appearance-preferences', () => ({ useAppearancePreferences: () => ({ showAnimations: prefs.showAnimations, updatePreferences: vi.fn() }) }));

import { Swap } from '../Swap';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('the sections under a card glide when a page changes its height (MO-15 glideAfter)', () => {
  let heights: Record<string, number>;
  let glides: Array<{ el: Element; keyframes: Keyframe[]; options: KeyframeAnimationOptions }>;
  beforeEach(() => {
    prefs.showAnimations = true;
    heights = { r1: 400, r2: 320 };
    glides = [];
    vi.spyOn(window, 'matchMedia').mockImplementation((query: string) => ({ matches: false, media: query, addEventListener: vi.fn(), removeEventListener: vi.fn(), addListener: vi.fn(), removeListener: vi.fn() }) as unknown as MediaQueryList);
    HTMLElement.prototype.animate = vi.fn(function (this: HTMLElement, keyframes: Keyframe[], options: KeyframeAnimationOptions) {
      glides.push({ el: this, keyframes, options });
      return { cancel: vi.fn(), finished: Promise.resolve(), play: vi.fn(), pause: vi.fn() } as unknown as Animation;
    }) as unknown as HTMLElement['animate'];
  });

  function page(k: 'r1' | 'r2') {
    return (
      <LazyMotion features={domMax}>
        <div className="ch-hm-body">
          <section className="ch-hm-sec" id="latest">
            <div className="ch-ph-card">
              <Swap swapKey={k} kind="slide" dir={1} glideAfter=".ch-hm-sec">
                <p>{k}</p>
              </Swap>
            </div>
          </section>
          <section className="ch-hm-sec" id="scoring" />
          <section className="ch-hm-sec" id="game" />
        </div>
      </LazyMotion>
    );
  }

  it('glides the sections below by the change in height, on the base beat, by transform', () => {
    let current: 'r1' | 'r2' = 'r1';
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
      const h = this.classList.contains('ch-swap') ? heights[current]! : 0;
      return { top: 0, left: 0, width: 0, height: h, right: 0, bottom: h, x: 0, y: 0, toJSON: () => ({}) } as DOMRect;
    });
    const { rerender } = render(page('r1'));
    current = 'r2';
    rerender(page('r2'));
    const moved = glides.filter((g) => g.el.id === 'scoring' || g.el.id === 'game');
    expect(moved.map((g) => g.el.id)).toEqual(['scoring', 'game']);
    for (const g of moved) {
      expect(g.keyframes).toEqual([{ transform: 'translateY(80px)' }, { transform: 'translateY(0)' }]);
      expect(g.options.duration).toBe(300);
    }
    // The section holding the card does not move itself.
    expect(glides.some((g) => g.el.id === 'latest')).toBe(false);
  });

  it('with Animations off nothing glides', () => {
    prefs.showAnimations = false;
    let current: 'r1' | 'r2' = 'r1';
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
      const h = this.classList.contains('ch-swap') ? heights[current]! : 0;
      return { top: 0, left: 0, width: 0, height: h, right: 0, bottom: h, x: 0, y: 0, toJSON: () => ({}) } as DOMRect;
    });
    const { rerender } = render(page('r1'));
    current = 'r2';
    rerender(page('r2'));
    expect(glides.filter((g) => g.el.id === 'scoring' || g.el.id === 'game')).toHaveLength(0);
  });
});
