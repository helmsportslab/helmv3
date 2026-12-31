import { LazyMotion, domAnimation } from 'motion/react';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { useState } from 'react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeAll, beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest';

/** Shell: every numbered state in docs/clubhouse/catalog/shell.md, found by its number. */

const hapticSpy = vi.hoisted(() => vi.fn());
vi.mock('../lib/haptics', () => ({ haptic: hapticSpy }));
vi.mock('../lib/track', () => ({ chReport: vi.fn(), chTrail: vi.fn(), chTagSession: vi.fn() }));
const routerSpy = vi.hoisted(() => ({ push: vi.fn(), back: vi.fn(), replace: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => routerSpy, useSearchParams: () => new URLSearchParams(), usePathname: () => '/golf/dashboard' }));
vi.mock('../lib/fonts', () => ({ clubhouseFontVariables: '' }));
vi.mock('@/hooks/golf/use-appearance-preferences', () => ({ useAppearancePreferences: () => ({ showAnimations: true, updatePreferences: vi.fn() }) }));
const logServer = vi.hoisted(() => vi.fn());
vi.mock('../lib/track-server', () => ({ chLogServer: logServer }));
const supabaseTables = vi.hoisted(() => ({ current: {} as Record<string, { data?: unknown; error?: unknown; count?: number }> }));
vi.mock('@/lib/supabase/server', () => ({
  createClient: async () => ({
    from: (table: string) => {
      const res = { data: null, error: null, count: null, ...supabaseTables.current[table] };
      const chain: Record<string, unknown> = {};
      for (const k of ['select', 'eq', 'neq', 'gte', 'is', 'lt', 'or', 'order', 'limit', 'in']) chain[k] = () => chain;
      chain.maybeSingle = () => Promise.resolve(res);
      chain.then = (ok: (v: unknown) => unknown, bad?: (e: unknown) => unknown) => Promise.resolve(res).then(ok, bad);
      return chain;
    },
  }),
}));
const badgeState = vi.hoisted(() => ({ messages: 0, announcements: 0, tasks: 0, travel: 0 }));
vi.mock('@/contexts/notification-badge-context', () => ({ useNotificationBadges: () => ({ notificationsUnread: 0, calendarNotifications: 0, ...badgeState, refetch: vi.fn() }) }));
vi.mock('@/app/golf/actions/unified-notifications', () => ({ getUnifiedNotifications: vi.fn(), markNotificationRead: vi.fn(), markAllNotificationsRead: vi.fn() }));
const signOutSpy = vi.hoisted(() => vi.fn());
vi.mock('../lib/sign-out', () => ({ chSignOut: signOutSpy }));
const presenceSpy = vi.hoisted(() => vi.fn());
vi.mock('@/hooks/use-presence', () => ({ usePresence: presenceSpy }));

import type { UnifiedNotificationItem } from '@/app/golf/actions/unified-notifications-model';
import { ToastProvider, useToast } from '../ui/Toast';
import { InlineNotice, RouteErrorView, type RouteErrorKind } from '../ui/Notices';
import { Bell, BellSourceProvider, type ChBellApi } from '../shell/Bell';
import { CH_ALIAS_WAIT_MS, NotRebuilt } from '../shell/NotRebuilt';
import { ClubhouseNotFound } from '../shell/NotFound';
import { OfflineBanner, pendingLine } from '../shell/OfflineBanner';
import { useOfflineSyncStore } from '@/stores/offline-sync-store';
import { CH_SLOW_SAVE_AFTER, useAction } from '../lib/use-action';
import { loadClubhouseShell, type ChShellData } from '../data/shell';
import { ClubhouseFrame } from '../shell/ClubhouseFrame';
import { badgeCount, Sidebar } from '../shell/Sidebar';
import { CH_NAV_COACH, CH_NAV_PLAYER, phoneFullScreen, phonePushedTop, phoneSectionsFor } from '../shell/nav';
import { PhoneNav } from './phone-nav-harness';
import { TopBar } from '../shell/TopBar';
import { ClubhouseMarker } from '../shell/context';
import { PhoneScreen } from '../shell/PhoneScreen';
import { PhoneTop, usePhoneStackHistory, usePhoneTabsHidden } from '../shell/phone-chrome';
import { PhoneBar } from '../ui/PhoneBar';
import { Modal } from '../ui/Modal';
import './dialog-polyfill';
import type { GolfUserData } from '@/contexts/golf-user-context';
import { cssValue } from '@/test/css-value';
import { bellCards } from '../shell/BellPane';

// The cards are fetched apart from the page (lib/later.ts); a person has them by the time the page has sat idle.
beforeAll(() => bellCards.load());

const code = (c: string) => document.querySelector(`[data-ch-code="${c}"]`);
/** Opens the phone's section menu with the top bar's menu button, as a tap does (docs/clubhouse/section-menu). */
const openSections = () => {
  fireEvent.click(screen.getByRole('button', { name: /^Menu/ }));
  return screen.getByRole('dialog', { name: 'Sections' });
};
async function expectCode(c: string, text?: RegExp) {
  await waitFor(() => expect(code(c)).not.toBeNull());
  if (text) expect(code(c)!.textContent).toMatch(text);
}

function wrap(node: React.ReactNode) {
  return render(
    <LazyMotion features={domAnimation}>
      <ToastProvider>
        <div className="ch-root" data-ui="clubhouse">
          {node}
        </div>
      </ToastProvider>
    </LazyMotion>,
  );
}

const item = (over: Partial<UnifiedNotificationItem> = {}): UnifiedNotificationItem => ({
  id: 'n1',
  source: 'notifications',
  category: 'messages',
  title: 'Ava in Varsity team',
  body: 'Bus leaves at 6:15.',
  action_url: '/golf/dashboard/messages',
  created_at: new Date().toISOString(),
  read_at: null,
  ...over,
});

function bell(api: Partial<ChBellApi>) {
  const full: ChBellApi = {
    unread: 1,
    load: vi.fn(() => Promise.resolve({ success: true, data: { items: [item()] } })),
    markRead: vi.fn(() => Promise.resolve()),
    markAll: vi.fn(() => Promise.resolve({ success: true })),
    refetchCount: vi.fn(),
    ...api,
  };
  wrap(
    <BellSourceProvider api={full}>
      <Bell />
    </BellSourceProvider>,
  );
  return full;
}

beforeEach(() => hapticSpy.mockClear());

/** The desktop Bell is the glass panel: it opens on one at a time when something waits, and All lists every row. */
async function openAll(user: ReturnType<typeof userEvent.setup>) {
  await user.click(screen.getByRole('button', { name: /Notifications/ }));
  await user.click(await screen.findByRole('radio', { name: 'All' }));
}
/** Mark all read waits behind its Undo: closing the notice lets it go now, as its ten seconds would. */
async function markAllAndLetGo(user: ReturnType<typeof userEvent.setup>) {
  await user.click(await screen.findByRole('button', { name: 'Mark all read' }));
  await user.click(await screen.findByRole('button', { name: 'Dismiss notification' }));
}
const unreadRows = () => document.querySelectorAll('.ch-bb__row[data-unread]');

