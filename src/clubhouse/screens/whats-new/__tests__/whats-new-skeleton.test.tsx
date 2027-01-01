import { cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

const phoneState = vi.hoisted(() => ({ phone: false }));
vi.mock('../../../lib/use-phone', () => ({ useChPhone: () => phoneState.phone }));

import { WhatsNewSkeleton } from '../WhatsNewSkeleton';

/**
 * What's new in waiting is the page's shape (P013): the head with its real title and window, where to start
 * beside the week, the filter, then one card of two days, each its day and count over its rows (the time leading each row on a Mac). It once drew a bar and four loose 72px blocks.
 */
afterEach(() => {
  cleanup();
  phoneState.phone = false;
});

describe('What’s new in waiting', () => {
  it('CH-13430 the head, the lead and the week, the filter, one card with two days, then the side cards', () => {
    const { container } = render(<WhatsNewSkeleton />);
    const main = container.querySelector('main.ch-tiles-page.ch-tiles.ch-wn')!;
    expect(main.getAttribute('data-ch-code')).toBe('CH-13430');
    expect(main.getAttribute('aria-busy')).toBe('true');
    expect(main.getAttribute('aria-label')).toBe('Loading what’s new');
    expect(main.querySelector('h1')?.textContent).toBe('What’s new');
    expect(main.textContent).toContain('Past 7 days');
    const body = [...main.children].filter((c) => !c.matches('.ch-head, .ch-sr-only'));
    expect(body.map((c) => c.classList[0])).toEqual(['ch-wn-feed']);
    const at = (sel: string) => main.querySelector(sel)!;
    for (const [first, then] of [['.ch-wn-start', '.ch-wn-week'], ['.ch-wn-week', '.ch-wn-tools'], ['.ch-wn-tools', '.ch-wn-days'], ['.ch-wn-days', '.ch-wn-aside']] as const) expect(at(first).compareDocumentPosition(at(then)) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    const days = [...main.querySelectorAll('.ch-wn-days .ch-wn-day')];
    expect(days.map((d) => d.querySelectorAll('.ch-wn-day__head .ch-skel').length)).toEqual([2, 2]);
    expect(days.map((d) => d.querySelectorAll('.ch-lgr__row').length)).toEqual([3, 2]);
    expect(main.querySelectorAll('.ch-wn-days .ch-wn-time .ch-skel')).toHaveLength(5);
    expect([...main.querySelectorAll('.ch-wn-aside .ch-tile__title')].map((t) => t.textContent)).toEqual(['In progress', 'By part of the game', 'Players']);
    // Nothing in waiting can be opened or pressed.
    expect(main.querySelectorAll('.ch-wn-feed :is(a, button)')).toHaveLength(0);
  });

  it('CH-13430 on the phone no time leads the rows, as in the loaded week', () => {
    phoneState.phone = true;
    const { container } = render(<WhatsNewSkeleton />);
    expect(container.querySelectorAll('.ch-wn-days .ch-lgr__row')).toHaveLength(5);
    expect(container.querySelectorAll('.ch-wn-time')).toHaveLength(0);
  });

  it('CH-13430 draws no loose blocks: no 72px stand-in and no lone bar over the page', () => {
    const { container } = render(<WhatsNewSkeleton />);
    const main = container.querySelector('main')!;
    expect([...main.querySelectorAll<HTMLElement>('.ch-skel')].some((el) => el.style.height === '72px')).toBe(false);
    expect([...main.children].filter((c) => c.classList.contains('ch-skel'))).toEqual([]);
  });
});
