import { beforeEach, describe, expect, it, vi } from 'vitest';

const logs = vi.hoisted(() => ({ event: vi.fn(), error: vi.fn() }));
vi.mock('server-only', () => ({}));
vi.mock('@/lib/supabase/server', () => ({ createClient: vi.fn() }));
vi.mock('@/lib/server-error-logger', () => ({ logServerEvent: logs.event, logServerError: logs.error }));
vi.mock('../../lib/track-server', () => ({ chLogServer: logs.error }));
vi.mock('@/lib/golf/player-profiles', () => ({ readGolfPlayerProfiles: async () => ({ data: [], error: null }) }));

import { loadPlayerTournaments, loadTournamentDesk, loadTournamentForm, type TourCtx } from '../tournaments';
import { tripChoices, tripFor } from '../tournament-trips';
import type { ChHomeTripRow } from '../home-trips';

/** An event with a trip saved against it loads with that trip, for the coach and for a player (TRN-C19). */
interface Result {
  data: unknown;
  error: { code?: string; message?: string } | null;
}
const ok = (data: unknown): Result => ({ data, error: null });

function client(tables: Record<string, Result>) {
  const read = (key: string) => {
    const res = tables[key] ?? ok(key.startsWith('rpc:') ? null : []);
    const b: Record<string, unknown> = {};
    for (const m of ['select', 'eq', 'in', 'not', 'gte', 'lte', 'gt', 'lt', 'or', 'order', 'neq', 'is', 'limit']) b[m] = () => b;
    b.range = () => Promise.resolve(res);
    b.maybeSingle = () => Promise.resolve(Array.isArray(res.data) ? { ...res, data: res.data[0] ?? null } : res);
    b.then = (done: (r: Result) => unknown) => Promise.resolve(res).then(done);
    return b;
  };
  return { from: read, rpc: (fn: string) => read(`rpc:${fn}`) };
}

const trip = (id: string, over: Partial<ChHomeTripRow> = {}): ChHomeTripRow => ({
  id, event_id: null, event_name: 'Fall Invitational', destination: 'Pinehurst, NC', departure_date: '2026-10-04', departure_time: null, return_date: '2026-10-06', return_time: null, is_test: false, ...over,
});

const tables = (trips: Result): Record<string, Result> => ({
  golf_teams: ok({ id: 'team', name: 'Varsity', timezone: 'America/New_York', gender: 'mens' }),
  golf_team_members: ok([{ player_id: 'p1', status: 'active', availability: 'available' }]),
  golf_tournaments: ok([{
    id: 't1', team_id: 'team', name: 'Fall Invitational', start_date: '2026-10-05', end_date: '2026-10-06', course_id: 'c1', format: '5c4', players_per_team: 5, counting: 4, holes_per_round: 18,
    rounds_count: 2, event_kind: 'regular', tiebreak: 'ties_stand', field_size: null, line_kind: null, line_value: null, substitutions: false, lock_minutes: 10, lineup_locked_at: null,
    lineup_published_at: '2026-10-04T12:00:00Z', official_at: null, results_url: null, host: null, created_by: null, created_at: '', updated_at: '', version: 1,
  }]),
  golf_tournament_rounds: ok([1, 2].map((n) => ({ round_event_id: `r${n}`, tournament_id: 't1', team_id: 'team', round_number: n, course_id: 'c1', tee_id: null, start_type: 'shotgun', first_tee_at: null, status: 'upcoming', status_changed_at: null, event_adopted: false }))),
  golf_events: ok([1, 2].map((n) => ({ id: `r${n}`, start_time: `2026-10-0${4 + n}T12:00:00Z`, all_day: false, status: 'scheduled' }))),
  golf_tournament_entries: ok([{ tournament_id: 't1', team_id: 'team', player_id: 'p1', role: 'lineup', slot: 1, created_at: '' }]),
  golf_courses: ok([{ id: 'c1', name: 'Pine Valley East', par: 72, course_rating: 75.1 }]),
  golf_travel_itineraries: trips,
});
const ctx = (trips: Result, over: Partial<TourCtx> = {}): TourCtx => ({ supabase: client(tables(trips)) as unknown as TourCtx['supabase'], teamId: 'team', role: 'coach', playerId: null, now: '2026-10-01T16:00:00.000Z', ...over });
const linked = ok([trip('other'), trip('ours', { event_id: 'r1' })]);
const broken: Result = { data: null, error: { code: '57014', message: 'timeout' } };
const want = { id: 'ours', title: 'Fall Invitational', dates: expect.stringContaining('Oct 4'), place: 'Pinehurst, NC' };

async function ready<T>(load: Promise<{ kind: string; data?: T }>): Promise<T> {
  const got = await load;
  if (got.kind !== 'ready') throw new Error(got.kind);
  return got.data as T;
}

beforeEach(() => {
  logs.event.mockClear();
  logs.error.mockClear();
});

describe('an event with a linked trip', () => {
  it('loads with that trip on the coach’s event page', async () => {
    const d = await ready(loadTournamentDesk(ctx(linked), 't1'));
    expect(d.travel).toEqual(want);
  });

  it('loads with that trip for a player on the event', async () => {
    const d = await ready(loadPlayerTournaments(ctx(linked, { role: 'player', playerId: 'p1' }), 't1'));
    expect(d.event?.trip).toEqual(want);
  });

  it('opens its form with that trip chosen, and offers the free ones', async () => {
    const d = await ready(loadTournamentForm(ctx(linked), 't1', null));
    expect(d.initial.itineraryId).toBe('ours');
    expect(d.itineraries.map((t) => t.id).sort()).toEqual(['other', 'ours']);
  });

  it('a new event’s form offers the free trips only', async () => {
    const d = await ready(loadTournamentForm(ctx(linked), null, null));
    expect(d.initial.itineraryId).toBeNull();
    expect(d.itineraries.map((t) => t.id)).toEqual(['other']);
  });

  it('a trips read that fails leaves the rest of the page standing and is named in errors', async () => {
    const desk = await ready(loadTournamentDesk(ctx(broken), 't1'));
    expect(desk.travel).toBeNull();
    expect(desk.errors).toMatchObject({ travel: true });
    const form = await ready(loadTournamentForm(ctx(broken), 't1', null));
    expect(form.itineraries).toEqual([]);
    expect(form.errors).toMatchObject({ itineraries: true });
    const player = await ready(loadPlayerTournaments(ctx(broken, { role: 'player', playerId: 'p1' }), 't1'));
    expect(player.event?.trip).toBeNull();
    expect(player.errors).toMatchObject({ trip: true });
  });
});

describe('which trip, and which to offer', () => {
  it('matches any round of the event, takes the first to leave, and never a test trip', () => {
    const rows = [trip('late', { event_id: 'r2', departure_date: '2026-10-05' }), trip('early', { event_id: 'r1' }), trip('test', { event_id: 'r1', departure_date: '2026-10-01', is_test: true })];
    expect(tripFor(rows, ['r1', 'r2'])?.id).toBe('early');
    expect(tripFor(rows, ['r9'])).toBeNull();
  });

  it('does not say the place twice when the trip is named by it', () => {
    expect(tripFor([trip('a', { event_id: 'r1', event_name: '' })], ['r1'])).toMatchObject({ title: 'Pinehurst, NC', place: null });
  });

  it('leaves out a trip on another event and one that is over', () => {
    const rows = [trip('taken', { event_id: 'x' }), trip('over', { departure_date: '2026-09-01', return_date: '2026-09-02' }), trip('free')];
    expect(tripChoices(rows, ['r1'], '2026-10-01').map((t) => t.id)).toEqual(['free']);
  });
});