describe('Shell · bell', () => {
  it('CH-1705 CH-1805 opening the bell is silent, and it opens as a dialog', async () => {
    const user = userEvent.setup();
    bell({});
    await user.click(screen.getByRole('button', { name: /Notifications/ }));
    expect(hapticSpy).not.toHaveBeenCalledWith('select');
    expect(await screen.findByRole('dialog')).toBeTruthy();
  });

  it('CH-1001 mark all read fails', async () => {
    const user = userEvent.setup();
    bell({ markAll: vi.fn(() => Promise.resolve({ success: false, error: 'nope' })) });
    await openAll(user);
    await markAllAndLetGo(user);
    await expectCode('CH-1001', /mark your notifications read/);
  });

  // The stack was a polite live region with each toast a status or alert inside it, so a toast was announced twice; each
  // toast now speaks for itself and the stack is a labelled region (component behaviour audit 2026-12-03, T5-T6).
  it('CH-1804 an error toast is an alert, in the labelled Notifications region, which is not a live region itself', async () => {
    const user = userEvent.setup();
    bell({ markAll: vi.fn(() => Promise.resolve({ success: false, error: 'nope' })) });
    await openAll(user);
    await markAllAndLetGo(user);
    await expectCode('CH-1001');
    expect(code('CH-1001')!.closest('[role="alert"]')).not.toBeNull();
    expect(document.querySelector('.ch-toasts')!.getAttribute('aria-live')).toBeNull();
    expect(screen.getByRole('region', { name: 'Notifications' })).toBe(document.querySelector('.ch-toasts'));
  });

  it('CH-1812 a toast raised while a dialog is open shows inside it, so Retry works; it moves back out when the dialog closes', async () => {
    const user = userEvent.setup();
    const retry = vi.fn();
    function Sheet() {
      const toast = useToast();
      const [open, setOpen] = useState(true);
      return (
        <Modal open={open} onClose={() => setOpen(false)} title="Edit">
          <button type="button" onClick={() => toast({ tone: 'error', title: "Couldn't save", action: { label: 'Try again', run: retry }, code: 'CH-9999' })}>
            Save
          </button>
        </Modal>
      );
    }
    render(
      <LazyMotion features={domAnimation}>
        <ToastProvider>
          <Sheet />
        </ToastProvider>
      </LazyMotion>,
    );
    const dialog = document.querySelector('dialog')!;
    await user.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(dialog.contains(code('CH-9999'))).toBe(true));
    expect(dialog.querySelector('.ch-toasts')!.getAttribute('role')).toBe('region');
    await user.click(within(dialog).getByRole('button', { name: 'Try again' }));
    expect(retry).toHaveBeenCalledTimes(1);
    await user.click(screen.getByRole('button', { name: 'Save' }));
    await user.click(within(dialog).getByRole('button', { name: 'Close' }));
    await waitFor(() => expect(code('CH-9999')).not.toBeNull());
    expect(dialog.contains(code('CH-9999'))).toBe(false);
  });

  it('CH-1812 inside a dialog the toasts sit at the top on desktop and phone, clear of the footer and its Save', () => {
    const ui = readFileSync('src/clubhouse/styles/ui.css', 'utf8');
    const shell = readFileSync('src/clubhouse/styles/shell.css', 'utf8');
    expect(ui).toMatch(/\.ch-toasts\.ch-toasts--in-dialog\s*{[^}]*top:[^}]*bottom: auto/);
    expect(shell).toMatch(/\.ch-toasts\.ch-toasts--in-dialog\s*{[^}]*top:[^}]*bottom: auto/);
  });

  it('CH-1201 the list does not load', async () => {
    const user = userEvent.setup();
    bell({ unread: 3, load: vi.fn(() => Promise.resolve({ success: false, error: 'nope' })) });
    await user.click(screen.getByRole('button', { name: /Notifications/ }));
    await expectCode('CH-1201', /Notifications didn’t load/);
    // The panel can't show what the badge counts, so its head says nothing of it and offers no Mark all read; the
    // bell keeps its count.
    const panel = screen.getByRole('dialog', { name: 'Notifications' });
    expect(within(panel).getByRole('heading', { level: 2 }).textContent).toBe('Notifications');
    expect(within(panel).queryByRole('button', { name: 'Mark all read' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Notifications, 3 unread' })).toBeTruthy();
  });

  it('CH-1201 CH-1302 a refresh that fails keeps the list on screen and never says all caught up (placeholders #2)', async () => {
    const user = userEvent.setup();
    let fail!: (r: { success: false; error: string }) => void;
    const load = vi
      .fn()
      .mockResolvedValue({ success: false, error: 'Failed to load notifications' })
      .mockResolvedValueOnce({ success: true, data: { items: [item()] } })
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            fail = resolve;
          }),
      );
    bell({ load });
    const btn = screen.getByRole('button', { name: /Notifications/ });
    await user.click(btn);
    expect(await screen.findByText('Ava in Varsity team')).toBeTruthy();
    await user.click(btn);
    await user.click(btn);
    await waitFor(() => expect(load).toHaveBeenCalledTimes(2));
    await act(async () => {
      fail({ success: false, error: 'Failed to load notifications' });
    });
    expect(screen.getByText('Ava in Varsity team')).toBeTruthy();
    expect(code('CH-1302')).toBeNull();
  });

  // The glass Bell is modal (top bar package SPEC 4): the page behind is dimmed and takes no focus, so focus can no longer
  // wander out of the panel as it could from the popover. A click on the dimmed page closes it, as leaving the popover did.
  it('A-30 the desktop panel closes when the dimmed page behind it is clicked', async () => {
    const user = userEvent.setup();
    bell({ unread: 0, load: vi.fn(() => Promise.resolve({ success: true, data: { items: [] } })) });
    await user.click(screen.getByRole('button', { name: 'Notifications' }));
    expect(screen.getByRole('dialog', { name: 'Notifications' })).toBeTruthy();
    await user.click(document.querySelector('.ch-gl-scrim') as HTMLElement);
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Notifications' })).toBeNull());
  });

  it('CH-1302 nothing to show', async () => {
    const user = userEvent.setup();
    bell({ unread: 0, load: vi.fn(() => Promise.resolve({ success: true, data: { items: [] } })) });
    await user.click(screen.getByRole('button', { name: 'Notifications' }));
    await expectCode('CH-1302', /Nothing new/);
    // The shared page empty (its card, medallion and sentence): it is all the panel holds. Screen refresh, 30 Dec 2026.
    expect(code('CH-1302')!.classList).toContain('ch-es--page');
    expect(code('CH-1302')!.querySelector('.ch-es__title')!.textContent).toBe('Nothing new');
  });

  it('CH-1811 on the phone the bell drops the stacks as a modal sheet: focus moves in, Tab stays inside, Esc gives focus back', async () => {
    const real = window.matchMedia;
    window.matchMedia = ((q: string) => ({ ...real(q), matches: q === '(max-width: 820px), (max-height: 500px) and (pointer: coarse)' })) as typeof window.matchMedia;
    try {
      const user = userEvent.setup();
      bell({});
      const trigger = screen.getByRole('button', { name: /Notifications/ });
      await user.click(trigger);
      await expectCode('CH-1811');
      const sheet = code('CH-1811') as HTMLElement;
      expect(sheet.getAttribute('role')).toBe('dialog');
      expect(sheet.getAttribute('aria-modal')).toBe('true');
      expect(sheet.classList.contains('ch-popover')).toBe(false);
      expect(sheet.classList.contains('ch-bst')).toBe(true);
      await within(sheet).findByText('Ava in Varsity team');
      // Focus goes in on frames, not at once: the card's headline a frame after it shows (BellFocus), the sheet a frame
      // after it starts moving (only if focus is not in yet). Wait for where it settles, the headline, before moving it.
      await waitFor(() => expect(document.activeElement).toBe(sheet.querySelector('.ch-bf-card__hl')));
      expect(sheet.contains(document.activeElement)).toBe(true);
      const focusables = sheet.querySelectorAll<HTMLElement>('button:not(:disabled)');
      focusables[focusables.length - 1]!.focus();
      await user.tab();
      expect(document.activeElement).toBe(focusables[0]);
      await user.keyboard('{Escape}');
      expect(trigger.getAttribute('aria-expanded')).toBe('false');
      expect(document.activeElement).toBe(trigger);
    } finally {
      window.matchMedia = real;
    }
  });

  it('CH-1401 loading shows skeleton rows', async () => {
    const user = userEvent.setup();
    bell({ load: vi.fn(() => new Promise<never>(() => {})) });
    await user.click(screen.getByRole('button', { name: /Notifications/ }));
    await expectCode('CH-1401');
    expect(code('CH-1401')!.getAttribute('aria-busy')).toBe('true');
  });
});

describe('Shell · page states', () => {
  it.each([
    ['chunk', 'CH-1202', /newer version/],
    ['stale-action', 'CH-1203', /out of date/],
    ['transient', 'CH-1204', /slow to respond/],
    ['load', 'CH-1205', /didn.t finish loading/],
    ['offline', 'CH-1290', /You’re offline.*It loads by itself when you’re back online/],
    ['unknown', 'CH-1206', /This page didn’t load/],
  ] as const)('%s → %s', async (kind, c, text) => {
    wrap(<RouteErrorView kind={kind as RouteErrorKind} isRetrying={false} retryCount={0} onRetry={vi.fn()} homePath="/golf/dashboard" />);
    await expectCode(c, text);
  });

  it.each([
    ['load', 'CH-1205', '/golf/dashboard/rounds', 'Rounds didn’t load', /^(?!.*connection).*Nothing you saved is lost\. Try again\./],
    ['unknown', 'CH-1206', '/golf/dashboard/rounds/[id]/review', 'Rounds didn’t load', /Nothing you saved is lost\. Try again\./],
    ['unknown', 'CH-1206', '/golf/dashboard/team-hub', 'Team Hub didn’t load', /Nothing you saved is lost\. Try again\./],
    ['load', 'CH-1205', '/golf/dashboard/my-development', 'My development didn’t load', /^(?!.*connection).*Nothing you saved is lost\. Try again\./],
    ['unknown', 'CH-1206', '/golf/dashboard', 'This page didn’t load', /Nothing you saved is lost\. Try again\./],
    ['unknown', 'CH-1206', '/clubhouse-preview', 'This page didn’t load', /Nothing you saved is lost\. Try again\./],
    ['chunk', 'CH-1202', '/golf/dashboard/rounds', 'A newer version of GolfHelm is ready', /older version/],
    ['transient', 'CH-1204', '/golf/dashboard/rounds', 'GolfHelm is slow to respond', /didn’t answer in time\. Nothing you saved is lost/],
  ] as const)('%s → %s names the page from its route %s', async (kind, c, route, title, body) => {
    wrap(<RouteErrorView kind={kind as RouteErrorKind} isRetrying={false} retryCount={0} onRetry={vi.fn()} homePath="/golf/dashboard" route={route} />);
    await expectCode(c);
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe(title);
    expect(code(c)!.textContent).toMatch(body);
  });

  it('CH-1306 the dashboard 404 inside the shell is the page empty with the way back to Home', async () => {
    wrap(<ClubhouseNotFound />);
    await expectCode('CH-1306', /We couldn’t find that/);
    const page = code('CH-1306')!;
    expect(page.className).toContain('ch-empty-page');
    expect(page.querySelector('.ch-empty-page__ic svg')).not.toBeNull();
    const home = screen.getByRole('link', { name: 'Back to Home' });
    expect(home.getAttribute('href')).toBe('/golf/dashboard');
    expect(home.className).toContain('ch-btn--primary');
  });

  it('CH-1301 a player on a coach-only page is told it is a coach\u2019s page, not that it is coming', async () => {
    wrap(<NotRebuilt label="Recruiting" coachOnly />);
    await expectCode('CH-1301', /Only coaches use Recruiting/);
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Only coaches use Recruiting');
    expect(code('CH-1301')!.textContent).not.toMatch(/rebuilt|on the list/);
    expect(screen.getByRole('link', { name: 'Back to Home' }).getAttribute('href')).toBe('/golf/dashboard');
  });

  it('CH-1301 a page that is not rebuilt', async () => {
    wrap(<NotRebuilt label="Rounds" />);
    await expectCode('CH-1301', /Rounds isn.t available here/);
    // The page empty's anatomy, as the route error draws it: a medallion, no card, and the way back to Home.
    const page = code('CH-1301')!;
    expect(page.querySelector('.ch-sheet')).toBeNull();
    expect(page.querySelector('.ch-empty-page:not(.ch-empty-page--danger) .ch-empty-page__ic svg')).not.toBeNull();
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Rounds isn’t available here');
    const home = screen.getByRole('link', { name: 'Back to Home' });
    expect(home.getAttribute('href')).toBe('/golf/dashboard');
    expect(home.className).toContain('ch-btn--primary');
    expect(home.querySelector('svg')).not.toBeNull();
  });

  it("CH-1206 the route error's way back goes where the route's boundary says, named for it", () => {
    for (const [homePath, name] of [
      ['/golf/dashboard', 'Back to Home'],
      ['/golf', 'Back to Home'],
      ['/golf/dashboard/rounds', 'Back to Rounds'],
      ['/golf/dashboard/coachhelm', 'Back to CoachHelm'],
      ['/golf/dashboard/settings', 'Back to Settings'],
    ] as const) {
      const { unmount } = wrap(<RouteErrorView kind="unknown" isRetrying={false} retryCount={0} onRetry={vi.fn()} homePath={homePath} />);
      expect(screen.getByRole('link', { name }).getAttribute('href')).toBe(homePath);
      unmount();
    }
    wrap(<RouteErrorView kind="unknown" isRetrying={false} retryCount={0} onRetry={vi.fn()} />);
    expect(screen.queryByRole('link')).toBeNull();
  });
});

