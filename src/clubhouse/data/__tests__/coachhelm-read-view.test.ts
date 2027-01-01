import { beforeEach, describe, expect, it, vi } from 'vitest';

/** READ-S2 and READ-S4: the read page's loaders. The rounds behind a read that names none, a failed read of them, and what runs beside what. */
vi.mock('server-only', () => ({}));
vi.mock('../../lib/track-server', () => ({ chLogServer: vi.fn() }));
const tables = vi.hoisted(() => ({ current: {} as import('../../__tests__/supabase-fake').ChFakeTables, gate: undefined as undefined | ((table: string) => Promise<void> | void) }));
vi.mock('@/lib/supabase/server', async () => (await import('../../__tests__/supabase-fake')).fakeServer(tables));
const delivery = vi.hoisted(() => ({ coach: vi.fn(), player: vi.fn(), coachThemes: vi.fn(), playerThemes: vi.fn() }));
vi.mock('@/app/golf/actions/insight-delivery', () => ({
  getInsightsForCoach: delivery.coach,
  getInsightsForPlayer: delivery.player,
  getTopInsightsForPlayers: vi.fn(),
  getThemesForCoach: delivery.coachThemes,
  getThemesForPlayer: delivery.playerThemes,
}));
vi.mock('@/lib/coachhelm/core/gate', () => ({ isCoachHelmEnabledForCoach: vi.fn(), isCoachHelmEnabledForPlayer: vi.fn() }));
vi.mock('@/lib/coachhelm/v3/standing/loader', () => ({ loadPlayerStandingMap: vi.fn(async () => new Map()), loadPlayerSeasonStandingMap: vi.fn(async () => ({ status: 'missing' })) }));
vi.mock('@/lib/coachhelm/v3/counterfactual/player-cohort-loader', () => ({ loadPlayerCohort: vi.fn(async () => ({ gender: 'mens', level: null })) }));
vi.mock('@/lib/coachhelm/v3/goals/loader', () => ({ loadActiveGoals: vi.fn(async () => []), loadRecentlyAchievedGoals: vi.fn(async () => []) }));
vi.mock('@/lib/coachhelm/v3/genome/loader', () => ({ loadGenome: vi.fn() }));
vi.mock('@/lib/coachhelm/v3/chat/request-cache', () => ({ getCoachProgramPulse: vi.fn(), getCoachChatContext: async () => ({ roster: [] }) }));

const corrections = vi.hoisted(() => ({ read: vi.fn(async (_db: unknown, _in: unknown) => null as Map<string, unknown> | null) }));
vi.mock('../coachhelm-corrections', () => ({ readCorrections: corrections.read }));

import type { EvidenceInsight } from '@/app/golf/actions/insight-delivery';
import type { InsightEvidence } from '@/lib/coachhelm/core/insights/types';
import { roundWindowOf } from '../coachhelm-dive-shape';
import type { ChCoachPlayerScope } from '../coachhelm-player';
import { loadCoachRead, loadPlayerRead } from '../coachhelm-read-view';
import { penalties } from '../../preview/fixtures-coachhelm';

const PID = '11111111-1111-4111-8111-111111111111';
const TEAM = 'a0000000-0000-4000-8000-000000000001';
const scope = { coachId: 'c0000000-0000-4000-8000-000000000001', teamId: TEAM, playerId: PID, head: { playerId: PID, name: 'Jonah Okafor', first: 'Jonah', line: '' } } as unknown as ChCoachPlayerScope;

const read = (e: Partial<InsightEvidence>): EvidenceInsight => {
  const base = penalties(PID, 'in-27');
  return { ...base, evidence: { ...base.evidence, sample_n: 27, ...e } };
};
const ROWS = [
  { id: 'r2', round_date: '2026-10-15', course_name: 'Hilltop', total_score: 76, score_to_par: 4, holes_played: 18 },
  { id: 'r1', round_date: '2026-10-08', course_name: 'Lonnie Poole', total_score: 72, score_to_par: 0, holes_played: 18 },
];
type Filters = Array<[string, unknown[]]>;
const has = (f: Filters, key: string, col: string) => f.find(([k, a]) => k === key && a[0] === col)?.[1][1];

