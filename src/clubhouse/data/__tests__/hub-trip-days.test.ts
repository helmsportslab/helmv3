import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createFakeSupabase, type FakeSupabase } from '@/test/fixtures/fake-supabase';

/** A trip on the road and one that is over: what they are called, and every day of theirs, not only the days still to come (HUB-C14). */
vi.mock('server-only', () => ({}));
let fake: FakeSupabase;
const summary = vi.hoisted(() => vi.fn());
vi.mock('@/lib/supabase/server', () => ({ createClient: vi.fn(async () => fake) }));
vi.mock('../../lib/track-server', () => ({ chLogServer: vi.fn() }));
vi.mock('@/app/golf/actions/documents', () => ({ getDocuments: vi.fn(async () => ({ data: [], error: null })) }));
vi.mock('@/app/golf/actions/announcements', () => ({ getAnnouncementsWithMeta: vi.fn(async () => ({ success: true, data: [] })) }));
vi.mock('@/app/golf/actions/player-hub-data', () => ({ getPlayerHubSummaryData: summary }));
vi.mock('@/app/golf/actions/player-notifications', () => ({ getPlayerHubAnnouncements: vi.fn(async () => ({ success: true, data: [] })) }));
vi.mock('@/app/golf/actions/unified-notifications', () => ({ getUnifiedNotifications: vi.fn(async () => ({ success: true, data: { items: [] } })) }));

import { formatters, loadTeamHub, tripPhase } from '../hub';

const event = (id: string, start: string, end: string | null, over: Record<string, unknown> = {}) => ({
  id, team_id: 't1', title: id, event_type: 'tournament', start_time: start, end_time: end, all_day: false, location: 'Course 8', cancelled_at: null, status: 'scheduled', ...over,
});
const row = {
  id: 'tr1', team_id: 't1', event_id: 'r1', event_name: 'Fall Invitational', destination: 'Pinehurst', transportation_type: 'van',
  departure_date: '2026-11-03', departure_time: '12:00:00', departure_location: 'Lot', return_date: '2026-11-05', return_time: '17:00:00',
  hotel_name: 'Inn', hotel_address: '1 Main St', hotel_phone: '555-0100', gear_list: null, room_assignments: null, notes: null, flight_info: null, uniform_requirements: null,
};
const tables = {
  golf_team_settings: [{ team_id: 't1', timezone: 'America/New_York' }],
  golf_team_members: [{ team_id: 't1', player_id: 'p1', status: 'active', player: { id: 'p1', first_name: 'Ann', last_name: 'Lee' } }],
  golf_travel_itineraries: [row],
  golf_event_attendance: [{ event_id: 'r1', player_id: 'p1', rsvp_status: 'accepted' }],
  golf_events: [
    event('before', '2026-11-02T15:00:00Z', null),
    event('r1', '2026-11-03T19:00:00Z', '2026-11-03T22:00:00Z'),
    event('lift', '2026-11-04T12:00:00Z', null, { event_type: 'practice' }),
    event('r2', '2026-11-04T13:10:00Z', '2026-11-04T19:00:00Z'),
    event('off', '2026-11-04T14:00:00Z', null, { cancelled_at: '2026-11-01T00:00:00Z' }),
    event('r3', '2026-11-05T13:00:00Z', '2026-11-05T18:00:00Z'),
    event('home', '2026-11-08T13:00:00Z', null),
  ],
};
const at = (iso: string) => vi.useFakeTimers({ toFake: ['Date'], now: new Date(iso) });
const coach = async () => (await loadTeamHub({ role: 'coach', teamId: 't1', userId: 'u1', playerId: null })).trips.rows[0]!;
const player = async () => (await loadTeamHub({ role: 'player', teamId: 't1', userId: 'u2', playerId: 'p1' })).trips.rows[0]!;

beforeEach(() => {
  fake = createFakeSupabase({ user: { id: 'u1' }, tables });
  summary.mockResolvedValue({ trips: [row], tasks: [], events: [], announcements: [], announcementsLoadError: false });
});
afterEach(() => {
  vi.useRealTimers();
});

