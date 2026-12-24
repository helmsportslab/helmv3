import { beforeEach, describe, expect, it, vi } from 'vitest';

const logs = vi.hoisted(() => ({ event: vi.fn(), error: vi.fn() }));
const workspace = vi.hoisted(() => vi.fn());
vi.mock('server-only', () => ({}));
vi.mock('@/lib/supabase/server', () => ({ createClient: vi.fn() }));
vi.mock('@/lib/server-error-logger', () => ({ logServerEvent: logs.event, logServerError: logs.error }));
vi.mock('../../lib/track-server', () => ({ chLogServer: logs.error }));
vi.mock('@/lib/golf/player-profiles', () => ({ readGolfPlayerProfiles: async () => ({ data: [], error: null }) }));
vi.mock('@/lib/coachhelm/v3/qualifying/loader', () => ({ loadQualifyingWorkspace: workspace }));

import { loadTournamentLineup, type TourCtx } from '../tournaments';

/** The lineup offers a linked qualifier's team once it is confirmed, and never before (QUAL-C20). */
interface Result {
  data: unknown;
  error: { code?: string; message?: string } | null;
}
const ok = (data: unknown): Result => ({ data, error: null });
let asked: Array<{ table: string; call: string; args: unknown[] }> = [];

function client(tables: Record<string, Result>) {
  const read = (key: string) => {
    const res = tables[key] ?? ok(key.startsWith('rpc:') ? null : []);
    const b: Record<string, unknown> = {};
    for (const m of ['select', 'eq', 'in', 'not', 'gte', 'lte', 'gt', 'lt', 'or', 'order', 'neq', 'is', 'limit'])
      b[m] = (...args: unknown[]) => {
        asked.push({ table: key, call: m, args });
        return b;
      };
    b.range = () => Promise.resolve(res);
    b.maybeSingle = () => Promise.resolve(Array.isArray(res.data) ? { ...res, data: res.data[0] ?? null } : res);
    b.then = (done: (r: Result) => unknown) => Promise.resolve(res).then(done);
    return b;
  };
  return { from: read, rpc: (fn: string) => read(`rpc:${fn}`) };
}

const base: Record<string, Result> = {
  golf_teams: ok({ id: 'team', name: 'Varsity', timezone: 'America/New_York', gender: 'mens' }),
  golf_team_members: ok([{ player_id: 'p1', status: 'active', availability: 'available' }]),
  golf_tournaments: ok([{
    id: 't1', team_id: 'team', name: 'Fall Invitational', start_date: '2026-10-05', end_date: '2026-10-06', course_id: 'c1', format: '5c4', players_per_team: 5, counting: 4, holes_per_round: 18,
    rounds_count: 2, event_kind: 'regular', tiebreak: 'ties_stand', field_size: null, line_kind: null, line_value: null, substitutions: false, lock_minutes: 10, lineup_locked_at: null,
    lineup_published_at: null, official_at: null, results_url: null, host: null, created_by: null, created_at: '', updated_at: '', version: 1,
  }]),
  golf_tournament_rounds: ok([1, 2].map((n) => ({ round_event_id: `r${n}`, tournament_id: 't1', team_id: 'team', round_number: n, course_id: 'c1', tee_id: null, start_type: 'shotgun', first_tee_at: null, status: 'upcoming', status_changed_at: null, event_adopted: false }))),
  golf_events: ok([1, 2].map((n) => ({ id: `r${n}`, start_time: `2026-10-0${4 + n}T12:00:00Z`, all_day: false, status: 'scheduled' }))),
  golf_courses: ok([{ id: 'c1', name: 'Pine Valley East', par: 72, course_rating: 75.1 }]),
  golf_qualifier_selections: ok([
    { player_id: 'p3', selection_type: 'coach_pick', selected_at: '2026-09-28T10:00:00Z' },
    // Confirming stamps every place on score in the same instant, so the stamps can't say who finished first.
    { player_id: 'p2', selection_type: 'top_score', selected_at: '2026-09-28T12:00:00Z' },
    { player_id: 'p1', selection_type: 'top_score', selected_at: '2026-09-28T12:00:00Z' },
  ]),
};
const q = (selection_state: string) => ok([{ id: 'q1', name: 'Fall qualifier', selection_state }]);
const lineup = async (over: Record<string, Result>, ctx: Partial<TourCtx> = {}) => {
  const got = await loadTournamentLineup({ supabase: client({ ...base, ...over }) as unknown as TourCtx['supabase'], teamId: 'team', role: 'coach', playerId: null, now: '2026-10-01T16:00:00.000Z', ...ctx }, 't1');
  if (got.kind !== 'ready') throw new Error(got.kind);
  return got.data;
};

