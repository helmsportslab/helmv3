import { act, cleanup, render } from '@testing-library/react';
import { useRef } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CH_DUR, CH_EASE_IOS } from '../motion';
import { bezierEase, CH_THUMB, useSlidePlate } from '../slide-plate';

/**
 * MOT-X-2 / MOT-LIST-4, then MOTION-AND-VISUAL 3.3 and 4.2: every segmented thumb slides over the base beat (260 ms) on
 * the iOS curve, with no overshoot. Under Reduce Motion it fades in at its new place over 180 ms (3.11; it jumped before);
 * with Animations off it is simply there.
 */
type Played = { keyframes: Keyframe[]; options: KeyframeAnimationOptions };
let played: Played[] = [];
let origAnimate: typeof HTMLElement.prototype.animate | undefined;
const X: Record<string, number> = { a: 0, b: 100, c: 200 };

beforeEach(() => {
  played = [];
  origAnimate = HTMLElement.prototype.animate;
  HTMLElement.prototype.animate = function (keyframes: Keyframe[], options: KeyframeAnimationOptions) {
    played.push({ keyframes, options });
    return { currentTime: 0, playState: 'running', cancel: vi.fn() } as unknown as Animation;
  } as never;
  for (const [prop, read] of [
    ['offsetLeft', (el: HTMLElement) => X[el.dataset.k ?? ''] ?? 0],
    ['offsetTop', () => 0],
    ['offsetWidth', () => 80],
    ['offsetHeight', () => 32],
  ] as const) {
    Object.defineProperty(HTMLElement.prototype, prop, { configurable: true, get(this: HTMLElement) { return read(this); } });
  }
});
afterEach(() => {
  cleanup();
  HTMLElement.prototype.animate = origAnimate!;
});

function Thumb({ chosen, reduced = false }: { chosen: string; reduced?: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  useSlidePlate(ref, '.plate', chosen, { tween: 'thumb', reduced });
  return (
    <div ref={ref}>
      {['a', 'b', 'c'].map((k) => (
        <span key={k} data-k={k}>
          {k === chosen && <i className="plate" />}
        </span>
      ))}
    </div>
  );
}

const settle = () => act(async () => void (await new Promise((r) => setTimeout(r, 40))));

describe('the filter thumb', () => {
  it('is the base beat on the one curve (S3.1, MOT-08)', async () => {
    const { rerender } = render(<Thumb chosen="a" />);
    await settle();
    rerender(<Thumb chosen="b" />);
    expect(played).toHaveLength(1);
    expect(played[0]!.options.duration).toBe(CH_THUMB.ms);
    expect(CH_THUMB.ms).toBe(CH_DUR.base * 1000);
    expect(played[0]!.options.easing).toBe('cubic-bezier(0.29, 0.51, 0.03, 1)');
    // It starts where it was (the old option's left edge) and ends at rest.
    expect(played[0]!.keyframes[0]).toMatchObject({ transform: 'translate(-100px, 0px)' });
    expect(played[0]!.keyframes[1]).toMatchObject({ transform: 'none' });
  });

  it('never passes its mark: no overshoot on a tap (S3.11)', () => {
    const ease = bezierEase(CH_EASE_IOS);
    expect(ease(0)).toBeCloseTo(0, 3);
    expect(ease(1)).toBeCloseTo(1, 3);
    const samples = Array.from({ length: 100 }, (_, i) => ease((i + 1) / 100));
    expect(Math.max(...samples)).toBeLessThanOrEqual(1);
  });

  it('fades in at its new place under Reduce Motion, over 180 ms, with no travel (3.11)', async () => {
    const { rerender } = render(<Thumb chosen="a" reduced />);
    await settle();
    rerender(<Thumb chosen="c" reduced />);
    expect(played).toHaveLength(1);
    expect(played[0]!.keyframes).toEqual([{ opacity: 0 }, { opacity: 1 }]);
    expect(played[0]!.options).toMatchObject({ duration: 180, easing: 'cubic-bezier(0.29, 0.51, 0.03, 1)' });
  });

  it('jumps with Animations off', async () => {
    document.documentElement.setAttribute('data-motion', 'off');
    try {
      const { rerender } = render(<Thumb chosen="a" reduced />);
      await settle();
      rerender(<Thumb chosen="c" reduced />);
      expect(played).toHaveLength(0);
    } finally {
      document.documentElement.removeAttribute('data-motion');
    }
  });
});
