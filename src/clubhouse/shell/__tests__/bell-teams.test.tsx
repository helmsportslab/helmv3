import { LazyMotion, domAnimation } from 'motion/react';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * Coach audit 13 Nov 2026 (§2 Notifications): with Guilford active, every item in the bell was Demo University's, with
 * no team on it, and opening "Message from Cole Bennett" landed on Guilford's Messages saying "Pick a conversation".
 * Now another team's item names its team, and opening it switches to that team first ("Switched to …"), then opens it.
 * A coach who can't switch is told so and stays where they are.
 */

vi.mock('../../lib/haptics', () => ({ haptic: vi.fn() }));
vi.mock('../../lib/track', () => ({ chReport: vi.fn(), chTrail: vi.fn(), chTagSession: vi.fn() }));
const routerSpy = vi.hoisted(() => ({ push: vi.fn(), back: vi.fn(), refresh: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => routerSpy, usePathname: () => '/golf/dashboard' }));
vi.mock('@/contexts/notification-badge-context', () => ({ useNotificationBadges: () => ({ notificationsUnread: 3, calendarNotifications: 0, messages: 0, announcements: 0, tasks: 0, travel: 0, refetch: vi.fn() }) }));
vi.mock('@/app/golf/actions/unified-notifications', () => ({ getUnifiedNotifications: vi.fn(), markNotificationRead: vi.fn(), markAllNotificationsRead: vi.fn() }));
const switcher = vi.hoisted(() => ({ setActiveTeam: vi.fn() }));
vi.mock('@/app/golf/actions/team-switcher', () => switcher);
const who = vi.hoisted(() => ({ user: null as null | Record<string, unknown> }));
const phone = vi.hoisted(() => ({ on: false }));
vi.mock('../../lib/use-phone', async (orig) => ({ ...(await orig<object>()), useChPhone: () => phone.on }));
vi.mock('@/contexts/golf-user-context', () => ({ useGolfUserOptional: () => who.user, useGolfUser: () => who.user }));

import type { UnifiedNotificationItem } from '@/app/golf/actions/unified-notifications-model';
import { Bell, BellSourceProvider, type ChBellApi } from '../Bell';
import { bellCards } from '../BellPane';
import { chNavKind } from '../../lib/nav-motion';
import { ToastProvider } from '../../ui/Toast';

// The cards are fetched apart from the page (lib/later.ts); a person has them by the time the page has sat idle.
beforeAll(() => bellCards.load());

const GUILFORD = { id: 'guilford', name: 'Guilford College Men’s Golf (Test Copy)' };
const DEMO = { id: 'demo', name: 'Demo University Golf' };
const DEMO_LINK = '/golf/dashboard/messages?conversation=c-demo';

const item = (id: string, title: string, team: UnifiedNotificationItem['team'], action_url = `/golf/dashboard/messages?conversation=${id}`): UnifiedNotificationItem => ({
  id,
  source: 'golf_calendar_notifications',
  category: 'messages',
  title,
  body: null,
  action_url,
  created_at: new Date().toISOString(),
  read_at: null,
  team,
});

const FEED = [
  item('c-demo', 'Message from Cole Bennett', DEMO, DEMO_LINK),
  item('c-mine', 'Message from Samanyu', GUILFORD),
  item('c-dm', 'Message from Ava', null),
];

const headCoach = { role: 'coach', userId: 'u1', name: 'Nick', teamId: GUILFORD.id, canSwitchTeams: true, coachTeams: [{ ...GUILFORD, gender: 'men' }, { ...DEMO, gender: 'men' }] };
const assistant = { ...headCoach, canSwitchTeams: false };

function openBell() {
  const api: ChBellApi = {
    unread: 3,
    load: vi.fn(() => Promise.resolve({ success: true, data: { items: FEED } })),
    markRead: vi.fn(() => Promise.resolve({ success: true })),
    markAll: vi.fn(() => Promise.resolve({ success: true })),
    refetchCount: vi.fn(),
  };
  const page = () => (
    <LazyMotion features={domAnimation}>
      <ToastProvider scope={String(who.user?.teamId ?? '')}>
        <div className="ch-root" data-ui="clubhouse">
          <BellSourceProvider api={api}>
            <Bell />
          </BellSourceProvider>
        </div>
      </ToastProvider>
    </LazyMotion>
  );
  const { rerender } = render(page());
  /** The new team's page lands, as the switch's own refresh brings it. */
  return { ...api, landOn: (teamId: string) => { who.user = { ...who.user, teamId }; rerender(page()); } };
}

async function showAll(u: ReturnType<typeof userEvent.setup>) {
  await u.click(screen.getByRole('button', { name: /Notifications/ }));
  // The desktop Bell is the glass panel: it opens on one at a time, and All is its list of every row.
  await u.click(await screen.findByRole('radio', { name: 'All' }));
  await screen.findByText('Message from Ava');
}

const card = (title: string) => screen.getByText(title).closest('button')!;

