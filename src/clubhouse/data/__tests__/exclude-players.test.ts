import { beforeEach, describe, expect, it, vi } from 'vitest';

/*
 * Nick's pick, 22 Dec 2026: a player who has said no to CoachHelm's AI has their rounds left out of the coach's Ask. Ask reads the
 * Clubhouse pages through these three loaders, so each takes the players to leave out and never reads a round of theirs. The pages
 * themselves pass nobody and still show everyone.
 */
vi.mock('server-only', () => ({}));
const tables = vi.hoisted(() => ({ current: {} as import('../../__tests__/supabase-fake').ChFakeTables }));
vi.mock('@/lib/supabase/server', async () => (await import('../../__tests__/supabase-fake')).fakeServer(tables));
vi.mock('../../lib/track-server', () => ({ chLogServer: vi.fn() }));
vi.mock('@/lib/server-error-logger', () => ({ logServerError: vi.fn(), logServerEvent: vi.fn() }));
vi.mock('@/lib/auth/session', () => ({ getGolfAuthUser: async () => ({ user: { id: 'u1' }, degraded: false }) }));
vi.mock('@/lib/auth/verify-player-access', () => ({ verifyPlayerAccess: async () => ({ allowed: true, reason: 'coach' }) }));
vi.mock('@/app/golf/actions/stats-data', () => ({
  getDetailedStats: vi.fn(async () => null),
  getSprayChartData: vi.fn(async () => ({ driving: { plottedShots: 0, summaryBands: [] }, approach: { plottedShots: 0, summaryBands: [] } })),
}));

import { filterFor } from '../stats-filter';
import { loadPlayerProfile } from '../stats-player';
import { loadTeamStats } from '../stats-team';
import { loadTeamRounds } from '../team-rounds';

const TEAM = ['ann', 'bea', 'cat'];
const day = (n: number) => new Date(Date.now() - n * 86_400_000).toISOString().slice(0, 10);
const round = (player: string, i: number, score: number) => ({
  id: `${player}-${i}`, player_id: player, round_date: day(i + 1), total_score: score, score_to_par: score - 72, front_nine: Math.ceil(score / 2),
  back_nine: Math.floor(score / 2), holes_played: 18, status: 'completed', is_test: false, round_type: 'tournament', course_name: 'Pines',
});
const ROUNDS = [...[70, 70, 70, 70, 70].map((s, i) => round('ann', i, s)), ...[72, 72, 72, 72, 72].map((s, i) => round('bea', i, s)), ...[90, 90, 90, 90, 90].map((s, i) => round('cat', i, s))];

/** Every player id a round was asked for, in this test. */
let asked: Set<string>;
beforeEach(() => {
  asked = new Set();
  tables.current = {
    golf_teams: { data: { name: 'Varsity', gender: 'women' } },
    golf_players: { data: { id: 'ann', first_name: 'ann', last_name: 'Test' } },
    golf_team_members: { data: TEAM.map((id) => ({ player_id: id, status: 'active', player: { id, first_name: id, last_name: 'Test', graduation_year: 2028 } })) },
    golf_rounds: (filters) => {
      const ids = filters.flatMap(([key, args]) => (args[0] !== 'player_id' ? [] : key === 'in' ? (args[1] as string[]) : key === 'eq' ? [args[1] as string] : []));
      for (const id of ids) asked.add(id);
      return { data: ROUNDS.filter((r) => ids.includes(r.player_id)) };
    },
  };
});
const filter = filterFor('season');

describe('the loaders leave out the players they are told to', () => {
  it('Team stats: no row, no round read, and the team average is the others’', async () => {
    const all = await loadTeamStats({ teamId: 't1', window: 'season', filter });
    expect(all.players.map((p) => p.id).sort()).toEqual(TEAM);
    asked.clear();
    const less = await loadTeamStats({ teamId: 't1', window: 'season', filter, excludePlayerIds: ['cat'] });
    expect(less.players.map((p) => p.id).sort()).toEqual(['ann', 'bea']);
    expect(asked).toEqual(new Set(['ann', 'bea']));
    expect(less.team.scoreMean).toBe(71);
  });

  it('the team’s Rounds page: none of their rounds, and not on its roster', async () => {
    expect((await loadTeamRounds({ teamId: 't1' })).rounds.list).toHaveLength(15);
    asked.clear();
    const less = await loadTeamRounds({ teamId: 't1', excludePlayerIds: ['cat'] });
    expect(less.rounds.list).toHaveLength(10);
    expect(less.players.map((p) => p.id)).toEqual(['ann', 'bea']);
    expect(asked).toEqual(new Set(['ann', 'bea']));
  });

  it('a teammate’s Player page: they are not in its team average', async () => {
    const input = { viewer: 'coach' as const, teamId: 't1', playerId: 'ann', window: 'season' as const, filter };
    await loadPlayerProfile(input);
    expect(asked).toEqual(new Set(TEAM));
    asked.clear();
    await loadPlayerProfile({ ...input, excludePlayerIds: ['cat'] });
    expect(asked).toEqual(new Set(['ann', 'bea']));
  });
});
