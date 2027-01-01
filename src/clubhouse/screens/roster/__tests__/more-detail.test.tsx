import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ChRosterPlayer } from '../../../data/roster';
import type { ChTeammate } from '../../../data/roster-player';
import type { RosterClock } from '../format';
import { partHref, partRows, teamParts } from '../parts';
import { leaderContext } from '../RosterLeaders';
import { PlayerParts, TeamParts } from '../RosterParts';
import { PeekRounds, PlayerWork } from '../RosterPlayerCards';
import { RosterTeamCard } from '../RosterTeamCard';
import { RosterTrend } from '../RosterTrend';
import { classmatesOf, handicapPlace } from '../team';

// The detail added to Roster on 1 Jan 2027: every figure is one the page already loads, and each row opens what explains it.

vi.mock('../../../shell/use-prefetch-tabs', () => ({ usePressPrefetch: () => () => ({}) }));
afterEach(cleanup);
const CLOCK: RosterClock = { tz: 'America/New_York', day: '2027-01-01' };
const legs = (tee: number | null, approach: number | null, around: number | null, putting: number | null) => ({ tee, approach, around, putting });
const player = (id: string, name: string, sgLegs: ChRosterPlayer['sgLegs'], over: Partial<ChRosterPlayer> = {}) => {
  const all = Object.values(sgLegs);
  return {
    id, name, gradYear: 2028, status: 'active', availability: 'available', avg: 74, rounds: 9, sgLegs,
    sgPerRound: all.some((v) => v == null) ? null : all.reduce<number>((a, v) => a + v!, 0),
    sgWindow: null, trend: [], recent: [], focusAreas: 2, goals: 0, ...over,
  } as unknown as ChRosterPlayer;
};
const ANA = player('a', 'Ana Ruiz', legs(0.4, -1.2, -0.3, 0.1));
const BEN = player('b', 'Ben Cole', legs(-0.2, -0.6, -0.3, 0.5));
const mate = (id: string, name: string, gradYear: number | null, handicap: number | null, isYou = false) => ({ id, name, gradYear, handicap, isYou }) as ChTeammate;