describe('Shell · network', () => {
  const setOnline = (v: boolean) => Object.defineProperty(navigator, 'onLine', { configurable: true, get: () => v });
  afterEach(() => {
    setOnline(true);
    vi.useRealTimers();
  });

  it('CH-1901 CH-1605 CH-1706 the offline banner comes and goes, and no haptic marks the network drop (the haptic map)', async () => {
    wrap(<OfflineBanner />);
    expect(code('CH-1901')).toBeNull();
    setOnline(false);
    act(() => void window.dispatchEvent(new Event('offline')));
    await expectCode('CH-1901', /^Offline · as of \d{1,2}:\d{2} [AP]M$/);
    expect(hapticSpy).not.toHaveBeenCalled();
    setOnline(true);
    act(() => void window.dispatchEvent(new Event('online')));
    await waitFor(() => expect(code('CH-1901')).toBeNull());
  });

  it('CH-1901 the words promise only what works offline (reading and round scoring), and count what is held on the device', async () => {
    useOfflineSyncStore.setState({ pendingCount: { rounds: 0, holes: 0, shots: 0, total: 0 } });
    wrap(<OfflineBanner />);
    setOnline(false);
    act(() => void window.dispatchEvent(new Event('offline')));
    // Read out as the connection drops, and shown on a tap on the line.
    await waitFor(() => expect(document.querySelector('[role="status"]')!.textContent).toMatch(/You can keep reading and keep scoring a round; other changes need a connection\./));
    expect(document.querySelector('[role="status"]')!.textContent).not.toMatch(/changes will wait/);
    expect(document.querySelector('[data-ch-offline-pending]')).toBeNull();
    act(() => useOfflineSyncStore.setState({ pendingCount: { rounds: 1, holes: 0, shots: 2, total: 3 } }));
    await waitFor(() => expect(code('CH-1901')!.textContent).toMatch(/3 changes saved on this device will sync when you reconnect\./));
    act(() => useOfflineSyncStore.setState({ pendingCount: { rounds: 1, holes: 0, shots: 0, total: 1 } }));
    await waitFor(() => expect(code('CH-1901')!.textContent).toMatch(/1 change saved on this device/));
    act(() => useOfflineSyncStore.setState({ pendingCount: { rounds: 0, holes: 0, shots: 0, total: 0 } }));
  });

  it('CH-1901 pendingLine says nothing for an empty queue', () => {
    expect(pendingLine(0)).toBeNull();
    expect(pendingLine(Number.NaN)).toBeNull();
    expect(pendingLine(2)).toBe('2 changes saved on this device will sync when you reconnect.');
  });

  function Saver({ fn }: { fn: () => Promise<{ success: boolean }> }) {
    const a = useAction('test.save', fn, { done: 'Saved', failed: "Couldn't save your profile", code: 'CH-8001' });
    return (
      <button type="button" onClick={() => void a.run()}>
        Save
      </button>
    );
  }

  it('CH-1902 a slow save says so once', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    let resolve: (v: { success: boolean }) => void = () => {};
    wrap(<Saver fn={() => new Promise((r) => (resolve = r))} />);
    act(() => screen.getByRole('button', { name: 'Save' }).click());
    await act(async () => void vi.advanceTimersByTime(CH_SLOW_SAVE_AFTER + 10));
    await expectCode('CH-1902', /Still saving/);
    await act(async () => resolve({ success: true }));
    await waitFor(() => expect(code('CH-1902')).toBeNull());
    expect(screen.getByText('Saved')).toBeTruthy();
    expect(hapticSpy).toHaveBeenCalledWith('success');
  });

  it('CH-1905 Try again while offline says so instead of failing again', async () => {
    const user = userEvent.setup();
    const retry = vi.fn();
    wrap(<InlineNotice code="CH-2201" title="This week's schedule didn't load." onRetry={retry} />);
    setOnline(false);
    await user.click(screen.getByRole('button', { name: 'Try again' }));
    await expectCode('CH-1905', /You’re offline\. Reconnect, then try again\./);
    expect(retry).not.toHaveBeenCalled();
    expect(hapticSpy).toHaveBeenCalledWith('warning');
    setOnline(true);
    act(() => void window.dispatchEvent(new Event('online')));
    await waitFor(() => expect(code('CH-1905')).toBeNull());
    await user.click(screen.getByRole('button', { name: 'Try again' }));
    expect(retry).toHaveBeenCalled();
  });

  it('CH-1903 a save while offline is refused and nothing is sent', async () => {
    setOnline(false);
    const fn = vi.fn(() => Promise.resolve({ success: true }));
    wrap(<Saver fn={fn} />);
    act(() => screen.getByRole('button', { name: 'Save' }).click());
    await expectCode('CH-1903', /you’re offline/);
    expect(fn).not.toHaveBeenCalled();
  });
});

const coach = { role: 'coach', name: 'Maya Reyes', teamName: 'Varsity' } as unknown as GolfUserData;

describe('Shell · sidebar data', () => {
  beforeEach(() => {
    logServer.mockClear();
    supabaseTables.current = {};
  });

  it("a coach's Team Hub badge counts overdue tasks that still have open work; a failed read hides it and is logged; a player's shell never reads it", async () => {
    supabaseTables.current = { golf_events: { data: null }, golf_team_join_requests: { count: 0 }, golf_team_members: { data: [{ player_id: 'p1' }] }, golf_tasks: { count: 3 } };
    expect((await loadClubhouseShell('t1', null, 'c1')).overdueTasks).toBe(3);
    expect((await loadClubhouseShell('t1', 'p1', null)).overdueTasks).toBeUndefined();
    const hub = CH_NAV_COACH.find((i) => i.id === 'hub')!;
    const shell = await loadClubhouseShell('t1', null, 'c1');
    wrap(<Sidebar userData={coach} shell={shell} pathname="/golf/dashboard" />);
    expect(screen.getByRole('link', { name: /Team Hub/ }).querySelector('.ch-navitem__count')!.textContent).toMatch(/^3/);
    expect(badgeCount(hub, { messages: 0, announcements: 0, tasks: 0, travel: 0 }, { ...shell, overdueTasks: 0 })).toBeNull();
    logServer.mockClear();
    supabaseTables.current = { golf_events: { data: null }, golf_team_join_requests: { count: 0 }, golf_team_members: { data: [{ player_id: 'p1' }] }, golf_tasks: { error: { message: 'boom' } } };
    const failed = await loadClubhouseShell('t1', null, 'c1');
    expect(failed.overdueTasks).toBeNull();
    expect(logServer).toHaveBeenCalledWith('shell', 'overdueTasks', expect.anything(), 'tasks');
    expect(badgeCount(hub, { messages: 0, announcements: 0, tasks: 0, travel: 0 }, failed)).toBeNull();
  });

  it('CH-1208 join requests do not load: the Roster badge hides instead of saying zero', async () => {
    supabaseTables.current = { golf_events: { data: null }, golf_team_join_requests: { error: { message: 'boom' } } };
    const shell = await loadClubhouseShell('t1');
    expect(shell.pendingJoinRequests).toBeNull();
    expect(logServer).toHaveBeenCalledWith('shell', 'joinRequests', expect.anything(), 'teams');
    wrap(<Sidebar userData={coach} shell={shell} pathname="/golf/dashboard" />);
    expect(screen.getByRole('link', { name: 'Roster' }).querySelector('.ch-navitem__count')).toBeNull();
  });

  it('Dashboard cuts: the rail shows no next event for anyone, and the shell reads no events for it', async () => {
    const asked: string[] = [];
    supabaseTables.current = new Proxy({ golf_team_join_requests: { count: 0 } } as Record<string, unknown>, {
      get(t, k: string) {
        asked.push(k);
        return t[k];
      },
    }) as typeof supabaseTables.current;
    const shell = await loadClubhouseShell('t1', null, 'c1');
    expect(asked).not.toContain('golf_events');
    expect(shell).not.toHaveProperty('nextEvent');
    wrap(<Sidebar userData={coach} shell={shell} pathname="/golf/dashboard" />);
    expect(document.querySelector('.ch-next')).toBeNull();
    expect(document.querySelector('.ch-sidebar__card')).toBeNull();
    expect(document.body.textContent).not.toMatch(/Next event/);
  });

  it('P001 the identity line: a head coach is "Head coach"; an assistant, or a staff role that did not load, is "Coach"', () => {
    for (const [viewerIsHeadCoach, line] of [[true, 'Head coach · Varsity'], [false, 'Coach · Varsity']] as const) {
      const { unmount } = wrap(<Sidebar userData={coach} shell={{ pendingJoinRequests: null, viewerIsHeadCoach }} pathname="/golf/dashboard" />);
      expect(document.querySelector('.ch-identity__meta')?.textContent).toBe(line);
      unmount();
    }
  });

  it('D-66 10802 the sidebar follows v2 gh-nav.js for each role, sections in order', () => {
    const shell: ChShellData = { pendingJoinRequests: null };
    const read = () =>
      [...document.querySelectorAll('.ch-nav__group')].map((g) => [
        g.querySelector('.ch-nav__section')?.textContent ?? '',
        [...g.querySelectorAll('a')].map((a) => a.textContent?.replace(/\d+$/, '').trim()),
      ]);
    const { unmount } = wrap(<Sidebar userData={coach} shell={shell} pathname="/golf/dashboard" />);
    // Owner, 2026-10-16: Team Hub and Qualifiers sit under Team. The team's own name now heads the sidebar (top bar
    // package SPEC 1), so the group's heading is plain Team.
    expect(read()).toEqual([
      ['', ['Home', 'CoachHelm', 'Calendar', 'Practice', 'Messages']],
      ['Team', ['Team Hub', 'Roster', 'Stats', 'Rounds', 'Qualifiers', 'Tournaments', 'Recruiting']],
    ]);
    unmount();
    const player = { role: 'player', name: 'Theo Marchetti', teamName: 'Varsity' } as unknown as GolfUserData;
    wrap(<Sidebar userData={player} shell={shell} pathname="/golf/dashboard" />);
    expect(read()).toEqual([
      ['', ['Home', 'CoachHelm', 'Calendar', 'Practice', 'Messages']],
      ['Team', ['Team Hub', 'Roster', 'Qualifiers', 'Tournaments']],
      ['My game', ['Rounds', 'My stats']],
      ['School', ['Classes']],
    ]);
  });
});