beforeEach(() => {
  tables.gate = undefined;
  delivery.coach.mockReset();
  delivery.player.mockReset();
  delivery.coachThemes.mockReset().mockResolvedValue({ success: false, error: 'none' });
  delivery.playerThemes.mockReset().mockResolvedValue({ success: false, error: 'none' });
  tables.current = { golf_team_members: { data: [{ player_id: PID }] }, golf_players: { data: [{ id: PID, first_name: 'Jonah', last_name: 'Okafor' }] }, golf_rounds: { data: ROWS } };
});

describe('READ-S2 the rounds behind a read', () => {
  it('a read stored with no round ids lists the rounds of its window, by the engine’s rule', async () => {
    const asked: Filters[] = [];
    tables.current.golf_rounds = (f) => {
      asked.push(f);
      return { data: ROWS };
    };
    delivery.coach.mockResolvedValue([read({ source_round_ids: undefined, window_start: '2026-07-01T00:00:00Z', window_end: '2026-10-20T00:00:00Z' })]);
    const out = await loadCoachRead({ scope, insightId: 'in-27' });
    if (out.status !== 'ready') throw new Error(out.status);
    expect(out.data.read!.rounds.total).toBe(2);
    expect(out.data.read!.rounds.list.map((r) => [r.id, r.date, r.course, r.score])).toEqual([
      ['r2', 'Oct 15', 'Hilltop', '76'],
      ['r1', 'Oct 8', 'Lonnie Poole', '72'],
    ]);
    expect(out.data.failed.rounds).toBe(false);
    // The read's window is the one rounds read with both ends; the themes' season read beside it (SC-01) has only a start.
    const window = asked.find((f) => has(f, 'lte', 'round_date'))!;
    expect(has(window, 'eq', 'player_id')).toBe(PID);
    expect(has(window, 'eq', 'is_test')).toBe(false);
    expect(has(window, 'eq', 'status')).toBe('completed');
    expect(has(window, 'gte', 'round_date')).toBe('2026-07-01');
    expect(has(window, 'lte', 'round_date')).toBe('2026-10-20');
  });

  it('the player’s own read gets the same list', async () => {
    delivery.player.mockResolvedValue([read({ source_round_ids: [], window_start: '2026-07-01', window_end: '2026-10-20' })]);
    tables.current.golf_team_members = { data: { team_id: TEAM } };
    const out = await loadPlayerRead({ playerId: PID, insightId: 'in-27' });
    if (out.status !== 'ready') throw new Error(out.status);
    expect(out.data.read!.rounds.list.map((r) => r.id)).toEqual(['r2', 'r1']);
  });

  it('a read that names its rounds is listed from those, with no window read', async () => {
    const asked: Filters[] = [];
    tables.current.golf_rounds = (f) => {
      asked.push(f);
      return { data: [ROWS[1]] };
    };
    delivery.coach.mockResolvedValue([read({ source_round_ids: ['r1'], window_start: '2026-07-01', window_end: '2026-10-20' })]);
    const out = await loadCoachRead({ scope, insightId: 'in-27' });
    if (out.status !== 'ready') throw new Error(out.status);
    expect(out.data.read!.rounds.total).toBe(1);
    expect(out.data.read!.rounds.list.map((r) => r.id)).toEqual(['r1']);
    expect(asked.some((f) => has(f, 'lte', 'round_date'))).toBe(false);
  });

  it('a failed read of the window is its own state, never no rounds', async () => {
    tables.current.golf_rounds = (f) => (has(f, 'lte', 'round_date') ? { error: { message: 'boom' } } : { data: [] });
    delivery.coach.mockResolvedValue([read({ source_round_ids: undefined, window_start: '2026-07-01', window_end: '2026-10-20' })]);
    const out = await loadCoachRead({ scope, insightId: 'in-27' });
    if (out.status !== 'ready') throw new Error(out.status);
    expect(out.data.failed.rounds).toBe(true);
    expect(out.data.read!.rounds.list).toEqual([]);
  });

  it('only the read page asks: the other reads on the page keep their own lists', async () => {
    delivery.coach.mockResolvedValue([read({ source_round_ids: undefined, window_start: '2026-07-01', window_end: '2026-10-20' }), { ...read({ source_round_ids: undefined, window_start: '2026-07-01', window_end: '2026-10-20' }), id: 'in-other' }]);
    const out = await loadCoachRead({ scope, insightId: 'in-other' });
    if (out.status !== 'ready') throw new Error(out.status);
    expect(out.data.read!.insight.id).toBe('in-other');
    expect(out.data.read!.rounds.total).toBe(2);
  });
});

