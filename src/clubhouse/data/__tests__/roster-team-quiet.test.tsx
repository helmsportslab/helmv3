import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/*
 * roster-02 and roster-07. In December nearly every row said "No rounds in N days": the quiet note was tested first, so no player's
 * form note ever showed, and Needs a look named whoever had the lowest strokes gained among them. A quiet team is now one line above
 * the list, the same sentence Home's brief says, and the rows say what is true of that player alone. The quiet note also counts only
 * rounds that score, so it says so, and names the last practice day when that is newer.
 */

vi.mock('../../lib/track-server', () => ({ chLogServer: vi.fn() }));
const tables = vi.hoisted(() => ({ current: {} as import('../../__tests__/supabase-fake').ChFakeTables }));
vi.mock('@/lib/supabase/server', async () => (await import('../../__tests__/supabase-fake')).fakeServer(tables));
vi.mock('@/app/golf/actions/teams', () => ({ getTeamJoinRequests: vi.fn(async () => ({ success: true, data: [] })) }));

import { loadRoster } from '../roster';
import { loadCoachHome } from '../home';
import { leaderPicks, rowNote } from '../../screens/roster/format';
import { RosterQuietLine } from '../../screens/roster/RosterQuietLine';
import { RecentRounds } from '../../screens/roster/RosterProfileCrh';

// Tuesday 22 December 2026, midday in New York.
const NOW = new Date('2026-12-22T17:00:00Z');
const FIRST = ['Ada', 'Ben', 'Cy', 'Dev', 'Eli', 'Fay', 'Gus', 'Hal', 'Ivy', 'Jo'];
const daysAgo = (n: number) => new Date(Date.UTC(2026, 11, 22 - n)).toISOString().slice(0, 10);
const round = (id: string, player: string, date: string, score = 74, type = 'tournament') => ({
  id, player_id: player, round_date: date, round_type: type, holes_played: 18, total_score: score, score_to_par: score - 72, front_nine: score - 37, back_nine: 37,
  status: 'completed', is_test: false, course_name: 'Pines', tees_played: 'White', strokes_gained_total: null, strokes_gained_tee: null, strokes_gained_approach: null,
  strokes_gained_around_green: null, strokes_gained_putting: null, total_putts: 31, total_gir: 10, total_gir_possible: 18,
});
/** Eight rounds a week apart, the newest `last` days ago, oldest first in `scores`. */
const run = (player: string, last: number, scores = [74, 75, 74, 75, 74, 75, 74, 75]) => scores.map((s, i) => round(`${player}${i}`, player, daysAgo(last + (scores.length - 1 - i) * 7), s));

function setTables(rounds: ReturnType<typeof round>[], names = FIRST) {
  tables.current = {
    golf_team_settings: { data: { timezone: 'America/New_York' } },
    golf_teams: { data: { name: 'Varsity', join_code: 'X', gender: 'men', created_by: 'c1', organization_id: 'o1' } },
    golf_team_members: {
      data: names.map((first) => ({
        status: 'active', jersey_number: null, joined_at: null, availability: null, availability_updated_at: null,
        player: { id: first, first_name: first, last_name: 'Lin', graduation_year: 2027, hometown: null, state: null, high_school_name: null, handicap: 2, handicap_index: null },
      })),
    },
    golf_rounds: { data: rounds },
    golf_round_stats_cache: { data: [] },
    golf_holes: { data: [] },
    golf_events: { data: [] },
    golf_conversations: { data: [] },
    golf_player_focus_areas: { data: [] },
    golf_goals: { data: [] },
    golf_coach_player_intent: { data: [] },
    golf_coaches: { data: [{ id: 'c1', user_id: 'u1' }] },
  };
}
const SLIPPING = [72, 72, 73, 72, 73, 80, 81, 80];

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(NOW);
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  tables.current = {};
});