describe('Shell · navigation and accessibility', () => {
  const shell: ChShellData = { pendingJoinRequests: 2 };

  it('the frame sends the presence heartbeat Fairway’s shell sent (the only writer of users.last_seen)', () => {
    presenceSpy.mockClear();
    render(
      <ClubhouseFrame userData={coach} shell={shell} pathname="/golf/dashboard" forceRebuilt>
        <p>Page body</p>
      </ClubhouseFrame>,
    );
    expect(presenceSpy).toHaveBeenCalled();
  });

  it('CH-1801 the first Tab reaches Skip to content, which lands on the page', async () => {
    const user = userEvent.setup();
    render(
      <ClubhouseFrame userData={coach} shell={shell} pathname="/golf/dashboard" forceRebuilt>
        <p>Page body</p>
      </ClubhouseFrame>,
    );
    await user.tab();
    expect(document.activeElement).toBe(code('CH-1801'));
    expect(code('CH-1801')!.getAttribute('href')).toBe('#ch-content');
    expect(document.getElementById('ch-content')!.textContent).toMatch(/Page body/);
    expect(document.getElementById('ch-content')!.getAttribute('tabindex')).toBe('-1');
  });

  it("a player's Team Hub carries the current app's Team Hub count: unread announcements, tasks and trips; none shows nothing", () => {
    const hub = CH_NAV_PLAYER.find((i) => i.id === 'hub')!;
    const zero = { messages: 0, announcements: 0, tasks: 0, travel: 0 };
    expect(badgeCount(hub, { ...zero, announcements: 2, tasks: 1, travel: 1 }, shell)).toBe(4);
    expect(badgeCount(hub, zero, shell)).toBeNull();
    Object.assign(badgeState, { announcements: 2, tasks: 1, travel: 0 });
    // PhoneNav's `role` is the user's role, not an ARIA role; spread so jsx-a11y doesn't read it as one.
    const asPlayer = { role: 'player' as const };
    wrap(<PhoneNav pathname="/golf/dashboard" shell={shell} {...asPlayer} />);
    // The player's Team Hub is a tile in the section menu: its figure is the count.
    // (Its figure counts up as the menu opens; the tile's name carries the count at once.)
    expect(within(openSections()).getByRole('link', { name: /^Team Hub, 3 posts,/ })).toBeTruthy();
    Object.assign(badgeState, { announcements: 0, tasks: 0, travel: 0 });
  });

  it('a section menu row with a count is named with its count ("Messages, 3 new"), and the shut menu button carries a dot', () => {
    badgeState.messages = 3;
    // eslint-disable-next-line jsx-a11y/aria-role -- role is a component prop, not an ARIA role
    wrap(<PhoneNav pathname="/golf/dashboard" shell={shell} role="coach" />);
    const button = screen.getByRole('button', { name: 'Menu, something new' });
    expect(button.querySelector('.ch-menubtn__dot')).not.toBeNull();
    expect(within(openSections()).getByRole('link', { name: 'Messages, 3 new' })).toBeTruthy();
    badgeState.messages = 0;
  });

  it("a coach's gear on CoachHelm and Team Hub opens that page's Settings section; elsewhere, and for a player, plain Settings", () => {
    const gear = () => document.querySelector<HTMLAnchorElement>('[data-ctl="CTL-P001-041"]')!;
    const show = (pathname: string, role: 'coach' | 'player') =>
      wrap(
        <ClubhouseMarker role={role}>
          <TopBar item={undefined} pathname={pathname} />
        </ClubhouseMarker>,
      );
    let view = show('/golf/dashboard/coachhelm', 'coach');
    expect(gear().getAttribute('aria-label')).toBe('CoachHelm settings');
    expect(gear().getAttribute('href')).toBe('/golf/dashboard/settings?section=coachhelm');
    view.unmount();
    view = show('/golf/dashboard/team-hub', 'coach');
    expect(gear().getAttribute('aria-label')).toBe('Team Hub settings');
    expect(gear().getAttribute('href')).toBe('/golf/dashboard/settings?section=team');
    view.unmount();
    view = show('/golf/dashboard/team-hub', 'player');
    expect(gear().getAttribute('href')).toBe('/golf/dashboard/settings');
    view.unmount();
    show('/golf/dashboard/calendar', 'coach');
    expect(gear().getAttribute('aria-label')).toBe('Settings');
    expect(gear().getAttribute('href')).toBe('/golf/dashboard/settings');
  });

  it('CH-1802 the account sheet: who you are (to Settings), Help and Sign out; the sections are in the section menu', async () => {
    const user = userEvent.setup();
    // eslint-disable-next-line jsx-a11y/aria-role -- role is a component prop, not an ARIA role
    wrap(<PhoneNav pathname="/golf/dashboard" shell={shell} role="player" user={{ name: 'Maya Reyes', teamName: 'Varsity' }} />);
    await user.click(screen.getByRole('button', { name: 'Account' }));
    const sheet = (await screen.findByRole('dialog', { name: 'Account' })) as HTMLElement;
    expect(within(sheet).getByRole('link', { name: /^Maya Reyes Player · Varsity/ }).getAttribute('href')).toBe('/golf/dashboard/settings');
    expect(within(sheet).queryByRole('link', { name: /^Calendar/ })).toBeNull();
    expect(within(sheet).getByRole('link', { name: 'Help' }).getAttribute('href')).toBe('/golf/dashboard/settings#set-help');
    signOutSpy.mockResolvedValueOnce(undefined);
    await user.click(within(sheet).getByRole('button', { name: 'Sign out' }));
    expect(signOutSpy).toHaveBeenCalledTimes(1);
  });

  it('P001 the account sheet names a head coach "Head coach" and an assistant "Coach"', async () => {
    for (const [headCoach, line] of [[true, 'Head coach · Varsity'], [false, 'Coach · Varsity']] as const) {
      const user = userEvent.setup();
      // eslint-disable-next-line jsx-a11y/aria-role -- role is a component prop, not an ARIA role
      const { unmount } = wrap(<PhoneNav pathname="/golf/dashboard" shell={shell} role="coach" user={{ name: 'Maya Reyes', teamName: 'Varsity', headCoach }} />);
      await user.click(screen.getByRole('button', { name: 'Account' }));
      const sheet = (await screen.findByRole('dialog', { name: 'Account' })) as HTMLElement;
      expect(within(sheet).getByRole('link', { name: new RegExp(`^Maya Reyes ${line}`) }).getAttribute('href')).toBe('/golf/dashboard/settings');
      unmount();
    }
  });

  it('CH-1002 a sign-out that fails says so, in the same words as Settings, with Try again', async () => {
    const user = userEvent.setup();
    signOutSpy.mockReset();
    signOutSpy.mockRejectedValueOnce(new Error('network'));
    // eslint-disable-next-line jsx-a11y/aria-role -- role is a component prop, not an ARIA role
    wrap(<PhoneNav pathname="/golf/dashboard" shell={shell} role="player" user={{ name: 'Theo Marchetti' }} />);
    await user.click(screen.getByRole('button', { name: 'Account' }));
    await user.click(await screen.findByRole('button', { name: 'Sign out' }));
    await expectCode('CH-1002', /Couldn’t sign you out/);
    expect(screen.getByRole('button', { name: 'Try again' })).toBeTruthy();
    expect(hapticSpy).toHaveBeenCalledWith('error');
    expect(screen.getByRole('button', { name: 'Sign out' })).toBeTruthy();
  });

  it('CH-1802 OVL-12 the account sheet is the shared Modal: a native dialog (the top layer keeps Tab inside), its heading takes focus, and Esc gives focus back to the menu button once its opener is gone', async () => {
    const user = userEvent.setup();
    // eslint-disable-next-line jsx-a11y/aria-role -- role is a component prop, not an ARIA role
    wrap(<PhoneNav pathname="/golf/dashboard" shell={shell} role="coach" />);
    const more = screen.getByRole('button', { name: /^Menu/ });
    const pill = screen.getByRole('button', { name: 'Account' });
    await user.click(pill);
    await expectCode('CH-1802');
    const sheet = code('CH-1802') as HTMLElement;
    expect(sheet.tagName).toBe('DIALOG');
    expect(sheet.hasAttribute('open')).toBe(true);
    expect(pill.getAttribute('aria-controls')).toBe(sheet.id);
    await waitFor(() => expect(document.activeElement).toBe(within(sheet).getByRole('heading', { name: 'Account' })));
    // The opener can no longer take focus (inert under the sheet): the phone's section switcher, the menu button, does.
    pill.setAttribute('inert', '');
    fireEvent(sheet, new Event('cancel', { cancelable: true }));
    await waitFor(() => expect(document.activeElement).toBe(more));
    expect(sheet.hasAttribute('open')).toBe(false);
  });

  describe('CH-1611 a phone sheet follows the finger', () => {
    // Down at y=100, then to 100 + `to`. A pause before letting go, so the release is not a flick.
    const drag = async (handle: HTMLElement, sheet: HTMLElement, to: number) => {
      act(() => {
        handle.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, clientY: 100, button: 0 }));
        window.dispatchEvent(new MouseEvent('pointermove', { clientY: 100 + to }));
      });
      expect(sheet.style.translate).toBe(cssValue('translate', `0 ${to}px`));
      await new Promise((r) => setTimeout(r, 20));
      act(() => {
        window.dispatchEvent(new MouseEvent('pointermove', { clientY: 100 + to }));
        window.dispatchEvent(new MouseEvent('pointerup', { clientY: 100 + to }));
      });
    };

    it('the account sheet springs back short of 80px, and closes past it with the soft settle (settle, haptics v2)', async () => {
      // The account sheet is phone-only; the Modal under it drags on the phone.
      const real = window.matchMedia;
      window.matchMedia = ((q: string) => ({ ...real(q), matches: q === '(max-width: 820px), (max-height: 500px) and (pointer: coarse)' })) as typeof window.matchMedia;
      onTestFinished(() => {
        window.matchMedia = real;
      });
      const user = userEvent.setup();
      // eslint-disable-next-line jsx-a11y/aria-role -- role is a component prop, not an ARIA role
      wrap(<PhoneNav pathname="/golf/dashboard" shell={shell} role="coach" />);
      const more = screen.getByRole('button', { name: 'Account' });
      await user.click(more);
      await expectCode('CH-1802');
      const sheet = code('CH-1802') as HTMLElement;
      const head = sheet.querySelector('.ch-modal__head') as HTMLElement;
      hapticSpy.mockClear();
      await drag(head, sheet, 40);
      expect(sheet.style.translate).toBe('');
      expect(more.getAttribute('aria-expanded')).toBe('true');
      expect(hapticSpy).not.toHaveBeenCalled();
      await drag(head, sheet, 120);
      expect(hapticSpy).toHaveBeenCalledWith('press');
      // Closed; the sheet itself leaves with its exit animation.
      expect(more.getAttribute('aria-expanded')).toBe('false');
    });

    it('a Modal is a sheet on the phone: its header drags it shut, its Close button stays a button', async () => {
      const real = window.matchMedia;
      window.matchMedia = ((q: string) => ({ ...real(q), matches: q === '(max-width: 820px), (max-height: 500px) and (pointer: coarse)' })) as typeof window.matchMedia;
      try {
        const onCloseSpy = vi.fn();
        const Harness = () => {
          const [open, setOpen] = useState(true);
          return (
            <Modal
              open={open}
              onClose={() => {
                onCloseSpy();
                setOpen(false);
              }}
              title="Requests"
            >
              Body
            </Modal>
          );
        };
        wrap(<Harness />);
        const dialog = document.querySelector('dialog.ch-modal') as HTMLElement;
        const head = dialog.querySelector('.ch-modal__head') as HTMLElement;
        const close = screen.getByRole('button', { name: 'Close' });
        act(() => {
          close.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, clientY: 100, button: 0 }));
          window.dispatchEvent(new MouseEvent('pointermove', { clientY: 200 }));
        });
        expect(dialog.style.translate).toBe('');
        act(() => {
          window.dispatchEvent(new MouseEvent('pointerup', { clientY: 200 }));
        });
        await drag(head, dialog, 30);
        expect(onCloseSpy).not.toHaveBeenCalled();
        await drag(head, dialog, 100);
        expect(onCloseSpy).toHaveBeenCalledTimes(1);
        expect(hapticSpy).toHaveBeenCalledWith('press');
        await waitFor(() => expect(dialog.hasAttribute('open')).toBe(false));
      } finally {
        window.matchMedia = real;
      }
    });

    // The phone bell is the one-at-a-time sheet now (BellSheet, docs/clubhouse/notifications): its header is the view's
    // own (List or Focus), and the drop drags from its grab at the foot (.ch-bst__drag), as the sheet's one handle.
    it('the bell drop goes back up under the bar when its grab is dragged up past a third of it', async () => {
      const real = window.matchMedia;
      window.matchMedia = ((q: string) => ({ ...real(q), matches: q === '(max-width: 820px), (max-height: 500px) and (pointer: coarse)' })) as typeof window.matchMedia;
      try {
        const user = userEvent.setup();
        bell({});
        const trigger = screen.getByRole('button', { name: /Notifications/ });
        await user.click(trigger);
        await expectCode('CH-1811');
        const sheet = code('CH-1811') as HTMLElement;
        const head = sheet.querySelector('.ch-bst__drag') as HTMLElement;
        hapticSpy.mockClear();
        // jsdom lays nothing out, so the drop measures 0 tall and any upward drag is past a third of it.
        act(() => {
          head.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, clientY: 300, button: 0 }));
          head.dispatchEvent(new MouseEvent('pointermove', { bubbles: true, clientY: 180 }));
          head.dispatchEvent(new MouseEvent('pointerup', { bubbles: true, clientY: 180 }));
        });
        expect(hapticSpy).toHaveBeenCalledWith('press');
        expect(trigger.getAttribute('aria-expanded')).toBe('false');
      } finally {
        window.matchMedia = real;
      }
    });

    // F-0018 (audit 2026-10-29): Reduce Motion changes how a drag settles, never whether there is one.
    it('with reduced motion a sheet still drags, and a pull past the mark closes it', async () => {
      const real = window.matchMedia;
      window.matchMedia = ((q: string) => ({ ...real(q), matches: q === '(max-width: 820px), (max-height: 500px) and (pointer: coarse)' || q === '(prefers-reduced-motion: reduce)' })) as typeof window.matchMedia;
      try {
        const onClose = vi.fn();
        wrap(
          <Modal open onClose={onClose} title="Requests">
            Body
          </Modal>,
        );
        const dialog = document.querySelector('dialog.ch-modal') as HTMLElement;
        const head = dialog.querySelector('.ch-modal__head') as HTMLElement;
        act(() => {
          head.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, clientY: 100, button: 0 }));
          window.dispatchEvent(new MouseEvent('pointermove', { clientY: 300 }));
          window.dispatchEvent(new MouseEvent('pointerup', { clientY: 300 }));
        });
        expect(onClose).toHaveBeenCalled();
      } finally {
        window.matchMedia = real;
      }
    });
  });

  it('CH-1803 the current page is marked in the navigation, and landmarks are named', () => {
    wrap(<Sidebar userData={coach} shell={shell} pathname="/golf/dashboard/roster" />);
    expect(screen.getByRole('link', { name: /Roster/ }).getAttribute('aria-current')).toBe('page');
    expect(screen.getByRole('complementary', { name: 'Sidebar' })).toBeTruthy();
    expect(screen.getByRole('navigation', { name: 'Main' })).toBeTruthy();
  });

  it('CH-1701 changing sections in the section menu ticks; the current section does not', async () => {
    const user = userEvent.setup();
    vi.spyOn(window, 'scrollTo').mockImplementation(() => {});
    // eslint-disable-next-line jsx-a11y/aria-role -- role is a component prop, not an ARIA role
    wrap(<PhoneNav pathname="/golf/dashboard/calendar" shell={shell} role="coach" title="Calendar" />);
    // The menu button's own tick (opening the menu) is not the section's.
    let menu = openSections();
    hapticSpy.mockClear();
    await user.click(within(menu).getByRole('link', { name: /^Calendar/ }));
    expect(hapticSpy).not.toHaveBeenCalled();
    menu = openSections();
    hapticSpy.mockClear();
    await user.click(within(menu).getByRole('link', { name: /^Stats/ }));
    expect(hapticSpy).toHaveBeenCalledWith('select');
  });

  it('CH-1702 CH-1703 a save lands with a success tap (D-70); a failure with the error pattern', async () => {
    function Two() {
      const ok = useAction('t.ok', () => Promise.resolve({ success: true }), { done: 'Saved', failed: 'Nope', code: 'CH-8001' });
      const bad = useAction('t.bad', () => Promise.resolve({ success: false }), { done: 'Saved', failed: 'Nope', code: 'CH-8001' });
      return (
        <>
          <button type="button" onClick={() => void ok.run()}>ok</button>
          <button type="button" onClick={() => void bad.run()}>bad</button>
        </>
      );
    }
    const user = userEvent.setup();
    wrap(<Two />);
    await user.click(screen.getByRole('button', { name: 'ok' }));
    await waitFor(() => expect(hapticSpy).toHaveBeenCalledWith('success'));
    await user.click(screen.getByRole('button', { name: 'bad' }));
    await waitFor(() => expect(hapticSpy).toHaveBeenCalledWith('error'));
  });
});

