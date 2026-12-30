import { beforeEach, describe, expect, it, vi } from 'vitest';

const logs = vi.hoisted(() => ({ event: vi.fn(), error: vi.fn() }));
vi.mock('server-only', () => ({}));
vi.mock('@/lib/supabase/server', () => ({ createClient: vi.fn() }));
vi.mock('@/lib/server-error-logger', () => ({ logServerEvent: logs.event, logServerError: logs.error }));
vi.mock('../../lib/track-server', () => ({ chLogServer: logs.error }));
vi.mock('@/lib/golf/player-profiles', () => ({ readGolfPlayerProfiles: async () => ({ data: [], error: null }) }));

import { loadPlayerTournaments, loadTournamentCompare, loadTournamentHistory, loadTournamentLinks, loadTournamentLive, type TourCtx } from '../tournaments';

/**
 * Three loader faults a coach could see (Dec 22 root causes): a typed nine hole total compared with an eighteen hole
 * rating, a saved course that never offered hole by hole, and two rounds on one day both opening on round 1.
 */
interface Result {
  data: unknown;
  error: { code?: string; message?: string } | null;
}

function client(tables: Record<string, Result>) {
  const read = (key: string) => {
    const res = tables[key] ?? { data: [], error: null };
    const b: Record<string, unknown> = {};
    for (const m of ['select', 'eq', 'in', 'not', 'gte', 'lte', 'order', 'neq', 'is', 'limit']) b[m] = () => b;
    b.range = () => Promise.resolve(res);
    b.maybeSingle = () => Promise.resolve(res);
    b.then = (ok: (r: Result) => unknown) => Promise.resolve(res).then(ok);
    return b;
  };
  return { from: read, rpc: (fn: string) => read(`rpc:${fn}`) };
}

const ok = (data: unknown): Result => ({ data, error: null });
const ctx = (tables: Record<string, Result>): TourCtx => ({ supabase: client(tables) as unknown as TourCtx['supabase'], teamId: 'team', role: 'coach', playerId: null, now: '2026-10-05T16:00:00.000Z' });

const event = (holes: 9 | 18, rounds: number) => ({
  id: 't1', team_id: 'team', name: 'Fall Invitational', start_date: '2026-10-05', end_date: '2026-10-05', course_id: 'c1', format: '5c4', players_per_team: 5, counting: 4, holes_per_round: holes,
  rounds_count: rounds, event_kind: 'regular', tiebreak: 'ties_stand', field_size: null, line_kind: null, line_value: null, substitutions: false, lock_minutes: 10, lineup_locked_at: null,
  lineup_published_at: '2026-10-04T12:00:00Z', official_at: null, results_url: null, host: null, created_by: null, created_at: '', updated_at: '', version: 1,
});
const round = (n: number, status: 'upcoming' | 'live' | 'complete' = 'complete') => ({ round_event_id: `r${n}`, tournament_id: 't1', team_id: 'team', round_number: n, course_id: 'c1', tee_id: 'white', start_type: 'shotgun', first_tee_at: null, status, status_changed_at: null, event_adopted: false });

const base = (holes: 9 | 18, rounds = 1, status: 'upcoming' | 'live' | 'complete' = 'complete'): Record<string, Result> => ({
  golf_teams: ok({ id: 'team', name: 'Varsity', timezone: 'America/New_York', gender: 'mens' }),
  golf_team_members: ok([{ player_id: 'p1', status: 'active', availability: 'available' }]),
  golf_tournaments: ok([event(holes, rounds)]),
  golf_tournament_rounds: ok(Array.from({ length: rounds }, (_, i) => round(i + 1, status))),
  golf_events: ok(Array.from({ length: rounds }, (_, i) => ({ id: `r${i + 1}`, start_time: `2026-10-05T${12 + i * 5}:00:00Z`, all_day: false, status: 'scheduled' }))),
  golf_tournament_entries: ok([{ tournament_id: 't1', team_id: 'team', player_id: 'p1', role: 'lineup', slot: 1, created_at: '' }]),
  golf_courses: ok([{ id: 'c1', name: 'Pine Valley East', par: 72, course_rating: 75.1 }]),
  golf_course_tees: ok([
    { id: 'blue', course_id: 'c1', tee_name: 'Blue', total_par: 72, course_rating: 74.5 },
    { id: 'white', course_id: 'c1', tee_name: 'White', total_par: 72, course_rating: 72 },
  ]),
});
const typed = (total: number): Result => ok([{ round_event_id: 'r1', team_id: 'team', player_id: 'p1', round_id: null, entered_total: total, entered_front: null, entered_back: null, status: 'ok', wd_after_hole: null, link_source: null, note: null, updated_at: '' }]);

