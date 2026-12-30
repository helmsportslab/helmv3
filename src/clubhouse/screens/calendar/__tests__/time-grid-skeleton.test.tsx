import { cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { CalendarSkeleton } from '../CalendarSkeleton';
import { CAL_END, CAL_HH, CAL_START } from '../model';

/**
 * The week and the day in waiting are the time grid they land as (views.tsx TimeGrid), in its own classes and at its own size:
 * the pinned head (the days, the all-day row), then the hours' rail beside a column per day. They were one
 * 820px block (P006).
 */
afterEach(cleanup);

const grid = (container: HTMLElement) => container.querySelector('.ch-cal-body > div .ch-wk, .ch-cal-body > .ch-wk') as HTMLElement;
const classes = (els: Iterable<Element>) => [...els].map((el) => el.className);

describe('the calendar’s time grid in waiting', () => {
  it('CH-6401 the week: seven days, the all-day row, then the rail and seven columns', () => {
    const { container } = render(<CalendarSkeleton view="week" />);
    const wk = grid(container);
    expect(wk.className).toBe('ch-wk ch-cal-surface');
    expect(wk.getAttribute('aria-hidden')).toBe('true');
    expect(wk.style.getPropertyValue('--ch-cols')).toBe('7');
    expect(wk.style.getPropertyValue('--ch-hours')).toBe(String(CAL_END - CAL_START));
    expect(wk.style.getPropertyValue('--ch-hh')).toBe(`${CAL_HH}px`);
    expect(classes(wk.children)).toEqual(['ch-wk__top', 'ch-wk__grid']);
    expect(classes(wk.querySelector('.ch-wk__top')!.children)).toEqual(['ch-wk__head', 'ch-wk__allday']);
    // Approved design (Calendar, 2026-12-30): the legend is one row under the grid.
    expect(wk.nextElementSibling!.className).toBe('ch-cal-foot');
    expect(wk.querySelectorAll('.ch-wk__head > .ch-wk__day').length).toBe(7);
    expect(wk.querySelectorAll('.ch-wk__grid > .ch-wk__col').length).toBe(7);
    // An hour's label at each rule after the first hour, where the loaded rail puts them.
    const rail = [...wk.querySelectorAll<HTMLElement>('.ch-wk__rail > span')];
    expect(rail.length).toBe(CAL_END - CAL_START - 1);
    expect(rail[0]!.style.top).toBe(`${CAL_HH}px`);
    // The panel still lies under the week, and no stand-in block is left.
    expect(container.querySelector('.ch-cal-body[data-view="week"] > .ch-in-wrap[data-under]')).not.toBeNull();
    expect([...container.querySelectorAll<HTMLElement>('.ch-cal-body *')].some((el) => el.style.height === '820px')).toBe(false);
  });

  it('CH-6401 the day: one column, no legend, the panel beside it', () => {
    const { container } = render(<CalendarSkeleton view="day" />);
    const wk = grid(container);
    expect(wk.style.getPropertyValue('--ch-cols')).toBe('1');
    expect(wk.querySelector('.ch-cal-legend')).toBeNull();
    expect(wk.querySelectorAll('.ch-wk__head > .ch-wk__day').length).toBe(1);
    expect(wk.querySelectorAll('.ch-wk__grid > .ch-wk__col').length).toBe(1);
    expect(container.querySelector('.ch-cal-body[data-view="day"] > .ch-in-wrap')).not.toBeNull();
    expect([...container.querySelectorAll<HTMLElement>('.ch-cal-body *')].some((el) => el.style.height === '820px')).toBe(false);
  });

  it('CH-6401 the month and the list keep their own shapes, with no time grid', () => {
    for (const view of ['month', 'agenda'] as const) {
      const { container } = render(<CalendarSkeleton view={view} />);
      expect(container.querySelector('.ch-wk')).toBeNull();
      cleanup();
    }
  });
});
