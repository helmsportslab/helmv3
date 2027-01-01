import { LazyMotion, domAnimation } from 'motion/react';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { GolfUserData } from '@/contexts/golf-user-context';

const signOutSpy = vi.hoisted(() => vi.fn());
vi.mock('../../lib/sign-out', () => ({ chSignOut: signOutSpy }));
vi.mock('../../lib/haptics', () => ({ haptic: vi.fn() }));
vi.mock('../../lib/track', () => ({ chReport: vi.fn(), chTrail: vi.fn(), chTagSession: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), back: vi.fn(), refresh: vi.fn(), prefetch: vi.fn() }), usePathname: () => '/golf/dashboard' }));
vi.mock('@/hooks/golf/use-appearance-preferences', () => ({ useAppearancePreferences: () => ({ showAnimations: false, updatePreferences: vi.fn() }) }));
vi.mock('@/contexts/notification-badge-context', () => ({
  useNotificationBadges: () => ({ notificationsUnread: 0, calendarNotifications: 0, messages: 0, announcements: 0, tasks: 0, travel: 0, refetch: vi.fn() }),
}));
const setActiveTeam = vi.hoisted(() => vi.fn());
vi.mock('@/app/golf/actions/team-switcher', () => ({ setActiveTeam }));

import { ToastProvider } from '../../ui/Toast';
import { Sidebar } from '../Sidebar';
import { expectLabelInName } from '../../__tests__/label-in-name';
import type { ChShellData } from '../../data/shell';

const coach = { role: 'coach', name: 'Maya Reyes', teamName: 'Varsity' } as unknown as GolfUserData;
const shell = { pendingJoinRequests: null, viewerIsHeadCoach: true } as unknown as ChShellData;

function mount(teamSwitch: Parameters<typeof Sidebar>[0]['teamSwitch'] = null) {
  return render(
    <LazyMotion features={domAnimation}>
      <ToastProvider>
        <div className="ch-root" data-ui="clubhouse">
          <Sidebar userData={coach} shell={shell} pathname="/golf/dashboard" teamSwitch={teamSwitch} />
        </div>
      </ToastProvider>
    </LazyMotion>,
  );
}

const trigger = () => screen.getByRole('button', { name: 'Maya Reyes, Head coach · Varsity' });
const open = () => act(() => void fireEvent.click(trigger()));
const menu = () => screen.getByRole('menu', { name: 'Account' });
const rows = () => Array.from(menu().querySelectorAll('[role="menuitem"],[role="menuitemradio"]')).map((r) => r.textContent);

beforeEach(() => {
  signOutSpy.mockReset();
  setActiveTeam.mockReset();
});
afterEach(cleanup);

