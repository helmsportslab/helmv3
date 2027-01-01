// Nothing in the phone menu moves as a page opens (ALL-C13): the button's dot and the Up next countdown pop or roll in
// only for a change that happens afterwards.
import { renderToString } from 'react-dom/server';
import { act, cleanup, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const state = vi.hoisted(() => ({ menu: {} as Record<string, unknown> }));
vi.mock('../section-menu-state', () => ({ SECTION_MENU_ID: 'ch-smenu', useSectionMenu: () => state.menu }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), prefetch: vi.fn() }) }));

import { MenuButton } from '../MenuButton';
import { UpNextCard } from '../SectionMenu';

const set = (waiting: boolean | null, open = false) => {
  state.menu = { enabled: true, open, model: waiting === null ? null : { waiting }, warm: vi.fn(), toggle: vi.fn() };
};
const dot = (c: HTMLElement) => c.querySelector('.ch-menubtn__dot');
afterEach(cleanup);

describe('the menu button dot', () => {
  it('stands still when something was already waiting as the page opened, however late the menu is read', () => {
    set(null);
    const v = render(<MenuButton />);
    expect(dot(v.container)).toBeNull();
    set(true);
    v.rerender(<MenuButton />);
    expect(dot(v.container)).not.toBeNull();
    expect(dot(v.container)!.hasAttribute('data-arrived')).toBe(false);
  });
  it('pops in when something new arrives while the person is here', () => {
    set(false);
    const v = render(<MenuButton />);
    set(true);
    v.rerender(<MenuButton />);
    expect(dot(v.container)!.getAttribute('data-arrived')).toBe('true');
  });
});

describe('the Up next countdown', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-14T15:00:00Z'));
  });
  afterEach(() => vi.useRealTimers());

  it('hydrates across a clock boundary without changing the server markup or animating the first reading', () => {
    const next = { startsAt: Date.now() + 5 * 60e3, kind: 'Up next · Practice', eyebrow: 'Up next', title: 'Team practice', href: '/golf/dashboard/calendar', when: null, where: null, status: null, waits: [], replies: null, week: [] };
    const card = <UpNextCard next={next as unknown as Parameters<typeof UpNextCard>[0]['next']} pathname="/golf/dashboard" onGo={vi.fn()} />;
    const container = document.body.appendChild(document.createElement('div'));
    container.innerHTML = renderToString(card);
    const link = container.querySelector('a');
    expect(link?.textContent).toContain('Team practice');
    expect(container.querySelector('.ch-smenu-next__pill')).toBeNull();
    vi.advanceTimersByTime(2000);
    const onRecoverableError = vi.fn();
    render(card, { container, hydrate: true, onRecoverableError });
    expect(onRecoverableError).not.toHaveBeenCalled();
    expect(container.querySelector('a')).toBe(link);
    const pill = container.querySelector('.ch-smenu-next__pill');
    expect(pill?.getAttribute('aria-label')).toBe('Starts in 4:58');
    expect(pill?.querySelector('[data-tick]')).toBeNull();
  });

  it('is drawn still first, then rolls each minute that changes', () => {
    const next = { startsAt: Date.now() + 45 * 60e3, kind: 'Up next · Practice', eyebrow: 'Up next', title: 'Team practice', href: '/golf/dashboard/calendar', when: null, where: null, status: null, waits: [], replies: null, week: [] };
    const v = render(<UpNextCard next={next as unknown as Parameters<typeof UpNextCard>[0]['next']} pathname="/golf/dashboard" onGo={vi.fn()} />);
    const pill = () => v.container.querySelector('.ch-smenu-next__pill > span')!;
    const first = pill().textContent;
    expect(first).toBeTruthy();
    expect(pill().hasAttribute('data-tick')).toBe(false);
    act(() => void vi.advanceTimersByTime(90e3));
    expect(pill().textContent).not.toBe(first);
    expect(pill().getAttribute('data-tick')).toBe('true');
  });
});