describe('where the strokes go', () => {
  it('names only the two ends, and marks the best', () => {
    const rows = partRows(ANA)!;
    expect(rows.map((r) => r.word)).toEqual(['Gains most', 'Loses most', null, null]);
    expect(rows.filter((r) => r.best).map((r) => r.key)).toEqual(['tee']);
  });

  it('names no end that is shared', () => {
    const rows = partRows(player('t', 'Tie Two', legs(0.2, 0.2, -0.5, -0.5)))!;
    expect(rows.every((r) => r.word === null && !r.best)).toBe(true);
  });

  it('draws nothing with no figure, and a dash for one missing part', () => {
    expect(partRows(player('n', 'No One', legs(null, null, null, null)))).toBeNull();
    render(<PlayerParts p={player('m', 'Mia', legs(0.1, null, -0.2, 0.3))} />);
    expect(screen.getAllByRole('link')).toHaveLength(4);
    expect(screen.getByRole('link', { name: /Approach/ }).textContent).not.toMatch(/0\.0/);
  });

  it('opens each part on that player\u2019s statistics, over the rounds the figure reads', () => {
    render(<PlayerParts p={ANA} />);
    const hrefs = screen.getAllByRole('link').map((a) => a.getAttribute('href')!);
    expect(hrefs).toHaveLength(4);
    for (const h of hrefs) expect(h).toMatch(/stats\?player=a&window=last10&from=roster&tab=game#gm-(tee|approach|short|putting)$/);
    expect(partHref('a', 'tee')).toBe(hrefs[0]);
  });
});

describe('best in each part of the game', () => {
  it('finds the leader of each part, and everyone level with them', () => {
    const parts = teamParts([ANA, BEN]);
    expect(parts.map((x) => x.leaders.map((p) => p.id))).toEqual([['a'], ['b'], ['b', 'a'], ['b']]);
    expect(parts[0]!.all).toEqual([-0.2, 0.4]);
  });

  it('leaves out inactive players, early reads and failed rounds, and compares nobody alone', () => {
    expect(teamParts([ANA, { ...BEN, status: 'inactive' } as ChRosterPlayer])).toEqual([]);
    expect(teamParts([ANA, { ...BEN, rounds: 2 } as ChRosterPlayer])).toEqual([]);
    expect(teamParts([ANA, BEN], true)).toEqual([]);
  });

  it('opens the leader', () => {
    const open = vi.fn();
    render(<TeamParts players={[ANA, BEN]} statsError={false} clock={CLOCK} onOpen={open} />);
    screen.getByRole('button', { name: /Off the tee.*Ana Ruiz.*\+0\.4/ }).click();
    expect(open).toHaveBeenCalledWith('a');
  });
});

describe('a leader\u2019s line of context', () => {
  it('reads the figure against the team, or the player\u2019s own season', () => {
    expect(leaderContext('low', { avg: 70.9 }, 70.9, 73)).toBe('2.1 under the team average');
    expect(leaderContext('heater', { avg: 71.6 }, 71, 73)).toBe('0.6 under their season average');
    expect(leaderContext('heater', { avg: 71 }, 72.5, 73)).toBe('1.5 over their season average');
  });

  it('says nothing when there is nothing to compare', () => {
    expect(leaderContext('low', { avg: 70 }, 70, null)).toBeNull();
    expect(leaderContext('low', { avg: 73 }, 73, 73)).toBeNull();
  });
});

describe('the scoring trend', () => {
  it('says every score, the average and the low in words', () => {
    render(<RosterTrend name="Ana Ruiz" scores={[75, 71, 73]} dates={['2026-09-01', '2026-09-08', '2026-10-02']} />);
    expect(screen.getByRole('img').getAttribute('aria-label')).toBe('Ana Ruiz, last 3 rounds, oldest first: 75, 71, 73. Average 73.0, low 71.');
    expect(screen.getByRole('img').textContent).toMatch(/Low 71.*Sep 1.*3-round average 73\.0.*Oct 2/);
  });

  it('draws nothing for one round', () => {
    expect(render(<RosterTrend name="Ana" scores={[75]} />).container.textContent).toBe('');
  });
});

describe('what is open with a player', () => {
  const on = { status: 'on', byPlayer: { a: { costing: 1, working: 2 } } } as never;

  it('opens Development and the deep dive', () => {
    render(<PlayerWork p={ANA} helm={on} />);
    expect(screen.getByRole('link', { name: /Focus areas 2 open/ }).getAttribute('href')).toMatch(/stats\?player=a&tab=dev$/);
    expect(screen.getByRole('link', { name: /Goals None set/ })).toBeTruthy();
    expect(screen.getByRole('link', { name: /CoachHelm 1 costing, 2 working/ })).toBeTruthy();
  });

  it('a count that didn\u2019t load is never a zero, and CoachHelm off is not drawn', () => {
    render(<PlayerWork p={player('z', 'Zed', legs(null, null, null, null), { focusAreas: null, goals: null } as never)} helm={{ status: 'off' } as never} />);
    expect(screen.getAllByText('Didn\u2019t load')).toHaveLength(2);
    expect(screen.queryByText('CoachHelm')).toBeNull();
  });

  it('opens each recent round', () => {
    render(<PeekRounds p={{ ...ANA, recent: [{ id: '0a1b2c3d-0000-4000-8000-000000000001', course: 'Pine Needles', date: '2026-10-11', score: 69, toPar: -3 }] } as never} />);
    expect(screen.getByRole('link', { name: /Pine Needles/ }).getAttribute('href')).toContain('/rounds/0a1b2c3d-');
  });
});

describe('the player\u2019s own season card', () => {
  const team = [mate('1', 'You Player', 2027, 2.4, true), mate('2', 'Sam Lee', 2027, 1.1), mate('3', 'Kit Moss', 2028, 6), mate('4', 'Al Fox', null, null)];

  it('finds classmates, and none when the reader\u2019s year isn\u2019t set', () => {
    expect(classmatesOf(team).map((p) => p.id)).toEqual(['2']);
    expect(classmatesOf([mate('1', 'You', null, 2, true), mate('4', 'Al Fox', null, null)])).toEqual([]);
  });

  it('places their handicap, lowest first, and not without three to place it among', () => {
    expect(handicapPlace(team)).toEqual({ mine: 2.4, rank: 2, tied: false, all: [1.1, 2.4, 6] });
    expect(handicapPlace(team.slice(0, 2))).toBeNull();
    expect(handicapPlace([mate('1', 'You', 2027, null, true), ...team.slice(1), mate('5', 'Bo', 2027, 3)])).toBeNull();
  });

  it('holds class, handicap and names, and no score, average or strokes gained', () => {
    const { container } = render(<RosterTeamCard viewer="player" season="2026–27" players={team} classmates={classmatesOf(team)} place={handicapPlace(team)} clock={CLOCK} />);
    expect(container.textContent).toContain('In your class Sam Lee');
    expect(container.textContent).toContain('Your handicap 2.4 2 of 3, lowest first');
    expect(container.textContent).not.toMatch(/average|avg|strokes|form|can play|waiting/i);
  });
});
