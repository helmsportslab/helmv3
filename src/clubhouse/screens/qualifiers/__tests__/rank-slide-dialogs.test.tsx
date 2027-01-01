/** A re-read that changes the order slides the rows, unless something is really open over the board. */
import { cleanup, renderHook } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';
import { useRankSlide } from '../rank-slide';

afterEach(() => {
  cleanup();
  document.body.replaceChildren();
});

/** Whether the board slides when Cal passes Bea with this on the page. */
function slidesOver(html: string): boolean {
  const host = document.createElement('div');
  host.innerHTML = html;
  document.body.append(host);
  const { result, rerender } = renderHook(({ order }) => useRankSlide(order, false), { initialProps: { order: ['bea', 'cal'] } });
  rerender({ order: ['cal', 'bea'] });
  return result.current;
}

it('slides over a shut section menu, which stays in the page inside an inert, hidden host', () => {
  expect(slidesOver('<div class="ch-smenu" aria-hidden="true" inert><div role="dialog" aria-label="Sections"></div></div>')).toBe(true);
});

it('slides over a panel that is itself put away', () => {
  expect(slidesOver('<div role="dialog" inert></div>')).toBe(true);
});

it('slides over a coach’s quick chat that has loaded and is shut', () => {
  expect(slidesOver('<section role="dialog" aria-label="CoachHelm" hidden></section>')).toBe(true);
});

it('holds still under a sheet or a menu that is open', () => {
  expect(slidesOver('<div><div role="dialog"></div></div>')).toBe(false);
  document.body.replaceChildren();
  expect(slidesOver('<dialog open></dialog>')).toBe(false);
});
