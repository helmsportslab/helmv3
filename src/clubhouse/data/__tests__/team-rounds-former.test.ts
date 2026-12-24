import { beforeEach, describe, expect, it, vi } from 'vitest';

/*
 * Whose rounds are the team's (RND-C37), and rounds started and never posted (RND-C19).
 * Nick's picks: a player who left stays in the history, marked Former; only qualifier and tournament rounds are chased.
 */
vi.mock('server-only', () => ({}));
const tables = vi.hoisted(() => ({ current: {} as import('../../__tests__/supabase-fake').ChFakeTables }));
const logs = vi.hoisted(() => [] as string[]);
vi.mock('@/lib/supabase/server', async () => (await import('../../__tests__/supabase-fake')).fakeServer(tables));
vi.mock('../../lib/track-server', () => ({ chLogServer: (_surface: string, what: string) => void logs.push(what) }));
vi.mock('@/lib/server-error-logger', () => ({ logServerError: vi.fn(), logServerEvent: vi.fn() }));

import { FORMER_MEMBER } from '../../lib/person-fallback';
import { loadTeamRounds } from '../team-rounds';

const HOUR = 3_600_000;
const day = (n: number) => new Date(Date.now() - n * 24 * HOUR).toISOString().slice(0, 10);
const ago = (hours: number) => new Date(Date.now() - hours * HOUR).toISOString();
const posted = (id: string, player: string, daysAgo: number, over: Record<string, unknown> = {}) => ({
  id, player_id: player, team_id: 't1', round_date: day(daysAgo), total_score: 74, score_to_par: 2, front_nine: 37, back_nine: 37, holes_played: 18,
  status: 'completed', is_test: false, round_type: 'tournament', course_name: 'Pines', ...over,
});
const holes = (n: number) => Array.from({ length: n }, (_, i) => ({ hole_number: i + 1, score: 4 }));
const open = (id: string, player: string, over: Record<string, unknown> = {}) => ({
  id, player_id: player, team_id: 't1', round_date: day(2), holes_played: 18, status: 'in_progress', is_test: false, round_type: 'qualifier',
  qualifier_id: 'q1', qualifier_round_number: 1, course_name: 'Pines', updated_at: ago(48), golf_holes: holes(18), ...over,
});

type Row = Record<string, unknown> & { player_id: string };
let ROWS: Row[];
let openError = false;
/** The fake answers the filters the loader sends, so a read that forgets one is caught. */
const rounds = (filters: Array<[string, unknown[]]>) => {
  let rows = ROWS;
  for (const [key, args] of filters) {
    const [col, v] = args as [string, unknown];
    if (key === 'eq') rows = rows.filter((r) => r[col] === v);
    if (key === 'in') rows = rows.filter((r) => (v as unknown[]).includes(r[col]));
    if (key === 'gte') rows = rows.filter((r) => String(r[col]) >= String(v));
    if (key === 'lt') rows = rows.filter((r) => String(r[col]) < String(v));
  }
  if (openError && filters.some(([k, a]) => k === 'eq' && a[1] === 'in_progress')) return { error: { message: 'down' } };
  return { data: rows };
};

beforeEach(() => {
  logs.length = 0;
  openError = false;
  ROWS = [posted('a1', 'ann', 5), posted('g1', 'gone', 9), posted('g2', 'gone', 3, { team_id: 'other' })];
  tables.current = {
    golf_teams: { data: { name: 'Varsity', gender: 'women' } },
    golf_team_members: { data: [{ player: { id: 'ann', first_name: 'Ann', last_name: 'Test', graduation_year: 2028 } }] },
    golf_rounds: rounds,
    golf_qualifiers: { data: [{ id: 'q1', name: 'Fall qualifier', status: 'completed', start_date: day(4), end_date: day(1), num_rounds: 1, course_name: null }] },
  };
});
const load = (over = {}) => loadTeamRounds({ teamId: 't1', formerPlayers: true, ...over });

describe('RND-C37: a player who left', () => {
  it('stays in the list, marked, for the rounds they played for this team only', async () => {
    const data = await load();
    expect(data.rounds.list.map((r) => [r.id, r.player, r.former ?? false])).toEqual([['a1', 'Ann Test', false], ['g1', FORMER_MEMBER, true]]);
  });

  it('is not on the filter and not in the season’s figures, which are the current team’s as on Home and Stats', async () => {
    const data = await load();
    expect(data.players.map((p) => p.id)).toEqual(['ann']);
    expect(data.season).toMatchObject({ players: 1, scored: 1 });
  });

  it('is left out where the caller does not ask for them (CoachHelm’s Ask)', async () => {
    expect((await loadTeamRounds({ teamId: 't1' })).rounds.list.map((r) => r.id)).toEqual(['a1']);
  });

  it('keeps their row on a past qualifier’s board, below the field with no place, as on the qualifier page', async () => {
    const entry = (player: string) => ({ id: `e-${player}`, qualifier_id: 'q1', player_id: player, status: 'entered' });
    tables.current['rpc:golf_player_profiles'] = { data: [{ id: 'ann', first_name: 'Ann', last_name: 'Test', graduation_year: 2028 }] };
    tables.current.golf_qualifier_entries = { data: [entry('ann'), entry('gone')] };
    tables.current['rpc:golf_qualifier_entrant_names'] = { data: [{ qualifier_id: 'q1', player_id: 'gone', first_name: null, last_name: null, on_team: false, member_status: null }] };
    ROWS = [posted('a1', 'ann', 2, { round_type: 'qualifier', qualifier_id: 'q1', qualifier_round_number: 1 }), posted('g1', 'gone', 2, { round_type: 'qualifier', qualifier_id: 'q1', qualifier_round_number: 1, total_score: 70, score_to_par: -2, front_nine: 35, back_nine: 35 })];
    const data = await load();
    expect(data.events[0]?.board.map((b) => [b.playerId, b.position, b.total])).toEqual([['ann', 1, 74], ['gone', null, 70]]);
    expect(data.events[0]?.roundsPlayed).toBe(1);
    // A page that lists none of their rounds (CoachHelm’s Ask) doesn’t list them on the board either.
    expect((await loadTeamRounds({ teamId: 't1' })).events[0]?.board.map((b) => b.playerId)).toEqual(['ann']);
  });
});

