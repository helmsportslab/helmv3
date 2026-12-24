/**
 * A tapped Back pops over 0.6 of the push (motion audit 2026-12-03, decision 7; Article IX: an exit is shorter than its
 * entrance), 312 ms on the iOS curve, and every part of one pop shares it so the edges stay together. A released swipe
 * hands the finger's speed to its finish (B2) instead of slowing a fast flick down.
 */
import { describe, expect, it, vi } from 'vitest';
import { CH_POP_BACK_MS } from '../../lib/motion';
import { chPopTiming, chTapTiming } from '../../lib/nav-motion';
import { CH_POP_TWEEN, CH_PUSH_TWEEN, slideUnderlay } from '../phone-chrome';
import { swipeFinish } from '../edge-swipe';

const IOS = 'cubic-bezier(0.29, 0.51, 0.03, 1)';

describe('the tapped pop', () => {
  it('is 300 ms on the one curve, shorter than the 525 ms push', () => {
    expect(CH_POP_BACK_MS).toBe(300);
    expect(chPopTiming().timing).toEqual({ duration: 300, easing: IOS });
    expect(chPopTiming().curve.ms).toBe(300);
    expect(chTapTiming().timing.duration).toBe(525);
  });

  it('a pushed screen leaves, and the screen it uncovers comes back, on the pop’s tween; it arrives on the push’s', () => {
    expect(CH_POP_TWEEN).toEqual({ duration: 0.3, ease: [0.29, 0.51, 0.03, 1] });
    expect(CH_PUSH_TWEEN.duration).toBe(0.525);
  });

  it('the page beneath comes back to rest over the pop and draws back over the push, unless a swipe hands its timing', () => {
    const calls: KeyframeAnimationOptions[] = [];
    const part = () => {
      const el = document.createElement('div');
      el.animate = vi.fn((_k: Keyframe[], o: KeyframeAnimationOptions) => {
        calls.push(o);
        return { cancel: vi.fn(), onfinish: null } as unknown as Animation;
      }) as unknown as HTMLElement['animate'];
      return el;
    };
    slideUnderlay([part()], 0);
    slideUnderlay([part()], 1);
    slideUnderlay([part()], 0, [], { ms: 200, easing: IOS });
    expect(calls.map((c) => c.duration)).toEqual([300, 525, 200]);
    expect(calls.every((c) => c.easing === IOS)).toBe(true);
  });
});

describe('a released swipe keeps the finger’s speed (B2)', () => {
  const W = 390;

  it('without a speed it is the share of 525 ms, as before', () => {
    expect(swipeFinish(1).ms).toBe(525);
    expect(swipeFinish(0.5).ms).toBe(263);
    expect(swipeFinish(0.2).ms).toBe(184);
  });

  it('a flick faster than the curve’s own start shortens the finish so the curve leaves at the finger’s speed', () => {
    // 195 px left at 3 px/ms: 1.76 x 195 / 3 = 114 ms, floored at 184.
    expect(swipeFinish(0.5, { speed: 3, width: W }).ms).toBe(184);
    // 312 px left at 2 px/ms: 1.76 x 312 / 2 = 274 ms, under the share's 420.
    expect(swipeFinish(0.8, { speed: 2, width: W }).ms).toBe(274);
  });

  it('a slow finger, or one moving away, keeps the share’s length: the curve never leaves slower than the finger did', () => {
    expect(swipeFinish(0.8, { speed: 0.5, width: W }).ms).toBe(420);
    expect(swipeFinish(0.8, { speed: -2, width: W }).ms).toBe(420);
    expect(swipeFinish(0.8, { speed: Number.NaN, width: W }).ms).toBe(420);
  });
});
