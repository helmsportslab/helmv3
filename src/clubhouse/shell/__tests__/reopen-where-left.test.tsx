/**
 * home-47 (Nick's pick, Dec 2026): a cold start of the iOS app goes on to the round in progress, or to the page left under 30 minutes
 * ago; never over a link, a notification or a touch, never twice in a launch, and never on the web.
 */
import { act, cleanup, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const at = vi.hoisted(() => ({ path: '/golf/dashboard', search: '', native: true, launch: undefined as string | undefined, hold: null as Promise<void> | null }));
const push = vi.hoisted(() => vi.fn());
vi.mock('next/navigation', () => {
  const router = { push };
  return { useRouter: () => router, usePathname: () => at.path, useSearchParams: () => new URLSearchParams(at.search) };
});
vi.mock('@/lib/utils/capacitor', () => ({ isNativeApp: () => at.native }));
vi.mock('@/lib/utils/push-registration', () => ({ PUSH_NAVIGATE_EVENT: 'helm:push-navigate' }));
vi.mock('@capacitor/app', () => ({
  App: {
    getLaunchUrl: async () => {
      await at.hold;
      return at.launch ? { url: at.launch } : undefined;
    },
  },
}));
vi.mock('../../lib/track', () => ({ chTrail: vi.fn(), chReport: vi.fn() }));

import type { GolfUserData } from '@/contexts/golf-user-context';
import { clearAllLocalDrafts } from '../../lib/use-local-draft';
import { keepPlace, lastPlace, placeWorthKeeping } from '../../lib/last-place';
import { ReopenWhereLeft } from '../ReopenWhereLeft';

const ROUND = '11111111-1111-4111-8111-111111111111';
const PLAYER: GolfUserData = { role: 'player', userId: 'u1', name: 'Eli Test', teamId: 't1', playerId: 'p1' };
const COACH: GolfUserData = { role: 'coach', userId: 'u2', name: 'Ann Test', teamId: 't1', coachId: 'c1' };
const inProgress = { id: ROUND, course: 'Test Links', hole: 7, toPar: 2, playerId: 'p1' };
const who = (u: GolfUserData) => ({ userId: u.userId, teamId: u.teamId ?? null });
const MIN = 60_000;

const go = (path: string, search = '') => {
  at.path = path;
  at.search = search;
  window.history.replaceState(null, '', path + (search ? `?${search}` : ''));
};
const open = async (u: GolfUserData, round: typeof inProgress | null = null) => {
  const view = render(<ReopenWhereLeft userData={u} round={round} />);
  await act(async () => {
    await vi.dynamicImportSettled();
    await new Promise((r) => setTimeout(r, 0));
  });
  return view;
};
/** What a cold start clears: the launch's own storage, not the device's. */
const coldStart = () => {
  cleanup();
  window.sessionStorage.clear();
  push.mockClear();
  go('/golf/dashboard');
};

beforeEach(() => {
  window.localStorage.clear();
  Object.assign(at, { native: true, launch: undefined, hold: null });
  coldStart();
});
afterEach(cleanup);

describe('reopening the app where they left it', () => {
  it('a player with a round in progress goes on to it, whatever page they left', async () => {
    keepPlace(who(PLAYER), '/golf/dashboard/calendar', '', Date.now());
    await open(PLAYER, inProgress);
    expect(push.mock.calls).toEqual([[`/golf/dashboard/rounds/continue/${ROUND}`]]);
  });

  it('otherwise the page they left under 30 minutes ago; after that, Home', async () => {
    keepPlace(who(COACH), '/golf/dashboard/messages', 'conversation=c9', Date.now() - 29 * MIN);
    await open(COACH);
    expect(push.mock.calls).toEqual([['/golf/dashboard/messages?conversation=c9']]);
    coldStart();
    keepPlace(who(COACH), '/golf/dashboard/messages', '', Date.now() - 31 * MIN);
    await open(COACH);
    expect(push).not.toHaveBeenCalled();
  });

  it('moves once a launch: Home opened again later stays Home', async () => {
    const view = await open(PLAYER, inProgress);
    expect(push).toHaveBeenCalledTimes(1);
    view.unmount();
    await open(PLAYER, inProgress);
    expect(push).toHaveBeenCalledTimes(1);
  });

  it('steps aside for the link that opened the app, a notification, or a touch', async () => {
    at.launch = 'https://helmsportslabs.com/golf/dashboard/calendar?event=e1';
    await open(PLAYER, inProgress);
    expect(push).not.toHaveBeenCalled();
    for (const type of ['helm:push-navigate', 'pointerdown']) {
      coldStart();
      let release = () => {};
      Object.assign(at, { launch: undefined, hold: new Promise<void>((r) => (release = r)) });
      await open(PLAYER, inProgress);
      window.dispatchEvent(new Event(type));
      await act(async () => {
        release();
        await new Promise((r) => setTimeout(r, 0));
      });
      expect(push, type).not.toHaveBeenCalled();
    }
  });

  it('does nothing on the web, offline, or when the app opened on another page', async () => {
    at.native = false;
    await open(PLAYER, inProgress);
    coldStart();
    at.native = true;
    const online = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    await open(PLAYER, inProgress);
    online.mockRestore();
    coldStart();
    go('/golf/dashboard/calendar');
    await open(PLAYER, inProgress);
    expect(push).not.toHaveBeenCalled();
  });

  it('keeps the page as they move, from when the app was left, and forgets it once they are Home', async () => {
    const view = await open(COACH);
    go('/golf/dashboard/roster');
    view.rerender(<ReopenWhereLeft userData={COACH} round={null} />);
    expect(lastPlace(who(COACH))).toBe('/golf/dashboard/roster');
    const hour = Date.now() + 60 * MIN;
    const clock = vi.spyOn(Date, 'now').mockReturnValue(hour);
    const hidden = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');
    document.dispatchEvent(new Event('visibilitychange'));
    expect(lastPlace(who(COACH), hour + 20 * MIN)).toBe('/golf/dashboard/roster');
    hidden.mockRestore();
    clock.mockRestore();
    go('/golf/dashboard');
    view.rerender(<ReopenWhereLeft userData={COACH} round={null} />);
    expect(lastPlace(who(COACH))).toBeNull();
  });
});

describe('the last place', () => {
  it('keeps which thing is open, never a form to open or a one-time key', () => {
    expect(placeWorthKeeping('/golf/dashboard/messages', 'conversation=c9&prefill=k1')).toBe('/golf/dashboard/messages?conversation=c9');
    expect(placeWorthKeeping('/golf/dashboard/calendar', 'new=1')).toBe('/golf/dashboard/calendar');
    for (const path of ['/golf/dashboard', '/golf/dashboard/', '/golf/login', `/golf/dashboard/rounds/continue/${ROUND}`, '/golf/dashboard/rounds/new', '/golf/dashboard/qualifiers/new', `/golf/dashboard/qualifiers/${ROUND}/edit`]) {
      expect(placeWorthKeeping(path, ''), path).toBeNull();
    }
  });

  it('is one person’s on one team, and goes at sign-out', () => {
    keepPlace(who(PLAYER), '/golf/dashboard/stats', '');
    expect(lastPlace(who(PLAYER))).toBe('/golf/dashboard/stats');
    expect(lastPlace(who(COACH))).toBeNull();
    expect(lastPlace({ userId: 'u1', teamId: 't2' })).toBeNull();
    clearAllLocalDrafts();
    expect(lastPlace(who(PLAYER))).toBeNull();
  });
});
