import { CH_EASE_IOS_CSS } from '../../../lib/motion';
import { LazyMotion, domAnimation } from 'motion/react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const prefs = vi.hoisted(() => ({ showAnimations: true, reduce: false }));
vi.mock('../../../lib/haptics', () => ({ haptic: vi.fn() }));
vi.mock('../../../lib/track', () => ({ chReport: vi.fn(), chTrail: vi.fn(), chTagSession: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), prefetch: vi.fn(), refresh: vi.fn(), replace: vi.fn() }), usePathname: () => '/golf/dashboard/stats', useSearchParams: () => new URLSearchParams() }));
vi.mock('@/hooks/golf/use-appearance-preferences', () => ({ useAppearancePreferences: () => ({ showAnimations: prefs.showAnimations, updatePreferences: vi.fn() }) }));

import { useState } from 'react';
import type { ChTeamStats } from '../../../data/stats-team';
import { PREVIEW_TEAM_STATS } from '../../../preview/fixtures-stats';
import { Players } from '../StatsTeamPhone';

/**
 * MO-16 (owner pick, 2026-12-03): switching Team stats' Players between Avg and SG slides only the players who changed
 * place, each from where it stood, over the standard beat (525 ms, RD-011) on the iOS curve, by transform. Under Reduce Motion the
 * list crossfades over 180 ms; with Animations off nothing moves. Choosing the sort already chosen moves nothing.
 */
const at: Record<string, number> = {};
let moves: Array<{ el: Element; keyframes: Keyframe[]; options: KeyframeAnimationOptions }> = [];

beforeEach(() => {
  prefs.showAnimations = true;
  prefs.reduce = false;
  moves = [];
  vi.spyOn(window, 'matchMedia').mockImplementation((query: string) => ({ matches: query.includes('prefers-reduced-motion: reduce') && prefs.reduce, media: query, addEventListener: vi.fn(), removeEventListener: vi.fn(), addListener: vi.fn(), removeListener: vi.fn() }) as unknown as MediaQueryList);
  // A row's place is its index in the list, 60px apart.
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
    const id = this.dataset.flip;
    const top = id ? [...this.parentElement!.children].indexOf(this) * 60 : 0;
    if (id) at[id] = top;
    return { top, left: 0, width: 0, height: 60, right: 0, bottom: top + 60, x: 0, y: top, toJSON: () => ({}) } as DOMRect;
  });
  HTMLElement.prototype.animate = vi.fn(function (this: HTMLElement, keyframes: Keyframe[], options: KeyframeAnimationOptions) {
    moves.push({ el: this, keyframes, options });
    return { cancel: vi.fn(), finished: Promise.resolve() } as unknown as Animation;
  }) as unknown as HTMLElement['animate'];
  HTMLElement.prototype.getAnimations = () => [];
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

/** Three players whose order by average and by strokes gained differ in one swap: the first stays, two trade places. */
const grid = (): ChTeamStats['grid'] => {
  const base = PREVIEW_TEAM_STATS.grid[0]!;
  return [
    { ...base, id: 'a', name: 'Ava', avg: 71, total: 2, legs: base.legs.map(() => 0.5) },
    { ...base, id: 'b', name: 'Ben', avg: 72, total: -1, legs: base.legs.map(() => -0.2) },
    { ...base, id: 'c', name: 'Cal', avg: 73, total: 1, legs: base.legs.map(() => 0.3) },
  ];
};

function Harness() {
  const [sort, setSort] = useState<'avg' | 'sg'>('avg');
  return (
    <LazyMotion features={domAnimation}>
      <div className="ch-root" data-ui="clubhouse">
        <Players data={{ ...PREVIEW_TEAM_STATS, grid: grid() }} leg="total" sort={sort} onSort={setSort} />
      </div>
    </LazyMotion>
  );
}
const rowMoves = () => moves.filter((m) => (m.el as HTMLElement).dataset.flip);

describe('Players: switching Avg and SG moves only who changed place (MO-16)', () => {
  it('slides each moved row from where it stood over 525 ms on the iOS curve, and leaves the one that kept its place', () => {
    render(<Harness />);
    fireEvent.click(screen.getByRole('radio', { name: /^SG/ }));
    const moved = rowMoves();
    expect(moved.map((m) => (m.el as HTMLElement).dataset.flip).sort()).toEqual(['b', 'c']);
    for (const m of moved) expect(m.options).toEqual({ duration: 525, easing: CH_EASE_IOS_CSS });
    const ben = moved.find((m) => (m.el as HTMLElement).dataset.flip === 'b')!;
    // Ben stood second (60) and is now third (120): he starts 60px up and settles.
    expect(ben.keyframes).toEqual([{ transform: 'translateY(-60px)' }, { transform: 'none' }]);
  });

  it('choosing the sort already chosen moves nothing', () => {
    render(<Harness />);
    fireEvent.click(screen.getByRole('radio', { name: /^Avg/ }));
    expect(moves).toHaveLength(0);
  });

  it('under Reduce Motion the list crossfades over 180 ms and no row travels', () => {
    prefs.reduce = true;
    render(<Harness />);
    fireEvent.click(screen.getByRole('radio', { name: /^SG/ }));
    expect(rowMoves()).toHaveLength(0);
    const fade = moves.find((m) => m.el.tagName === 'UL')!;
    expect(fade.keyframes).toEqual([{ opacity: 0 }, { opacity: 1 }]);
    expect(fade.options.duration).toBe(180);
  });

  it('with Animations off nothing moves', () => {
    prefs.showAnimations = false;
    render(<Harness />);
    fireEvent.click(screen.getByRole('radio', { name: /^SG/ }));
    expect(moves.filter((m) => m.el.tagName === 'UL' || (m.el as HTMLElement).dataset.flip)).toHaveLength(0);
  });
});
