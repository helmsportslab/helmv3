import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { domAnimation, LazyMotion } from 'motion/react';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/** Redshirt (roster-20) and the invites still waiting (roster-23), on made-up players. No mail is sent: the actions are mocks. */
vi.mock('../../../lib/haptics', () => ({ haptic: vi.fn() }));
vi.mock('../../../lib/track', () => ({ chReport: vi.fn(), chTrail: vi.fn(), chTagSession: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), back: vi.fn(), prefetch: vi.fn() }), usePathname: () => '/golf/dashboard/roster', useSearchParams: () => new URLSearchParams() }));
const actions = vi.hoisted(() => ({ emailPlayerInvites: vi.fn(), removePlayerInvite: vi.fn(), setPlayerAvailabilityCoachNote: vi.fn() }));
vi.mock('@/app/golf/actions/team-management', () => actions);
vi.mock('@/app/golf/actions/v3/intent', () => ({ setIntent: vi.fn() }));

import type { ChRosterPlayer } from '../../../data/roster';
import { PREVIEW_ROSTER } from '../../../preview/fixtures-roster';
import { ToastProvider } from '../../../ui/Toast';
import { availabilityLine, inShow, teamCardFigures } from '../format';
import { InvitesWaiting } from '../InvitesWaiting';
import { AvailabilityPanel } from '../RosterPeek';

const wrap = (node: ReactNode) => (
  <LazyMotion features={domAnimation}>
    <ToastProvider>{node}</ToastProvider>
  </LazyMotion>
);
const p = (id: string, over: Partial<ChRosterPlayer> = {}): ChRosterPlayer => ({ ...PREVIEW_ROSTER.players[0]!, id, name: `${id} Sample`, status: 'active', availability: 'available', ...over });

beforeEach(() => {
  vi.clearAllMocks();
  actions.emailPlayerInvites.mockResolvedValue({ success: true, data: { sent: 1, failed: [] } });
  actions.removePlayerInvite.mockResolvedValue({ success: true, data: undefined });
});
afterEach(cleanup);

describe('roster-20 redshirt', () => {
  it('is out, not one who can play, and is counted by its own word', () => {
    const red = p('red', { availability: 'redshirt' });
    expect(availabilityLine(red)).toBe('Redshirt');
    expect(inShow(red, 'out')).toBe(true);
    expect(inShow(red, 'active')).toBe(true);
    expect(teamCardFigures([red, p('ada'), p('bo', { availability: 'injured' })])).toMatchObject({ active: 3, canPlay: 1, injured: 1, away: 0, redshirt: 1 });
  });

  it('is offered only once it can be saved', () => {
    const control = { set: vi.fn(), pending: false };
    const { unmount } = render(wrap(<AvailabilityPanel p={p('ada')} control={control} tz="America/New_York" />));
    expect(screen.queryByText('Redshirt')).toBeNull();
    unmount();
    render(wrap(<AvailabilityPanel p={p('ada')} control={{ ...control, redshirt: true }} tz="America/New_York" />));
    fireEvent.click(screen.getByText('Redshirt'));
    expect(control.set).toHaveBeenCalledWith(expect.objectContaining({ id: 'ada' }), 'redshirt');
  });
});

describe('roster-23 the invites still waiting', () => {
  const INVITES = [
    { email: 'eli@x.edu', sent: 'Sent today', resend: false },
    { email: 'mia@x.edu', sent: 'Sent Dec 12', resend: true },
  ];

  it('lists each with when it went; Resend from the day after, Remove always', async () => {
    render(wrap(<InvitesWaiting invites={INVITES} emailOn />));
    const [eli, mia] = screen.getAllByRole('listitem');
    expect(eli!.textContent).toContain('eli@x.edu');
    expect(eli!.textContent).toContain('Sent today');
    expect(within(eli!).queryByRole('button', { name: /Resend/ })).toBeNull();
    fireEvent.click(within(mia!).getByRole('button', { name: 'Resend the invite to mia@x.edu' }));
    await waitFor(() => expect(actions.emailPlayerInvites).toHaveBeenCalledWith(['mia@x.edu']));
    expect(await screen.findByText('Invite sent')).toBeTruthy();
    fireEvent.click(within(eli!).getByRole('button', { name: 'Remove the invite to eli@x.edu' }));
    await waitFor(() => expect(actions.removePlayerInvite).toHaveBeenCalledWith('eli@x.edu'));
    expect(await screen.findByText('Invite removed')).toBeTruthy();
  });

  it('a resend that didn’t go says so, never sent', async () => {
    actions.emailPlayerInvites.mockResolvedValue({ success: true, data: { sent: 0, failed: ['mia@x.edu'] } });
    render(wrap(<InvitesWaiting invites={INVITES} emailOn />));
    fireEvent.click(screen.getByRole('button', { name: 'Resend the invite to mia@x.edu' }));
    expect(await screen.findByText('Couldn’t send the invite')).toBeTruthy();
    expect(screen.queryByText('Invite sent')).toBeNull();
  });

  it('CH-3012: a remove that fails says so and the row stays', async () => {
    actions.removePlayerInvite.mockResolvedValue({ success: false, error: 'Please try again.' });
    render(wrap(<InvitesWaiting invites={INVITES} emailOn />));
    fireEvent.click(screen.getByRole('button', { name: 'Remove the invite to eli@x.edu' }));
    expect(await screen.findByText('Couldn’t remove the invite')).toBeTruthy();
    expect(screen.getByText('eli@x.edu')).toBeTruthy();
  });

  it('with email off it can still be removed; with nobody waiting it draws nothing', () => {
    const { container, rerender } = render(wrap(<InvitesWaiting invites={INVITES} emailOn={false} />));
    expect(screen.queryByRole('button', { name: /Resend/ })).toBeNull();
    expect(screen.getAllByRole('button', { name: /Remove/ })).toHaveLength(2);
    rerender(wrap(<InvitesWaiting invites={[]} emailOn />));
    expect(container.querySelector('.ch-field')).toBeNull();
  });
});
