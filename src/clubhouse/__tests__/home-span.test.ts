import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { aggregateCountableRounds, type CountableRoundRow } from '@/lib/golf/countable-round-stats';

/**
 * Home's Team scoring on Last 10, Season and All time (data/span.ts, `?range=`), read through the real loaders on the table fake.
 * All time reads every round and is Fairway's: practice in, no date cut, no round posted as a total only. It is the card's own
 * choice: the rest of Home, and all of a player's Home, reads the same rounds whatever it is (HOME-C6). Fairway's own `aggregateCountableRounds` is the
 * reference for each average.
 */

vi.mock('../lib/track-server', () => ({ chLogServer: vi.fn() }));
const tables = vi.hoisted(() => ({ current: {} as import('./supabase-fake').ChFakeTables }));
vi.mock('@/lib/supabase/server', async () => (await import('./supabase-fake')).fakeServer(tables));

import { loadCoachHome } from '../data/home';
import { loadPlayerHome } from '../data/player-home';

type Row = Record<string, unknown>;
let n = 0;
/** A round with its nines (so it counts on Fairway's rule): `total` splits into a front and a back. */
const round = (player: string, date: string, total: number, type: string | null, over: Row = {}): Row => ({
  id: `r${++n}`, player_id: player, round_date: date, total_score: total, score_to_par: total - 72, front_nine: Math.floor(total / 2), back_nine: total - Math.floor(total / 2),
  holes_played: 18, status: 'completed', is_test: false, round_type: type, course_name: 'Pines', tees_played: 'White', total_putts: 31, total_gir: 10, total_gir_possible: 18, strokes_gained_total: 0.5, ...over,
});

const ada: Row[] = [
  ...[74, 76, 75, 77, 73, 78].map((s, i) => round('p1', `2026-10-${String(14 - i).padStart(2, '0')}`, s, 'tournament')),
  ...[80, 81, 79].map((s, i) => round('p1', `2026-09-${String(20 - i).padStart(2, '0')}`, s, 'practice')),
  round('p1', '2025-03-10', 82, 'tournament'),
  round('p1', '2025-03-02', 79, 'qualifier'),
  // Posted as a total only: Clubhouse's season counts it (Q-123); Fairway's isCountableRound reads none.
  round('p1', '2026-10-05', 71, 'qualifier', { front_nine: null, back_nine: null }),
];
// A practice-only player with two rounds: out of the season altogether, and under any floor on All time.
const bo: Row[] = [round('p2', '2026-10-09', 70, 'practice'), round('p2', '2026-10-08', 70, 'practice')];
const all = [...ada, ...bo];

const asked: Array<Array<[string, unknown[]]>> = [];
function base(): import('./supabase-fake').ChFakeTables {
  return {
    golf_team_settings: { data: { timezone: 'America/New_York' } },
    golf_team_members: { data: [{ player: { id: 'p1', first_name: 'Ada', last_name: 'Lin', graduation_year: 2027 } }, { player: { id: 'p2', first_name: 'Bo', last_name: 'Fox', graduation_year: 2028 } }] },
    golf_conversations: { data: [{ id: 'chat' }] },
    golf_events: { data: [] },
    golf_event_attendance: { data: [] },
    // The database applies the loader's date bound; the fake does it here, so what comes back is what Postgres would send.
    golf_rounds: (f) => {
      asked.push(f);
      const gte = f.find(([k, a]) => k === 'gte' && a[0] === 'round_date')?.[1][1] as string | undefined;
      const ids = f.find(([k, a]) => k === 'in' && a[0] === 'player_id')?.[1][1] as string[] | undefined;
      return { data: all.filter((r) => (!gte || (r.round_date as string) >= gte) && (!ids || ids.includes(r.player_id as string))) };
    },
    golf_holes: { data: [] },
    golf_round_stats_cache: { data: [] },
    golf_pga_standards: { data: [{ metric_id: 'gir_pct', pga_tour_value: 67 }] },
    golf_players: { data: { handicap_index: 3.1, handicap: null } },
    golf_teams: { data: { gender: 'men', created_by: 'c1', organization_id: 'o1' } },
    golf_coaches: { data: [{ id: 'c1', user_id: 'u1' }] },
  };
}

const newestFirst = (rows: Row[]) => [...rows].sort((a, b) => ((a.round_date as string) < (b.round_date as string) ? 1 : -1)) as unknown as CountableRoundRow[];
const fairwayAverage = (rows: Row[]) => aggregateCountableRounds(newestFirst(rows)).scoringAverage;
const hadDateBound = () => asked.some((f) => f.some(([k, a]) => k === 'gte' && a[0] === 'round_date'));

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-10-15T16:00:00Z'));
  tables.current = base();
  asked.length = 0;
});
afterEach(() => {
  tables.current = {};
  vi.useRealTimers();
});

