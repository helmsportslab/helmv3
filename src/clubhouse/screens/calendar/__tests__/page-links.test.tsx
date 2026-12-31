import { LazyMotion, domAnimation } from 'motion/react';
import { act, cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/** The desktop page answers its links with the page already open, and what it keeps never leaves it empty or stuck (full check, 2026-12-31). */

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn() }), usePathname: () => '/golf/dashboard/calendar', useSearchParams: () => new URLSearchParams() }));
vi.mock('../../../lib/haptics', () => ({ haptic: vi.fn(), hapticScrub: vi.fn() }));

import '../../../__tests__/dialog-polyfill';
import { PREVIEW_CALENDAR, PREVIEW_CALENDAR_PLAYER } from '../../../preview/fixtures-calendar';
import { RouteScope, markAppRunning } from '../../../lib/session-state';
import { Calendar } from '../Calendar';
import { ToastProvider } from '../../../ui/Toast';
import type { ChCalendarData } from '../../../data/calendar';

const PATH = '/golf/dashboard/calendar';
const at = (q: string) => window.history.replaceState(null, '', PATH + q);
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-10-14T18:40:00Z'));
  at('');
});
afterEach(() => {
  cleanup();
  window.sessionStorage.clear();
  vi.useRealTimers();
});

type Extra = { initialEvent?: string; initialNew?: boolean; initialSetUp?: boolean; address?: string; initialType?: 'practice' };
const page = (data: ChCalendarData, extra: Extra = {}) => (
  <LazyMotion features={domAnimation}>
    <ToastProvider>
      <div className="ch-root" data-ui="clubhouse">
        <Calendar data={data} {...extra} />
      </div>
    </ToastProvider>
  </LazyMotion>
);
const fresh = (over: Partial<ChCalendarData> = {}): ChCalendarData => ({ ...PREVIEW_CALENDAR, ...over });
const e9 = PREVIEW_CALENDAR.events.find((e) => e.id === 'e9')!;
const panel = () => document.querySelector<HTMLElement>('.ch-in-wrap[aria-label="Details"]')!;
const opened = () => within(panel()).queryByText(e9.title);

describe('a link followed with the calendar already open', () => {
  it('opens the event, and opens it again once closed', async () => {
    const user = userEvent.setup();
    const { rerender } = render(page(fresh()));
    expect(opened()).toBeNull();
    at('?event=e9');
    rerender(page(fresh(), { initialEvent: 'e9' }));
    await waitFor(() => expect(opened()).not.toBeNull());
    await user.keyboard('{Escape}');
    // Closed: the address lets it go, so a reload shows the calendar as it was left.
    expect(window.location.search).toBe('');
    // A re-read of the page is not another visit.
    rerender(page(fresh(), { initialEvent: 'e9' }));
    await waitFor(() => expect(opened()).toBeNull());
    at('?event=e9');
    rerender(page(fresh(), { initialEvent: 'e9' }));
    await waitFor(() => expect(opened()).not.toBeNull());
  });

  it('opens again from the same payload, which is all Next brings for a link just followed, and on its own week', async () => {
    const user = userEvent.setup();
    const data = fresh();
    at('?event=e9');
    const { rerender } = render(page(data, { initialEvent: 'e9', address: 'event=e9' }));
    const title = () => document.querySelector('.ch-cal-title h1')!.textContent;
    const own = title();
    await user.keyboard('{Escape}');
    rerender(page(data, { initialEvent: 'e9', address: '' }));
    await user.keyboard('{ArrowRight}');
    await waitFor(() => expect(title()).not.toBe(own));
    at('?event=e9');
    rerender(page(data, { initialEvent: 'e9', address: 'event=e9' }));
    await waitFor(() => expect(opened()).not.toBeNull());
    await waitFor(() => expect(title()).toBe(own));
  });

  it('closed, the address keeps the days on show, a player’s List too', async () => {
    const user = userEvent.setup();
    at('?event=e9');
    render(page(fresh({ anchor: '2026-10-15' }), { initialEvent: 'e9' }));
    await user.keyboard('{Escape}');
    expect(window.location.search).toBe('?date=2026-10-15');
    cleanup();
    const mine = PREVIEW_CALENDAR_PLAYER.events.find((e) => e.type === 'practice')!;
    at(`?event=${mine.id}`);
    render(page({ ...PREVIEW_CALENDAR_PLAYER, view: 'agenda', anchor: '2026-10-15' }, { initialEvent: mine.id }));
    await user.keyboard('{Escape}');
    expect(window.location.search).toBe('?view=agenda&date=2026-10-15');
  });

  it('on the phone it goes once the sheet’s own step is off the history', async () => {
    at('?event=e9');
    window.history.replaceState({ chSheet: 1 }, '', PATH + '?event=e9');
    const { rerender } = render(page(fresh(), { initialEvent: 'e9' }));
    await userEvent.setup().keyboard('{Escape}');
    // The step comes off: the entry under it still has the link.
    window.history.replaceState(null, '', PATH + '?event=e9');
    rerender(page(fresh()));
    await waitFor(() => expect(window.location.search).toBe(''));
  });

  it('stays closed while the bar still shows the link and the page’s own address no longer does', async () => {
    const user = userEvent.setup();
    const data = fresh();
    at('?event=e9');
    const { rerender } = render(page(data, { initialEvent: 'e9', address: 'event=e9' }));
    await user.keyboard('{Escape}');
    at('?event=e9');
    rerender(page(data, { initialEvent: 'e9', address: 'date=2026-10-15' }));
    await waitFor(() => expect(opened()).toBeNull());
  });

  it('takes the place of another open event, and a re-read then leaves the one opened since alone', async () => {
    const user = userEvent.setup();
    const { rerender } = render(page(fresh()));
    const block = (id: string) => document.querySelector<HTMLElement>(`.ch-wk [data-ev-id="${id}"]`)!;
    const other = [...document.querySelectorAll<HTMLElement>('.ch-wk .ch-ev[data-ev-id]')].find((n) => n.dataset.evId !== 'e9')!.dataset.evId!;
    await user.click(block(other));
    at('?event=e9');
    rerender(page(fresh(), { initialEvent: 'e9' }));
    await waitFor(() => expect(opened()).not.toBeNull());
    await user.click(block(other));
    expect(window.location.search).toBe('');
    rerender(page(fresh(), { initialEvent: 'e9' }));
    await waitFor(() => expect(opened()).toBeNull());
  });

  it('closing an event the page was opened on lets the address go too', async () => {
    const user = userEvent.setup();
    at('?view=day&date=2026-10-14&event=e9');
    render(page(fresh({ view: 'day' }), { initialEvent: 'e9' }));
    expect(window.location.search).toContain('event=e9');
    await user.keyboard('{Escape}');
    expect(window.location.search).toBe('?view=day');
  });

  it('Set up from calendar opens its form once: a reload shows the event alone', () => {
    at('?event=e9&setup=1');
    render(page(fresh(), { initialEvent: 'e9', initialSetUp: true }));
    expect(window.location.search).toBe('?event=e9');
  });

  it('says so each time an event is not there to open', async () => {
    const { rerender } = render(page(fresh()));
    for (const [n, id] of ['gone-1', 'gone-2'].entries()) {
      at(`?event=${id}`);
      rerender(page(fresh({ eventUnavailable: true }), { initialEvent: id }));
      await waitFor(() => expect(screen.getAllByText(/This event isn’t available/)).toHaveLength(n + 1));
      expect(window.location.search).toBe('');
    }
  });

  it('opens the new event form, and never takes away one being filled in', async () => {
    const user = userEvent.setup();
    const { rerender } = render(page(fresh()));
    at('?new=1&type=practice');
    rerender(page(fresh(), { initialNew: true, initialType: 'practice' }));
    const title = await screen.findByLabelText('Event title');
    expect(window.location.search).toBe('');
    await user.type(title, 'Bunker work');
    at('?new=1');
    rerender(page(fresh(), { initialNew: true }));
    await act(async () => {});
    expect(screen.getByLabelText<HTMLInputElement>('Event title').value).toBe('Bunker work');
  });
});