describe('a trip by its own dates (HUB-C14)', () => {
  it('on day 2 it is on the road, with all three days’ events for the coach and for a traveler', async () => {
    at('2026-11-04T15:00:00Z');
    for (const t of [await coach(), await player()]) {
      expect(t).toMatchObject({ phase: 'away', dayOf: [2, 3], upcoming: true });
      expect(t.plan?.map((e) => [e.id, e.date, e.time])).toEqual([
        ['r1', '2026-11-03', '2:00 PM'],
        ['r2', '2026-11-04', '8:10 AM'],
        ['r3', '2026-11-05', '8:00 AM'],
      ]);
    }
  });

  it('once it is home it is past, and its days are still there', async () => {
    at('2026-11-05T22:30:00Z');
    expect(await coach()).toMatchObject({ phase: 'past', upcoming: false, dayOf: null });
    at('2026-12-01T15:00:00Z');
    const t = await coach();
    expect(t.phase).toBe('past');
    expect(t.plan).toHaveLength(3);
  });

  it('an event over several days is listed once, on the day it starts, with its last day', async () => {
    at('2026-11-01T15:00:00Z');
    fake = createFakeSupabase({ user: { id: 'u1' }, tables: { ...tables, golf_events: [event('r1', '2026-11-03T00:00:00Z', '2026-11-05T00:00:00Z', { all_day: true })] } });
    const t = await coach();
    expect(t.phase).toBe('before');
    expect(t.plan).toEqual([{ id: 'r1', title: 'r1', date: '2026-11-03', label: 'Tue Nov 3', time: null, through: 'Thu Nov 5', location: 'Course 8' }]);
  });

  it('a plan that didn’t load is unknown, never an empty trip', async () => {
    at('2026-11-04T15:00:00Z');
    const from = fake.from.bind(fake);
    fake.from = ((table: string) => {
      const t = from(table) as unknown as { select: (...a: unknown[]) => Record<string, (...a: unknown[]) => unknown> };
      const select = t.select.bind(t);
      t.select = (...args) => {
        const q = select(...args);
        const gte = q.gte!.bind(q);
        // Only the plan's own read asks from two weeks before the trip leaves.
        q.gte = (...a) => {
          if (table === 'golf_events' && a[1] === '2026-10-20T00:00:00Z') q.then = (done) => Promise.resolve({ data: null, error: { message: 'no' } }).then(done as never);
          return gte(...a);
        };
        return q;
      };
      return t;
    }) as unknown as typeof fake.from;
    expect((await coach()).plan).toBeNull();
  });

  it('a trip with no times leaves with its first day and is over the day after its last', () => {
    const phase = (now: string) => {
      const f = formatters('America/New_York', new Date(now));
      return tripPhase({ departure_date: '2026-11-03', departure_time: null, return_date: null, return_time: null }, f, now.slice(0, 10));
    };
    expect(phase('2026-11-02T15:00:00Z')).toBe('before');
    expect(phase('2026-11-04T15:00:00Z')).toBe('past');
    const f = formatters('America/New_York', new Date('2026-11-03T15:00:00Z'));
    expect(tripPhase({ departure_date: null, departure_time: null, return_date: null, return_time: null } as never, f, '2026-11-03')).toBeNull();
  });
});

describe('this season’s finished trips and what a trip says (HUB-C33, HUB-C34, HUB-C37)', () => {
  const trips = (rows: unknown[], over: Record<string, unknown> = {}) => {
    fake = createFakeSupabase({ user: { id: 'u1' }, tables: { ...tables, golf_travel_itineraries: rows as never, ...over } });
  };

  it('a September trip is still on the page in December', async () => {
    at('2026-12-22T15:00:00Z');
    trips([{ ...row, departure_date: '2026-09-12', return_date: '2026-09-14' }]);
    expect(await coach()).toMatchObject({ id: 'tr1', upcoming: false });
  });

  it('a return time with no return day is shown, not dropped', async () => {
    at('2026-11-01T15:00:00Z');
    trips([{ ...row, return_date: null }]);
    expect((await coach()).back).toMatch(/5:00 PM/);
  });

  it('travelers are in last-name order', async () => {
    at('2026-11-01T15:00:00Z');
    const people = [['p1', 'Ann', 'Young'], ['p2', 'Zed', 'Adams'], ['p3', 'Bo', 'Moss']] as const;
    trips([row], {
      golf_team_members: people.map(([id, first_name, last_name]) => ({ team_id: 't1', player_id: id, status: 'active', player: { id, first_name, last_name } })),
      golf_event_attendance: people.map(([player_id]) => ({ event_id: 'r1', player_id, rsvp_status: 'accepted' })),
    });
    expect((await coach()).travelers).toEqual(['Zed Adams', 'Bo Moss', 'Ann Young']);
  });

  it('knows whether a trip has expenses or a budget to lose', async () => {
    at('2026-11-01T15:00:00Z');
    trips([row], { golf_travel_expenses: [], golf_travel_budgets: [] });
    expect((await coach()).costs).toBe(false);
    trips([row], { golf_travel_expenses: [{ id: 'x1', itinerary_id: 'tr1' }], golf_travel_budgets: [] });
    expect((await coach()).costs).toBe(true);
  });

  it('a player’s finished task carries the day it was done', async () => {
    at('2026-11-04T15:00:00Z');
    const task = { title: 'Sign the waiver', category: null, description: null, due_date: '2026-11-10' };
    summary.mockResolvedValue({
      trips: [], events: [], announcements: [], announcementsLoadError: false,
      tasks: [{ ...task, id: 'a', status: 'completed', completed_at: '2026-11-02T15:00:00Z' }, { ...task, id: 'b', status: 'pending', completed_at: null }],
    });
    const rows = (await loadTeamHub({ role: 'player', teamId: 't1', userId: 'u2', playerId: 'p1' })).tasks.rows;
    expect(rows.find((t) => t.id === 'a')!.finished).toEqual({ on: 'Nov 2', at: '2026-11-02T15:00:00Z' });
    expect(rows.find((t) => t.id === 'b')!.finished).toBeNull();
  });
});