beforeEach(() => {
  logs.event.mockClear();
  logs.error.mockClear();
});

describe('a typed total against the rating of the tee the round was set up with', () => {
  const vsRating = async (holes: 9 | 18, total: number, over: Record<string, Result> = {}) => {
    const load = await loadTournamentCompare(ctx({ ...base(holes), ...over, golf_tournament_player_rounds: typed(total) }), null);
    if (load.kind !== 'ready') throw new Error(load.kind);
    return load.data.rounds.map((r) => r.vsRating);
  };

  it('a nine hole total has half of the eighteen hole rating taken off it, then is put on eighteen holes', async () => {
    expect(await vsRating(9, 40)).toEqual([8]);
  });

  it('an eighteen hole total has the whole rating taken off it', async () => {
    expect(await vsRating(18, 76)).toEqual([4]);
  });

  it('a round with no tee saved has no figure, never one from another tee or the course', async () => {
    expect(await vsRating(18, 76, { golf_tournament_rounds: ok([{ ...round(1), tee_id: null }]) })).toEqual([null]);
  });

  it('a tee with no rating has no figure', async () => {
    expect(await vsRating(18, 76, { golf_course_tees: ok([{ id: 'white', course_id: 'c1', tee_name: 'White', total_par: 72, course_rating: null }]) })).toEqual([null]);
  });
});

describe('the season chart in History', () => {
  const final = (tee: string | null) => ({ ...round(1), tee_id: tee, status: 'final' });
  const actual = async (over: Record<string, Result> = {}) => {
    const load = await loadTournamentHistory(ctx({ ...base(18), golf_tournament_rounds: ok([final('white')]), golf_tournament_player_rounds: typed(76), ...over }));
    if (load.kind !== 'ready') throw new Error(load.kind);
    return load.data.trend.map((t) => t.actual);
  };

  it('uses the rating of the tee the round was set up with', async () => {
    expect(await actual()).toEqual([4]);
    expect(await actual({ golf_tournament_rounds: ok([final('blue')]) })).toEqual([1.5]);
  });

  it('has no figure for an event with no tee saved', async () => {
    expect(await actual({ golf_tournament_rounds: ok([final(null)]) })).toEqual([null]);
  });
});

describe('a GolfHelm round in Compare', () => {
  const card = { id: 'g1', player_id: 'p1', round_date: '2026-10-01', round_type: 'practice', course_id: 'c1', tee_id: null, course_rating: null, total_score: 75, holes_played: 18, front_nine: null, back_nine: null, score_to_par: 3, total_putts: null, total_penalties: null, strokes_gained_tee: null, strokes_gained_approach: null, strokes_gained_around_green: null, strokes_gained_putting: null };
  const vs = async (over: Partial<Record<keyof typeof card, unknown>>) => {
    const load = await loadTournamentCompare(ctx({ ...base(18), golf_rounds: ok([{ ...card, ...over }]) }), null);
    if (load.kind !== 'ready') throw new Error(load.kind);
    return load.data.rounds.find((r) => r.id === 'g1')?.vsRating;
  };

  it('reads against the tee it was played from', async () => {
    expect(await vs({ tee_id: 'white' })).toBe(3);
    expect(await vs({ tee_id: 'blue' })).toBe(0.5);
  });

  it('keeps the rating saved with the round when there is one', async () => {
    expect(await vs({ tee_id: 'white', course_rating: 73 })).toBe(2);
  });

  it('has no figure without either', async () => {
    expect(await vs({})).toBeNull();
  });
});

