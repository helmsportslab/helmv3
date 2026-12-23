import { cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import type { ChRosterPlayer } from '../../../data/roster';
import type { RosterClock } from '../format';
import { RosterTeamCard } from '../RosterTeamCard';

// roster-11: a team of 8 active and 4 inactive read "12 players" to the coach and "8" to the team. The card counts active players
// for both, and the coach's says how many are inactive.

afterEach(cleanup);
const CLOCK: RosterClock = { tz: 'America/New_York', day: '2026-12-22' };
const player = (n: number, status: 'active' | 'inactive', gradYear: number) =>
  ({ id: `p${n}`, name: `Player ${n}`, gradYear, status, availability: 'available', avg: 74 + n, rounds: 5 }) as unknown as ChRosterPlayer;
const ACTIVE = Array.from({ length: 8 }, (_, i) => player(i, 'active', 2027 + (i % 4)));
const INACTIVE = Array.from({ length: 4 }, (_, i) => player(8 + i, 'inactive', 2027));
const coach = (players: ChRosterPlayer[]) => render(<RosterTeamCard viewer="coach" season="2026–27" players={players} waiting={0} statsError={false} clock={CLOCK} />).container;
const yearsIn = (el: Element) => [...el.querySelector('.ch-rs-mix')!.getAttribute('aria-label')!.matchAll(/(\d+) /g)].reduce((a, m) => a + Number(m[1]), 0);

describe('the team card counts active players', () => {
  it('8 active and 4 inactive are 8 players to the coach and to the team, and the class split adds up to 8', () => {
    const forCoach = coach([...ACTIVE, ...INACTIVE]);
    const forTeam = render(<RosterTeamCard viewer="player" season="2026–27" players={ACTIVE} clock={CLOCK} />).container;
    for (const el of [forCoach, forTeam]) {
      expect(el.querySelector('.ch-rs-tcard__n')!.textContent).toBe('8players');
      expect(el.querySelector('.ch-rs-tcard')!.getAttribute('aria-label')).toContain('8 players.');
      expect(yearsIn(el)).toBe(8);
    }
    expect(forCoach.querySelector('.ch-rs-tcard__h')!.textContent).toBe('2026–27 seasonEveryone can play · 4 inactive');
    // A teammate marked inactive isn't shown to players anywhere on their Roster, so their card doesn't count one either.
    expect(forTeam.textContent).not.toMatch(/inactive/);
  });

  it('says nothing about inactive when there is none', () => {
    expect(coach(ACTIVE).textContent).not.toMatch(/inactive/);
  });
});