describe('roster-02: a quiet team is one line, not a note on every row', () => {
  it('ten quiet players give one team line and no quiet notes; the slipping one still gets the scoring note', async () => {
    setTables(FIRST.flatMap((p, i) => run(p, 30 + i, p === 'Dev' ? SLIPPING : undefined)));
    const data = await loadRoster({ teamId: 't1', coachId: 'c1' });
    expect(data.quietLine).toBe('10 players haven’t posted a scoring round in 30+ days, Jo the longest at 39.');
    const notes = data.players.map((p) => p.attention);
    expect(notes.filter(Boolean)).toHaveLength(1);
    const dev = data.players.find((p) => p.id === 'Dev')!;
    expect(dev.attention).toMatchObject({ tone: 'loss', text: expect.stringMatching(/^Scoring \d\.\d worse$/) });
    for (const p of data.players) expect(rowNote(p, false)?.text ?? '').not.toMatch(/round/i);
  });

  it('Home says the same line, then the player who is slipping', async () => {
    setTables(FIRST.flatMap((p, i) => run(p, 30 + i, p === 'Dev' ? SLIPPING : undefined)));
    const [roster, home] = [await loadRoster({ teamId: 't1', coachId: 'c1' }), await loadCoachHome({ teamId: 't1', coachName: 'Dana Whitfield' })];
    expect(home.subline).toBe(`${roster.quietLine} Dev is slipping.`);
  });

  it('a team with no scoring round this season says so once, and no row repeats it', async () => {
    setTables([]);
    const data = await loadRoster({ teamId: 't1', coachId: 'c1' });
    expect(data.quietLine).toBe('10 players haven’t posted a scoring round this season.');
    for (const p of data.players) expect(rowNote(p, false)).toBeNull();
  });

  it('two quiet players on a team that is posting keep their own notes, and there is no team line', async () => {
    setTables(FIRST.flatMap((p, i) => run(p, i < 2 ? 20 : 1)));
    const data = await loadRoster({ teamId: 't1', coachId: 'c1' });
    expect(data.quietLine).toBeNull();
    expect(data.players.filter((p) => p.attention?.tone === 'warning').map((p) => p.id)).toEqual(['Ada', 'Ben']);
  });

  it('Needs a look names only a player who is slipping, never the lowest strokes gained among the quiet', async () => {
    setTables(FIRST.flatMap((p, i) => run(p, i < 2 ? 20 : 1)));
    const { players } = await loadRoster({ teamId: 't1', coachId: 'c1' });
    const withSg = players.map((p) => ({ ...p, sgPerRound: p.id === 'Ada' ? -9 : -1 }));
    expect(leaderPicks(withSg).map((x) => x.kind)).not.toContain('look');
    const slipping = withSg.map((p) => (p.id === 'Gus' ? { ...p, avg: 90, attention: { tone: 'loss' as const, text: 'Scoring 4.0 worse' } } : p));
    expect(leaderPicks(slipping).find((x) => x.kind === 'look')?.player.id).toBe('Gus');
  });

  it('the line is drawn once, and not at all without one', () => {
    const { container, rerender } = render(<RosterQuietLine text="10 players haven’t posted a scoring round in 30 days." />);
    expect(screen.getByText('10 players haven’t posted a scoring round in 30 days.')).toBeTruthy();
    rerender(<RosterQuietLine text={null} />);
    expect(container.textContent).toBe('');
  });
});

describe('roster-07: a practice round is not a missed one', () => {
  const NAMES = ['Ada', 'Ben', 'Cy'];
  it('practiced yesterday, last scoring round 62 days ago: the note says both, and the round is marked Practice', async () => {
    setTables([...run('Ada', 62), round('p1', 'Ada', daysAgo(1), 79, 'practice'), ...run('Ben', 1), ...run('Cy', 1)], NAMES);
    const data = await loadRoster({ teamId: 't1', coachId: 'c1' });
    const ada = data.players.find((p) => p.id === 'Ada')!;
    expect(ada.attention).toEqual({ tone: 'warning', text: 'No scoring round in 62 days. Practiced Dec 21' });
    expect(ada.recent[0]).toMatchObject({ id: 'p1', type: 'practice' });
    render(<RecentRounds rounds={ada.recent} />);
    expect(screen.getByText('Dec 21 · Practice')).toBeTruthy();
  });

  it('a practice older than the last scoring round is not brought up', async () => {
    setTables([...run('Ada', 20), round('p1', 'Ada', daysAgo(25), 79, 'practice'), ...run('Ben', 1), ...run('Cy', 1)], NAMES);
    const data = await loadRoster({ teamId: 't1', coachId: 'c1' });
    expect(data.players.find((p) => p.id === 'Ada')!.attention?.text).toBe('No scoring round in 20 days');
  });
});
