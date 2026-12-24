import { afterEach, describe, expect, it, vi } from 'vitest';

/**
 * QUAL-C37: Team rounds draws a qualifier with the qualifier page's own board: the best-of rule, the coach's corrections, the
 * closed standings and a withdrawn player, read by both loaders from the same rows.
 */

vi.mock('../lib/track-server', () => ({ chLogServer: vi.fn() }));
const tables = vi.hoisted(() => ({ current: {} as import('./supabase-fake').ChFakeTables }));
vi.mock('@/lib/supabase/server', async () => (await import('./supabase-fake')).fakeServer(tables));

import { loadQualifierDetail } from '../data/qualifiers';
import { loadTeamRounds } from '../data/team-rounds';
import { seasonStartDate } from '../data/season';

const day = `${seasonStartDate(new Date(), 'America/New_York').slice(0, 4)}-08-10`;
const people = [
  ['ana', 'Ana', 'Ruiz'],
  ['ben', 'Ben', 'Cole'],
  ['cal', 'Cal', 'Dunn'],
].map(([id, first_name, last_name]) => ({ id, first_name, last_name, graduation_year: 2028 }));
const qualifier = {
  id: 'q1', team_id: 't1', name: 'Fall qualifier', description: null, status: 'completed', start_date: day, end_date: day, entry_deadline: null,
  course_name: 'Hope Valley CC', rules: null, num_rounds: 3, selection_slots_total: 2, selection_slots_coach_pick: 0, selection_state: 'closed', is_test: false,
};
const card = (player_id: string, n: number, toPar: number) => ({
  id: `${player_id}${n}`, qualifier_id: 'q1', player_id, qualifier_round_number: n, total_score: 72 + toPar, score_to_par: toPar, round_date: day,
  round_type: 'qualifier', course_name: 'Hope Valley CC', holes_played: 18, status: 'completed', is_test: false, created_at: `${day}T12:00:00Z`,
});
const answers = (over: import('./supabase-fake').ChFakeTables = {}) => ({
  golf_teams: { data: { name: 'Men' } },
  golf_team_members: { data: people.map((player) => ({ player })) },
  // The list read comes back as rows, the detail read as one.
  golf_qualifiers: (filters: Array<[string, unknown[]]>) => ({ data: filters.some(([k]) => k === 'or') ? [qualifier] : qualifier }),
  golf_qualifier_entries: { data: people.map((player) => ({ qualifier_id: 'q1', player_id: player.id, status: player.id === 'cal' ? 'withdrawn' : 'active', player })) },
  // Every round counted, Ben leads by one; on the best two, Ana does, and the correction makes it more.
  golf_rounds: { data: [card('ana', 1, 0), card('ana', 2, 1), card('ana', 3, 9), card('ben', 1, 3), card('ben', 2, 3), card('ben', 3, 3), card('cal', 1, -5)] },
  golf_qualifier_rules: { data: { qualifier_id: 'q1', tie_rule: 'coach', count_best: 2 } },
  'rpc:golf_qualifier_corrected_scores': { data: [{ qualifier_id: 'q1', player_id: 'ana', round_number: 2, total_score: 71, score_to_par: -1, corrected_at: `${day}T18:00:00Z` }] },
  ...over,
});
/** The rules are read as one row on the page and as many here. */
const seasonAnswers = (over = {}) => answers({ golf_qualifier_rules: { data: [{ qualifier_id: 'q1', tie_rule: 'coach', count_best: 2 }] }, ...over });

afterEach(() => {
  tables.current = {};
});

describe('a qualifier in the season list and on its own page', () => {
  it('has one order, one set of totals and one withdrawn player', async () => {
    tables.current = answers();
    const page = (await loadQualifierDetail({ role: 'coach', teamId: 't1', playerId: null, qualifierId: 'q1' }))!.board!;
    expect(page.rows.map((r) => [r.playerId, r.toPar])).toEqual([['ana', -1], ['ben', 6]]);

    tables.current = seasonAnswers();
    const event = (await loadTeamRounds({ teamId: 't1' })).events[0]!;
    const field = event.board.filter((e) => e.status === 'ok');
    expect(field.map((e) => [e.playerId, e.position, e.total, e.toPar])).toEqual(page.rows.map((r) => [r.playerId, r.position, r.total, r.toPar]));
    expect(event.board.at(-1)).toMatchObject({ playerId: 'cal', status: 'wd', position: null });
    expect(event.countBest).toBe(2);
  });

  it('leaves a player who said no to the AI off the board Ask reads', async () => {
    tables.current = seasonAnswers();
    const event = (await loadTeamRounds({ teamId: 't1', excludePlayerIds: ['ben'] })).events[0]!;
    expect(event.board.map((e) => e.playerId)).not.toContain('ben');
  });

  it('says the events could not be read when a correction could not be, never a board without it', async () => {
    tables.current = seasonAnswers({ 'rpc:golf_qualifier_corrected_scores': { error: { code: '57014', message: 'timeout' } } });
    const data = await loadTeamRounds({ teamId: 't1' });
    expect(data).toMatchObject({ events: [], eventsError: true });
    expect(data.rounds.list.length).toBeGreaterThan(0);
  });
});
