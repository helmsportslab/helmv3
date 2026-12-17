import { cleanup, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * W12 on Home (scout, #2729): the team scoring average is a named hero figure (`.claude/rules/clubhouse.md`, Earned
 * change), so Home's Team scoring rolls its changed digits when the window switches or a re-read moves it: 280 ms on the
 * iOS curve, transform only, never on first paint, never under Reduce Motion, the final value always in the text.
 */
const motion = vi.hoisted(() => ({ reduced: false }));
vi.mock('../../../lib/reduced-motion', async (orig) => ({ ...(await orig<object>()), useChReducedMotion: () => motion.reduced }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }), usePathname: () => '/golf/dashboard', useSearchParams: () => new URLSearchParams() }));

import { PREVIEW_HOME } from '../../../preview/fixtures';
import { TeamScoring } from '../TeamScoring';
import { seenFirstViews } from '../../../__tests__/first-views-seen';

const animate = vi.fn((..._args: unknown[]) => ({ cancel: vi.fn() }) as unknown as Animation);
const form = PREVIEW_HOME.phone.form!;
beforeEach(() => {
  motion.reduced = false;
  animate.mockClear();
  Object.assign(HTMLElement.prototype, { animate, getAnimations: () => [] });
});
afterEach(() => {
  cleanup();
  delete (HTMLElement.prototype as Partial<HTMLElement>).animate;
});
const avgFigure = (c: HTMLElement) => c.querySelector('.ch-ph-figs > div dd')!;

// This is the roll on a later change. A first view's count, and a change cutting it short (which shows at once), are
// covered in ui/__tests__/HeroCount.test.tsx; here the session has already seen Home.
seenFirstViews(['home']);

describe('Home: the team scoring average rolls its changed digits', () => {
  it('first paint is still; a new average rolls only the changed digits, 280 ms on the iOS curve', () => {
    const { container, rerender } = render(<TeamScoring form={{ ...form, avg: 73.4 }} phone />);
    expect(avgFigure(container).querySelector('.ch-digitroll')).not.toBeNull();
    expect(animate).not.toHaveBeenCalled();
    rerender(<TeamScoring form={{ ...form, avg: 73.8 }} phone />);
    expect(animate).toHaveBeenCalledTimes(1);
    const [keyframes, options] = animate.mock.calls[0] as [Keyframe[], KeyframeAnimationOptions];
    expect(keyframes.map((k) => Object.keys(k))).toEqual([['transform'], ['transform']]);
    expect(options).toMatchObject({ duration: 280, easing: 'cubic-bezier(0.32, 0.72, 0, 1)' });
    expect(avgFigure(container).querySelector('.ch-sr-only')!.textContent).toBe('73.8');
  });

  it('Reduce Motion shows the new average at once', () => {
    motion.reduced = true;
    const { container, rerender } = render(<TeamScoring form={{ ...form, avg: 73.4 }} phone />);
    rerender(<TeamScoring form={{ ...form, avg: 73.8 }} phone />);
    expect(animate).not.toHaveBeenCalled();
    expect(avgFigure(container).textContent).toContain('73.8');
  });
});
