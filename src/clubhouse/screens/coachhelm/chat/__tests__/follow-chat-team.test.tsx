import { act, cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const refresh = vi.hoisted(() => vi.fn());
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh }), usePathname: () => '/golf/dashboard/coachhelm', useSearchParams: () => new URLSearchParams() }));
const setActiveTeam = vi.hoisted(() => vi.fn());
vi.mock('@/app/golf/actions/team-switcher', () => ({ setActiveTeam }));
const user = vi.hoisted(() => ({ current: null as unknown }));
vi.mock('@/contexts/golf-user-context', () => ({ useGolfUserOptional: () => user.current }));

import { ToastProvider } from '../../../../ui/Toast';
import { FollowChatTeam } from '../FollowChatTeam';

const TEAMS = [
  { id: 'men', name: 'Finley University', gender: 'mens' },
  { id: 'women', name: 'Finley University', gender: 'womens' },
];
const coach = (over: object = {}) => ({ role: 'coach', teamId: 'men', canSwitchTeams: true, coachTeams: TEAMS, ...over });
const page = (team: { id: string; label: string } | null) => (
  <ToastProvider>
    <FollowChatTeam team={team} />
  </ToastProvider>
);
const WOMEN = { id: 'women', label: 'Women’s · Finley University' };
const open = (team: { id: string; label: string } | null) => act(async () => void render(page(team)));

beforeEach(() => {
  setActiveTeam.mockReset().mockResolvedValue({ success: true });
  refresh.mockReset();
  user.current = coach();
});
afterEach(cleanup);

describe('opening a saved chat brings the page to its team', () => {
  it('switches once, says so, and leaves the coach on a team they pick afterwards', async () => {
    let view!: ReturnType<typeof render>;
    await act(async () => void (view = render(page(WOMEN))));
    expect(setActiveTeam.mock.calls).toEqual([['women']]);
    expect(refresh).toHaveBeenCalledTimes(1);
    expect(screen.getByText('Switched to Women’s · Finley University')).toBeTruthy();
    user.current = coach({ teamId: 'women' });
    await act(async () => view.rerender(page(WOMEN)));
    user.current = coach({ teamId: 'men' });
    await act(async () => view.rerender(page(WOMEN)));
    expect(setActiveTeam).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['a chat with no team', null, coach()],
    ['a chat of the team already open', { id: 'men', label: 'Men’s' }, coach()],
    ['a team the coach is no longer on', { id: 'gone', label: 'Gone' }, coach()],
    ['a coach who can’t switch teams', WOMEN, coach({ canSwitchTeams: false })],
    ['a coach of one team', WOMEN, coach({ coachTeams: TEAMS.slice(0, 1) })],
  ])('does nothing for %s', async (_name, team, who) => {
    user.current = who;
    await open(team);
    expect(setActiveTeam).not.toHaveBeenCalled();
  });
});
