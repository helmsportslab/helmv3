import { LazyMotion, domAnimation } from 'motion/react';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * The phone bell's one-at-a-time sheet (docs/clubhouse/notifications, owner 2026-12-13), the phone's only notifications view:
 * the bell opens on the oldest unread card; Mark read and Keep until tomorrow move the run on; More opens the full view;
 * All shows the briefing list with Kept until tomorrow; the run ends on its ring.
 */

vi.mock('../../lib/haptics', () => ({ haptic: vi.fn() }));
vi.mock('../../lib/track', () => ({ chReport: vi.fn(), chTrail: vi.fn(), chTagSession: vi.fn() }));
const routerSpy = vi.hoisted(() => ({ push: vi.fn(), back: vi.fn(), refresh: vi.fn(), prefetch: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => routerSpy, usePathname: () => '/golf/dashboard' }));
vi.mock('@/contexts/notification-badge-context', () => ({ useNotificationBadges: () => ({ notificationsUnread: 3, calendarNotifications: 0, messages: 0, announcements: 0, tasks: 0, travel: 0, refetch: vi.fn() }) }));
vi.mock('@/app/golf/actions/unified-notifications', () => ({ getUnifiedNotifications: vi.fn(), markNotificationRead: vi.fn(), markAllNotificationsRead: vi.fn() }));
vi.mock('@/app/golf/actions/team-switcher', () => ({ setActiveTeam: vi.fn() }));
vi.mock('../../lib/use-phone', async (orig) => ({ ...(await orig<object>()), useChPhone: () => true }));
vi.mock('@/contexts/golf-user-context', () => ({ useGolfUserOptional: () => null, useGolfUser: () => null }));

import type { UnifiedNotificationItem } from '@/app/golf/actions/unified-notifications-model';
import { Bell, BellSourceProvider, type ChBellApi } from '../Bell';
import { KEPT_STORAGE_KEY } from '../bell-briefing';
import { ToastProvider } from '../../ui/Toast';

const now = Date.now();
const item = (id: string, category: UnifiedNotificationItem['category'], title: string, mins: number, preview?: UnifiedNotificationItem['preview']): UnifiedNotificationItem => ({
  id,
  source: 'notifications',
  category,
  title,
  body: null,
  action_url: '/golf/dashboard/messages',
  created_at: new Date(now - mins * 60000).toISOString(),
  read_at: null,
  preview,
});
const FEED = [
  item('n1', 'messages', 'Ava in Varsity', 9, { sender_id: 'u-ava', sender_name: 'Ava Lindqvist', thread_name: 'Varsity team', excerpt: 'Does the bus leave from Finley?' }),
  item('n2', 'pipeline', 'Sam Ortiz asked to join', 80, { sender_id: 'u-sam', sender_name: 'Sam Ortiz', grad_year: 2028, handicap: 4.2, scoring_avg: 74.1, school: 'Green Hope HS' }),
  item('n3', 'coachhelm', 'Jonah’s approach play has slipped', 140),
];

function openBell() {
  const api: ChBellApi = {
    unread: 3,
    load: vi.fn(() => Promise.resolve({ success: true, data: { items: FEED } })),
    markRead: vi.fn(() => Promise.resolve({ success: true })),
    markAll: vi.fn(() => Promise.resolve({ success: true })),
    refetchCount: vi.fn(),
  };
  render(
    <LazyMotion features={domAnimation}>
      <ToastProvider>
        <div className="ch-root" data-ui="clubhouse" data-motion="off">
          <BellSourceProvider api={api}>
            <Bell />
          </BellSourceProvider>
        </div>
      </ToastProvider>
    </LazyMotion>,
  );
  return api;
}

const sheet = () => document.querySelector<HTMLElement>('.ch-bst')!;

beforeEach(() => {
  localStorage.clear();
  vi.useRealTimers();
});
afterEach(() => vi.clearAllMocks());

