import { LazyMotion, domAnimation } from 'motion/react';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * EAR-C55: Mark all read clears the bell on screen at once and is written only when its Undo stops being offered (the
 * toast goes, the page is left), so Undo is the write never sent. EAR-C66 and EAR-C68: the bell's own hint, the fade at
 * its foot, and a spoken name that is the words on the card.
 */

vi.mock('../../lib/haptics', () => ({ haptic: vi.fn() }));
vi.mock('../../lib/track', () => ({ chReport: vi.fn(), chTrail: vi.fn(), chTagSession: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), prefetch: vi.fn() }), usePathname: () => '/golf/dashboard' }));
vi.mock('@/contexts/notification-badge-context', () => ({ useNotificationBadges: () => ({ notificationsUnread: 0, calendarNotifications: 0, refetch: vi.fn() }) }));
vi.mock('@/app/golf/actions/unified-notifications', () => ({ getUnifiedNotifications: vi.fn(), markNotificationRead: vi.fn(), markAllNotificationsRead: vi.fn() }));
vi.mock('@/app/golf/actions/team-switcher', () => ({ setActiveTeam: vi.fn() }));
vi.mock('../../lib/use-phone', async (orig) => ({ ...(await orig<object>()), useChPhone: () => false }));
const user = vi.hoisted(() => ({ teamId: 't-1' }));
vi.mock('@/contexts/golf-user-context', () => ({ useGolfUserOptional: () => ({ teamId: user.teamId, role: 'coach', coachTeams: [] }), useGolfUser: () => null }));

import type { UnifiedNotificationItem } from '@/app/golf/actions/unified-notifications-model';
import { labelMismatches } from '../../__tests__/label-in-name';
import { CH_TOAST_ACTION_MS, ToastProvider } from '../../ui/Toast';
import { Bell, BellSourceProvider, type ChBellApi } from '../Bell';
import { bellCards } from '../BellPane';

const item = (id: string, minutes: number, over: Partial<UnifiedNotificationItem> = {}): UnifiedNotificationItem => ({
  id,
  source: 'notifications',
  category: 'messages',
  title: `Item ${id}`,
  body: null,
  action_url: null,
  created_at: new Date(Date.UTC(2026, 10, 2, 12, 0) - minutes * 60000).toISOString(),
  read_at: null,
  ...over,
});
const FEED = [item('n1', 5), item('n2', 50, { category: 'events' }), item('n3', 500, { read_at: '2026-11-01T09:00:00.000Z' })];

const tree = (api: ChBellApi) => (
  <LazyMotion features={domAnimation}>
    <ToastProvider>
      <div className="ch-root" data-ui="clubhouse" data-motion="off">
        <div className="ch-app">
          <BellSourceProvider api={api}>
            <Bell />
          </BellSourceProvider>
        </div>
      </div>
    </ToastProvider>
  </LazyMotion>
);

function mount(over: Partial<ChBellApi> = {}, feed = FEED) {
  const api: ChBellApi = {
    unread: feed.filter((i) => !i.read_at).length,
    load: vi.fn(() => Promise.resolve({ success: true, data: { items: feed } })),
    markRead: vi.fn(() => Promise.resolve({ success: true })),
    markAll: vi.fn(() => Promise.resolve({ success: true })),
    refetchCount: vi.fn(),
    ...over,
  };
  return { api, ...render(tree(api)) };
}

const bell = () => document.querySelector<HTMLButtonElement>('.ch-app .ch-bell')!;
const panel = () => document.querySelector<HTMLElement>('.ch-gl-bell')!;
const unreadRows = () => document.querySelectorAll('.ch-bb__row[data-unread]').length;

async function openList() {
  fireEvent.click(bell());
  fireEvent.click(await within(await waitFor(() => panel())).findByRole('radio', { name: 'All' }));
  await within(panel()).findByRole('heading', { name: 'New' });
}
const markAll = () => fireEvent.click(within(panel()).getByRole('button', { name: 'Mark all read' }));
const wait = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));

beforeAll(() => bellCards.load());
beforeEach(() => {
  user.teamId = 't-1';
  vi.useFakeTimers({ shouldAdvanceTime: true });
});
afterEach(() => vi.useRealTimers());