describe('a saved course’s holes', () => {
  const holes = Array.from({ length: 18 }, (_, i) => ({ course_id: 'c1', hole_number: 18 - i, par: i % 6 === 0 ? 3 : 4, yardage: 400, handicap_index: i + 1 }));

  it('reach the live round in order, so scores can go in hole by hole', async () => {
    const load = await loadTournamentLive(ctx({ ...base(18, 1, 'live'), golf_course_holes: ok(holes) }), 't1');
    if (load.kind !== 'ready') throw new Error(load.kind);
    const got = load.data.course.holes;
    expect(got.map((h) => h.n)).toEqual(Array.from({ length: 18 }, (_, i) => i + 1));
    expect(got[17]).toEqual({ n: 18, par: 3, handicap: 1, yards: 400 });
  });

  it('that can’t be read leave the page up without them, and are reported', async () => {
    const load = await loadTournamentLive(ctx({ ...base(18, 1, 'live'), golf_course_holes: { data: null, error: { code: '57014', message: 'canceling statement' } } }), 't1');
    if (load.kind !== 'ready') throw new Error(load.kind);
    expect(load.data.course.holes).toEqual([]);
    expect(load.data.lanes).toHaveLength(1);
    expect(logs.error).toHaveBeenCalled();
  });
});

describe('two rounds on one day in Link rounds', () => {
  const cand = (id: string) => ({ round_id: id, player_id: 'p1', round_date: '2026-10-05', course_id: 'c1', course_name: 'Pine Valley East', total_score: 74, score_to_par: 2, round_type: 'tournament' });
  const suggested = async (starts: Array<string | null>) => {
    const load = await loadTournamentLinks(ctx({ ...base(18, 2), 'rpc:golf_tournament_link_candidates': ok([cand('later'), cand('first')]), golf_rounds: ok([{ id: 'later', created_at: starts[1] }, { id: 'first', created_at: starts[0] }]) }));
    if (load.kind !== 'ready') throw new Error(load.kind);
    return Object.fromEntries(load.data.candidates.map((c) => [c.roundId, c.suggestion && { n: c.suggestion.roundNumber, ambiguous: c.suggestion.ambiguous ?? false }]));
  };

  it('open on round 1 and round 2 in the order they were started', async () => {
    expect(await suggested(['2026-10-05T12:05:00Z', '2026-10-05T17:10:00Z'])).toEqual({ first: { n: 1, ambiguous: false }, later: { n: 2, ambiguous: false } });
  });

  it('ask for the order when they were typed in on a later day', async () => {
    const got = await suggested(['2026-10-07T12:05:00Z', '2026-10-07T12:10:00Z']);
    expect(Object.values(got).every((s) => s?.ambiguous)).toBe(true);
  });
});

describe('the rounds a coach set aside in Link rounds', () => {
  const gone = (id: string, at: string) => ({ team_id: 'team', round_id: id, dismissed_at: at });
  const saved = (id: string) => ({ id, player_id: 'p1', round_date: '2026-10-05', course_name: 'Pine Valley East', total_score: 81, score_to_par: 9, holes_played: 18 });

  it('come back with who, where and what, the newest set aside first', async () => {
    const load = await loadTournamentLinks(ctx({ ...base(18), golf_tournament_link_dismissals: ok([gone('a', '2026-10-05T12:00:00Z'), gone('b', '2026-10-06T12:00:00Z')]), golf_rounds: ok([saved('a'), saved('b')]) }));
    if (load.kind !== 'ready') throw new Error(load.kind);
    expect(load.data.dismissed).toBe(2);
    expect(load.data.aside?.map((r) => r.roundId)).toEqual(['b', 'a']);
    expect(load.data.aside?.[0]).toMatchObject({ playerId: 'p1', date: '2026-10-05', courseName: 'Pine Valley East', score: 81, toPar: 9 });
  });

  it('that can’t be read say so, and the rounds to link still show', async () => {
    const load = await loadTournamentLinks(ctx({ ...base(18), golf_tournament_link_dismissals: ok([gone('a', '2026-10-05T12:00:00Z')]), golf_rounds: { data: null, error: { code: '57014', message: 'canceling statement' } } }));
    if (load.kind !== 'ready') throw new Error(load.kind);
    expect(load.data.errors).toEqual({ aside: true });
    expect(load.data.dismissed).toBe(1);
  });
});

