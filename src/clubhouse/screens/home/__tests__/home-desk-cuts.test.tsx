import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }), usePathname: () => '/golf/dashboard', useSearchParams: () => new URLSearchParams() }));
vi.mock('../../../lib/use-phone', () => ({ useChPhone: () => false }));

import { PREVIEW_HOME } from '../../../preview/fixtures';
import { CoachHome } from '../CoachHome';
import type { ChCoachHome } from '../../../data/home';

afterEach(cleanup);

/**
 * Dashboard cuts, 2: one home per number, so no leaderboard on Home. On the Tile board (RD-002) the desktop is a
 * 12-column grid of the same tiles the phone stacks, Up next leading it. Since 1 Jan 2027 (Nick: "They need more widgets and detail")
 * the team's game and the five leading players are on it too; the full leaderboard still lives on Roster and Stats.
 */
describe('coach Home desktop, the cuts', () => {
  const NOW = '2026-11-07T15:00:00.000Z';
  const data = (over: Partial<ChCoachHome['phone']> = {}) => ({ ...PREVIEW_HOME, phone: { ...PREVIEW_HOME.phone, ...over } }) as ChCoachHome;

  it('draws no leaderboard: it lives on Roster and Stats', () => {
    const { container } = render(<CoachHome data={data()} now={NOW} />);
    expect(container.querySelector('.ch-dh-rows--board')).toBeNull();
    expect(screen.queryByRole('heading', { name: 'Leaderboard' })).toBeNull();
  });

  it('lays out as the Tile board: Up next first, then the week, Waiting on you, Team scoring, the team’s game, Players and Recent rounds, in a 12-column grid', () => {
    const next = PREVIEW_HOME.phone.next ?? PREVIEW_HOME.phone.today[0]!;
    const { container } = render(<CoachHome data={data({ next })} now={NOW} />);
    const main = container.querySelector('main')!;
    expect(main.hasAttribute('data-canopy')).toBe(true);
    expect(main.hasAttribute('data-ch-crh')).toBe(false);
    expect(main.querySelector('.ch-h-board')!.classList.contains('is-phone')).toBe(false);
    expect([...container.querySelectorAll('[data-tile]')].map((t) => t.getAttribute('data-tile'))).toEqual(['upnext', 'week', 'queue', 'scoring', 'game', 'players', 'rounds']);
    // Up next is the green card and leads the board; its title is the event's.
    const up = container.querySelector('[data-tile="upnext"]')!;
    expect(container.querySelector('.ch-h-board')!.firstElementChild!.contains(up)).toBe(true);
    expect(up.textContent).toContain(next.title);
    const heads = [...container.querySelectorAll('section h2')].map((h) => h.textContent);
    expect(heads).toEqual(['This week', 'Waiting on you', 'Team scoring', 'The team’s game', 'Players', 'Recent rounds']);
  });
});
