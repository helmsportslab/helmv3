import { render } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * The iPhone app's shell follows the signed-in person (native premium pass, 2026-12-16): quick actions for their role,
 * the icon's badge for their unread messages. Each sent once per change; nothing at all on a build without the bridge.
 */
const shell = vi.hoisted(() => ({
  caps: new Set<string>(),
  setQuickActions: vi.fn(async () => true),
  setAppBadge: vi.fn(async () => true),
}));
vi.mock('@/lib/native/helm-shell', () => ({
  hasShellCapability: (c: string) => shell.caps.has(c),
  setQuickActions: shell.setQuickActions,
  setAppBadge: shell.setAppBadge,
}));
const badges = vi.hoisted(() => ({ value: { messages: 0 } as { messages: number } }));
vi.mock('@/contexts/notification-badge-context', () => ({ useNotificationBadges: () => badges.value }));

import { NativeShellSync } from '../NativeShellSync';
import { appBadgeCount, CH_QUICK_ACTIONS, quickActionsFor } from '../../lib/native-shell';

beforeEach(() => {
  shell.caps = new Set(['quickActionsV1', 'badgeV1']);
  shell.setQuickActions.mockClear();
  shell.setAppBadge.mockClear();
  badges.value = { messages: 0 };
});

describe('quick actions by role', () => {
  it('four each, the role’s own screens, every route a /golf/ path native will open', () => {
    for (const role of ['player', 'coach'] as const) {
      const items = CH_QUICK_ACTIONS[role];
      expect(items).toHaveLength(4);
      for (const i of items) {
        expect(i.route).toMatch(/^\/golf\/dashboard(\/[a-z-]+)*$/);
        expect(i.title.length).toBeLessThanOrEqual(40);
        expect(i.symbol).toMatch(/^[a-z0-9.]+$/);
      }
    }
    expect(quickActionsFor('player')[0]!.route).toBe('/golf/dashboard/rounds/new');
    expect(quickActionsFor('coach')[0]!.route).toBe('/golf/dashboard/live');
    expect(quickActionsFor('admin')).toEqual([]);
  });

  it('the badge is unread messages only, a whole count, never negative', () => {
    expect(appBadgeCount({ messages: 3 })).toBe(3);
    expect(appBadgeCount({ messages: -1 })).toBe(0);
    expect(appBadgeCount({ messages: Number.NaN })).toBe(0);
    expect(appBadgeCount({ messages: 2.6 })).toBe(2);
  });
});

describe('NativeShellSync', () => {
  it('sets the role’s quick actions once, and again only when the role changes', () => {
    const { rerender } = render(<NativeShellSync personRole="player" />);
    rerender(<NativeShellSync personRole="player" />);
    expect(shell.setQuickActions).toHaveBeenCalledTimes(1);
    expect(shell.setQuickActions).toHaveBeenLastCalledWith(CH_QUICK_ACTIONS.player);
    rerender(<NativeShellSync personRole="coach" />);
    expect(shell.setQuickActions).toHaveBeenCalledTimes(2);
    expect(shell.setQuickActions).toHaveBeenLastCalledWith(CH_QUICK_ACTIONS.coach);
  });

  it('sends the badge on every change of the unread count, and not again for the same number', () => {
    const { rerender } = render(<NativeShellSync personRole="player" />);
    expect(shell.setAppBadge).toHaveBeenLastCalledWith(0);
    badges.value = { messages: 4 };
    rerender(<NativeShellSync personRole="player" />);
    badges.value = { messages: 4 };
    rerender(<NativeShellSync personRole="player" />);
    expect(shell.setAppBadge.mock.calls.map((c) => (c as unknown[])[0])).toEqual([0, 4]);
  });

  it('a build without the bridge gets nothing', () => {
    shell.caps = new Set();
    badges.value = { messages: 2 };
    render(<NativeShellSync personRole="coach" />);
    expect(shell.setQuickActions).not.toHaveBeenCalled();
    expect(shell.setAppBadge).not.toHaveBeenCalled();
  });
});
