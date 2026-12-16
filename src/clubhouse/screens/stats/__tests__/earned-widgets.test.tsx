import { cleanup, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { firstViewKey } from '../../../lib/motion-glide';

/**
 * Earned change on the stats widgets (motion audit 2026-12-03, Lane 3; `.claude/rules/clubhouse.md`, "Earned change"). For each:
 * the first paint is the final value with nothing running; a change after mount plays once; Reduce Motion shows the end state.
 *   W3 the change chip settles, W4 a goal's fill (and the success haptic only when the goal is crossed), W5 the tape's dial arc,
 *   W8 the sparkline's last point, W12 the team scoring average's digit roll.
 */
const motion = vi.hoisted(() => ({ reduced: false }));
const haptics = vi.hoisted(() => ({ haptic: vi.fn(), hapticScrub: vi.fn() }));
vi.mock('../../../lib/reduced-motion', () => ({
  useChReducedMotion: () => motion.reduced,
  chMotionModeNow: () => (motion.reduced ? 'fade' : 'full'),
}));
vi.mock('../../../lib/haptics', () => haptics);

const { TeamTape } = await import('../TeamTape');
const { GoalBar } = await import('../GoalBar');
const { SgChangeChip } = await import('../charts');
const { ShsChangeChip } = await import('../SummaryCard');
type TapeItem = import('../TeamTape').TapeItem;

type Call = { el: Element; frames: Keyframe[]; options: KeyframeAnimationOptions };
let calls: Call[] = [];
beforeEach(() => {
  motion.reduced = false;
  calls = [];
  haptics.haptic.mockClear();
  window.localStorage.clear();
  (Element.prototype as unknown as { animate: unknown }).animate = function (this: Element, frames: Keyframe[], options: KeyframeAnimationOptions) {
    calls.push({ el: this, frames, options });
    return { cancel: vi.fn(), finished: Promise.resolve() } as unknown as Animation;
  };
  (Element.prototype as unknown as { getAnimations: unknown }).getAnimations = () => [];
});
afterEach(() => {
  cleanup();
  delete (Element.prototype as unknown as { animate?: unknown }).animate;
  delete (Element.prototype as unknown as { getAnimations?: unknown }).getAnimations;
});

const on = (sel: string) => calls.filter((c) => c.el.matches(sel));
const IOS = 'cubic-bezier(0.32, 0.72, 0, 1)';

const rate: TapeItem = { label: 'Scrambling', value: '52', unit: '%', delta: 4, deltaDigits: 0, lowerIsBetter: false, context: 'vs previous 10', series: [44, 48, 52], gauge: { kind: 'rate', ref: 48 }, n: 52, se: 1 };
const scoring: TapeItem = { label: 'Scoring average', value: '74.2', delta: -0.6, deltaDigits: 1, lowerIsBetter: true, context: 'vs previous 10', series: [75, 74.8, 74.2], gauge: { kind: 'par', toPar: 2.2 }, n: 74.2, se: 0.2 };


// The hero figures count to their value on a screen's first view in a session (owner 2026-12-16; ui/__tests__/HeroCount.test.tsx
// covers the count). These tests read the drawn figures, so the session has already seen these screens.
beforeEach(() => {
  for (const screen of ['home', 'stats-team', 'stats-player', 'rounds']) sessionStorage.setItem(firstViewKey(`count:${screen}`), '1');
});
describe('the tape (W3, W5, W8, W12)', () => {
  it('first paint: every figure final, nothing animating, the scoring average as plain text', () => {
    const { container } = render(<TeamTape items={[rate, scoring]} />);
    expect(calls).toHaveLength(0);
    expect(container.querySelector('.ch-digitroll')!.textContent).toBe('74.2');
    expect(container.querySelector('.ch-digitroll__col')).toBeNull();
    expect(container.querySelector('.ch-tp__arc')!.getAttribute('stroke-dasharray')).toMatch(/^55\.54\d* 106\.81/);
  });

  it('a new window moves each once: the chip settles, the arc travels, the last point pops, the average rolls', () => {
    const { rerender } = render(<TeamTape items={[rate, scoring]} />);
    const next = [
      { ...rate, value: '58', delta: 6, n: 58, series: [44, 48, 52, 58] },
      { ...scoring, value: '73.8', delta: -1, n: 73.8, series: [75, 74.8, 74.2, 73.8], gauge: { kind: 'par' as const, toPar: 1.8 } },
    ];
    rerender(<TeamTape items={next} />);
    // W3: 4 px and a fade over the base beat on the iOS curve; up comes from below.
    const chip = on('.ch-tp__d');
    expect(chip).toHaveLength(2);
    expect(chip[0]!.frames).toEqual([{ opacity: 0, transform: 'translateY(4px)' }, { opacity: 1, transform: 'none' }]);
    expect(chip[1]!.frames[0]).toEqual({ opacity: 0, transform: 'translateY(-4px)' });
    expect(chip[0]!.options).toMatchObject({ duration: 260, easing: IOS });
    // W5: the dial's arc, old length to new, over the marks beat.
    const arc = on('.ch-tp__arc');
    expect(arc).toHaveLength(1);
    expect(arc[0]!.options).toMatchObject({ duration: 360, easing: IOS });
    expect(String(arc[0]!.frames[0]!.strokeDasharray)).toMatch(/^55\.54/);
    expect(String(arc[0]!.frames[1]!.strokeDasharray)).toMatch(/^61\.9/);
    // W8: the last point, 0.6 to 1 over the release beat, on `scale` (the dot's own translate stays its CSS).
    const dot = on('.ch-tp__dot');
    expect(dot).toHaveLength(2);
    expect(dot[0]!.frames).toEqual([{ scale: '0.6' }, { scale: '1' }]);
    expect(dot[0]!.options).toMatchObject({ duration: 280, easing: IOS });
    // W12: the average's changed digits roll (DigitRoll), transform only.
    const roll = on('.ch-digitroll__col');
    expect(roll.length).toBeGreaterThan(0);
    for (const r of roll) expect(Object.keys(r.frames[0]!)).toEqual(['transform']);
    // A re-render with the same figures replays nothing.
    const n = calls.length;
    rerender(<TeamTape items={next} />);
    expect(calls).toHaveLength(n);
  });

  it('under Reduce Motion the new window simply shows', () => {
    motion.reduced = true;
    const { rerender, container } = render(<TeamTape items={[rate, scoring]} />);
    rerender(<TeamTape items={[{ ...rate, value: '58', delta: 6, n: 58, series: [44, 48, 52, 58] }, { ...scoring, value: '73.8', n: 73.8 }]} />);
    expect(calls).toHaveLength(0);
    expect(container.querySelector('.ch-tp__arc')!.getAttribute('stroke-dasharray')).toMatch(/^61\.9/);
    expect(container.querySelectorAll('.ch-tp__v')[1]!.textContent).toContain('73.8');
  });
});

describe('W3: the change chips settle on a change, never on first paint', () => {
  it('SgChangeChip', () => {
    const change = { delta: 0.8, se: 0.2, context: 'vs previous 10' };
    const { rerender } = render(<SgChangeChip change={change} />);
    expect(calls).toHaveLength(0);
    rerender(<SgChangeChip change={{ ...change, delta: -0.5 }} />);
    expect(on('.ch-delta')).toHaveLength(1);
    expect(on('.ch-delta')[0]!.frames[0]).toEqual({ opacity: 0, transform: 'translateY(-4px)' });
  });

  it('ShsChangeChip keeps its glyph and words, and settles once', () => {
    const change = { chip: '0.9 lower', tone: 'gain' as const, direction: 'down' as const, words: 'than the 10 before' };
    const { rerender, container } = render(<ShsChangeChip change={change} />);
    expect(calls).toHaveLength(0);
    expect(container.querySelector('.ch-shs-pill svg')).not.toBeNull();
    rerender(<ShsChangeChip change={{ ...change, chip: '1.2 lower' }} />);
    expect(on('.ch-shs-pill')).toHaveLength(1);
  });
});

describe('W4: a goal fills on a real change', () => {
  it('first paint still; a new value since the last view fills from where it was, by scaleX from the leading edge', () => {
    const first = render(<GoalBar id="g1" progress={40} start="80" target="75" />);
    expect(calls).toHaveLength(0);
    first.unmount();
    // The next view, with progress made since: one fill from 40 to 70.
    render(<GoalBar id="g1" progress={70} start="80" target="75" />);
    const fill = on('.ch-shs-gbar__t i');
    expect(fill).toHaveLength(1);
    expect(fill[0]!.frames[0]).toMatchObject({ transform: `scaleX(${40 / 70})`, transformOrigin: 'left' });
    expect(fill[0]!.options).toMatchObject({ duration: 360, easing: IOS });
    expect(haptics.haptic).not.toHaveBeenCalled();
  });

  it('the success haptic fires only when the change reaches the goal, and still under Reduce Motion', () => {
    const { rerender } = render(<GoalBar id="g2" progress={60} start="80" target="75" />);
    rerender(<GoalBar id="g2" progress={90} start="80" target="75" />);
    expect(haptics.haptic).not.toHaveBeenCalled();
    motion.reduced = true;
    rerender(<GoalBar id="g2" progress={100} start="80" target="75" />);
    expect(haptics.haptic).toHaveBeenCalledTimes(1);
    expect(haptics.haptic).toHaveBeenCalledWith('success');
    // Reduce Motion: the end state, no fill animation for that change.
    expect(on('.ch-shs-gbar__t i')).toHaveLength(1);
  });

  it('the same value on the next view is still', () => {
    render(<GoalBar id="g3" progress={50} start="80" target="75" />).unmount();
    render(<GoalBar id="g3" progress={50} start="80" target="75" />);
    expect(calls).toHaveLength(0);
  });
});
