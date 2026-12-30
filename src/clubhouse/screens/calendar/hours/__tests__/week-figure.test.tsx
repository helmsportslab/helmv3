import { render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const motion = vi.hoisted(() => ({ reduced: false }));
vi.mock('../../../../lib/reduced-motion', () => ({ useChReducedMotion: () => motion.reduced }));

import { CH_DUR_MS, CH_EASE_IOS_CSS } from '../../../../lib/motion';
import type { ChHoursRow } from '../model';
import type { ChHoursLimits } from '../rules';
import { WeekFigure } from '../WeekFigure';

/** W4 and W12 (motion audit 2026-12-03): a player's week rolls its hours and fills its share of the limit, only on a real change. */
const animate = vi.fn((..._args: unknown[]) => ({ cancel: vi.fn() }) as unknown as Animation);

beforeEach(() => {
  motion.reduced = false;
  animate.mockClear();
  window.localStorage.clear();
  Object.assign(HTMLElement.prototype, { animate, getAnimations: () => [] });
});
afterEach(() => {
  delete (HTMLElement.prototype as Partial<HTMLElement>).animate;
  delete (HTMLElement.prototype as Partial<HTMLElement>).getAnimations;
});

const limits = { week: 20 } as ChHoursLimits;
const row = (total: number): ChHoursRow => ({ id: 'p1', name: 'Ana', year: null, days: [], total, done: total, off: 2, flags: [] });
const fill = (c: HTMLElement) => c.querySelector<HTMLElement>('.ch-hrs-fill > i');
const fills = () => animate.mock.calls.filter(([frames]) => JSON.stringify(frames).includes('scaleX'));

describe('WeekFigure', () => {
  it('first paint is the figure and the share, still', () => {
    const { container } = render(<WeekFigure r={row(10)} limits={limits} weekOf="2026-11-30" bar />);
    expect(container.textContent).toBe('10 of 20');
    expect(fill(container)!.style.transform).toBe('scaleX(0.5)');
    expect(animate).not.toHaveBeenCalled();
  });

  it('a real change fills from the old share over the marks beat, transform only', () => {
    const { container, rerender } = render(<WeekFigure r={row(10)} limits={limits} weekOf="2026-11-30" bar />);
    rerender(<WeekFigure r={row(15)} limits={limits} weekOf="2026-11-30" bar />);
    expect(fill(container)!.style.transform).toBe('scaleX(0.75)');
    expect(fills()).toEqual([[[{ transform: 'scaleX(0.5)' }, { transform: 'scaleX(0.75)' }], { duration: CH_DUR_MS.marks, easing: CH_EASE_IOS_CSS }]]);
  });

  it('a week over its limit fills to the end, never past it', () => {
    const { rerender } = render(<WeekFigure r={row(18)} limits={limits} weekOf="2026-11-30" bar />);
    rerender(<WeekFigure r={row(24)} limits={limits} weekOf="2026-11-30" bar />);
    expect(fills()[0]![0]).toEqual([{ transform: 'scaleX(0.9)' }, { transform: 'scaleX(1)' }]);
  });

  it('a client mount fills from the share this device last showed for that week', () => {
    render(<WeekFigure r={row(10)} limits={limits} weekOf="2026-11-30" bar />).unmount();
    animate.mockClear();
    render(<WeekFigure r={row(12)} limits={limits} weekOf="2026-11-30" bar />);
    expect(fills()[0]![0]).toEqual([{ transform: 'scaleX(0.5)' }, { transform: 'scaleX(0.6)' }]);
  });

  it('Reduce Motion shows the new share at once', () => {
    motion.reduced = true;
    const { container, rerender } = render(<WeekFigure r={row(10)} limits={limits} weekOf="2026-11-30" bar />);
    rerender(<WeekFigure r={row(15)} limits={limits} weekOf="2026-11-30" bar />);
    expect(fill(container)!.style.transform).toBe('scaleX(0.75)');
    expect(animate).not.toHaveBeenCalled();
  });

  it('no weekly limit: the hours alone, no bar', () => {
    const { container } = render(<WeekFigure r={row(10)} limits={{ week: null } as ChHoursLimits} weekOf="2026-11-30" bar />);
    expect(container.textContent).toBe('10');
    expect(fill(container)).toBeNull();
  });
});
