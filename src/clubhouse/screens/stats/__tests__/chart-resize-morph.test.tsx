import { act, cleanup, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../../lib/haptics', () => ({ haptic: vi.fn(), hapticScrub: vi.fn() }));
// Motion on: the hook and the DOM read (Animations off and Reduce Motion skip the morph, W9) both say full.
vi.mock('../../../lib/reduced-motion', () => ({ useChReducedMotion: () => false, chMotionModeNow: () => 'full' }));

import { ScoringFeatureChart } from '../ScoringFeatureChart';
import type { TrendRound } from '../round-trend';

/**
 * The scoring feature chart on a desk (found in WebKit, 10 Nov 2026): the card is measured after its first paint, and a desk's card is
 * about twice the first guess. A morph begun at the old width kept writing the old width's average line over the new one, so the
 * line stopped halfway across its own rounds. Since EAR-C82 nothing is walked by hand: a change of window writes the new line once,
 * the old one fades out beside it on the browser's own clock, and a new width drops the old one.
 */
const rounds = (scores: number[], tag: string) => scores.map((value, i) => ({ id: `${tag}${i}`, label: `Oct ${i + 1}`, value, toPar: value - 72, holes: 18 })) as unknown as TrendRound[];
const A = rounds([74, 72, 76, 71, 70, 73, 72, 75], 'a');
const B = rounds([71, 73, 70, 74, 72, 69, 73, 71], 'b');

let width = 320;
let resize: (() => void) | null = null;
let frames: Array<{ id: number; cb: FrameRequestCallback }> = [];
const real = { ro: globalThis.ResizeObserver, raf: globalThis.requestAnimationFrame, caf: globalThis.cancelAnimationFrame };
const desc = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'clientWidth');

beforeEach(() => {
  width = 320;
  frames = [];
  let next = 1;
  Object.defineProperty(HTMLElement.prototype, 'clientWidth', { configurable: true, get: () => width });
  globalThis.ResizeObserver = class {
    constructor(cb: ResizeObserverCallback) {
      resize = () => cb([], this as unknown as ResizeObserver);
    }
    observe() {}
    unobserve() {}
    disconnect() {}
  } as unknown as typeof ResizeObserver;
  globalThis.requestAnimationFrame = ((cb: FrameRequestCallback) => {
    frames.push({ id: next, cb });
    return next++;
  }) as typeof requestAnimationFrame;
  globalThis.cancelAnimationFrame = ((id: number) => {
    frames = frames.filter((f) => f.id !== id);
  }) as typeof cancelAnimationFrame;
});
afterEach(() => {
  cleanup();
  globalThis.ResizeObserver = real.ro;
  globalThis.requestAnimationFrame = real.raf;
  globalThis.cancelAnimationFrame = real.caf;
  if (desc) Object.defineProperty(HTMLElement.prototype, 'clientWidth', desc);
});

const old = () => document.querySelector('.ch-shs-swap-out');
const line = () => document.querySelector('.ch-shs-avgline:not(.ch-shs-swap-out *)')!;
const lastX = (d: string) => {
  const nums = d.match(/-?\d+(?:\.\d+)?/g)!.map(Number);
  return nums[nums.length - 2]!;
};
const lineEnd = () => lastX(line().getAttribute('d')!);
const lastDot = () => Math.max(...[...document.querySelectorAll('.ch-shs-rdot:not(.ch-shs-swap-out *)')].map((c) => Number(c.getAttribute('cx'))));

describe('the scoring feature chart keeps its average line across every round when its card is measured', () => {
  it('a width that lands during the change drops the old line: the line ends on the last round, not at the old width', () => {
    const view = render(<ScoringFeatureChart rounds={A} tone="gain" onRead={() => {}} />);
    expect(lineEnd()).toBeCloseTo(lastDot(), 0);
    // New rounds: the old line starts to fade at the first width.
    view.rerender(<ScoringFeatureChart rounds={B} tone="gain" onRead={() => {}} />);
    expect(old()).not.toBeNull();
    // The card is measured: a desk's width, more than twice the guess.
    width = 700;
    act(() => resize!());
    expect(old()).toBeNull();
    expect(lastDot()).toBeGreaterThan(500);
    expect(lineEnd()).toBeCloseTo(lastDot(), 0);
  });

  it('new rounds write the new shape once, with no frame asked for, and the old marks leave after the fade (EAR-C82)', () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    try {
      const view = render(<ScoringFeatureChart rounds={A} tone="gain" onRead={() => {}} />);
      const before = line().getAttribute('d');
      frames = [];
      view.rerender(<ScoringFeatureChart rounds={B} tone="gain" onRead={() => {}} />);
      const written = line().getAttribute('d');
      expect(written).not.toBe(before);
      expect(frames).toHaveLength(0);
      expect(lineEnd()).toBeCloseTo(lastDot(), 0);
      expect(old()!.querySelector('.ch-shs-avgline')!.getAttribute('d')).toBe(before);
      act(() => void vi.advanceTimersByTime(1000));
      expect(old()).toBeNull();
      expect(line().getAttribute('d')).toBe(written);
    } finally {
      vi.useRealTimers();
    }
  });
});