describe('Mark all read', () => {
  it('Undo within its time puts every unread mark back and saves nothing', async () => {
    const { api } = mount();
    await openList();
    expect(unreadRows()).toBe(2);
    markAll();
    expect(unreadRows()).toBe(0);
    expect(bell().getAttribute('aria-label')).toBe('Notifications');
    await wait(CH_TOAST_ACTION_MS - 3000);
    expect(api.markAll).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: /^Undo/ }));
    expect(unreadRows()).toBe(2);
    expect(bell().getAttribute('aria-label')).toBe('Notifications, 2 unread');
    await wait(CH_TOAST_ACTION_MS * 2);
    expect(api.markAll).not.toHaveBeenCalled();
  });

  it('saves once when the time runs out, up to the newest one that was on screen', async () => {
    const { api } = mount();
    await openList();
    markAll();
    await wait(CH_TOAST_ACTION_MS + 1000);
    expect(api.markAll).toHaveBeenCalledTimes(1);
    expect(api.markAll).toHaveBeenCalledWith(FEED[0]!.created_at);
    expect(api.refetchCount).toHaveBeenCalled();
    expect(unreadRows()).toBe(0);
  });

  it('a list read again while Undo is up stays cleared, and one that arrives then stays unread', async () => {
    const feed = [...FEED];
    const { api } = mount({ load: vi.fn(() => Promise.resolve({ success: true, data: { items: [...feed] } })) });
    await openList();
    markAll();
    feed.unshift(item('n0', 0));
    fireEvent.keyDown(document, { key: 'Escape' });
    await openList();
    await waitFor(() => expect(unreadRows()).toBe(1));
    expect(api.markAll).not.toHaveBeenCalled();
  });

  it('leaving the page saves it at once, and only once', async () => {
    const { api, unmount } = mount();
    await openList();
    markAll();
    act(() => void window.dispatchEvent(new Event('pagehide')));
    expect(api.markAll).toHaveBeenCalledTimes(1);
    unmount();
    await wait(CH_TOAST_ACTION_MS * 2);
    expect(api.markAll).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['any page', false, true],
    ['a shot entry page, whose own requests stay as they are', true, false],
  ])('sent as the page closes, on %s', async (_n, entry, want) => {
    // An earlier test's close left its requests kept.
    window.dispatchEvent(new Event('pageshow'));
    const plain = window.fetch;
    let kept: boolean | null = null;
    mount({ markAll: vi.fn(async () => ((kept = window.fetch !== plain), { success: true })) });
    if (entry) document.querySelector('.ch-root')!.setAttribute('data-ch-entry', '');
    await openList();
    markAll();
    act(() => void window.dispatchEvent(new Event('pagehide')));
    expect(kept).toBe(want);
    window.dispatchEvent(new Event('pageshow'));
    expect(window.fetch).toBe(plain);
  });

  it('switching team saves it: the switch takes the toast away', async () => {
    const { api, rerender } = mount();
    await openList();
    markAll();
    user.teamId = 't-2';
    rerender(tree(api));
    expect(api.markAll).toHaveBeenCalledTimes(1);
  });

  it('a save that fails puts the unread marks back and says so', async () => {
    mount({ markAll: vi.fn(() => Promise.resolve({ success: false, error: 'nope' })) });
    await openList();
    markAll();
    await wait(CH_TOAST_ACTION_MS + 1000);
    expect(document.querySelector('[data-ch-code="CH-1001"]')).not.toBeNull();
    expect(unreadRows()).toBe(2);
  });
});

describe('the bell’s words and edges', () => {
  it('says what it draws: no spoken name leaves out the words shown', async () => {
    mount();
    await openList();
    expect(labelMismatches(panel())).toEqual([]);
    expect(within(panel()).getByRole('button', { name: /Go through 2/ }).classList.contains('ch-bb__brief')).toBe(true);
  });

  it('uses the app’s own hint, not the browser’s', () => {
    mount();
    expect(bell().hasAttribute('title')).toBe(false);
  });

  it('marks its list while more sits below, so the foot fades, and clears the mark at the end', async () => {
    mount();
    await openList();
    const view = panel().querySelector<HTMLElement>('.ch-bs__view--scroll')!;
    expect(view.dataset.end).toBeUndefined();
    Object.defineProperties(view, { scrollHeight: { value: 900 }, clientHeight: { value: 500 } });
    fireEvent.scroll(view);
    expect(view.dataset.end).toBe('true');
    view.scrollTop = 400;
    fireEvent.scroll(view);
    expect(view.dataset.end).toBeUndefined();
  });
});
