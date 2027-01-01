import { describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/supabase/server', () => ({ createClient: vi.fn() }));
vi.mock('../../lib/track-server', () => ({ chLogServer: vi.fn() }));

import { loadPlayerTournaments, loadTournamentDesk, type TourCtx } from '../tournaments';

/**
 * TRN-C62: opening one event asked for every event of the team with all their scores. Its page now reads that event, and
 * for "the event before it on this course" only names, days and courses. TRN-C63: the player's list holds every season.
 */
type Row = Record<string, unknown>;
interface Call { table: string; filters: Array<[string, string, unknown]> }

/** A stand-in client that applies the filters it is given and writes each read down. */
function client(tables: Record<string, Row[]>, calls: Call[]) {
  return {
    from: (table: string) => {
      const call: Call = { table, filters: [] };
      calls.push(call);
      const order: Array<[string, boolean]> = [];
      const rows = () => {
        const kept = (tables[table] ?? []).filter((r) =>
          call.filters.every(([op, col, v]) => {
            if (!(col in r)) return true;
            const x = r[col] as string;
            return op === 'eq' ? x === v : op === 'in' ? (v as unknown[]).includes(x) : op === 'lt' ? x < (v as string) : true;
          }),
        );
        return kept.sort((a, b) => order.reduce((d, [c, up]) => d || String(a[c]).localeCompare(String(b[c])) * (up ? 1 : -1), 0));
      };
      const b: Record<string, unknown> = {};
      for (const m of ['select', 'not', 'or', 'neq', 'is', 'limit', 'gte', 'lte', 'gt']) b[m] = () => b;
      for (const m of ['eq', 'in', 'lt']) b[m] = (col: string, v: unknown) => (call.filters.push([m, col, v]), b);
      b.order = (col: string, o?: { ascending?: boolean }) => (order.push([col, o?.ascending !== false]), b);
      b.range = () => Promise.resolve({ data: rows(), error: null });
      b.maybeSingle = () => Promise.resolve({ data: rows()[0] ?? null, error: null });
      b.then = (done: (r: unknown) => unknown) => Promise.resolve({ data: rows(), error: null }).then(done);
      return b;
    },
    rpc: () => Promise.resolve({ data: null, error: null }),
  };
}

const event = (id: string, name: string, day: string, course: string): Row => ({
  id, team_id: 'team', name, start_date: day, end_date: day, course_id: course, format: '5c4', players_per_team: 5, counting: 4, holes_per_round: 18, rounds_count: 1, event_kind: 'regular', tiebreak: 'ties_stand',
  field_size: null, line_kind: null, line_value: null, substitutions: false, lock_minutes: 10, lineup_locked_at: null, lineup_published_at: null, official_at: null, results_url: null, host: null, created_by: null, created_at: '', updated_at: '', version: 1,
});
const EVENTS = [event('t0', 'Older Pine Classic', '2025-04-05', 'pine'), event('t1', 'Pine Classic', '2025-10-04', 'pine'), event('t2', 'Lake Open', '2026-09-12', 'lake'), event('t3', 'Pine Invitational', '2026-10-05', 'pine')];
const TABLES: Record<string, Row[]> = {
  golf_teams: [{ id: 'team', name: 'Varsity', timezone: 'America/New_York', gender: 'mens' }],
  golf_team_members: [{ team_id: 'team', player_id: 'me', status: 'active', availability: 'available' }],
  golf_tournaments: EVENTS,
  // t1's round names no course of its own, so it is on the event's.
  golf_tournament_rounds: EVENTS.map((e) => ({ round_event_id: `r-${e.id}`, tournament_id: e.id, team_id: 'team', round_number: 1, course_id: e.id === 't1' ? null : e.course_id, tee_id: null, start_type: 'shotgun', first_tee_at: null, status: 'upcoming', status_changed_at: null, event_adopted: false })),
  golf_events: EVENTS.map((e) => ({ id: `r-${e.id}`, start_time: `${e.start_date}T12:00:00Z`, all_day: false, status: 'scheduled' })),
  golf_courses: [{ id: 'pine', name: 'Pine', par: 72, course_rating: 73 }, { id: 'lake', name: 'Lake', par: 72, course_rating: 73 }],
};
const ctx = (calls: Call[], player = false): TourCtx => ({ supabase: client(TABLES, calls) as unknown as TourCtx['supabase'], teamId: 'team', role: player ? 'player' : 'coach', playerId: player ? 'me' : null, now: '2026-10-01T16:00:00.000Z' });

/** The events whose scores a load asked for. */
const scoredFor = (calls: Call[]) => [...new Set(calls.filter((c) => c.table === 'golf_tournament_player_rounds').flatMap((c) => c.filters.filter(([, col]) => col === 'tournament_id' || col === 'round_event_id').flatMap(([, , v]) => v as string[])))];

describe('one event’s page', () => {
  it('reads the team once and no other event’s scores, and still names the last event on that course', async () => {
    const calls: Call[] = [];
    const load = await loadTournamentDesk(ctx(calls), 't3');
    expect(load.kind).toBe('ready');
    if (load.kind !== 'ready') return;
    expect(load.data.event.id).toBe('t3');
    expect(load.data.previous).toEqual({ eventId: 't1', name: 'Pine Classic' });
    expect(calls.filter((c) => c.table === 'golf_teams' && c.filters.some(([, col]) => col === 'id'))).toHaveLength(1);
    expect(scoredFor(calls).every((id) => id === 't3' || id === 'r-t3')).toBe(true);
    expect(scoredFor(calls)).not.toHaveLength(0);
  });

  it('marks an earlier event that is older than the rounds Compare reads', async () => {
    const load = await loadTournamentDesk({ ...ctx([]), now: '2027-10-01T16:00:00.000Z' }, 't3');
    expect(load.kind === 'ready' && load.data.previous).toEqual({ eventId: 't1', name: 'Pine Classic', beforePool: true });
  });

  it('names no earlier event when none was on that course', async () => {
    const load = await loadTournamentDesk(ctx([]), 't2');
    expect(load.kind === 'ready' && load.data.previous).toBeNull();
  });

  it('a player’s page reads that event, and before it starts only the earlier ones on its course', async () => {
    const calls: Call[] = [];
    const load = await loadPlayerTournaments(ctx(calls, true), 't3');
    expect(load.kind === 'ready' && load.data.event?.event.id).toBe('t3');
    expect(scoredFor(calls).map((id) => id.replace('r-', '')).filter((id, i, a) => a.indexOf(id) === i).sort()).toEqual(['t0', 't1', 't3']);
    // Every score it asks for is the player's own.
    expect(calls.filter((c) => c.table === 'golf_tournament_player_rounds').every((c) => c.filters.some(([op, col, v]) => op === 'eq' && col === 'player_id' && v === 'me'))).toBe(true);
  });

  it('once it has started a player’s page reads that event alone', async () => {
    const calls: Call[] = [];
    await loadPlayerTournaments({ ...ctx(calls, true), now: '2026-10-07T16:00:00.000Z' }, 't3');
    expect(scoredFor(calls).every((id) => id === 't3' || id === 'r-t3')).toBe(true);
  });

  it('a player’s own rounds at those events come back as their past rounds here', async () => {
    const mine = { player_id: 'me', round_event_id: 'r-t1', tournament_id: 't1', team_id: 'team', round_id: null, entered_total: 74, status: 'ok' };
    const load = await loadPlayerTournaments({ ...ctx([], true), supabase: client({ ...TABLES, golf_tournament_player_rounds: [mine] }, []) as unknown as TourCtx['supabase'] }, 't3');
    expect(load.kind === 'ready' && load.data.event?.past.map((x) => [x.eventId, x.mine?.total, x.mine?.toPar])).toEqual([['t1', 74, 2]]);
  });
});

it('a player’s list holds the seasons before this one too', async () => {
  const load = await loadPlayerTournaments(ctx([], true), null);
  expect(load.kind === 'ready' && load.data.list.map((x) => x.eventId).sort()).toEqual(['t0', 't1', 't2', 't3']);
});