describe('Shell · phone chrome', () => {
  const shell: ChShellData = { pendingJoinRequests: 2 };
  afterEach(() => {
    badgeState.messages = 0;
  });

  it('11901 each role gets its own phone sections, the old tabs first, then Settings: the section roots the menu writes for the shell', () => {
    // eslint-disable-next-line jsx-a11y/aria-role -- role is a component prop, not an ARIA role
    const { unmount } = wrap(<PhoneNav pathname="/golf/dashboard" shell={shell} role="coach" />);
    const roots = () => document.getElementById('ch-smenu')!.getAttribute('data-ch-roots')!.split(' ');
    const labels = (role: 'coach' | 'player') => roots().map((href) => phoneSectionsFor(role).find((s) => s.href === href)?.label);
    // D-66 (v2 GH.tabs) first: coach Home, CoachHelm, Calendar, Stats; then the sidebar's order.
    expect(labels('coach')).toEqual(['Home', 'CoachHelm', 'Calendar', 'Stats', 'Practice', 'Messages', 'Team Hub', 'Roster', 'Rounds', 'Qualifiers', 'Tournaments', 'Recruiting', 'Settings']);
    unmount();
    // Player: Home, CoachHelm, Rounds, Team Hub first.
    // eslint-disable-next-line jsx-a11y/aria-role -- role is a component prop, not an ARIA role
    wrap(<PhoneNav pathname="/golf/dashboard/team-hub" shell={shell} role="player" />);
    expect(labels('player')).toEqual(['Home', 'CoachHelm', 'Rounds', 'Team Hub', 'Calendar', 'Practice', 'Messages', 'Roster', 'Qualifiers', 'Tournaments', 'My stats', 'Classes', 'Settings']);
    expect(screen.getByRole('button', { name: /^Menu/ }).getAttribute('aria-controls')).toBe('ch-smenu');
  });

  it('a keyboard-aware pushed screen fits Safari\'s visible area while the keyboard is up, so its bar stays on screen', () => {
    // Safari 26: the keyboard shrinks innerHeight with the visible area and scrolls it down to the composer; only the
    // layout viewport's clientHeight keeps the full height.
    const vv = Object.assign(new EventTarget(), { height: 714, offsetTop: 0, scale: 1 });
    const realVV = Object.getOwnPropertyDescriptor(window, 'visualViewport');
    const realMM = window.matchMedia;
    Object.defineProperty(window, 'visualViewport', { configurable: true, value: vv });
    window.matchMedia = ((q: string) => ({ ...realMM(q), matches: q === '(pointer: coarse)' || q === '(max-width: 820px), (max-height: 500px) and (pointer: coarse)' })) as typeof window.matchMedia;
    const ch = vi.spyOn(document.documentElement, 'clientHeight', 'get').mockReturnValue(714);
    const ih = vi.spyOn(window, 'innerHeight', 'get').mockImplementation(() => vv.height);
    try {
      render(
        <ClubhouseFrame userData={coach} shell={shell} pathname="/golf/dashboard/messages" forceRebuilt>
          <PhoneScreen labelledBy="kb-title" keyboardAware>
            <PhoneBar title="Cole Bennett" titleId="kb-title" back={{ onBack: () => {}, ariaLabel: 'Back to Messages' }} />
          </PhoneScreen>
        </ClubhouseFrame>,
      );
      const el = document.querySelector<HTMLElement>('.ch-pscreen')!;
      expect(el.dataset.chVv).toBeUndefined();
      act(() => {
        Object.assign(vv, { height: 404, offsetTop: 310 });
        vv.dispatchEvent(new Event('resize'));
      });
      expect(el.dataset.chVv).toBe('');
      expect(el.style.getPropertyValue('--ch-vv-top')).toBe('310px');
      expect(el.style.getPropertyValue('--ch-vv-h')).toBe('404px');
      act(() => {
        Object.assign(vv, { height: 714, offsetTop: 0 });
        vv.dispatchEvent(new Event('resize'));
      });
      expect(el.dataset.chVv).toBeUndefined();
    } finally {
      ch.mockRestore();
      ih.mockRestore();
      window.matchMedia = realMM;
      if (realVV) Object.defineProperty(window, 'visualViewport', realVV);
      else delete (window as { visualViewport?: unknown }).visualViewport;
    }
  });

  it('CH-1809 a pushed screen takes focus on its title and makes the shell chrome inert until it closes', async () => {
    function Page({ open }: { open: boolean }) {
      return open ? (
        <PhoneScreen labelledBy="t-title">
          <PhoneBar title="Varsity team" titleId="t-title" back={{ onBack: () => {}, ariaLabel: 'Back to Messages' }} />
        </PhoneScreen>
      ) : (
        <p>Inbox</p>
      );
    }
    const { rerender } = render(
      <ClubhouseFrame userData={coach} shell={shell} pathname="/golf/dashboard/messages" forceRebuilt>
        <Page open={false} />
      </ClubhouseFrame>,
    );
    expect(document.querySelector('.ch-topbar')!.hasAttribute('inert')).toBe(false);
    rerender(
      <ClubhouseFrame userData={coach} shell={shell} pathname="/golf/dashboard/messages" forceRebuilt>
        <Page open />
      </ClubhouseFrame>,
    );
    const screenEl = screen.getByRole('region', { name: 'Varsity team' });
    await waitFor(() => expect(document.activeElement).toBe(document.getElementById('t-title')));
    expect(screenEl.contains(document.activeElement)).toBe(true);
    expect(document.getElementById('ch-smenu')!.hasAttribute('inert')).toBe(true);
    expect(document.querySelector('.ch-topbar')!.hasAttribute('inert')).toBe(true);
    expect(document.querySelector('.ch-root')!.hasAttribute('data-phone-immersive')).toBe(true);
    rerender(
      <ClubhouseFrame userData={coach} shell={shell} pathname="/golf/dashboard/messages" forceRebuilt>
        <Page open={false} />
      </ClubhouseFrame>,
    );
    await waitFor(() => expect(document.querySelector('.ch-topbar')!.hasAttribute('inert')).toBe(false));
  });

  it('CH-1810 the phone top bar names a tab root, and a page top swaps the bell for a named back link', async () => {
    const back = vi.fn();
    // Stats is one of the coach's tabs: its bar is the tab root's title and the bell.
    const { rerender } = render(
      <ClubhouseFrame userData={coach} shell={shell} pathname="/golf/dashboard/stats" forceRebuilt>
        <p>Team stats</p>
      </ClubhouseFrame>,
    );
    const bar = document.querySelector('.ch-topbar')!;
    expect(bar.getAttribute('data-phone')).toBe('root');
    // The title is the section's name, plain text; the menu button beside it is the switcher.
    expect(bar.querySelector('.ch-topbar__ptitle')!.textContent).toBe('Stats');
    expect(within(bar as HTMLElement).getByRole('button', { name: /^Menu/ })).toBeTruthy();
    expect(code('CH-1402')).toBeNull();
    // A player's stats open on the same address with their own top: back to the team.
    rerender(
      <ClubhouseFrame userData={coach} shell={shell} pathname="/golf/dashboard/stats" forceRebuilt>
        <PhoneTop title="Player stats" back={{ label: 'Team', onBack: back }} />
      </ClubhouseFrame>,
    );
    await waitFor(() => expect(bar.getAttribute('data-phone')).toBe('page'));
    const link = screen.getByRole('button', { name: 'Back to Team' });
    expect(bar.contains(link)).toBe(true);
    await userEvent.setup().click(link);
    expect(back).toHaveBeenCalled();
  });

  // Section-menu redesign (owner 13 Dec 2026): every tab root's bar is the green bar, menu, disc and title, then the page's
  // action, CoachHelm and the bell. A start title with an action is still a root: the action joins the keys, the bell stays.
  it('CH-1810 a tab root that draws its own title (PhoneTop start) keeps the bell, with an action too', async () => {
    const { rerender } = render(
      <ClubhouseFrame userData={coach} shell={shell} pathname="/golf/dashboard/coachhelm" forceRebuilt>
        <PhoneTop start title="CoachHelm" />
      </ClubhouseFrame>,
    );
    const bar = document.querySelector('.ch-topbar')!;
    await waitFor(() => expect(bar.getAttribute('data-phone')).toBe('start'));
    expect(bar.querySelector('.ch-topbar__actions .ch-bell, .ch-topbar__actions [aria-label^="Notifications"]')).not.toBeNull();
    rerender(
      <ClubhouseFrame userData={coach} shell={shell} pathname="/golf/dashboard/coachhelm" forceRebuilt>
        <PhoneTop start title="CoachHelm" action={<button type="button">New chat</button>} />
      </ClubhouseFrame>,
    );
    await waitFor(() => expect(within(bar as HTMLElement).getByRole('button', { name: 'New chat' })).toBeTruthy());
    expect(bar.getAttribute('data-phone')).toBe('start');
    expect(bar.querySelector('.ch-topbar__actions .ch-bell, .ch-topbar__actions [aria-label^="Notifications"]')).not.toBeNull();
    rerender(
      <ClubhouseFrame userData={coach} shell={shell} pathname="/golf/dashboard/coachhelm" forceRebuilt>
        <p>CoachHelm</p>
      </ClubhouseFrame>,
    );
    await waitFor(() => expect(bar.getAttribute('data-phone')).toBe('root'));
  });

  it('CH-1402 a pushed address draws its bar before its page does, and the page\'s own top replaces it in place', async () => {
    const back = vi.fn();
    const id = '0b6f2c1e-8d1a-4c47-9a53-2f1e7b0c9d10';
    const path = `/golf/dashboard/qualifiers/${id}`;
    // The route's loading skeleton: no PhoneTop yet. The bar is already the pushed one, never the section title and bell.
    const { rerender } = render(
      <ClubhouseFrame userData={coach} shell={shell} pathname={path} forceRebuilt>
        <p aria-busy="true">Loading the qualifier</p>
      </ClubhouseFrame>,
    );
    const bar = document.querySelector('.ch-topbar')!;
    expect(bar.getAttribute('data-phone')).toBe('page');
    const standIn = code('CH-1402')!;
    expect(bar.contains(standIn)).toBe(true);
    expect(within(standIn as HTMLElement).getByRole('button', { name: 'Back to Qualifiers' })).toBeTruthy();
    expect(standIn.querySelector('.ch-pbar__title')!.textContent).toBe('Qualifier');
    // The heading is the page's to bring: the stand-in's title is plain text.
    expect(within(bar as HTMLElement).queryByRole('heading')).toBeNull();
    rerender(
      <ClubhouseFrame userData={coach} shell={shell} pathname={path} forceRebuilt>
        <PhoneTop title="Qualifier" back={{ label: 'Qualifiers', onBack: back }} action={<button type="button">Edit</button>} />
      </ClubhouseFrame>,
    );
    // The page's top replaces it where it stood: one back link, the page's, and the page's h1.
    expect(code('CH-1402')).toBeNull();
    expect(bar.getAttribute('data-phone')).toBe('page');
    expect(within(bar as HTMLElement).getAllByRole('button', { name: 'Back to Qualifiers' })).toHaveLength(1);
    expect(within(bar as HTMLElement).getByRole('heading', { level: 1, name: 'Qualifier' })).toBeTruthy();
    await userEvent.setup().click(within(bar as HTMLElement).getByRole('button', { name: 'Back to Qualifiers' }));
    expect(back).toHaveBeenCalled();
  });

  it('CH-1402 a section the More sheet used to hold is a root now: no stand-in; a page below another goes up to it', async () => {
    const user = userEvent.setup();
    routerSpy.back.mockClear();
    routerSpy.push.mockClear();
    routerSpy.replace.mockClear();
    const { unmount } = render(
      <ClubhouseFrame userData={coach} shell={shell} pathname="/golf/dashboard/recruiting" forceRebuilt>
        <p aria-busy="true">Loading</p>
      </ClubhouseFrame>,
    );
    expect(code('CH-1402')).toBeNull();
    expect(document.querySelector('.ch-topbar')!.getAttribute('data-phone')).toBe('root');
    unmount();
    const id = '0b6f2c1e-8d1a-4c47-9a53-2f1e7b0c9d10';
    render(
      <ClubhouseFrame userData={coach} shell={shell} pathname={`/golf/dashboard/qualifiers/${id}/selection`} forceRebuilt>
        <p aria-busy="true">Loading</p>
      </ClubhouseFrame>,
    );
    expect(code('CH-1402')!.querySelector('.ch-pbar__title')!.textContent).toBe('Selections');
    await user.click(within(code('CH-1402') as HTMLElement).getByRole('button', { name: 'Back to Qualifier' }));
    // One Back (qualifiers-25): the qualifier wasn't the page before, so it opens in this page's place, not as one more.
    expect(routerSpy.replace).toHaveBeenCalledWith(`/golf/dashboard/qualifiers/${id}`);
    expect(routerSpy.push).not.toHaveBeenCalled();
    expect(routerSpy.back).not.toHaveBeenCalled();
  });

  it('CH-1402 Settings is a section root (its plain title, the menu button beside it); a Settings section keeps its bar title for VoiceOver only; a route not rebuilt for the role keeps the plain bar', () => {
    let view = render(
      <ClubhouseFrame userData={coach} shell={shell} pathname="/golf/dashboard/settings" forceRebuilt>
        <p aria-busy="true">Loading</p>
      </ClubhouseFrame>,
    );
    expect(code('CH-1402')).toBeNull();
    expect(document.querySelector('.ch-topbar .ch-topbar__ptitle')!.textContent).toBe('Settings');
    view.unmount();
    view = render(
      <ClubhouseFrame userData={coach} shell={shell} pathname="/golf/dashboard/settings/notifications" forceRebuilt>
        <p aria-busy="true">Loading</p>
      </ClubhouseFrame>,
    );
    const title = code('CH-1402')!.querySelector('.ch-pbar__title')!;
    expect(title.textContent).toBe('Notifications');
    expect(title.firstElementChild!.className).toBe('ch-sr-only');
    view.unmount();
    // Team is an old address (it opens Settings): a coach there gets the not-rebuilt notice under the plain bar, once the alias has
    // had its CH_ALIAS_WAIT_MS to redirect (A30: an old address on its way somewhere draws a blank canvas first).
    vi.useFakeTimers();
    try {
      render(
        <ClubhouseFrame userData={coach} shell={shell} pathname="/golf/dashboard/team">
          <p>Team body</p>
        </ClubhouseFrame>,
      );
      expect(code('CH-1301')).toBeNull();
      act(() => vi.advanceTimersByTime(CH_ALIAS_WAIT_MS));
    } finally {
      vi.useRealTimers();
    }
    expect(code('CH-1301')).not.toBeNull();
    expect(code('CH-1402')).toBeNull();
    expect(document.querySelector('.ch-topbar')!.getAttribute('data-phone')).toBe('root');
  });

  it('CH-1402 each phone address draws the bar its page draws (kept in step with the pages\' PhoneTops)', () => {
    const uuid = '0b6f2c1e-8d1a-4c47-9a53-2f1e7b0c9d10';
    const bar = (path: string, role: 'coach' | 'player', query?: string) => {
      const t = phonePushedTop(path, role, query == null ? null : new URLSearchParams(query));
      return t && `${t.back} | ${t.title}${t.quiet ? ' (quiet)' : ''}${t.parent ? ` -> ${t.parent}` : ''}${t.form ? ' (form)' : ''}`;
    };
    // Every section is a root on the strip (section-strip.md): the pages the More sheet once held draw no back link.
    for (const [path, role] of [
      ['/golf/dashboard/roster', 'coach'],
      ['/golf/dashboard/recruiting', 'coach'],
      ['/golf/dashboard/qualifiers', 'coach'],
      ['/golf/dashboard/team-hub', 'coach'],
      ['/golf/dashboard/messages', 'coach'],
      ['/golf/dashboard/settings', 'coach'],
      ['/golf/dashboard/calendar', 'player'],
      ['/golf/dashboard/roster', 'player'],
      ['/golf/dashboard/stats', 'player'],
      ['/golf/dashboard/qualifiers', 'player'],
      ['/golf/dashboard/classes', 'player'],
      ['/golf/dashboard/settings/', 'player'],
    ] as const)
      expect(bar(path, role)).toBeNull();
    // Pages below another go up to it.
    expect(bar(`/golf/dashboard/qualifiers/${uuid}`, 'coach')).toBe('Qualifiers | Qualifier -> /golf/dashboard/qualifiers');
    expect(bar(`/golf/dashboard/qualifiers/${uuid}/selection`, 'coach')).toBe(`Qualifier | Selections -> /golf/dashboard/qualifiers/${uuid}`);
    // A round opens from Stats, Rounds, Home or Team: Back returns to whichever it was (D-41, FID-STATS-5).
    expect(bar(`/golf/dashboard/rounds/${uuid}`, 'coach')).toBe('Back | Round');
    expect(bar(`/golf/dashboard/rounds/${uuid}`, 'player')).toBe('Back | Round');
    expect(bar('/golf/dashboard/rounds/recover', 'player')).toBe('Rounds | Recover -> /golf/dashboard/rounds');
    // The coach's full-page forms: a plain Cancel back to where they came from (QualifierForm).
    expect(bar('/golf/dashboard/qualifiers/new', 'coach')).toBe('Cancel | New qualifier -> /golf/dashboard/qualifiers (form)');
    expect(bar(`/golf/dashboard/qualifiers/${uuid}/edit`, 'coach')).toBe(`Cancel | Edit qualifier -> /golf/dashboard/qualifiers/${uuid} (form)`);
    // The query decides two bars. A Settings section named in the address opens pushed and goes back to the list (SettingsPhone),
    // as an old Settings address does; an unknown section is the list. A coach's player on Stats goes back to the team.
    expect(bar('/golf/dashboard/settings', 'coach', 'section=team')).toBe('Settings | Team (quiet) -> /golf/dashboard/settings');
    expect(bar('/golf/dashboard/settings', 'player', 'section=golf')).toBe('Settings | Golf profile (quiet) -> /golf/dashboard/settings');
    expect(bar('/golf/dashboard/settings', 'coach', 'section=golf')).toBeNull();
    expect(bar('/golf/dashboard/settings/notifications', 'coach')).toBe('Settings | Notifications (quiet) -> /golf/dashboard/settings');
    expect(bar('/golf/dashboard/settings/coaching-intelligence', 'coach')).toBe('Settings | CoachHelm (quiet) -> /golf/dashboard/settings');
    expect(bar('/golf/dashboard/settings/coaching-intelligence', 'player')).toBe('Settings | Account (quiet) -> /golf/dashboard/settings');
    expect(bar('/golf/dashboard/settings/notifications', 'player', 'section=account')).toBe('Settings | Account (quiet) -> /golf/dashboard/settings');
    expect(bar('/golf/dashboard/stats', 'coach', 'player=0b6f2c1e&window=season')).toBe('Team | Player stats -> /golf/dashboard/stats');
    expect(bar('/golf/dashboard/stats', 'player', 'player=0b6f2c1e')).toBeNull();
    // Tab roots, the player's Messages (a tab root's title under More), a new round, the round itself, and the coach's
    // pages a player only meets as the coach-only notice draw their own.
    for (const [path, role, query] of [
      ['/golf/dashboard', 'coach', ''],
      ['/golf/dashboard/coachhelm', 'coach', ''],
      ['/golf/dashboard/calendar', 'coach', ''],
      ['/golf/dashboard/stats', 'coach', 'window=season'],
      ['/golf/dashboard/rounds', 'player', ''],
      ['/golf/dashboard/team-hub', 'player', ''],
      ['/golf/dashboard/messages', 'player', ''],
      ['/golf/dashboard/rounds/new', 'player', ''],
      [`/golf/dashboard/rounds/continue/${uuid}`, 'player', ''],
      ['/golf/dashboard/qualifiers/new', 'player', ''],
      [`/golf/dashboard/qualifiers/${uuid}/edit`, 'player', ''],
      [`/golf/dashboard/qualifiers/${uuid}/selection`, 'player', ''],
    ] as const)
      expect(bar(path, role, query)).toBeNull();
  });

  it('CH-1402 a full-screen flow hides the tab bar from its address, as its page will', () => {
    const uuid = '0b6f2c1e-8d1a-4c47-9a53-2f1e7b0c9d10';
    expect(phoneFullScreen('/golf/dashboard/qualifiers/new', 'coach')).toBe(true);
    expect(phoneFullScreen(`/golf/dashboard/qualifiers/${uuid}/edit`, 'coach')).toBe(true);
    expect(phoneFullScreen('/golf/dashboard/rounds/new', 'player')).toBe(true);
    expect(phoneFullScreen(`/golf/dashboard/rounds/continue/${uuid}`, 'player')).toBe(true);
    expect(phoneFullScreen(`/golf/dashboard/qualifiers/${uuid}`, 'coach')).toBe(false);
    expect(phoneFullScreen('/golf/dashboard/qualifiers/new', 'player')).toBe(false);
    expect(phoneFullScreen('/golf/dashboard/rounds', 'player')).toBe(false);
    expect(phoneFullScreen('/golf/dashboard/rounds/new', 'coach')).toBe(false);
  });

  it('CH-1402 a form loads under its Cancel with the tab bar already hidden; a Settings section and a coach\'s player under their own back link', () => {
    const { unmount, rerender } = render(
      <ClubhouseFrame userData={coach} shell={shell} pathname="/golf/dashboard/qualifiers/new" forceRebuilt>
        <p aria-busy="true">Loading the form</p>
      </ClubhouseFrame>,
    );
    const cancel = within(code('CH-1402') as HTMLElement).getByRole('button', { name: 'Cancel' });
    expect(cancel.classList.contains('is-text')).toBe(true);
    expect(cancel.querySelector('svg')).toBeNull();
    expect(code('CH-1402')!.querySelector('.ch-pbar__title')!.textContent).toBe('New qualifier');
    expect(document.querySelector('.ch-root')!.hasAttribute('data-phone-notabs')).toBe(true);
    // The form arrives: its own Cancel and Create replace the stand-in; the tab bar stays hidden.
    rerender(
      <ClubhouseFrame userData={coach} shell={shell} pathname="/golf/dashboard/qualifiers/new" forceRebuilt>
        <PhoneTop title="New qualifier" back={{ label: 'Cancel', chevron: false, onBack: () => {} }} action={<button type="button">Create</button>} />
      </ClubhouseFrame>,
    );
    expect(code('CH-1402')).toBeNull();
    expect(within(document.querySelector('.ch-topbar') as HTMLElement).getAllByRole('button', { name: 'Cancel' })).toHaveLength(1);
    expect(document.querySelector('.ch-root')!.hasAttribute('data-phone-notabs')).toBe(true);
    unmount();
    const { unmount: off } = render(
      <ClubhouseFrame userData={coach} shell={shell} pathname="/golf/dashboard/settings" search="section=team" forceRebuilt>
        <p aria-busy="true">Loading</p>
      </ClubhouseFrame>,
    );
    expect(within(code('CH-1402') as HTMLElement).getByRole('button', { name: 'Back to Settings' })).toBeTruthy();
    expect(code('CH-1402')!.querySelector('.ch-pbar__title')!.textContent).toBe('Team');
    off();
    render(
      <ClubhouseFrame userData={coach} shell={shell} pathname="/golf/dashboard/stats" search="player=0b6f2c1e" forceRebuilt>
        <p aria-busy="true">Loading</p>
      </ClubhouseFrame>,
    );
    expect(within(code('CH-1402') as HTMLElement).getByRole('button', { name: 'Back to Team' })).toBeTruthy();
    expect(code('CH-1402')!.querySelector('.ch-pbar__title')!.textContent).toBe('Player stats');
    expect(document.querySelector('.ch-root')!.hasAttribute('data-phone-notabs')).toBe(false);
  });

  it('CH-1402 a new round keeps its own band and the plain bar, with the tab bar hidden from its first frame', () => {
    const player = { role: 'player', name: 'Jonah Okafor', teamName: 'Varsity' } as unknown as GolfUserData;
    render(
      <ClubhouseFrame userData={player} shell={shell} pathname="/golf/dashboard/rounds/new">
        <p aria-busy="true">Loading the round</p>
      </ClubhouseFrame>,
    );
    expect(code('CH-1402')).toBeNull();
    expect(document.querySelector('.ch-topbar')!.getAttribute('data-phone')).toBe('root');
    expect(document.querySelector('.ch-root')!.hasAttribute('data-phone-notabs')).toBe(true);
  });
});

