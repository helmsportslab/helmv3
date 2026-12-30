import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * calendar-11: a player who joins after the events were made is on none of them. The coach is asked once, with the count
 * of coming events most of the team is already on, and no row is written until they say yes.
 */
type Row = Record<string, unknown>;
const NOW = '2027-02-01T12:00:00.000Z';
const NEW = 'player-new';
const TEAM = ['player-1', 'player-2', 'player-3'];

const event = (id: string, over: Row = {}): Row => ({ id, team_id: 'team-1', event_type: 'practice', description: null, status: 'scheduled', is_test: false, start_time: '2027-02-10T20:00:00.000Z', ...over });
const invites = (eventId: string, players: string[], over: Row = {}): Row[] =>
  players.map((player_id) => ({ id: `${eventId}-${player_id}`, event_id: eventId, player_id, status: 'pending', notified_at: '2027-01-01T00:00:00.000Z', ...over }));

const db = vi.hoisted(() => ({ tables: {} as Record<string, Array<Record<string, unknown>>>, fail: null as string | null, writes: 0, log: vi.fn(), user: 'user-coach' as string | null }));

vi.mock('@/lib/supabase/server', () => {
  const from = (table: string) => {
    let rows = db.tables[table] ?? [];
    const answer = () => (db.fail === table ? { data: null, error: { message: 'down' } } : { data: rows, error: null });
    const c: Record<string, unknown> = {};
    const keep = (test: (r: Row) => boolean) => {
      rows = rows.filter(test);
      return c;
    };
    c.select = () => c;
    c.order = () => c;
    c.eq = (col: string, v: unknown) => keep((r) => r[col] === v);
    c.gt = (col: string, v: string) => keep((r) => String(r[col]) > v);
    c.in = (col: string, v: unknown[]) => keep((r) => v.includes(r[col]));
    c.range = (a: number, b: number) => {
      rows = rows.slice(a, b + 1);
      return c;
    };
    c.upsert = (incoming: Row[], opts: { onConflict: string; ignoreDuplicates: boolean }) => {
      expect(opts).toEqual({ onConflict: 'event_id,player_id', ignoreDuplicates: true });
      db.writes += 1;
      const have = db.tables[table] ?? [];
      const fresh = incoming.filter((r) => !have.some((h) => h.event_id === r.event_id && h.player_id === r.player_id));
      if (db.fail !== `${table}:write`) db.tables[table] = [...have, ...fresh];
      return { select: async () => (db.fail === `${table}:write` ? { data: null, error: { message: 'refused' } } : { data: fresh, error: null }) };
    };
    c.maybeSingle = async () => {
      const a = answer();
      return { data: a.data?.[0] ?? null, error: a.error };
    };
    c.then = (done: (v: unknown) => void) => Promise.resolve(answer()).then(done);
    return c;
  };
  return { createClient: async () => ({ auth: { getUser: async () => ({ data: { user: db.user ? { id: db.user } : null }, error: null }) }, from }) };
});
vi.mock('@/lib/golf/resolve-team-server', () => ({ resolveCoachTeamIdWithCookie: async () => 'team-1' }));
vi.mock('@/lib/server-error-logger', () => ({ logServerError: db.log, logServerException: vi.fn(), logServerEvent: vi.fn() }));
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));

import { addPlayerToComingEvents, newPlayerEvents } from '../new-player-events';

const rowsOf = (player: string) => (db.tables.golf_event_attendance ?? []).filter((r) => r.player_id === player);