describe('roundWindowOf, the engine’s range rule', () => {
  const TODAY = '2026-11-06';
  const w = (e: Partial<InsightEvidence>) => roundWindowOf({ window_days: 90, window_start: '', window_end: '', ...e }, TODAY);
  it('an empty end is today, and an empty start the beginning', () => {
    expect(w({ window_start: '2026-07-01' })).toEqual({ from: '2026-07-01', to: TODAY });
    expect(w({ window_end: '2026-10-20' })).toEqual({ from: null, to: '2026-10-20' });
  });
  it('both empty: the last window_days', () => {
    expect(w({})).toEqual({ from: '2026-08-08', to: TODAY });
  });
  it('no window to go on: a lifetime value with no bounds, no days, a window that ends before it starts', () => {
    expect(w({ window_basis: 'lifetime' })).toBeNull();
    expect(w({ window_days: 0 })).toBeNull();
    expect(w({ window_start: '2026-10-20', window_end: '2026-07-01' })).toBeNull();
    expect(roundWindowOf(undefined, TODAY)).toBeNull();
  });
});

/** The rounds a trend is drawn from: four countable rounds with their stats rows (the penalty read's per-round source). */
const SERIES = ['2026-09-07', '2026-09-14', '2026-09-21', '2026-09-28'].map((round_date, i) => ({ id: `s${i + 1}`, round_date, course_name: 'Hilltop', total_score: 74, score_to_par: 2, holes_played: 18, front_nine: 37, back_nine: 37, total_putts: 31, strokes_gained_total: 0.4, total_penalties: i }));
const SERIES_CACHE = SERIES.map((r, i) => ({ round_id: r.id, strokes_gained_total: 0.4, penalty_strokes: i }));

