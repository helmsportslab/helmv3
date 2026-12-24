import { LazyMotion, domAnimation } from 'motion/react';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

/** messages-20: each other team's unread beside its name wherever a coach picks a team; read when the list opens. */

vi.mock('../../lib/sign-out', () => ({ chSignOut: vi.fn() }));
vi.mock('../../lib/haptics', () => ({ haptic: vi.fn() }));
const report = vi.hoisted(() => vi.fn());
vi.mock('../../lib/track', () => ({ chReport: report, chTrail: vi.fn(), chTagSession: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), back: vi.fn(), refresh: vi.fn(), prefetch: vi.fn() }), usePathname: () => '/golf/dashboard', useSearchParams: () => new URLSearchParams() }));
vi.mock('@/hooks/golf/use-appearance-preferences', () => ({ useAppearancePreferences: () => ({ showAnimations: false, updatePreferences: vi.fn() }) }));
vi.mock('@/contexts/notification-badge-context', () => ({
  useNotificationBadges: () => ({ notificationsUnread: 0, calendarNotifications: 0, messages: 0, announcements: 0, tasks: 0, travel: 0, refetch: vi.fn() }),
}));
const getOtherTeamsUnread = vi.hoisted(() => vi.fn());
vi.mock('@/app/golf/actions/team-switcher', () => ({ setActiveTeam: vi.fn(), getOtherTeamsUnread }));

import type { GolfUserData } from '@/contexts/golf-user-context';
import '../../__tests__/dialog-polyfill';
import { PhoneNav } from '../../__tests__/phone-nav-harness';
import { ToastProvider } from '../../ui/Toast';
import { Sidebar } from '../Sidebar';
import type { ChShellData } from '../../data/shell';
import type { ChTeamSwitch } from '../team-switch';

const coach = { role: 'coach', name: 'Maya Reyes', teamName: 'Men' } as unknown as GolfUserData;
const shell = { pendingJoinRequests: null, viewerIsHeadCoach: true } as unknown as ChShellData;
const model: ChTeamSwitch = { activeId: 'A', choices: [{ id: 'A', label: 'Men' }, { id: 'B', label: 'Women' }] };
const asCoach = { role: 'coach' as const };

const wrap = (node: React.ReactNode) =>
  render(
    <LazyMotion features={domAnimation}>
      <ToastProvider>
        <div className="ch-root" data-ui="clubhouse">
          {node}
        </div>
      </ToastProvider>
    </LazyMotion>,
  );
const sidebar = <Sidebar userData={coach} shell={shell} pathname="/golf/dashboard" teamSwitch={model} />;
const phone = <PhoneNav pathname="/golf/dashboard" shell={shell} {...asCoach} user={{ name: 'Maya Reyes', teamName: 'Men' }} teamSwitch={model} />;

const places = [
  { place: 'the sidebar switcher', ui: sidebar, opener: 'Men. Switch team', team: { role: 'option', current: 'Men' } },
  { place: 'the account menu', ui: sidebar, opener: 'Maya Reyes, Head coach · Men', team: { role: 'menuitemradio', current: 'Men' } },
  { place: 'the phone account sheet', ui: phone, opener: 'Account', team: { role: 'button', current: 'Men' } },
] as const;

beforeEach(() => {
  Element.prototype.scrollTo = vi.fn();
  report.mockReset();
  getOtherTeamsUnread.mockReset();
});

describe.each(places)('$place', ({ ui, opener, team }) => {
  it('asks only when it opens, then shows 2 beside the other team and says it after the name', async () => {
    getOtherTeamsUnread.mockResolvedValue({ B: 2 });
    const user = userEvent.setup();
    wrap(ui);
    expect(getOtherTeamsUnread).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: opener }));
    const row = await screen.findByRole(team.role, { name: /^Women\s?, 2 unread messages$/ });
    expect(within(row).getByText('2')).toHaveAttribute('aria-hidden', 'true');
    expect(screen.getByRole(team.role, { name: team.current })).toBeTruthy();
    expect(getOtherTeamsUnread).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['none', { B: 0 }],
    ['a count that could not be read', { B: null }],
  ])('shows no number for %s', async (_what, counts) => {
    getOtherTeamsUnread.mockResolvedValue(counts);
    const user = userEvent.setup();
    wrap(ui);
    await user.click(screen.getByRole('button', { name: opener }));
    await waitFor(() => expect(getOtherTeamsUnread).toHaveBeenCalled());
    expect((await screen.findByRole(team.role, { name: 'Women' })).textContent).toBe('Women');
  });

  it('still lists the teams when the read throws, with no number, and reports it', async () => {
    getOtherTeamsUnread.mockRejectedValue(new Error('offline'));
    const user = userEvent.setup();
    wrap(ui);
    await user.click(screen.getByRole('button', { name: opener }));
    await waitFor(() => expect(report).toHaveBeenCalled());
    expect((await screen.findByRole(team.role, { name: 'Women' })).textContent).toBe('Women');
  });
});

it('opened again, it reads again and never shows last time’s number meanwhile; one message is said in the singular', async () => {
  getOtherTeamsUnread.mockResolvedValueOnce({ B: 1 });
  const user = userEvent.setup();
  wrap(sidebar);
  const key = screen.getByRole('button', { name: 'Men. Switch team' });
  await user.click(key);
  await screen.findByRole('option', { name: /^Women\s?, 1 unread message$/ });
  // Focus moves into the list a frame after it opens, and Escape is heard there.
  await waitFor(() => expect(screen.getByRole('option', { name: 'Men' })).toBe(document.activeElement));
  await user.keyboard('{Escape}');
  await waitFor(() => expect(screen.queryByRole('listbox')).toBeNull());
  getOtherTeamsUnread.mockReturnValueOnce(new Promise(() => {}));
  await user.click(key);
  expect((await screen.findByRole('option', { name: 'Women' })).textContent).toBe('Women');
  expect(getOtherTeamsUnread).toHaveBeenCalledTimes(2);
});