describe('what the page keeps', () => {
  it('a chosen player who has left the team filters nothing', () => {
    markAppRunning();
    const { unmount } = render(page(fresh()));
    const sub = document.querySelector('.ch-cal-sub')!.textContent;
    unmount();
    window.sessionStorage.setItem('ch:screen:calendar\u0000players', JSON.stringify(['left-the-team']));
    render(<RouteScope.Provider value="calendar">{page(fresh())}</RouteScope.Provider>);
    expect(document.querySelector('.ch-cal-sub')!.textContent).toBe(sub);
    expect(screen.queryByText(/for these players/)).toBeNull();
  });
});

describe('the date picker', () => {
  it('opens on the day on show, not the first square of the month', async () => {
    const user = userEvent.setup();
    render(page(fresh()));
    await user.click(screen.getByRole('button', { name: /Jump to a date/ }));
    expect(document.activeElement?.getAttribute('aria-label')).toBe('October 14, today');
  });
});

describe('replies that didn’t load', () => {
  it('are said above the week with the one Try again, and the list under it keeps only the words', () => {
    render(page(fresh({ rsvpError: true })));
    expect(within(document.querySelector<HTMLElement>('.ch-cal-notes')!).getByText(/Replies didn’t load/)).toBeTruthy();
    expect(within(document.querySelector<HTMLElement>('[data-ch-attention]')!).getByText(/Replies didn’t load/)).toBeTruthy();
    expect(screen.getAllByRole('button', { name: 'Try again' })).toHaveLength(1);
  });
});

describe('one view of the panel leads to the next', () => {
  it('the keyboard goes to the new title, and the new view starts at its top', async () => {
    const user = userEvent.setup();
    render(page(fresh(), { initialEvent: 'e1' }));
    const aside = panel();
    const key = await within(aside).findByRole('button', { name: /attendance/i });
    aside.scrollTop = 240;
    aside.dispatchEvent(new Event('scroll'));
    key.focus();
    await user.keyboard('{Enter}');
    await waitFor(() => expect(document.activeElement?.textContent).toBe('Attendance'));
    expect(document.activeElement?.closest('[inert]')).toBeNull();
    expect(aside.scrollTop).toBe(0);
    aside.querySelector<HTMLElement>('[data-ctl="CTL-P006-138"]')!.focus();
    await user.keyboard('{Enter}');
    await waitFor(() => expect(document.activeElement?.matches('.ch-in__title') && document.activeElement.textContent !== 'Attendance').toBe(true));
  });
});