describe('the read’s own rounds, read beside it', () => {
  it('the trend is the metric round by round from the player’s rounds, and no team switcher is on the payload', async () => {
    tables.current.golf_rounds = { data: SERIES };
    tables.current.golf_round_stats_cache = { data: SERIES_CACHE };
    delivery.coach.mockResolvedValue([read({ source_round_ids: ['s1'] })]);
    const out = await loadCoachRead({ scope, insightId: 'in-27' });
    if (out.status !== 'ready') throw new Error(out.status);
    expect('team' in out.data).toBe(false);
    expect(out.data.read?.trend?.last.values).toEqual([0, 1, 2, 3]);
    expect(out.data.read?.trend?.last.said).toBe('1.5 penalties a round over the last 4 rounds');
    expect(out.data.read?.rounds.list[0]?.note ?? null).toBeNull();
  });

  describe('the scorecard either side of the usual', () => {
    const load = async (scores: readonly number[], penalties: readonly number[], over: Partial<InsightEvidence> = {}, practice: readonly number[] = []) => {
      const rows = scores.map((total_score, i) => ({ ...SERIES[0]!, id: `s${i + 1}`, round_date: `2026-09-${String(i + 1).padStart(2, '0')}`, total_score, score_to_par: total_score - 72, total_penalties: penalties[i], round_type: practice.includes(i) ? 'practice' : 'tournament' }));
      tables.current.golf_rounds = { data: rows };
      tables.current.golf_round_stats_cache = { data: rows.map((r) => ({ round_id: r.id, strokes_gained_total: 0.4, penalty_strokes: r.total_penalties })) };
      delivery.coach.mockResolvedValue([read({ source_round_ids: ['s1'], ...over })]);
      const out = await loadCoachRead({ scope, insightId: 'in-27' });
      if (out.status !== 'ready') throw new Error(out.status);
      return out.data.read?.score;
    };

    it('averages the rounds better and worse than the usual, and says a gap only past its noise', async () => {
      const clear = await load([71, 72, 71, 72, 79, 80, 79, 80], [0, 0, 0, 0, 2, 2, 2, 2]);
      expect(clear).toMatchObject({ clear: true, better: { rounds: 4, printed: '71.5' }, worse: { rounds: 4, printed: '79.5', scores: [79, 79, 80, 80] } });
      const noisy = await load([70, 80, 71, 79, 71, 80, 72, 80], [0, 0, 0, 0, 2, 2, 2, 2]);
      expect(noisy).toMatchObject({ clear: false });
    });

    it('leaves out a round level with the usual, and says nothing with fewer than four on a side', async () => {
      expect(await load([71, 72, 71, 72, 79, 80, 79, 75], [0, 0, 0, 0, 2, 2, 2, 0])).toBeNull();
      expect((await load([71, 72, 71, 72, 60, 79, 80, 79, 80], [0, 0, 0, 0, 1, 2, 2, 2, 2]))?.better.rounds).toBe(4);
    });

    it('leaves practice out, as every scoring average does', async () => {
      const got = await load([71, 72, 71, 72, 79, 80, 79, 80, 64, 64], [0, 0, 0, 0, 2, 2, 2, 2, 0, 0], {}, [8, 9]);
      expect(got).toMatchObject({ better: { rounds: 4, printed: '71.5' }, worse: { rounds: 4 } });
    });

    it('is not drawn for a count of the score’s own parts', async () => {
      expect(await load([71, 72, 71, 72, 79, 80, 79, 80], [0, 0, 0, 0, 2, 2, 2, 2], { metric: 'big_number_rate' })).toBeNull();
    });
  });

  it('a thrown read of the rounds costs only the trend: the read is whole', async () => {
    tables.current.golf_rounds = { data: SERIES };
    tables.gate = (t) => {
      if (t === 'golf_round_stats_cache') throw new Error('boom');
    };
    delivery.coach.mockResolvedValue([read({ source_round_ids: ['s1'] })]);
    const out = await loadCoachRead({ scope, insightId: 'in-27' });
    if (out.status !== 'ready') throw new Error(out.status);
    expect(out.data.read).not.toBeNull();
    expect(out.data.read?.trend).toBeNull();
  });

  it('a player’s page learns who their coach is, and a failed lookup leaves it off', async () => {
    tables.current.golf_team_members = { data: { team_id: TEAM, golf_teams: { created_by: 'co-1', organization_id: 'org-1' } } };
    tables.current.golf_coaches = { data: [{ id: 'co-2', user_id: 'u-2', full_name: 'Dana Reyes' }, { id: 'co-1', user_id: 'u-1', full_name: 'Maya Reyes' }] };
    delivery.player.mockResolvedValue([read({ source_round_ids: ['r1'] })]);
    const out = await loadPlayerRead({ playerId: PID, insightId: 'in-27' });
    if (out.status !== 'ready') throw new Error(out.status);
    expect(out.data.coach).toEqual({ userId: 'u-1', name: 'Coach Reyes' });
    tables.current.golf_coaches = { error: { message: 'boom' } };
    const again = await loadPlayerRead({ playerId: PID, insightId: 'in-27' });
    if (again.status !== 'ready') throw new Error(again.status);
    expect(again.data.coach).toBeUndefined();
  });
});

describe('Is this read right? on the read page', () => {
  it('a coach’s page asks for the coach’s own answer on the opened read alone, and carries it', async () => {
    corrections.read.mockClear();
    corrections.read.mockResolvedValueOnce(new Map([['in-27', { role: 'coach', latest: { kind: 'confirm', reason: null }, laterRounds: null }]]));
    delivery.coach.mockResolvedValue([read({})]);
    const out = await loadCoachRead({ scope, insightId: 'in-27' });
    if (out.status !== 'ready') throw new Error(out.status);
    expect(corrections.read.mock.calls.map((c) => c[1])).toEqual([{ role: 'coach', reads: [{ id: 'in-27', playerId: PID }] }]);
    expect(out.data.read?.insight.engine?.corrections).toMatchObject({ role: 'coach', latest: { kind: 'confirm' } });
  });
});
