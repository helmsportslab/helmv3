import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

/**
 * The owner's Roster picks on the player's screens (P003, option A): a player can message a coach from the Coaches card, on
 * the phone and the desk (ROS-9: it partly reverses 30804, where every row was plain text; teammates' rows still are); the
 * empty roster says how teammates arrive (ROS-10, CH-3307: "Your coach adds players" was wrong, players join with the
 * code); and the phone says when it was read (ROS-7).
 */
vi.mock('../../../lib/haptics', () => ({ haptic: vi.fn() }));
vi.mock('../../../lib/track', () => ({ chReport: vi.fn(), chTrail: vi.fn(), chTagSession: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), back: vi.fn(), prefetch: vi.fn() }), usePathname: () => '/golf/dashboard/roster' }));
const phone = vi.hoisted(() => ({ on: false }));
vi.mock('../../../lib/use-phone', () => ({ useChPhone: () => phone.on }));

import type { ChPlayerRoster } from '../../../data/roster-player';
import { PREVIEW_PLAYER_ROSTER, PREVIEW_PLAYER_ROSTER_EMPTY } from '../../../preview/fixtures-roster';
import { TeamRoster } from '../TeamRoster';
import { coachMessageHref, TEAMMATES_ARRIVE, TeamRosterPhoneCrh } from '../TeamRosterPhoneCrh';

afterEach(() => {
  cleanup();
  phone.on = false;
});

const ARRIVE = 'Teammates show here once they join with your team’s code. Your coach can share it with them.';

describe('30804 ROS-9 · a player messages a coach from the Coaches card', () => {
  it('opens a conversation with that coach, as Home’s Message your coach does; no account id, no Message', () => {
    expect(coachMessageHref('u-maya')).toBe('/golf/dashboard/messages?user=u-maya');
    expect(coachMessageHref(null)).toBeNull();
    expect(coachMessageHref(undefined)).toBeNull();
  });

  it('on the phone: Message on a coach’s row, none on a teammate’s', () => {
    render(<TeamRosterPhoneCrh data={PREVIEW_PLAYER_ROSTER} onRetry={() => {}} />);
    const coaches = screen.getByRole('heading', { name: 'Coaches' }).closest('.ch-surface') as HTMLElement;
    const msg = within(coaches).getByRole('link', { name: 'Message Maya Reyes' });
    expect(msg.getAttribute('href')).toBe('/golf/dashboard/messages?user=u-maya');
    expect(within(coaches).queryByRole('link', { name: 'Message Dan Whitfield' })).toBeNull();
    const players = screen.getByRole('heading', { name: 'Players' }).closest('.ch-surface') as HTMLElement;
    expect(within(players).queryAllByRole('link')).toHaveLength(0);
    expect(within(players).queryAllByRole('button')).toHaveLength(0);
  });

  it('on the desk: the coaches table’s Message, and the teammates stay plain text', () => {
    render(<TeamRoster data={PREVIEW_PLAYER_ROSTER} />);
    const table = screen.getByRole('table', { name: 'Coaches' });
    expect(within(table).getByRole('link', { name: 'Message Maya Reyes' }).getAttribute('href')).toBe('/golf/dashboard/messages?user=u-maya');
    expect(within(table).getAllByRole('link')).toHaveLength(1);
  });
});

describe('ROS-10 · the player’s empty roster says how teammates arrive (CH-3307)', () => {
  it('the copy', () => {
    expect(TEAMMATES_ARRIVE).toBe(ARRIVE);
  });

  it('on the phone, never that the coach adds players', () => {
    render(<TeamRosterPhoneCrh data={PREVIEW_PLAYER_ROSTER_EMPTY} onRetry={() => {}} />);
    const el = document.querySelector('[data-ch-code="CH-3307"]')!;
    expect(el.textContent).toContain(ARRIVE);
    expect(el.textContent).not.toMatch(/adds players/);
    expect(el.querySelectorAll('button, a')).toHaveLength(0);
  });

  it('on the desk', () => {
    render(<TeamRoster data={PREVIEW_PLAYER_ROSTER_EMPTY} />);
    expect(document.querySelector('[data-ch-code="CH-3307"]')!.textContent).toContain(ARRIVE);
  });
});

describe('31590 ROS-7 · when the player’s roster was read', () => {
  it('shows "Updated" under the team’s name on the phone', () => {
    const data: ChPlayerRoster = { ...PREVIEW_PLAYER_ROSTER, renderedAt: '2026-12-03T21:52:00.000Z', clock: { tz: 'America/New_York', day: '2026-12-03' } };
    render(<TeamRosterPhoneCrh data={data} onRetry={() => {}} />);
    expect(screen.getByText('· Updated 4:52 PM', { exact: false }).textContent).toBe('\u00a0· Updated 4:52 PM');
  });
});
