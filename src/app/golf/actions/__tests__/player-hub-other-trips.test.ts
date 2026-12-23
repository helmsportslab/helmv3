import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * A player is told the name and dates of a trip they aren't on, and nothing else of it.
 *
 * The trips read answers only the player's own trips once 20261223080200 is applied, so the others come from
 * golf_team_trips_in_brief. Before that migration the function isn't there and the trips read still answers every trip.
 */

const log = vi.hoisted(() => vi.fn(async (..._args: unknown[]) => {}));
const session = vi.hoisted(() => ({ current: {} as Record<string, unknown> }));
const db = vi.hoisted(() => ({ trips: [] as unknown[], brief: { data: [] as unknown, error: null as unknown }, calls: [] as Array<[string, unknown]> }));

vi.mock('@/lib/server-error-logger', () => ({ logServerError: log, logServerException: vi.fn(async () => {}), logServerEvent: vi.fn(async () => {}) }));
vi.mock('next/cache', () => ({ revalidatePath: vi.fn(), revalidateTag: vi.fn(), updateTag: vi.fn(), unstable_cache: (fn: unknown) => fn }));
vi.mock('@/app/golf/actions/player-notifications', () => ({ getPlayerHubAnnouncements: async () => ({ success: true, data: [] }) }));
vi.mock('@/lib/auth/session', () => ({ getGolfSessionProfile: async () => session.current }));
vi.mock('@/lib/golf/resolve-team', () => ({ validateCoachTeamAccess: async () => true }));

function chain(table: string) {
  const node: Record<string, unknown> = {};
  const self = () => node;
  Object.assign(node, {
    select: self, eq: self, gte: self, in: self, order: self, limit: self,
    maybeSingle: async () => ({ data: null, error: null }),
    then: (resolve: (v: unknown) => unknown) => Promise.resolve({ data: table === 'golf_travel_itineraries' ? db.trips : [], error: null }).then(resolve),
  });
  return node;
}
vi.mock('@/lib/supabase/server', () => ({
  createClient: async () => ({
    from: chain,
    rpc: async (name: string, args: unknown) => {
      db.calls.push([name, args]);
      return name === 'golf_team_trips_in_brief' ? db.brief : { data: [], error: null };
    },
  }),
}));

const day = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10);
const OWN = { id: 'own', event_id: null, event_name: 'Fall Classic', destination: 'Akron, OH', transportation_type: 'van', departure_date: day(20), hotel_name: 'Harbor Inn' };
const OTHER = { id: 'other', event_id: 'e2', event_name: 'Qualifier', destination: 'Dayton, OH', departure_date: day(5), return_date: day(6) };
const load = async () => (await import('@/app/golf/actions/player-hub-data')).getPlayerHubSummaryData('t1', 'p1');

beforeEach(() => {
  log.mockClear();
  session.current = { userId: 'u1', role: 'player', coach: null, player: { id: 'p1' } };
  db.trips = [OWN];
  db.brief = { data: [OTHER], error: null };
  db.calls = [];
});

describe('getPlayerHubSummaryData: the team’s other trips', () => {
  it('adds them by name and dates, marked as elsewhere, in date order', async () => {
    const { trips } = await load();
    expect(trips.map((t) => [t.id, t.elsewhere === true])).toEqual([['other', true], ['own', false]]);
    expect(trips[0]).toMatchObject({ event_id: 'e2', event_name: 'Qualifier', destination: 'Dayton, OH', departure_date: OTHER.departure_date, return_date: OTHER.return_date });
    expect(trips[0]).toMatchObject({ hotel_name: null, room_assignments: null, notes: null, flight_info: null, departure_time: null });
    expect(db.calls).toContainEqual(['golf_team_trips_in_brief', { p_team_id: 't1' }]);
  });

  it('never lists a trip twice, nor one older than the trips read goes back', async () => {
    db.brief = { data: [{ ...OTHER, id: 'own' }, { ...OTHER, id: 'old', departure_date: day(-200) }], error: null };
    expect((await load()).trips.map((t) => [t.id, t.elsewhere === true])).toEqual([['own', false]]);
  });

  it('changes nothing while the function isn’t in the database yet', async () => {
    db.brief = { data: null, error: { code: 'PGRST202', message: 'missing' } };
    const summary = await load();
    expect(summary.trips.map((t) => t.id)).toEqual(['own']);
    expect(summary.failed?.travel ?? false).toBe(false);
    expect(log).not.toHaveBeenCalled();
  });

  it('keeps the player’s own trips when the others can’t be read, and logs it', async () => {
    db.brief = { data: null, error: { code: '57014', message: 'timeout' } };
    expect((await load()).trips.map((t) => t.id)).toEqual(['own']);
    expect(log).toHaveBeenCalledTimes(1);
    expect(log.mock.calls[0]![2]).toBe('warning');
  });

  it('is not asked for a coach, whose trips read already answers every trip', async () => {
    session.current = { userId: 'c1', role: 'coach', coach: { id: 'c1', organization_id: 'o1' }, player: null };
    await load();
    expect(db.calls.map(([name]) => name)).not.toContain('golf_team_trips_in_brief');
  });
});