beforeEach(() => {
  asked = [];
  logs.error.mockClear();
  workspace.mockReset().mockResolvedValue({ candidates: finish('p1', 'p2', 'p3') });
});
/** The qualifier's candidates as its own board orders them, best first. */
const finish = (...ids: string[]) => ids.map((player_id, i) => ({ player_id, leaderboard_rank: i + 1 }));

describe('a tournament lineup and the qualifier that feeds it', () => {
  it('loads a confirmed qualifier’s team, places on score by finish, then the coach’s picks', async () => {
    const d = await lineup({ golf_qualifiers: q('selected') });
    expect(d.qualifier).toEqual({ id: 'q1', name: 'Fall qualifier', picks: ['p1', 'p2', 'p3'] });
    expect(d.errors).toEqual({});
    // A tournament links its qualifier by round, inside the team, and the coach's reasons are never asked for.
    expect(asked).toContainEqual({ table: 'golf_qualifiers', call: 'in', args: ['target_tournament_id', ['r1', 'r2']] });
    expect(asked).toContainEqual({ table: 'golf_qualifiers', call: 'eq', args: ['team_id', 'team'] });
    expect(JSON.stringify(asked)).not.toContain('coach_reasoning');
  });

  it('puts a place chosen at a tied cut after the players who finished above it, though it was saved first', async () => {
    const rows = [
      { player_id: 'p4', selection_type: 'top_score', selected_at: '2026-09-28T09:00:00Z' },
      { player_id: 'p2', selection_type: 'top_score', selected_at: '2026-09-28T12:00:00Z' },
      { player_id: 'p1', selection_type: 'top_score', selected_at: '2026-09-28T12:00:00Z' },
    ];
    workspace.mockResolvedValue({ candidates: finish('p1', 'p2', 'p3', 'p4') });
    const d = await lineup({ golf_qualifiers: q('selected'), golf_qualifier_selections: ok(rows) });
    expect(d.qualifier?.picks).toEqual(['p1', 'p2', 'p4']);
  });

  it('says the team didn’t load when the finishing order can’t be read, rather than guess who takes spot 1', async () => {
    workspace.mockResolvedValue(null);
    const d = await lineup({ golf_qualifiers: q('selected') });
    expect(d.qualifier).toBeNull();
    expect(d.errors).toEqual({ qualifier: true });
  });

  it('asks for no order when only one player is in on score', async () => {
    const one = [{ player_id: 'p9', selection_type: 'top_score', selected_at: '2026-09-28T12:00:00Z' }];
    const d = await lineup({ golf_qualifiers: q('selected'), golf_qualifier_selections: ok(one) });
    expect(d.qualifier?.picks).toEqual(['p9']);
    expect(workspace).not.toHaveBeenCalled();
  });

  it.each(['open', 'scoring', 'closed'])('gives nothing, and reads no picks, while the qualifier is %s', async (state) => {
    const d = await lineup({ golf_qualifiers: q(state) });
    expect(d.qualifier).toBeNull();
    expect(asked.some((a) => a.table === 'golf_qualifier_selections')).toBe(false);
  });

  it('never reads a qualifier’s team for a player', async () => {
    const d = await lineup({ golf_qualifiers: q('selected') }, { role: 'player', playerId: 'p1' });
    expect(d.qualifier).toBeNull();
    expect(asked.some((a) => a.table === 'golf_qualifiers' || a.table === 'golf_qualifier_selections')).toBe(false);
  });

  it.each(['golf_qualifiers', 'golf_qualifier_selections'])('keeps the lineup when %s doesn’t load, and says so', async (table) => {
    const d = await lineup({ golf_qualifiers: q('selected'), [table]: { data: null, error: { code: '57014', message: 'timeout' } } });
    expect(d.qualifier).toBeNull();
    expect(d.errors).toEqual({ qualifier: true });
    expect(d.event.id).toBe('t1');
    expect(logs.error).toHaveBeenCalled();
  });
});