describe('Coach Home on the span', () => {
  it('no span is the season as before: this season’s non-practice rounds, a total-only round in, the short sample out of the leaderboard', async () => {
    const home = await loadCoachHome({ teamId: 't1', coachName: 'Dana Whitfield' });
    expect(home.phone.form?.window).toBeUndefined();
    expect(home.leaderboard.rows.map((r) => r.name)).toEqual(['Ada Lin']);
    // Six tournaments and the total-only qualifier; no practice, none of last season’s.
    expect(home.leaderboard.rows[0]!.rounds).toBe(7);
    expect(home.leaderboard.scorecards).toBe(7);
    expect(hadDateBound()).toBe(true);
  });

  // HOME-C6: All time is Team scoring's own choice. The rounds, the leaderboard, the scorecards and the four parts don't move with it.
  it('All time changes Team scoring and nothing else on the page', async () => {
    const usual = await loadCoachHome({ teamId: 't1', coachName: 'Dana Whitfield' });
    const allTime = await loadCoachHome({ teamId: 't1', coachName: 'Dana Whitfield', span: 'all' });
    expect(allTime.phone.form!.window).toBe('all');
    expect(allTime.leaderboard).toEqual(usual.leaderboard);
    expect(allTime.latestRounds).toEqual(usual.latestRounds);
    expect(allTime.legs).toEqual(usual.legs);
  });

  it('the team’s scoring is the mean of every such round on All time, with no previous window, and each player’s last ten otherwise', async () => {
    const home = await loadCoachHome({ teamId: 't1', coachName: 'Dana Whitfield', span: 'all' });
    const form = home.phone.form!;
    expect(form.window).toBe('all');
    expect(form.avg).toBeCloseTo(fairwayAverage([...ada, ...bo])!, 9);
    expect(form.delta).toBeNull();
    expect(form.basis.rounds).toBe(13);
    // The default is Stats’ Last 10: each player’s newest ten, practice out.
    const season = (await loadCoachHome({ teamId: 't1', coachName: 'Dana Whitfield' })).phone.form!;
    expect(season.basis.rounds).toBe(7);
    expect(season.avg).not.toBeCloseTo(form.avg, 3);
  });

  // Prod audit 2026-11-15, HOME-P-10: Team scoring offers Last 10, Season and All time, as Stats does for this figure. Season is the
  // season's 18-hole rounds, practice out, with no previous window; the rest of Home stays on the season.
  it('the Season window reads this season’s rounds, with no previous window, and leaves the rest of Home on the season', async () => {
    const home = await loadCoachHome({ teamId: 't1', coachName: 'Dana Whitfield', span: 'season', formWindow: 'season' });
    const form = home.phone.form!;
    expect(form.window).toBe('season');
    expect(form.delta).toBeNull();
    // Ada's six tournaments and the total-only qualifier, all since 1 August; Bo's practice is out.
    expect(form.basis.rounds).toBe(7);
    expect(form.basis.from >= '2026-08-01').toBe(true);
    expect(home.leaderboard.rows.map((r) => r.name)).toEqual(['Ada Lin']);
  });
});

describe('Player Home on the span', () => {
  it('reads the newest ten and has no window to choose', async () => {
    const home = await loadPlayerHome({ teamId: 't1', playerId: 'p1', firstName: 'Ada' });
    expect(home.scoringLast10?.n).toBe(7);
    expect(hadDateBound()).toBe(true);
  });
});

describe('Recent rounds and Your rounds', () => {
  const only = (rows: Row[]) => {
    tables.current = { ...base(), golf_rounds: (f) => {
      const ids = f.find(([k, a]) => k === 'in' && a[0] === 'player_id')?.[1][1] as string[] | undefined;
      return { data: rows.filter((r) => !ids || ids.includes(r.player_id as string)) };
    } };
  };

  it('a player whose only round is nine holes sees it, with how many holes it was, and it stays out of the 18-hole average', async () => {
    only([round('p1', '2026-10-12', 44, 'practice', { score_to_par: 8, holes_played: 9, back_nine: null, front_nine: 44 })]);
    const home = await loadPlayerHome({ teamId: 't1', playerId: 'p1', firstName: 'Ada' });
    expect(home.latest.rounds.map((r) => [r.score, r.holesPlayed, r.kind])).toEqual([[44, 9, 'practice']]);
    expect(home.scoring.points).toEqual([]);
    const team = await loadCoachHome({ teamId: 't1', coachName: 'D' });
    expect(team.latestRounds.rounds.map((r) => [r.score, r.holesPlayed])).toEqual([[44, 9]]);
    expect(team.phone.form).toBeNull();
  });

  it('a coach sees each player’s newest round, not one player three times, and how many the newest day held', async () => {
    only([...Array.from({ length: 13 }, (_, i) => round('p1', '2026-10-12', 74 + (i % 3), 'tournament')), round('p2', '2026-10-12', 71, 'tournament')]);
    const home = await loadCoachHome({ teamId: 't1', coachName: 'D' });
    expect(home.latestRounds.rounds.map((r) => r.playerId).sort()).toEqual(['p1', 'p2']);
    expect(home.latestRounds.newestDay).toEqual({ date: '2026-10-12', count: 14 });
    // The player's own card is theirs alone.
    const ada13 = await loadPlayerHome({ teamId: 't1', playerId: 'p1', firstName: 'Ada' });
    expect(ada13.latest.rounds).toHaveLength(3);
  });

  it('players who share a first name come with names that tell them apart', async () => {
    only([round('p1', '2026-10-12', 74, 'tournament'), round('p2', '2026-10-11', 71, 'tournament')]);
    tables.current.golf_team_members = { data: [{ player: { id: 'p1', first_name: 'Sam', last_name: 'Marsh', graduation_year: 2027 } }, { player: { id: 'p2', first_name: 'Sam', last_name: 'Pell', graduation_year: 2028 } }] };
    const home = await loadCoachHome({ teamId: 't1', coachName: 'D' });
    expect(home.latestRounds.rounds.map((r) => r.shortName)).toEqual(['Sam M.', 'Sam P.']);
  });
});
