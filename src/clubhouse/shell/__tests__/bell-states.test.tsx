import { LazyMotion, domAnimation } from 'motion/react';
import { act, render, waitFor, within } from '@testing-library/react';
import { useState, type ReactNode } from 'react';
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
  wrap(
    <BellSourceProvider api={api}>
      <Bell />
    </BellSourceProvider>,
  );
  return api;
}
function wrap(ui: ReactNode) {
  render(
    <LazyMotion features={domAnimation}>
      <ToastProvider>
        <div className="ch-root" data-ui="clubhouse" data-motion="off">
          <div className="ch-app">
            {ui}
          </div>
        </div>
      </ToastProvider>
    </LazyMotion>,
  );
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

  /** A server that holds `rows` and answers as the app's own read does: the newest 30, or up to 100 before a time. */
  const server = (rows: UnifiedNotificationItem[]) =>
    vi.fn<ChBellApi['load']>(async (before) => ok(before ? rows.filter((r) => Date.parse(r.created_at) < Date.parse(before)).slice(0, 100) : rows.slice(0, 30)));

  it('CH-1307 older unread can be shown, reached and cleared one by one, and stay through a refresh', async () => {
    const rows = Array.from({ length: 160 }, (_, i) => item(`n${i + 1}`, i !== 39 && i !== 149));
    const load = server(rows);
    const api = mount(load, 2);
    const u = userEvent.setup();
    await openBell(u);
    await within(panel()).findByRole('heading', { name: '2 older unread' });
    await u.click(within(panel()).getByRole('button', { name: 'Show them' }));
    const row = (await within(panel()).findByText('Item n40')).closest('button')!;
    expect(within(panel()).getByText('Item n150')).toBeTruthy();
    expect(within(panel()).queryByText(/older unread/)).toBeNull();
    expect(within(panel()).getAllByRole('button', { name: 'Mark read' })).toHaveLength(2);
    // Rows that are read already are not brought in, and focus goes to the first one shown.
    expect(within(panel()).queryByText('Item n41')).toBeNull();
    await waitFor(() => expect(document.activeElement).toBe(row));
    await u.click(within(panel()).getAllByRole('button', { name: 'Mark read' })[0]!);
    await waitFor(() => expect(api.markRead).toHaveBeenCalledWith(expect.objectContaining({ id: 'n40' })), { timeout: 3000 });
    expect(within(panel()).getByText('Item n150')).toBeTruthy();
  });

  it('CH-1307 older rows shown stay when the badge changes and the feed is read again', async () => {
    const rows = Array.from({ length: 40 }, (_, i) => item(`n${i + 1}`, i < 38));
    let unread = 2;
    let bump: () => void = () => {};
    const base = server(rows);
    function Live() {
      const [, set] = useState(0);
      bump = () => set((n) => n + 1);
      const load: ChBellApi['load'] = (before) => base(before);
      return (
        <BellSourceProvider api={{ unread, load, markRead: vi.fn(async () => ({ success: true })), markAll: vi.fn(async () => ({ success: true })), refetchCount: vi.fn() }}>
          <Bell />
        </BellSourceProvider>
      );
    }
    wrap(<Live />);
    const u = userEvent.setup();
    await openBell(u);
    await u.click(await within(panel()).findByRole('button', { name: 'Show them' }));
    await within(panel()).findByText('Item n40');
    const asked = base.mock.calls.length;
    unread = 1;
    rows[38] = { ...rows[38]!, read_at: new Date(now).toISOString() };
    await act(async () => bump());
    await waitFor(() => expect(base.mock.calls.length).toBeGreaterThan(asked));
    expect(within(panel()).getByText('Item n40')).toBeTruthy();
    expect(within(panel()).queryByText(/older unread/)).toBeNull();
    await u.keyboard('{Escape}');
    await waitFor(() => expect(panel()).toBeNull());
    await openBell(u);
    expect(await within(panel()).findByRole('heading', { name: '1 older unread' })).toBeTruthy();
  });

  it('CH-1307 older ones that don’t load say so, and Try again shows them', async () => {
    const rows = Array.from({ length: 31 }, (_, i) => item(`n${i + 1}`, i < 30));
    const good = server(rows);
    let down = true;
    mount(vi.fn<ChBellApi['load']>(async (before) => (before && down ? { success: false, error: 'down' } : good(before))), 1);
    const u = userEvent.setup();
    await openBell(u);
    await u.click(await within(panel()).findByRole('button', { name: 'Show it' }));
    const note = await within(panel()).findByRole('alert');
    expect(note.textContent).toMatch(/Older notifications didn’t load/);
    await waitFor(() => expect(panel().contains(document.activeElement)).toBe(true));
    down = false;
    await u.click(within(note).getByRole('button', { name: /Try again/ }));
    expect(await within(panel()).findByText('Item n31')).toBeTruthy();
  });

  it('CH-1307 older ones the feed no longer has keep the way to clear them, and nothing to tap in vain', async () => {
    mount(server(READ_PAGE), 3);
    const u = userEvent.setup();
    await openBell(u);
    await u.click(await within(panel()).findByRole('button', { name: 'Show them' }));
    await waitFor(() => expect(within(panel()).queryByRole('button', { name: /Show them|Loading/ })).toBeNull());
    expect(within(panel()).getByRole('heading', { name: '3 older unread' })).toBeTruthy();
    expect(within(panel()).getByRole('button', { name: 'Mark all read' })).toBeTruthy();
    await waitFor(() => expect(panel().contains(document.activeElement)).toBe(true));
  });

  it('the end of the cards never says All clear while older ones are unread', async () => {
    const rows = Array.from({ length: 31 }, (_, i) => item(`n${i + 1}`, i > 0 && i < 30));
    mount(server(rows), 2);
    const u = userEvent.setup();
    await openBell(u);
    await within(panel()).findAllByText('Item n1');
    await u.keyboard('{ArrowLeft}');
    expect(await within(panel()).findByText(/1 older unread is still waiting/, {}, { timeout: 3000 })).toBeTruthy();
    expect(within(panel()).queryByText(/All clear|Nothing else needs you/)).toBeNull();
  });

  /** The bell with a badge that moves, as the live one's does: each change hands it a new `load`, which reads again. */
  function mountLive(first: number, load: () => ChBellApi['load']) {
    const live = { unread: first, bump: () => {} };
    const markAll = vi.fn<ChBellApi['markAll']>(async () => ({ success: true }));
    function Live() {
      const [, set] = useState(0);
      live.bump = () => set((n) => n + 1);
      const now = load();
      return (
        <BellSourceProvider api={{ unread: live.unread, load: (before) => now(before), markRead: vi.fn(async () => ({ success: true })), markAll, refetchCount: vi.fn() }}>
          <Bell />
        </BellSourceProvider>
      );
    }
    wrap(<Live />);
    return Object.assign(live, { markAll });
  }

  it('the end of the cards keeps naming older unread while the badge catches up, and if that read fails', async () => {
    const rows = Array.from({ length: 31 }, (_, i) => item(`n${i + 1}`, i > 0 && i < 30));
    let load: ChBellApi['load'] = server(rows);
    const live = mountLive(2, () => load);
    const u = userEvent.setup();
    await openBell(u);
    await within(panel()).findAllByText('Item n1');
    await u.keyboard('{ArrowLeft}');
    await within(panel()).findByText(/1 older unread is still waiting/, {}, { timeout: 3000 });
    let answer: (a: Answer) => void = () => {};
    load = () => new Promise<Answer>((r) => (answer = r));
    live.unread = 1;
    await act(async () => live.bump());
    expect(within(panel()).getByText(/1 older unread is still waiting/)).toBeTruthy();
    await act(async () => answer({ success: false, error: 'down' }));
    expect(within(panel()).getByText(/1 older unread is still waiting/)).toBeTruthy();
    expect(within(panel()).queryByText(/All clear/)).toBeNull();
  });

  it('an older row kept until tomorrow is still kept when it is shown again', async () => {
    const rows = Array.from({ length: 31 }, (_, i) => item(`n${i + 1}`, i < 30));
    mount(server(rows), 1);
    const u = userEvent.setup();
    await openBell(u);
    await u.click(await within(panel()).findByRole('button', { name: 'Show it' }));
    await within(panel()).findByText('Item n31');
    await u.click(within(panel()).getByRole('button', { name: /Go through 1/ }));
    await u.click(await within(panel()).findByRole('button', { name: 'Keep until tomorrow' }));
    await within(panel()).findByText('Done for now', {}, { timeout: 3000 });
    await u.keyboard('{Escape}');
    await waitFor(() => expect(panel()).toBeNull());
    await openBell(u);
    await u.click(await within(panel()).findByRole('button', { name: 'Show it' }));
    await within(panel()).findByText('Item n31');
    expect(within(panel()).getByRole('heading', { name: 'Kept until tomorrow' })).toBeTruthy();
  });

  it('Mark all read while older ones are loading leaves none of them behind as unread', async () => {
    const rows = Array.from({ length: 31 }, (_, i) => item(`n${i + 1}`, i < 30));
    const base = server(rows);
    let answer: () => void = () => {};
    mount(vi.fn<ChBellApi['load']>((before) => (before ? new Promise((r) => (answer = () => void base(before).then(r))) : base())), 1);
    const u = userEvent.setup();
    await openBell(u);
    await u.click(await within(panel()).findByRole('button', { name: 'Show it' }));
    await u.click(within(panel()).getByRole('button', { name: 'Mark all read' }));
    await act(async () => answer());
    expect(within(panel()).queryByText('Item n31')).toBeNull();
    expect(within(panel()).queryByRole('button', { name: 'Mark read' })).toBeNull();
  });

  it('coming back to the list from the cards does not jump to the older rows', async () => {
    const rows = Array.from({ length: 31 }, (_, i) => item(`n${i + 1}`, i < 30));
    mount(server(rows), 1);
    const u = userEvent.setup();
    await openBell(u);
    await u.click(await within(panel()).findByRole('button', { name: 'Show it' }));
    const row = (await within(panel()).findByText('Item n31')).closest('button')!;
    await waitFor(() => expect(document.activeElement).toBe(row));
    await u.click(within(panel()).getByRole('radio', { name: 'One at a time' }));
    await u.click(within(panel()).getByRole('radio', { name: 'All' }));
    await within(panel()).findByText('Item n31');
    expect(document.activeElement).not.toBe(within(panel()).getByText('Item n31').closest('button'));
  });

  it('CH-1307 the feed’s own count finds older unread on a page an expired receipt left short', async () => {
    mount(vi.fn(async () => ({ success: true, data: { items: READ_PAGE.slice(1), unreadCount: 2 } })), 2);
    await openBell(userEvent.setup());
    expect(await within(panel()).findByRole('heading', { name: '2 older unread' })).toBeTruthy();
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
