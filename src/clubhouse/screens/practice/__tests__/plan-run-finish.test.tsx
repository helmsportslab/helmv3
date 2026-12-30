import { act, cleanup, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PP_PLAN_PART } from '../../../preview/fixtures-practice-plan';
import type { ChPlanScores } from '../../../data/practice-scores';

/**
 * W11 (motion audit 2026-12-03, Lane 3): a practice that finishes while Run is open says so once, its line fading in over the
 * quick beat with one success haptic; a practice already over when Run opened shows the line still, with no haptic. Run's
 * progress is a transform (scaleX from the leading edge), never a width.
 */
const motion = vi.hoisted(() => ({ reduced: false }));
const haptics = vi.hoisted(() => ({ haptic: vi.fn(), hapticScrub: vi.fn() }));
vi.mock('../../../lib/reduced-motion', async (orig) => ({
  ...(await orig<typeof import('../../../lib/reduced-motion')>()),
  useChReducedMotion: () => motion.reduced,
  useChMotionMode: () => (motion.reduced ? 'fade' : 'full'),
  chMotionModeNow: () => (motion.reduced ? 'fade' : 'full'),
}));
vi.mock('../../../lib/haptics', () => haptics);
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }) }));
vi.mock('@/app/golf/actions/practice-plans', () => ({ savePracticePlan: vi.fn() }));
vi.mock('@/app/golf/actions/practice-publish', () => ({ publishPracticePlan: vi.fn() }));
vi.mock('../../../ui/Toast', () => ({ useToast: () => vi.fn() }));

const { PlanRun, doneWords } = await import('../PlanRun');

const MIN = 60_000;
const body = PP_PLAN_PART.draft.body; // 180 minutes
const start = new Date('2026-11-05T19:00:00Z');
const props = { planId: 'p1', title: 'Plan', version: 3, body, zone: 'America/New_York', start };

let calls: Array<{ el: Element; frames: Keyframe[]; options: KeyframeAnimationOptions }> = [];
beforeEach(() => {
  motion.reduced = false;
  calls = [];
  haptics.haptic.mockClear();
  vi.useFakeTimers();
  (Element.prototype as unknown as { animate: unknown }).animate = function (this: Element, frames: Keyframe[], options: KeyframeAnimationOptions) {
    calls.push({ el: this, frames, options });
    return { cancel: vi.fn() } as unknown as Animation;
  };
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  delete (Element.prototype as unknown as { animate?: unknown }).animate;
});

/** Opens Run 30 seconds before the end and lets the clock tick past it. */
function finishOnScreen() {
  const at = start.getTime() + 180 * MIN - 30_000;
  vi.setSystemTime(at);
  const view = render(<PlanRun {...props} serverNow={at} />);
  expect(view.container.querySelector('[data-phase="live"]')).not.toBeNull();
  act(() => vi.advanceTimersByTime(30_000));
  expect(view.container.querySelector('[data-phase="after"]')).not.toBeNull();
  return view;
}

describe('W11: Run says practice is done once', () => {
  it('finishing on screen: one success haptic and one fade over the quick beat', () => {
    finishOnScreen();
    expect(haptics.haptic).toHaveBeenCalledTimes(1);
    expect(haptics.haptic).toHaveBeenCalledWith('success');
    expect(calls).toHaveLength(1);
    expect(calls[0]!.frames).toEqual([{ opacity: 0 }, { opacity: 1 }]);
    expect(calls[0]!.options.duration).toBe(300);
    // The next tick is still "after": nothing again.
    act(() => vi.advanceTimersByTime(30_000));
    expect(haptics.haptic).toHaveBeenCalledTimes(1);
    expect(calls).toHaveLength(1);
  });

  it('under Reduce Motion the haptic stays and the line simply shows', () => {
    motion.reduced = true;
    finishOnScreen();
    expect(haptics.haptic).toHaveBeenCalledTimes(1);
    expect(calls).toHaveLength(0);
  });

  it('a practice already over when Run opens is still: no haptic, no fade', () => {
    const at = start.getTime() + 200 * MIN;
    vi.setSystemTime(at);
    const { container } = render(<PlanRun {...props} serverNow={at} />);
    act(() => vi.advanceTimersByTime(30_000));
    expect(container.querySelector('[data-phase="after"]')).not.toBeNull();
    expect(haptics.haptic).not.toHaveBeenCalled();
    expect(calls).toHaveLength(0);
  });

  it('counts the scored drills once per player', () => {
    const scores = {
      drills: [{ blockId: 'b1', drillId: 'd1' }, { blockId: 'b2', drillId: 'd2' }],
      results: [
        { blockId: 'b1', drillId: 'd1', playerId: 'a' },
        { blockId: 'b1', drillId: 'd1', playerId: 'a' },
        { blockId: 'b1', drillId: 'd1', playerId: 'b' },
        { blockId: 'b2', drillId: 'd2', playerId: 'a' },
        { blockId: 'b9', drillId: 'd9', playerId: 'a' },
      ],
      names: {},
    } as unknown as ChPlanScores;
    expect(doneWords(scores, 4)).toBe('Done · 3 of 8 scored');
    expect(doneWords(null, 4)).toBeNull();
    expect(doneWords({ ...scores, drills: [] }, 4)).toBeNull();
  });
});

describe('Run’s progress is a transform', () => {
  it('the block bar scales from its leading edge, with no width', () => {
    const at = start.getTime() + 5 * MIN;
    vi.setSystemTime(at);
    const { container } = render(<PlanRun {...props} serverNow={at} />);
    const fill = [...container.querySelectorAll<HTMLElement>('[data-phase="live"] i')].find((i) => i.style.transform.startsWith('scaleX('));
    expect(fill).toBeDefined();
    expect(fill!.style.transformOrigin).toBe('left');
    expect(fill!.style.width).toBe('');
    expect(fill!.style.inlineSize).toBe('');
  });
});