beforeEach(() => {
  phone.on = false;
  who.user = headCoach;
  switcher.setActiveTeam.mockReset();
});
afterEach(() => routerSpy.push.mockClear());

describe('another team’s notification', () => {
  it('names its team in the bell; this team’s and a direct message name none', async () => {
    const u = userEvent.setup();
    openBell();
    await showAll(u);
    expect(within(card('Message from Cole Bennett')).getByText('Demo University Golf')).toBeTruthy();
    expect(within(card('Message from Samanyu')).queryByText(GUILFORD.name)).toBeNull();
    expect(within(card('Message from Ava')).queryByText(/Golf/)).toBeNull();
  });

  // The phone bell is the one-at-a-time sheet (BellSheet): it opens on Focus, one card at a time, and All is its list of
  // every row. Another team's row names its team there, as the desktop's glass panel does.
  it('names its team on the phone’s rows too', async () => {
    phone.on = true;
    const u = userEvent.setup();
    openBell();
    await u.click(screen.getByRole('button', { name: /Notifications/ }));
    await u.click(await screen.findByRole('button', { name: /^All$/ }));
    await screen.findByText('Message from Ava');
    expect(within(card('Message from Cole Bennett')).getByText('Demo University Golf')).toBeTruthy();
    expect(within(card('Message from Samanyu')).queryByText(GUILFORD.name)).toBeNull();
  });

  it('opening it switches to that team, says so, then opens it', async () => {
    const u = userEvent.setup();
    let release: (v: { success: true }) => void = () => {};
    switcher.setActiveTeam.mockImplementation(() => new Promise((r) => (release = r)));
    const { landOn } = openBell();
    await showAll(u);
    await u.click(card('Message from Cole Bennett'));
    expect(switcher.setActiveTeam).toHaveBeenCalledWith(DEMO.id);
    expect(routerSpy.push).not.toHaveBeenCalled();
    // The bell has closed, so the page says something is happening: it fades and takes no taps.
    const switching = () => document.querySelector('.ch-root')!.hasAttribute('data-ch-switching');
    expect(switching()).toBe(true);
    release({ success: true });
    await waitFor(() => expect(routerSpy.push).toHaveBeenCalledWith(DEMO_LINK));
    await waitFor(() => expect(switching()).toBe(false));
    // Said once the team has landed: a team change clears the notices raised before it, so said earlier it flashed by.
    expect(screen.queryByText('Switched to Demo University Golf')).toBeNull();
    landOn(DEMO.id);
    expect(await screen.findByText('Switched to Demo University Golf')).toBeTruthy();
    // It swaps rather than slides: a slide's copy of the old team's page came back whole under the new one's.
    expect(chNavKind()).toBe('fade');
  });

  it('when the switch is refused, it says why and opens nothing', async () => {
    const u = userEvent.setup();
    switcher.setActiveTeam.mockResolvedValue({ success: false, reason: 'unauthorized' });
    openBell();
    await showAll(u);
    await u.click(card('Message from Cole Bennett'));
    expect(await screen.findByText('Couldn’t switch to Demo University Golf')).toBeTruthy();
    expect(screen.getByText('You aren’t staffed on that team.')).toBeTruthy();
    expect(document.querySelector('.ch-root')!.hasAttribute('data-ch-switching')).toBe(false);
    expect(routerSpy.push).not.toHaveBeenCalled();
  });

  it('a coach who can’t switch teams is told so, and nothing is switched or opened', async () => {
    who.user = assistant;
    const u = userEvent.setup();
    openBell();
    await showAll(u);
    await u.click(card('Message from Cole Bennett'));
    expect(await screen.findByText('Couldn’t switch to Demo University Golf')).toBeTruthy();
    expect(screen.getByText('Only a head coach staffed on more than one team can switch.')).toBeTruthy();
    expect(switcher.setActiveTeam).not.toHaveBeenCalled();
    expect(routerSpy.push).not.toHaveBeenCalled();
  });
});

describe('a notice over the phone’s bell', () => {
  it('Undo puts the unread marks back and leaves the bell open', async () => {
    phone.on = true;
    const u = userEvent.setup();
    const api = openBell();
    await u.click(screen.getByRole('button', { name: /Notifications/ }));
    await u.click(await screen.findByRole('button', { name: /^All$/ }));
    await u.click(await screen.findByRole('button', { name: 'Mark all read' }));
    await u.click(await screen.findByRole('button', { name: /^Undo/ }));
    expect(document.querySelector('.ch-bst')).toHaveAttribute('data-state', 'open');
    expect(document.querySelectorAll('.ch-bb__row[data-unread]')).toHaveLength(3);
    expect(api.markAll).not.toHaveBeenCalled();
  });
});

describe('this team’s notification, or one with no team', () => {
  it('opens at once, with no switch', async () => {
    const u = userEvent.setup();
    openBell();
    await showAll(u);
    await u.click(card('Message from Ava'));
    expect(switcher.setActiveTeam).not.toHaveBeenCalled();
    expect(routerSpy.push).toHaveBeenCalledWith('/golf/dashboard/messages?conversation=c-dm');
  });
});