describe('a player’s own card for the round in play', () => {
  const HOLES = Array.from({ length: 18 }, (_, i) => ({ course_id: 'c1', hole_number: i + 1, par: 4, yardage: 400, handicap_index: i + 1 }));
  const MY_LINEUP = { published_at: '2026-10-04T12:00:00Z', locked_at: null, role: 'lineup', slot: 1, rounds: [{ round_event_id: 'r1', round_number: 1, my_role: 'lineup', my_slot: 1, players: [{ player_id: 'p1', slot: 1 }] }] };
  /** `card`: the answer to the card's own read, which comes after the event's (that one failing takes the page). */
  const read = async (card: Result) => {
    let reads = 0;
    const tables = {
      ...base(18, 1, 'live'),
      golf_course_holes: ok(HOLES),
      get golf_holes() {
        reads += 1;
        return reads === 1 ? ok([]) : card;
      },
      golf_tournament_player_rounds: ok([{ round_event_id: 'r1', team_id: 'team', player_id: 'p1', round_id: 'g1', entered_total: null, entered_front: null, entered_back: null, status: 'ok', wd_after_hole: null, link_source: null, note: null, updated_at: '' }]),
      'rpc:golf_tournament_my_lineup': ok(MY_LINEUP),
    };
    const load = await loadPlayerTournaments({ ...ctx(tables), role: 'player', playerId: 'p1' }, 't1');
    if (load.kind !== 'ready') throw new Error(load.kind);
    return load.data;
  };

  it('has the holes they scored', async () => {
    const d = await read(ok([{ hole_number: 1, score: 4 }]));
    expect(d.event?.card?.holes[0]).toMatchObject({ n: 1, strokes: 4 });
    expect(d.errors.card).toBeUndefined();
  });

  it('that can’t be read is reported, never an empty card to score over', async () => {
    const d = await read({ data: null, error: { code: '57014', message: 'canceling statement' } });
    expect(d.event?.card).toBeNull();
    expect(d.errors.card).toBe(true);
  });
});

describe('a player’s own list', () => {
  const own = (n: number, total: number, status = 'ok') => ({ round_event_id: `r${n}`, team_id: 'team', player_id: 'p1', round_id: null, entered_total: total, entered_front: null, entered_back: null, status, wd_after_hole: null, link_source: null, note: null, updated_at: '' });

  it('totals the rounds that count: not a washed out one, not one they withdrew from', async () => {
    const tables = base(18, 3);
    tables.golf_tournament_rounds = ok([round(1), { ...round(2), status: 'cancelled' }, round(3)]);
    const load = await loadPlayerTournaments({ ...ctx({ ...tables, golf_tournament_player_rounds: ok([own(1, 72), own(2, 38), own(3, 40, 'wd')]) }), role: 'player', playerId: 'p1' }, null);
    if (load.kind !== 'ready') throw new Error(load.kind);
    const row = [...load.data.list][0]!;
    expect(row.mine).toMatchObject({ total: 72, toPar: 0, rounds: 1 });
    expect(row.mine!.scores.map((s) => s.total)).toEqual([72, null, null]);
  });
});