beforeEach(() => {
  vi.useFakeTimers({ now: new Date(NOW), toFake: ['Date'] });
  db.fail = null;
  db.writes = 0;
  db.user = 'user-coach';
  db.log.mockReset();
  db.tables = {
    golf_coaches: [{ id: 'coach-1', user_id: 'user-coach', organization_id: 'org-1' }],
    golf_team_members: [...TEAM, NEW].map((player_id) => ({ player_id, team_id: 'team-1', status: 'active', player: { first_name: 'Sam' } })),
    golf_events: [
      event('practice'),
      event('meeting', { event_type: 'meeting' }),
      event('past', { start_time: '2027-01-05T20:00:00.000Z' }),
      event('cancelled', { status: 'cancelled' }),
      event('tournament', { event_type: 'tournament' }),
      event('one-to-one', { event_type: 'meeting' }),
      event('open-to-all'),
      event('self-replies-only'),
      event('already-on'),
      event('other-team', { team_id: 'team-2' }),
    ],
    golf_event_attendance: [
      ...['practice', 'meeting', 'past', 'cancelled', 'tournament', 'other-team'].flatMap((id) => invites(id, TEAM)),
      ...invites('one-to-one', ['player-1']),
      ...invites('self-replies-only', TEAM, { notified_at: null }),
      ...invites('already-on', [...TEAM, NEW], { status: 'accepted' }),
    ],
  };
});

describe('a player joins after the events were made', () => {
  it('asks with the count of coming events most of the team is on, and writes nothing', async () => {
    expect(await newPlayerEvents(NEW)).toEqual({ success: true, data: { firstName: 'Sam', count: 2 } });
    expect(db.writes).toBe(0);
    expect(rowsOf(NEW)).toHaveLength(1);
  });

  it('adds the player to exactly those when the coach says yes, in one write', async () => {
    expect(await addPlayerToComingEvents(NEW)).toEqual({ success: true, data: { added: 2 } });
    expect(db.writes).toBe(1);
    expect(rowsOf(NEW).map((r) => [r.event_id, r.status])).toEqual([['already-on', 'accepted'], ['practice', 'pending'], ['meeting', 'pending']]);
    expect(rowsOf(NEW).every((r) => r.notified_at)).toBe(true);
    // Asked again, there is nothing left to add.
    expect(await newPlayerEvents(NEW)).toEqual({ success: true, data: { firstName: 'Sam', count: 0 } });
    expect(await addPlayerToComingEvents(NEW)).toEqual({ success: true, data: { added: 0 } });
    expect(db.writes).toBe(1);
  });

  it.each([
    ['signed out', () => (db.user = null), 'Not authenticated'],
    ['not a coach', () => (db.user = 'user-player'), 'Only coaches can add players to events'],
    ['a player of another team', () => (db.tables.golf_team_members = db.tables.golf_team_members!.map((m) => (m.player_id === NEW ? { ...m, team_id: 'team-2' } : m))), 'This player isn’t on your team'],
    ['an inactive player', () => (db.tables.golf_team_members = db.tables.golf_team_members!.map((m) => (m.player_id === NEW ? { ...m, status: 'inactive' } : m))), 'This player isn’t on your team'],
  ])('refuses: %s', async (_who, arrange, error) => {
    arrange();
    expect(await newPlayerEvents(NEW)).toEqual({ success: false, error });
    expect(await addPlayerToComingEvents(NEW)).toEqual({ success: false, error });
    expect(db.writes).toBe(0);
  });

  it.each(['golf_events', 'golf_event_attendance'])('a failed read of %s is said, never taken for "no events"', async (table) => {
    db.fail = table;
    expect(await newPlayerEvents(NEW)).toEqual({ success: false, error: 'Couldn’t check the calendar. Please try again.' });
    expect(await addPlayerToComingEvents(NEW)).toEqual({ success: false, error: 'Couldn’t check the calendar. Please try again.' });
    expect(db.writes).toBe(0);
    expect(db.log).toHaveBeenCalledWith(expect.stringMatching(/coming events unread/), expect.anything());
  });

  it('a refused write is said, not counted as added', async () => {
    db.fail = 'golf_event_attendance:write';
    expect(await addPlayerToComingEvents(NEW)).toEqual({ success: false, error: expect.stringMatching(/Nothing was changed/) });
    expect(rowsOf(NEW)).toHaveLength(1);
  });
});