describe('Shell · phone form', () => {
  it('11901 a full-page form hides the phone tab bar while it is open (usePhoneTabsHidden)', () => {
    function Form({ on }: { on: boolean }) {
      usePhoneTabsHidden(on);
      return <p>Form</p>;
    }
    const shell: ChShellData = { pendingJoinRequests: null };
    const { rerender } = render(
      <ClubhouseFrame userData={coach} shell={shell} pathname="/golf/dashboard/qualifiers" forceRebuilt>
        <Form on />
      </ClubhouseFrame>,
    );
    expect(document.querySelector('.ch-root')!.hasAttribute('data-phone-notabs')).toBe(true);
    rerender(
      <ClubhouseFrame userData={coach} shell={shell} pathname="/golf/dashboard/qualifiers" forceRebuilt>
        <Form on={false} />
      </ClubhouseFrame>,
    );
    expect(document.querySelector('.ch-root')!.hasAttribute('data-phone-notabs')).toBe(false);
  });
});

describe('Shell · demo pricing nudge', () => {
  // DemoPricingNudge's session keys (components/demo/arm-nudge.ts).
  const TOUR = 'golf_demo_tour';
  const NUDGED = 'golf_demo_pricing_nudged';
  // Eight taps, the nudge's click threshold, well inside its 30 second timer.
  const tapEight = () =>
    act(() => {
      for (let i = 0; i < 8; i += 1) window.dispatchEvent(new Event('pointerdown'));
    });
  afterEach(() => {
    window.sessionStorage.clear();
    window.history.replaceState(null, '', '/');
  });

  it('a real account never gets the demo’s pricing nudge, even from a demo link, and the tab’s demo tour ends', () => {
    // A demo visit earlier in this tab left its tour flag; now a real coach is signed in, on a link that still says demo.
    window.sessionStorage.setItem(TOUR, '1');
    window.history.replaceState(null, '', '/golf/dashboard?demo=1');
    render(
      <ClubhouseFrame userData={coach} shell={{ pendingJoinRequests: 2 }} pathname="/golf/dashboard" forceRebuilt>
        <p>Page body</p>
      </ClubhouseFrame>,
    );
    expect(window.sessionStorage.getItem(TOUR)).toBeNull();
    tapEight();
    expect(window.sessionStorage.getItem(NUDGED)).toBeNull();
    expect(window.sessionStorage.getItem(TOUR)).toBeNull();
  });

  it('the shared demo coach’s session still arms it from the demo link, and eight taps fire it', () => {
    window.history.replaceState(null, '', '/golf/dashboard?demo=1');
    render(
      <ClubhouseFrame userData={coach} shell={{ pendingJoinRequests: 2, demo: true }} pathname="/golf/dashboard" forceRebuilt>
        <p>Page body</p>
      </ClubhouseFrame>,
    );
    expect(window.sessionStorage.getItem(TOUR)).toBe('1');
    // CH-1915: the welcome comes first, and nothing done in it counts towards the nudge.
    expect(screen.getByRole('dialog', { name: `Welcome to ${coach.teamName}` })).toBeTruthy();
    expect(screen.getByRole('link', { name: /See who’s losing shots/ }).getAttribute('href')).toBe('/golf/dashboard/stats');
    tapEight();
    expect(window.sessionStorage.getItem(NUDGED)).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Look around on my own' }));
    tapEight();
    expect(window.sessionStorage.getItem(NUDGED)).toBe('1');
  });
});