describe('RND-C19: rounds not sent in', () => {
  it('a qualifier round with 18 scored holes still open days later is listed; a practice round is not', async () => {
    ROWS = [open('o1', 'ann'), open('o2', 'ann', { round_type: 'practice', qualifier_id: null, qualifier_round_number: null })];
    const data = await load();
    expect(data.unsent).toEqual([expect.objectContaining({ id: 'o1', playerId: 'ann', player: 'Ann Test', event: 'Fall qualifier', scored: 18, holes: 18 })]);
  });

  it('leaves out a round saved in the last 4 hours, one with no hole scored, and one already sent in', async () => {
    ROWS = [
      open('fresh', 'ann', { updated_at: ago(3) }),
      open('blank', 'ann', { golf_holes: [{ hole_number: 1, score: null }], qualifier_round_number: 2 }),
      open('dup', 'ann', { qualifier_round_number: 3 }),
      posted('a3', 'ann', 1, { round_type: 'qualifier', qualifier_id: 'q1', qualifier_round_number: 3 }),
    ];
    expect((await load()).unsent).toEqual([]);
  });

  it('a failed read says so and leaves the book whole', async () => {
    openError = true;
    const data = await load();
    expect(data.unsent).toBeNull();
    expect(data.rounds.list).toHaveLength(2);
    expect(logs).toContain('unsent');
  });
});

describe('RND-C18: corrections waiting for the coach', () => {
  const asked = (id: string, round: string) => ({ id, round_id: round, hole_number: 7, status: 'waiting', score_before: 5, score_after: 6, created_at: ago(5), decided_at: null });

  it('are this team’s waiting ones, named by their round, without who left', async () => {
    const sent: Array<[string, unknown[]]> = [];
    tables.current.golf_round_corrections = (filters) => (sent.push(...filters), { data: [asked('c1', 'a1'), asked('c2', 'g1')] });
    expect((await load()).corrections).toEqual([{ id: 'c1', roundId: 'a1', playerId: 'ann', player: 'Ann Test', date: day(5), course: 'Pines', hole: 7, scoreBefore: 5, scoreAfter: 6 }]);
    expect(sent).toEqual(expect.arrayContaining([['eq', ['team_id', 't1']], ['eq', ['status', 'waiting']]]));
  });

  it('a database without the table has none; a failed read says so and leaves the book whole', async () => {
    tables.current.golf_round_corrections = { error: { code: 'PGRST205', message: 'no table' } };
    expect((await load()).corrections).toEqual([]);
    expect(logs).toEqual([]);
    tables.current.golf_round_corrections = { error: { code: '57014', message: 'down' } };
    const data = await load();
    expect(data.corrections).toBeNull();
    expect(data.rounds.list).toHaveLength(2);
    expect(logs).toContain('corrections');
  });
});

describe('RND-C36: tournament rounds that belong to no event', () => {
  const candidate = (player: string, n: number) => ({ round_id: `r-${player}`, player_id: player, round_date: day(n), course_name: 'Pines', holes_played: 18 });
  const member = (id: string) => ({ player: { id, first_name: id, last_name: 'Test', graduation_year: 2028 } });
  beforeEach(() => {
    tables.current.golf_team_members = { data: ['ann', 'ben', 'cole'].map(member) };
    tables.current['rpc:golf_tournament_link_candidates'] = { data: [candidate('ann', 3), candidate('ben', 3), candidate('cole', 2)] };
  });
  it('are one question naming who played', async () => {
    expect((await load({ suggestEvent: true })).suggestion).toMatchObject({ course: 'Pines', players: ['ann Test', 'ben Test', 'cole Test'] });
    expect((await load()).suggestion).toBeUndefined();
  });
  it('leave out who left, and a read that failed asks nothing', async () => {
    tables.current.golf_team_members = { data: ['ann', 'ben'].map(member) };
    expect((await load({ suggestEvent: true })).suggestion).toBeNull();
    tables.current['rpc:golf_tournament_link_candidates'] = { error: { message: 'down' } };
    expect((await load({ suggestEvent: true })).suggestion).toBeNull();
    expect(logs).toContain('suggestion');
  });
});