describe('the sidebar identity is the account menu (B11)', () => {
  it('F-0011: its name is the words on it, the person and their role, and stays when the folded rail hides them', () => {
    mount();
    const key = trigger();
    // No aria-label for the face (initials, name, role) to disagree with (WCAG 2.5.3, axe label-content-name-mismatch).
    expect(key).not.toHaveAttribute('aria-label');
    expectLabelInName(key, 'Maya Reyes Head coach · Varsity');
    // The name is its own text, not the drawn block's: the folded rail hides that block (shell.css) and the key keeps its name.
    expect(key.querySelector('.ch-identity__txt')).toHaveAttribute('aria-hidden', 'true');
  });

  it('keeps the identity block when closed, and opens a menu of Settings, What’s new, Help, Report a problem, Send a suggestion and Sign out', async () => {
    mount();
    const key = trigger();
    expect(key).toHaveClass('ch-identity');
    expect(key.querySelector('.ch-identity__meta')?.textContent).toBe('Head coach · Varsity');
    expect(key).toHaveAttribute('aria-haspopup', 'menu');
    expect(key).toHaveAttribute('aria-expanded', 'false');
    open();
    expect(key).toHaveAttribute('aria-expanded', 'true');
    expect(rows()).toEqual(['Settings', 'What’s new', 'Help', 'Report a problem', 'Send a suggestion', 'Sign out']);
    // GAP-R-06: a coach reaches What's new without the command palette.
    expect(within(menu()).getByRole('menuitem', { name: 'What’s new' })).toHaveAttribute('href', '/golf/dashboard/whats-new');
    expect(within(menu()).getByRole('menuitem', { name: 'Settings' })).toHaveAttribute('href', '/golf/dashboard/settings');
    expect(within(menu()).getByRole('menuitem', { name: 'Help' })).toHaveAttribute('href', '/golf/dashboard/settings#set-help');
    // Focus lands on the menu itself, as every Menu's does (MENU-01, S3.5), and the down arrow reaches Settings.
    await waitFor(() => expect(document.activeElement).toBe(menu()));
    fireEvent.keyDown(menu(), { key: 'ArrowDown' });
    expect(document.activeElement).toBe(within(menu()).getByRole('menuitem', { name: 'Settings' }));
  });

  it('stands the phone’s identity card over the rows, outside the menu the keys move through', () => {
    mount();
    open();
    const card = document.querySelector('.ch-acard')!;
    expect(card.textContent).toContain('Maya Reyes Head coach · Varsity');
    expect(card.closest('.ch-menu')!.contains(menu())).toBe(true);
    expect(menu().contains(card)).toBe(false);
    expect(card.querySelector('a, button')).toBeNull();
  });

  it('Sign out is the one sign-out path (lib/sign-out.ts)', async () => {
    signOutSpy.mockResolvedValue(undefined);
    mount();
    open();
    act(() => void fireEvent.click(within(menu()).getByRole('menuitem', { name: 'Sign out' })));
    await waitFor(() => expect(signOutSpy).toHaveBeenCalledTimes(1));
  });

  it('a sign-out that fails says so, with a retry', async () => {
    signOutSpy.mockRejectedValue(new Error('offline'));
    mount();
    open();
    act(() => void fireEvent.click(within(menu()).getByRole('menuitem', { name: 'Sign out' })));
    expect(await screen.findByText('Couldn’t sign you out')).toBeInTheDocument();
  });

  it('a head coach on more than one team switches teams from it, the current one ticked', async () => {
    setActiveTeam.mockResolvedValue({ success: true });
    mount({ activeId: 't1', choices: [{ id: 't1', label: 'Varsity' }, { id: 't2', label: 'JV' }] });
    open();
    expect(rows()).toEqual(['Settings', 'Varsity', 'JV', 'What’s new', 'Help', 'Report a problem', 'Send a suggestion', 'Sign out']);
    expect(within(menu()).getByRole('menuitemradio', { name: 'Varsity' })).toHaveAttribute('aria-checked', 'true');
    // Seen as well as said: a tick, not only a tint.
    expect(menu().querySelectorAll('.lucide-check')).toHaveLength(1);
    expect(within(menu()).getByRole('menuitemradio', { name: 'Varsity' }).querySelector('.lucide-check')).not.toBeNull();
    act(() => void fireEvent.click(within(menu()).getByRole('menuitemradio', { name: 'JV' })));
    await waitFor(() => expect(setActiveTeam).toHaveBeenCalledWith('t2'));
  });
});

describe('What’s new in the account menu is a coach’s (GAP-R-06)', () => {
  it('a player’s menu has no What’s new row: the screen is a coach’s', () => {
    const player = { role: 'player', name: 'Jonah Kim', teamName: 'Varsity' } as unknown as GolfUserData;
    render(
      <LazyMotion features={domAnimation}>
        <ToastProvider>
          <div className="ch-root" data-ui="clubhouse">
            <Sidebar userData={player} shell={shell} pathname="/golf/dashboard" />
          </div>
        </ToastProvider>
      </LazyMotion>,
    );
    act(() => void fireEvent.click(screen.getByRole('button', { name: 'Jonah Kim, Player · Varsity' })));
    expect(rows()).toEqual(['Settings', 'Help', 'Report a problem', 'Send a suggestion', 'Sign out']);
  });
});
