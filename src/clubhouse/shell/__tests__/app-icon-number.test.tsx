/** messages-18: the app takes the number off its icon once nothing is left to read, and never before. */
import { act, render } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const at = vi.hoisted(() => ({ native: true, left: 0 as number | null, badges: { messages: 0, notificationsUnread: 0, calendarNotifications: 0 } }));
const clear = vi.hoisted(() => vi.fn(async () => {}));
const ask = vi.hoisted(() => vi.fn());
vi.mock('@/contexts/notification-badge-context', () => ({ useNotificationBadges: () => at.badges }));
vi.mock('@/app/golf/actions/unified-notifications', () => ({ getAppIconNumber: ask }));
vi.mock('@/lib/utils/capacitor', () => ({ isNativeApp: () => at.native }));
vi.mock('@/lib/utils/push-registration', () => ({ clearDeliveredNotifications: clear }));

import { AppIconNumber } from '../AppIconNumber';

const none = { messages: 0, notificationsUnread: 0, calendarNotifications: 0 };
const settle = () => act(async () => { await Promise.resolve(); });

beforeEach(() => {
  at.native = true;
  at.left = 0;
  at.badges = none;
  clear.mockClear();
  ask.mockReset().mockImplementation(async () => at.left);
});

describe('AppIconNumber', () => {
  it('clears the icon when the last unread is read', async () => {
    at.badges = { ...none, messages: 1 };
    const { rerender } = render(<AppIconNumber />);
    await settle();
    expect(clear).not.toHaveBeenCalled();
    at.badges = none;
    rerender(<AppIconNumber key="read" />);
    await settle();
    expect(clear).toHaveBeenCalledTimes(1);
  });

  it('keeps it while another team has something unread, or the count is unknown', async () => {
    for (const left of [2, null]) {
      at.left = left;
      const { unmount } = render(<AppIconNumber />);
      await settle();
      unmount();
    }
    expect(clear).not.toHaveBeenCalled();
  });

  it('asks again when the app comes back to the front, and never in a browser', async () => {
    const { unmount } = render(<AppIconNumber />);
    await settle();
    document.dispatchEvent(new Event('visibilitychange'));
    await settle();
    expect(clear).toHaveBeenCalledTimes(2);
    unmount();
    at.native = false;
    render(<AppIconNumber />);
    await settle();
    expect(ask).toHaveBeenCalledTimes(2);
  });
});