describe('Shell · phone back', () => {
  it('CH-1906 the back gesture pops the top pushed screen; closing from the UI takes its entry back off', async () => {
    // A pop up an earlier test closed left a forward step, which the next push replaces: start from the end of the history.
    window.history.pushState(null, '');
    const start = window.history.length;
    let setDepth: (n: number) => void = () => {};
    function Stack() {
      const [depth, set] = useState(0);
      setDepth = set;
      usePhoneStackHistory(depth, (level) => set(level));
      return <p data-testid="depth">{depth}</p>;
    }
    render(<Stack />);
    act(() => setDepth(1));
    act(() => setDepth(2));
    expect(window.history.length).toBe(start + 2);
    act(() => window.history.back());
    await waitFor(() => expect(screen.getByTestId('depth').textContent).toBe('1'));
    act(() => setDepth(0));
    await waitFor(() => expect((window.history.state as { chPhone?: number } | null)?.chPhone ?? 0).toBe(0));
    expect(screen.getByTestId('depth').textContent).toBe('0');
  });
});

/** P001 behaviour contracts with no catalog row (config/clubhouse/bridge-contracts.json, D-69). */
describe('Shell · behaviour contracts (P001)', () => {
  const shell: ChShellData = { pendingJoinRequests: 2 };
  const player = { role: 'player', name: 'Theo Marchetti', teamName: 'Varsity' } as unknown as GolfUserData;

  it('10102 the frame is the sidebar, the top bar, the page and the phone section menu; 10802 a route not rebuilt for the role shows the notice, never the page', () => {
    const { unmount } = render(
      <ClubhouseFrame userData={coach} shell={shell} pathname="/golf/dashboard/roster">
        <p>Roster body</p>
      </ClubhouseFrame>,
    );
    expect(screen.getByRole('complementary', { name: 'Sidebar' })).toBeTruthy();
    expect(document.querySelector('.ch-topbar')).not.toBeNull();
    expect(document.getElementById('ch-smenu')).not.toBeNull();
    expect(screen.getByRole('button', { name: /^Menu/ }).getAttribute('aria-controls')).toBe('ch-smenu');
    expect(document.getElementById('ch-content')!.textContent).toMatch(/Roster body/);
    unmount();
    // rounds/continue is a real dashboard folder with no screen of its own for either role: a player on that address gets the notice.
    const second = render(
      <ClubhouseFrame userData={player} shell={shell} pathname="/golf/dashboard/rounds/continue">
        <p>Continue body</p>
      </ClubhouseFrame>,
    );
    expect(screen.queryByText('Continue body')).toBeNull();
    expect(code('CH-1301')).not.toBeNull();
    second.unmount();
    // F-0025: a mistyped address is no dashboard folder at all: its segment (the not-found page, CH-1306) renders.
    render(
      <ClubhouseFrame userData={player} shell={shell} pathname="/golf/dashboard/zz-x">
        <p data-ch-code="CH-1306">We couldn’t find that</p>
      </ClubhouseFrame>,
    );
    expect(code('CH-1306')).not.toBeNull();
    expect(code('CH-1301')).toBeNull();
  });

  it('F-0066 a player’s Stats address drops the coach-only ?player=, keeping the rest; a coach’s does not', () => {
    routerSpy.replace.mockClear();
    const first = render(
      <ClubhouseFrame userData={player} shell={shell} pathname="/golf/dashboard/stats" search="player=x&window=season">
        <p>Stats body</p>
      </ClubhouseFrame>,
    );
    expect(routerSpy.replace).toHaveBeenCalledWith('/golf/dashboard/stats?window=season', { scroll: false });
    first.unmount();
    routerSpy.replace.mockClear();
    render(
      <ClubhouseFrame userData={coach} shell={shell} pathname="/golf/dashboard/stats" search="player=x&window=season">
        <p>Stats body</p>
      </ClubhouseFrame>,
    );
    expect(routerSpy.replace).not.toHaveBeenCalled();
  });

  it('10802 L-004: a role on the other role’s page waits on its own nearest page, never a lock or “isn’t available here”', () => {
    const { unmount } = render(
      <ClubhouseFrame userData={player} shell={shell} pathname="/golf/dashboard/recruiting">
        <p>Recruiting body</p>
      </ClubhouseFrame>,
    );
    // L-004 (owner, 18 Nov 2026): a player's Recruiting and Intelligence addresses move on (Home, their CoachHelm). The frame
    // waits on the destination and renders the segment hidden so its layout's redirect runs; no lock is drawn first.
    expect(screen.queryByRole('heading', { level: 1, name: /^Only coaches use / })).toBeNull();
    expect(document.querySelector('[data-ch-alias-wait]')).not.toBeNull();
    unmount();
    const old = render(
      <ClubhouseFrame userData={player} shell={shell} pathname="/golf/dashboard/intelligence">
        <p>Intelligence body</p>
      </ClubhouseFrame>,
    );
    expect(screen.queryByRole('heading', { level: 1, name: /^Only coaches use / })).toBeNull();
    expect(document.querySelector('[data-ch-alias-wait]')).not.toBeNull();
    old.unmount();
    // Courses has nothing of either role's, so a player is sent Home like a coach (GAP-R-12): the wait for that, never
    // "Courses isn’t available here".
    const courses = render(
      <ClubhouseFrame userData={player} shell={shell} pathname="/golf/dashboard/courses">
        <p>Courses body</p>
      </ClubhouseFrame>,
    );
    expect(screen.queryByRole('heading', { level: 1, name: /isn.t available here$|^Only coaches use / })).toBeNull();
    courses.unmount();
    // L-004: a coach on Classes (rebuilt for players only) waits on Home, not "isn't available here".
    render(
      <ClubhouseFrame userData={coach} shell={shell} pathname="/golf/dashboard/classes">
        <p>Classes body</p>
      </ClubhouseFrame>,
    );
    expect(screen.queryByRole('heading', { level: 1, name: /isn.t available here$/ })).toBeNull();
    expect(document.querySelector('[data-ch-alias-wait]')).not.toBeNull();
  });

  it('10301 the bell reads its list again every time it opens', async () => {
    const user = userEvent.setup();
    const api = bell({});
    const button = screen.getByRole('button', { name: /Notifications/ });
    await user.click(button);
    await screen.findByText('Ava in Varsity team');
    await user.keyboard('{Escape}');
    await user.click(button);
    await waitFor(() => expect(api.load).toHaveBeenCalledTimes(2));
  });

  it('on the phone the feed is read once the page settles, so the first open lands on its cards, not the skeleton (Simulator, 2026-10-14)', async () => {
    const real = window.matchMedia;
    window.matchMedia = ((q: string) => ({ ...real(q), matches: q === '(max-width: 820px), (max-height: 500px) and (pointer: coarse)' })) as typeof window.matchMedia;
    let opened!: () => void;
    const first = new Promise<void>((r) => (opened = r));
    try {
      // The open's own read never answers here: the cards on screen can only be the settled read's.
      const load = vi
        .fn<ChBellApi['load']>()
        .mockImplementationOnce(() => {
          opened();
          return Promise.resolve({ success: true, data: { items: [item()] } });
        })
        .mockImplementation(() => new Promise(() => {}));
      bell({ load });
      await act(() => first);
      expect(load).toHaveBeenCalledTimes(1);
      await userEvent.setup().click(screen.getByRole('button', { name: /Notifications/ }));
      expect(await screen.findByText('Ava in Varsity team')).toBeTruthy();
      expect(document.querySelector('.ch-bst-skel')).toBeNull();
    } finally {
      window.matchMedia = real;
    }
  });

  it('11301 Mark all read clears the rows at once, and puts them back when the write fails', async () => {
    const user = userEvent.setup();
    let fail: (v: { success: false; error: string }) => void = () => {};
    bell({ markAll: vi.fn(() => new Promise<{ success: false; error: string }>((r) => (fail = r))) });
    await openAll(user);
    await screen.findByText('Ava in Varsity team');
    expect(unreadRows()).toHaveLength(1);
    await user.click(screen.getByRole('button', { name: 'Mark all read' }));
    expect(unreadRows()).toHaveLength(0);
    await user.click(await screen.findByRole('button', { name: 'Dismiss notification' }));
    expect(unreadRows()).toHaveLength(0);
    await act(async () => fail({ success: false, error: 'nope' }));
    await expectCode('CH-1001');
    expect(unreadRows()).toHaveLength(1);
  });

  it('CH-1004 opening a notification the server did not keep as read puts the row back unread and says so', async () => {
    const user = userEvent.setup();
    const api = bell({ markRead: vi.fn(() => Promise.resolve({ success: false, error: 'Failed to mark notification read' })) });
    await openAll(user);
    await user.click(await screen.findByText('Ava in Varsity team'));
    expect(api.markRead).toHaveBeenCalledTimes(1);
    await expectCode('CH-1004', /Couldn’t mark it read/);
    expect(code('CH-1004')!.textContent).toMatch(/They show as unread again/);
    await openAll(user);
    await waitFor(() => expect(unreadRows()).toHaveLength(1));
  });

  it('CH-1004 a read the server kept, or one with no answer, says nothing', async () => {
    const user = userEvent.setup();
    const api = bell({ markRead: vi.fn(() => Promise.resolve({ success: true })) });
    await openAll(user);
    await user.click(await screen.findByText('Ava in Varsity team'));
    await waitFor(() => expect(api.markRead).toHaveBeenCalledTimes(1));
    await new Promise((r) => setTimeout(r, 20));
    expect(code('CH-1004')).toBeNull();
  });

  it('CH-1307 the badge counts unread rows past the newest 30, and the list says so', async () => {
    const user = userEvent.setup();
    const feed = Array.from({ length: 30 }, (_, i) => item({ id: `n${i}`, title: `Note ${i}`, read_at: i === 0 ? null : new Date().toISOString() }));
    bell({ unread: 4, load: vi.fn(() => Promise.resolve({ success: true, data: { items: feed } })) });
    await openAll(user);
    await screen.findByText('Note 0');
    await expectCode('CH-1307', /^3 older unread aren’t listed here\. Mark all read clears them\./);
  });

  it('CH-1307 a short list has no older rows to mention', async () => {
    const user = userEvent.setup();
    bell({ unread: 1 });
    await user.click(screen.getByRole('button', { name: /Notifications/ }));
    await screen.findByText('Ava in Varsity team');
    expect(code('CH-1307')).toBeNull();
  });

  function Saver({ fn, done = 'Profile saved' }: { fn: () => Promise<{ success: boolean; error?: string }>; done?: string }) {
    const a = useAction('test.save', fn, { done, failed: "Couldn't save your profile", code: 'CH-8001' });
    return (
      <button type="button" onClick={() => void a.run()}>
        Save
      </button>
    );
  }

  it('10901 a change that lands names itself in a toast with the success haptic; an empty done line shows no toast', async () => {
    const user = userEvent.setup();
    const { unmount } = wrap(<Saver fn={() => Promise.resolve({ success: true })} />);
    await user.click(screen.getByRole('button', { name: 'Save' }));
    await screen.findByText('Profile saved');
    expect(hapticSpy).toHaveBeenCalledWith('success');
    unmount();
    wrap(<Saver fn={() => Promise.resolve({ success: true })} done="" />);
    await user.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(hapticSpy).toHaveBeenCalledTimes(2));
    expect(document.querySelector('.ch-toast')).toBeNull();
  });

  it('11402 Retry on an error toast runs the same action again', async () => {
    const user = userEvent.setup();
    const fn = vi.fn().mockResolvedValueOnce({ success: false, error: 'nope' }).mockResolvedValueOnce({ success: true });
    wrap(<Saver fn={fn} />);
    await user.click(screen.getByRole('button', { name: 'Save' }));
    await expectCode('CH-8001', /Couldn't save your profile/);
    await user.click(screen.getByRole('button', { name: 'Try again' }));
    await screen.findByText('Profile saved');
    expect(fn).toHaveBeenCalledTimes(2);
  });

  it('11401 a crashed page offers Try again (Reload after an update), locks it while retrying, and counts the tries', async () => {
    const user = userEvent.setup();
    const onRetry = vi.fn();
    const view = (props: { kind: RouteErrorKind; isRetrying: boolean; retryCount: number }) => (
      <LazyMotion features={domAnimation}>
        <div className="ch-root" data-ui="clubhouse">
          <RouteErrorView {...props} onRetry={onRetry} homePath="/golf/dashboard" />
        </div>
      </LazyMotion>
    );
    const { rerender } = render(view({ kind: 'unknown', isRetrying: false, retryCount: 0 }));
    await user.click(screen.getByRole('button', { name: 'Try again' }));
    expect(onRetry).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('link', { name: 'Back to Home' }).getAttribute('href')).toBe('/golf/dashboard');
    rerender(view({ kind: 'unknown', isRetrying: true, retryCount: 1 }));
    // A busy key stays focusable: aria-disabled, not the disabled attribute (component behaviour audit 2026-12-03, B1).
    expect((screen.getByRole('button', { name: 'Trying again…' }) as HTMLButtonElement).getAttribute('aria-disabled')).toBe('true');
    rerender(view({ kind: 'chunk', isRetrying: false, retryCount: 2 }));
    expect(screen.getByRole('button', { name: 'Reload' })).toBeTruthy();
    expect(screen.getByText('Tried again 2 times.')).toBeTruthy();
  });

  it('12301 a thrown action is reported with its surface; a refused one is reported at low severity', async () => {
    const { chReport } = await import('../lib/track');
    const report = vi.mocked(chReport);
    report.mockClear();
    const user = userEvent.setup();
    const { unmount } = wrap(<Saver fn={() => Promise.reject(new Error('boom'))} />);
    await user.click(screen.getByRole('button', { name: 'Save' }));
    await expectCode('CH-8001');
    expect(report).toHaveBeenCalledWith(expect.any(Error), { surface: 'test', action: 'test.save' });
    unmount();
    report.mockClear();
    wrap(<Saver fn={() => Promise.resolve({ success: false, error: 'nope' })} />);
    await user.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(report).toHaveBeenCalledWith(expect.any(Error), { surface: 'test', action: 'test.save', severity: 'low' }));
  });
});
