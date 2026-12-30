import { LazyMotion, domAnimation } from 'motion/react';
import { act, render, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * The bell's honest states: a refresh that fails over an older list says so and can be tried again, a page of read items
 * with older unread behind it never says "Nothing new", and the loading shape is the view that is coming.
 */

vi.mock('../../lib/haptics', () => ({ haptic: vi.fn() }));
vi.mock('../../lib/track', () => ({ chReport: vi.fn(), chTrail: vi.fn(), chTagSession: vi.fn(), chSignal: vi.fn() }));
const routerSpy = vi.hoisted(() => ({ push: vi.fn(), back: vi.fn(), refresh: vi.fn(), prefetch: vi.fn(), replace: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => routerSpy, usePathname: () => '/golf/dashboard' }));
vi.mock('@/contexts/notification-badge-context', () => ({ useNotificationBadges: () => ({ notificationsUnread: 0, calendarNotifications: 0, messages: 0, announcements: 0, tasks: 0, travel: 0, refetch: vi.fn() }) }));
vi.mock('@/app/golf/actions/unified-notifications', () => ({ getUnifiedNotifications: vi.fn(), markNotificationRead: vi.fn(), markAllNotificationsRead: vi.fn() }));
vi.mock('@/app/golf/actions/team-switcher', () => ({ setActiveTeam: vi.fn() }));
vi.mock('../../lib/use-phone', async (orig) => ({ ...(await orig<object>()), useChPhone: () => false }));
vi.mock('@/contexts/golf-user-context', () => ({ useGolfUserOptional: () => null, useGolfUser: () => null }));

import type { UnifiedNotificationItem } from '@/app/golf/actions/unified-notifications-model';
import { Bell, BellSourceProvider, type ChBellApi } from '../Bell';
import { KEPT_STORAGE_KEY, keepUntilTomorrow } from '../bell-briefing';
import { ToastProvider } from '../../ui/Toast';

const now = Date.now();
const item = (id: string, read: boolean): UnifiedNotificationItem => ({
  id,
  source: 'notifications',
  category: 'events',
  title: `Item ${id}`,
  body: null,
  action_url: '/golf/dashboard/calendar',
  created_at: new Date(now - Number(id.slice(1)) * 60000).toISOString(),
  read_at: read ? new Date(now).toISOString() : null,
});
const READ_PAGE = Array.from({ length: 30 }, (_, i) => item(`n${i + 1}`, true));
type Answer = Awaited<ReturnType<ChBellApi['load']>>;
const ok = (items: UnifiedNotificationItem[]): Answer => ({ success: true, data: { items } });

function mount(load: ChBellApi['load'], unread: number, chats = 0) {
  const api: ChBellApi = { unread, chats, load, markRead: vi.fn(async () => ({ success: true })), markAll: vi.fn(async () => ({ success: true })), refetchCount: vi.fn() };
  render(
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
    </LazyMotion>,
  );
  return api;
}
const bell = () => document.querySelector<HTMLButtonElement>('.ch-app .ch-bell')!;
const panel = () => document.querySelector<HTMLElement>('.ch-gl-bell')!;
async function openBell(u: ReturnType<typeof userEvent.setup>) {
  await u.click(bell());
  await waitFor(() => expect(panel()).toBeTruthy());
}

beforeEach(() => localStorage.clear());
afterEach(() => vi.clearAllMocks());

describe('the bell’s honest states', () => {
  it.each([
    ['one at a time', [item('n1', false)], 1],
    ['the list', [item('n1', true)], 0],
  ])('a refresh that fails over an older feed says so above %s, and Try again reads it again', async (_view, feed, unread) => {
    const load = vi.fn<ChBellApi['load']>().mockResolvedValueOnce(ok(feed));
    mount(load, unread);
    const u = userEvent.setup();
    await openBell(u);
    await within(panel()).findAllByText('Item n1');
    expect(within(panel()).queryByRole('alert')).toBeNull();
    await u.keyboard('{Escape}');
    await waitFor(() => expect(panel()).toBeNull());

    load.mockResolvedValue({ success: false, error: 'down' });
    await openBell(u);
    const note = await within(panel()).findByRole('alert');
    expect(note.textContent).toMatch(/The latest didn’t load/);
    expect(within(panel()).getAllByText('Item n1').length).toBeGreaterThan(0);

    load.mockResolvedValue(ok(feed));
    const asked = load.mock.calls.length;
    await u.click(within(note).getByRole('button', { name: /Try again/ }));
    expect(load.mock.calls.length).toBe(asked + 1);
    await waitFor(() => expect(within(panel()).queryByRole('alert')).toBeNull());
  });

  it('CH-1307 a page of read items with older unread behind it never says Nothing new', async () => {
    mount(vi.fn(async () => ok(READ_PAGE)), 4);
    await openBell(userEvent.setup());
    expect(await within(panel()).findByRole('heading', { name: '4 older unread' })).toBeTruthy();
    expect(within(panel()).queryByText(/Nothing new/)).toBeNull();
    expect(panel().querySelectorAll('[data-ch-code="CH-1307"]')).toHaveLength(1);
    expect(within(panel()).getByRole('button', { name: 'Mark all read' })).toBeTruthy();
  });

  it('a new arrival on an older read page is never called older, while it loads or if that fails', async () => {
    const load = vi.fn<ChBellApi['load']>().mockResolvedValueOnce(ok(READ_PAGE));
    mount(load, 1);
    const u = userEvent.setup();
    await openBell(u);
    await within(panel()).findByRole('heading', { name: '1 older unread' });
    await u.keyboard('{Escape}');
    await waitFor(() => expect(panel()).toBeNull());
    let answer: (a: Answer) => void = () => {};
    load.mockImplementation(() => new Promise<Answer>((r) => (answer = r)));
    await openBell(u);
    expect(await within(panel()).findByRole('heading', { name: 'Everything here is read' })).toBeTruthy();
    expect(within(panel()).queryByText(/older unread|Nothing new/)).toBeNull();
    await act(async () => answer({ success: false, error: 'down' }));
    await within(panel()).findByRole('alert');
    expect(within(panel()).queryByText(/older unread|Nothing new/)).toBeNull();
  });

  it('after a Try again that works, focus is on the card, so the keys still act', async () => {
    const feed = [item('n1', false)];
    const load = vi.fn<ChBellApi['load']>().mockResolvedValueOnce(ok(feed));
    const api = mount(load, 1);
    const u = userEvent.setup();
    await openBell(u);
    await within(panel()).findAllByText('Item n1');
    await u.keyboard('{Escape}');
    await waitFor(() => expect(panel()).toBeNull());
    load.mockResolvedValue({ success: false, error: 'down' });
    await openBell(u);
    const note = await within(panel()).findByRole('alert');
    load.mockResolvedValue(ok(feed));
    await u.click(within(note).getByRole('button', { name: /Try again/ }));
    await waitFor(() => expect(within(panel()).queryByRole('alert')).toBeNull());
    await waitFor(() => expect(panel().contains(document.activeElement)).toBe(true));
    await u.keyboard('{ArrowLeft}');
    await waitFor(() => expect(api.markRead).toHaveBeenCalledTimes(1), { timeout: 3000 });
  });

  it('with only kept items left it says where they are, not Nothing new twice', async () => {
    const kept = item('n1', false);
    localStorage.setItem(KEPT_STORAGE_KEY, JSON.stringify({ 'notifications:n1': keepUntilTomorrow() }));
    mount(vi.fn(async () => ok([kept])), 1);
    await openBell(userEvent.setup());
    expect(await within(panel()).findByText('What you kept is below.')).toBeTruthy();
    expect(within(panel()).getAllByText(/Nothing new/)).toHaveLength(1);
  });

  it.each([
    ['cards while something is unread', 2, 0, 'card'],
    ['cards when only chat messages are new', 0, 1, 'card'],
    ['a list when nothing is', 0, 0, 'list'],
  ])('CH-1401 loads as %s', async (_name, unread, chats, shape) => {
    let answer: (a: Answer) => void = () => {};
    mount(vi.fn(() => new Promise<Answer>((r) => (answer = r))), unread, chats);
    await openBell(userEvent.setup());
    await waitFor(() => expect(panel().querySelector('[data-ch-code="CH-1401"]')?.getAttribute('data-shape')).toBe(shape));
    await act(async () => answer(ok([])));
  });
});
