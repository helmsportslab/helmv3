import { describe, expect, it, vi } from 'vitest';

/*
 * REC-C20: a player opened from Roster read one strokes gained figure on Roster (the last ten counted rounds, across the season start) and
 * another on their page (this season's), with no word of why. The page now prints Roster's figure too, and each says which rounds it reads.
 */
vi.mock('server-only', () => ({}));
vi.mock('../../lib/track-server', () => ({ chLogServer: vi.fn() }));
const tables = vi.hoisted(() => ({ current: {} as import('../../__tests__/supabase-fake').ChFakeTables }));
vi.mock('@/lib/supabase/server', async () => (await import('../../__tests__/supabase-fake')).fakeServer(tables));
vi.mock('@/app/golf/actions/teams', () => ({ getTeamJoinRequests: vi.fn(async () => ({ success: true, data: [] })) }));
vi.mock('@/lib/server-error-logger', () => ({ logServerError: vi.fn(), logServerEvent: vi.fn() }));
vi.mock('@/lib/auth/session', () => ({ getGolfAuthUser: async () => ({ user: { id: 'u1' }, degraded: false }) }));
vi.mock('@/lib/auth/verify-player-access', () => ({ verifyPlayerAccess: async () => ({ allowed: true, reason: 'coach' }) }));
vi.mock('@/app/golf/actions/stats-data', () => ({
  getDetailedStats: vi.fn(async () => null),
  getSprayChartData: vi.fn(async () => ({ driving: { plottedShots: 0, summaryBands: [] }, approach: { plottedShots: 0, summaryBands: [] } })),
}));

import { filterFor } from '../stats-filter';
import { loadPlayerProfile } from '../stats-player';
import { loadRoster } from '../roster';
import { rosterSgLine } from '../../screens/stats/shs-figures';
import { sgWindowLine } from '../../lib/sg-window-line';
import { shotsAnswer } from './sg-shots-fake';

const day = (n: number) => new Date(Date.now() - n * 86_400_000).toISOString().slice(0, 10);
// Fourteen rounds: the newest ten average −1, the four before them −5, so the last ten and any longer window differ.
const ROUNDS = Array.from({ length: 14 }, (_, i) => ({
  id: `r${i}`, player_id: 'ann', round_date: day(i * 3 + 1), total_score: 74, score_to_par: 2, front_nine: 37, back_nine: 37, holes_played: 18, status: 'completed', is_test: false,
  round_type: 'tournament', course_name: 'Pines', tees_played: 'White', total_putts: 31, strokes_gained_total: i < 10 ? -1 : -5, strokes_gained_tee: null, strokes_gained_approach: null, strokes_gained_around_green: null, strokes_gained_putting: null,
}));
const ann = { id: 'ann', first_name: 'Ann', last_name: 'Test', graduation_year: 2028, hometown: null, state: null, high_school_name: null, handicap: 2, handicap_index: null };
const setTables = (rounds: unknown[]) => {
  tables.current = {
    golf_teams: { data: { name: 'Varsity', join_code: 'X', gender: 'women' } },
    golf_players: { data: ann },
    golf_team_members: { data: [{ player_id: 'ann', status: 'active', jersey_number: null, joined_at: null, availability: null, availability_updated_at: null, player: ann }] },
    golf_rounds: { data: rounds },
    golf_shots: shotsAnswer(ROUNDS.map((r) => r.id)),
    golf_player_focus_areas: { data: [] },
    golf_goals: { data: [] },
    golf_coach_player_intent: { data: [] },
  };
};
const page = (fromRoster?: boolean) => loadPlayerProfile({ viewer: 'coach', teamId: 't1', playerId: 'ann', window: 'season', filter: filterFor('season'), fromRoster });

describe('a player opened from Roster (REC-C20)', () => {
  it('prints Roster’s own figure for the same rounds, and names them as Roster does', async () => {
    setTables(ROUNDS);
    const row = (await loadRoster({ teamId: 't1', coachId: 'c1' })).players[0]!;
    const opened = (await page(true))!;
    expect(row.sgPerRound).toBe(-1);
    expect(opened.rosterSg).toEqual({ value: row.sgPerRound, window: row.sgWindow });
    expect(rosterSgLine(opened.rosterSg)).toBe(`On Roster: −1.0 · ${sgWindowLine(row.sgWindow)}`);
    expect(rosterSgLine(opened.rosterSg)).toMatch(/Last 10 · /);
  });

  it('says nothing when it was opened from anywhere else, or Roster shows no figure', async () => {
    setTables(ROUNDS);
    expect(rosterSgLine((await page())!.rosterSg)).toBeNull();
    setTables([]);
    expect(rosterSgLine((await page(true))!.rosterSg)).toBeNull();
  });
});
