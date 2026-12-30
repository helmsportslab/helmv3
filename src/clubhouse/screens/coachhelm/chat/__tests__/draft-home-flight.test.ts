// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * M-ASK-45 and 46, retimed by the motion audit 2026-12-03: the draft's landing finishes within 520 ms of the tap. The copy
 * leaves at once over the marks beat on the iOS curve, the slot's pop ends with it on the reveal beat, Reduce Motion fades the
 * slot instead, and Animations off draws nothing. Transform and opacity only.
 */
const mode = vi.hoisted(() => ({ now: 'full' as 'full' | 'fade' | 'off' }));
vi.mock('../../../../lib/reduced-motion', () => ({ chMotionModeNow: () => mode.now }));

const { flyDraftHome, DRAFT_HOME_MS } = await import('../ask-flight');

type Call = { el: Element; frames: Keyframe[]; options: KeyframeAnimationOptions };
let calls: Call[] = [];
beforeEach(() => {
  mode.now = 'full';
  calls = [];
  (Element.prototype as unknown as { animate: unknown }).animate = function (this: Element, frames: Keyframe[], options: KeyframeAnimationOptions) {
    calls.push({ el: this, frames, options });
    return { finished: Promise.resolve(), cancel: vi.fn() } as unknown as Animation;
  };
});
afterEach(() => {
  delete (Element.prototype as unknown as { animate?: unknown }).animate;
  document.body.innerHTML = '';
});

function parts() {
  const card = document.createElement('div');
  const draft = document.createElement('p');
  const slot = document.createElement('span');
  card.append(draft, slot);
  document.body.append(card);
  return { card, draft, slot };
}
const end = (c: Call) => Number(c.options.delay ?? 0) + Number(c.options.duration);

describe('the draft lands within 525 ms of the tap', () => {
  it('flies at once on the iOS curve, pops the slot as it lands, and is over by the reveal beat', async () => {
    const { card, draft, slot } = parts();
    await flyDraftHome(card, draft, slot, false);
    expect(DRAFT_HOME_MS).toBe(525);
    expect(calls).toHaveLength(2);
    const fly = calls.find((c) => c.el !== slot)!;
    const pop = calls.find((c) => c.el === slot)!;
    expect(fly.options.delay ?? 0).toBe(0);
    expect(fly.options.easing).toBe('cubic-bezier(0.29, 0.51, 0.03, 1)');
    expect(pop.frames).toEqual([{ transform: 'scale(0.9)' }, { transform: 'none' }]);
    for (const c of calls) {
      expect(end(c)).toBeLessThanOrEqual(525);
      for (const k of c.frames) expect(Object.keys(k).filter((p) => p !== 'offset').every((p) => p === 'transform' || p === 'opacity')).toBe(true);
    }
    expect(Math.max(...calls.map(end))).toBe(525);
    // The copy is gone when it has landed.
    expect(card.children).toHaveLength(2);
  });

  it('under Reduce Motion the slot fades in and nothing travels', async () => {
    const { card, draft, slot } = parts();
    await flyDraftHome(card, draft, slot, true);
    expect(calls).toHaveLength(1);
    expect(calls[0]!.el).toBe(slot);
    expect(calls[0]!.frames).toEqual([{ opacity: 0 }, { opacity: 1 }]);
    expect(end(calls[0]!)).toBeLessThanOrEqual(525);
  });

  it('with Animations off it is simply there', async () => {
    mode.now = 'off';
    const { card, draft, slot } = parts();
    await flyDraftHome(card, draft, slot, true);
    expect(calls).toHaveLength(0);
  });
});