describe('the one-at-a-time bell sheet', () => {
  it('opens on the oldest unread card, and Mark read moves the run on and writes the read', async () => {
    const u = userEvent.setup();
    const api = openBell();
    await u.click(screen.getByRole('button', { name: /Notifications, 3 unread/ }));
    const s = sheet();
    await within(s).findByRole('heading', { name: 'Jonah’s approach play has slipped' });
    expect(within(s).getByText('1 of 3')).toBeTruthy();
    await u.click(within(s).getByRole('button', { name: 'Mark read' }));
    await within(s).findByRole('heading', { name: 'Sam Ortiz asked to join' });
    expect(within(s).getByText('2 of 3')).toBeTruthy();
    expect(within(s).getByText('Class of 2028 · 4.2 handicap · 74.1 avg')).toBeTruthy();
    await waitFor(() => expect(api.markRead).toHaveBeenCalledWith(expect.objectContaining({ id: 'n3' })), { timeout: 3000 });
  });

  it('keeps a card until tomorrow on this device, and lists it under Kept until tomorrow', async () => {
    const u = userEvent.setup();
    const api = openBell();
    await u.click(screen.getByRole('button', { name: /Notifications, 3 unread/ }));
    const s = sheet();
    await within(s).findByRole('heading', { name: 'Jonah’s approach play has slipped' });
    await u.click(within(s).getByRole('button', { name: 'Keep until tomorrow' }));
    await within(s).findByText('2 of 3');
    expect(Object.keys(JSON.parse(localStorage.getItem(KEPT_STORAGE_KEY) ?? '{}'))).toEqual(['notifications:n3']);
    expect(api.markRead).not.toHaveBeenCalled();
    await u.click(within(s).getByRole('button', { name: 'All' }));
    await within(s).findByRole('heading', { name: 'Kept until tomorrow' });
    expect(within(s).getByRole('button', { name: /2 ?unread.*Go through 2/ })).toBeTruthy();
  });

  it('More opens the full view as a dialog, and Close returns to More', async () => {
    const u = userEvent.setup();
    openBell();
    await u.click(screen.getByRole('button', { name: /Notifications, 3 unread/ }));
    const s = sheet();
    await within(s).findByRole('heading', { name: 'Jonah’s approach play has slipped' });
    await u.click(within(s).getByRole('button', { name: 'More' }));
    const full = await within(s).findByRole('dialog', { name: 'CoachHelm AI. Jonah’s approach play has slipped' });
    expect(within(full).getByRole('button', { name: 'Tomorrow' })).toBeTruthy();
    await u.click(within(full).getByRole('button', { name: 'Close' }));
    await waitFor(() => expect(within(s).queryByRole('dialog', { name: /CoachHelm AI\./ })).toBeNull());
  });

  it('ends on the ring once every card is handled', async () => {
    const u = userEvent.setup();
    openBell();
    await u.click(screen.getByRole('button', { name: /Notifications, 3 unread/ }));
    const s = sheet();
    await within(s).findByRole('heading', { name: 'Jonah’s approach play has slipped' });
    for (const next of ['2 of 3', '3 of 3', 'Done']) {
      await u.click(within(s).getAllByRole('button', { name: 'Mark read' })[0]!);
      await within(s).findByText(next, {}, { timeout: 2000 });
    }
    await within(s).findByRole('heading', { name: 'All clear' });
    expect(within(s).getByText('3 marked read')).toBeTruthy();
    expect(within(s).getByRole('button', { name: 'Back to the list' })).toBeTruthy();
  });
});

describe('a drag that catches it on the way home (ALL-C18)', () => {
  /** What the eye sees: jsdom runs no transition, so the computed matrix is given. */
  const standsAt = (el: Element, x: number, y: number) => {
    const real = window.getComputedStyle.bind(window);
    vi.spyOn(window, 'getComputedStyle').mockImplementation((node, pseudo) =>
      node === el ? ({ transform: `matrix(1, 0, 0, 1, ${x}, ${y})`, translate: 'none' } as CSSStyleDeclaration) : real(node, pseudo),
    );
  };
  afterEach(() => vi.restoreAllMocks());

  it('takes the card from where it is, not from its place', async () => {
    const u = userEvent.setup();
    openBell();
    await u.click(screen.getByRole('button', { name: /Notifications, 3 unread/ }));
    await within(sheet()).findByRole('heading', { name: 'Jonah’s approach play has slipped' });
    const card = document.querySelector<HTMLElement>('.ch-bf-card:not([data-hidden])')!;
    standsAt(card, 80, 0);
    fireEvent.pointerDown(card, { pointerId: 1, clientX: 100, clientY: 300 });
    fireEvent.pointerMove(window, { pointerId: 1, clientX: 107, clientY: 300 });
    expect(card.style.transform).toContain('translateX(87px)');
    fireEvent.pointerMove(window, { pointerId: 1, clientX: 60, clientY: 300 });
    expect(card.style.transform).toContain('translateX(40px)');
    fireEvent.pointerCancel(window, { pointerId: 1 });
    expect(card.style.transform).toBe('');
  });

  it('takes the full view from where it is', async () => {
    const u = userEvent.setup();
    openBell();
    await u.click(screen.getByRole('button', { name: /Notifications, 3 unread/ }));
    await within(sheet()).findByRole('heading', { name: 'Jonah’s approach play has slipped' });
    await u.click(within(sheet()).getByRole('button', { name: /^More/ }));
    const view = await waitFor(() => {
      const open = document.querySelector<HTMLElement>('.ch-bf-x[data-phase="open"] .ch-bf-x__panel');
      expect(open).not.toBeNull();
      return open!;
    });
    standsAt(view, 0, 80);
    fireEvent.pointerDown(view, { pointerId: 1, clientX: 100, clientY: 300 });
    fireEvent.pointerMove(window, { pointerId: 1, clientX: 100, clientY: 308 });
    expect(view.style.transform).toContain('translateY(88px)');
    fireEvent.pointerCancel(window, { pointerId: 1 });
    expect(view.style.transform).toBe('');
  });
});
