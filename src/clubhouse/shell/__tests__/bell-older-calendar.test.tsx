import { LazyMotion, domAnimation } from 'motion/react';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

/** SET-C66: "3 older calendar updates" lists them where the line stood; it used to open today's calendar. */

vi.mock('../../lib/haptics', () => ({ haptic: vi.fn() }));
vi.mock('../../lib/track', () => ({ chReport: vi.fn(), chTrail: vi.fn(), chTagSession: vi.fn() }));
const routerSpy = vi.hoisted(() => ({ push: vi.fn(), back: vi.fn(), refresh: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => routerSpy, usePathname: () => '/golf/dashboard' }));
vi.mock('@/contexts/notification-badge-context', () => ({ useNotificationBadges: () => ({ notificationsUnread: 0, calendarNotifications: 0, messages: 0, announcements: 0, tasks: 0, travel: 0, refetch: vi.fn() }) }));
vi.mock('@/app/golf/actions/unified-notifications', () => ({ getUnifiedNotifications: vi.fn(), markNotificationRead: vi.fn(), markAllNotificationsRead: vi.fn() }));
vi.mock('@/app/golf/actions/team-switcher', () => ({ setActiveTeam: vi.fn() }));
vi.mock('../../lib/use-phone', async (orig) => ({ ...(await orig<object>()), useChPhone: () => false }));
vi.mock('@/contexts/golf-user-context', () => ({ useGolfUserOptional: () => null, useGolfUser: () => null }));

import { composeFirstPage, composeOlderCalendarPage, type UnifiedNotificationItem } from '@/app/golf/actions/unified-notifications-model';
import { Bell, BellSourceProvider, type ChBellApi } from '../Bell';
import { bellCards } from '../BellPane';
import { ToastProvider } from '../../ui/Toast';

beforeAll(() => bellCards.load());
beforeEach(() => routerSpy.push.mockClear());

const old = (id: string): UnifiedNotificationItem => ({ id, source: 'golf_calendar_notifications', category: 'events', title: `Practice ${id} moved`, body: null, action_url: null, created_at: '2025-01-02T10:00:00Z', read_at: null });
const OLD = [old('a'), old('b'), old('c')];
const cutoffIso = '2025-06-01T00:00:00Z';

function openBell(loadOlder: ChBellApi['loadOlder']) {
  const api: ChBellApi = {
    unread: 0,
    load: vi.fn(async () => ({ success: true, data: { items: composeFirstPage({ notifications: [], calendar: [], staleCalendarCount: 3, limit: 30 }) } })),
    loadOlder,
    markRead: vi.fn(async () => ({ success: true })),
    markAll: vi.fn(async () => ({ success: true })),
    refetchCount: vi.fn(),
  };
  render(
    <LazyMotion features={domAnimation}>
      <ToastProvider>
        <div className="ch-root" data-ui="clubhouse">
          <BellSourceProvider api={api}>
            <Bell />
          </BellSourceProvider>
        </div>
      </ToastProvider>
    </LazyMotion>,
  );
}
const panel = () => screen.getByRole('dialog', { name: 'Notifications' });

describe('older calendar updates', () => {
  it('a tap lists them in place, a page at a time, and never leaves the bell', async () => {
    const u = userEvent.setup();
    const loadOlder = vi.fn(async (skip: number) => ({ success: true, data: { items: composeOlderCalendarPage({ calendar: OLD.slice(skip, skip + 2), total: 3, skip, cutoffIso }) } }));
    openBell(loadOlder);
    await u.click(screen.getByRole('button', { name: /Notifications/ }));
    await u.click(await within(panel()).findByRole('button', { name: /3 older calendar updates/ }));
    expect(await within(panel()).findByText('Practice a moved')).toBeTruthy();
    expect(within(panel()).getByText('Practice b moved')).toBeTruthy();
    await u.click(within(panel()).getByRole('button', { name: /1 older calendar update/ }));
    expect(await within(panel()).findByText('Practice c moved')).toBeTruthy();
    expect(loadOlder.mock.calls).toEqual([[0], [2]]);
    await waitFor(() => expect(within(panel()).queryByText(/older calendar update/)).toBeNull());
    expect(routerSpy.push).not.toHaveBeenCalled();
  });

  it('when they don’t load, the line says so and a tap asks again', async () => {
    const u = userEvent.setup();
    const loadOlder = vi.fn<NonNullable<ChBellApi['loadOlder']>>().mockResolvedValueOnce({ success: false, error: 'x' }).mockResolvedValueOnce({ success: true, data: { items: OLD } });
    openBell(loadOlder);
    await u.click(screen.getByRole('button', { name: /Notifications/ }));
    await u.click(await within(panel()).findByRole('button', { name: /3 older calendar updates/ }));
    expect(await within(panel()).findByText('They didn’t load. Tap to try again.')).toBeTruthy();
    await u.click(within(panel()).getByRole('button', { name: /3 older calendar updates/ }));
    expect(await within(panel()).findByText('Practice c moved')).toBeTruthy();
  });
});
