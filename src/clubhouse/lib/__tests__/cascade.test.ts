// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { runCascade } from '../cascade';
import { CH_CASCADE, CH_DUR_MS, CH_LINE_DRAW } from '../motion';
import { resetFirstViews } from '../motion-glide';

/** Cards at the given tops; records each card's WAAPI call. */
function page(tops: number[], nested = false) {
  const root = document.createElement('div');
  const calls: { delay: number; duration: number }[] = [];
  const runs = tops.map((top) => {
    const card = document.createElement('section');
    card.className = 'ch-h-tile';
    card.getBoundingClientRect = () => ({ top, bottom: top + 100, left: 0, height: 100 }) as DOMRect;
    const run = { finish: vi.fn(), cancel: vi.fn() };
    card.animate = vi.fn((_frames, options) => {
      calls.push(options as { delay: number; duration: number });
      return run as unknown as Animation;
    });
    if (nested) card.appendChild(Object.assign(document.createElement('div'), { className: 'ch-st-card' }));
    root.appendChild(card);
    return run;
  });
  document.body.replaceChildren(root);
  return { root, calls, runs };
}

beforeEach(() => {
  sessionStorage.clear();
  resetFirstViews();
  document.documentElement.removeAttribute('data-motion');
  window.matchMedia = ((query: string) => ({ matches: false, media: query, addEventListener: () => {}, removeEventListener: () => {} })) as unknown as typeof window.matchMedia;
});

describe('the first-view card cascade (RD-011)', () => {
  it('staggers the first screenful by 30 ms, with card 6 onward joining card 5, on the standard beat', () => {
    const { root, calls } = page([0, 100, 200, 300, 400, 500, 600, 5000]);
    runCascade(root, '/golf', { plays: true });
    expect(calls.map((c) => c.delay)).toEqual([0, 30, 60, 90, 120, 120, 120]);
    expect(calls.every((c) => c.duration === CH_DUR_MS.standard)).toBe(true);
    expect(CH_CASCADE.maxSteps * CH_CASCADE.stepMs + CH_DUR_MS.standard).toBeLessThanOrEqual(705);
  });

  it('plays once a session, and a view that does not qualify still uses it up', () => {
    const clock = vi.spyOn(performance, 'now').mockReturnValue(1000);
    const first = page([0]);
    runCascade(first.root, '/golf/stats', { plays: false });
    clock.mockReturnValue(5000);
    runCascade(first.root, '/golf/stats', { plays: true });
    expect(first.calls).toEqual([]);
    clock.mockRestore();
  });

  it('starts a chart’s draw after its own card', () => {
    const { root } = page([0, 100]);
    const card = root.children[1] as HTMLElement;
    const updateTiming = vi.fn();
    card.getAnimations = () => [{ id: 'ch-draw', effect: { getTiming: () => ({ delay: CH_LINE_DRAW.startMs }), updateTiming } } as unknown as Animation];
    runCascade(root, '/golf/rounds', { plays: true });
    expect(updateTiming).toHaveBeenCalledWith({ delay: CH_LINE_DRAW.startMs + CH_CASCADE.stepMs });
  });

  it('jumps to the final frame on a touch or a scroll, and animates only the outermost card', () => {
    const { root, calls, runs } = page([0, 100], true);
    runCascade(root, '/golf/hub', { plays: true });
    expect(calls).toHaveLength(2);
    window.dispatchEvent(new Event('pointerdown'));
    expect(runs.every((r) => r.finish.mock.calls.length === 1)).toBe(true);
  });
});
