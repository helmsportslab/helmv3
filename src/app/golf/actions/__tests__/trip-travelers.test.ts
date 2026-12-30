import { beforeEach, describe, expect, it, vi } from 'vitest';

/** setGolfTripTravelers: who may save a trip's own list, and what is said when it can't be kept (team-hub-01). */

const TRIP = '550e8400-e29b-41d4-a716-446655440001';
const A = '550e8400-e29b-41d4-a716-44665544000a';
const B = '550e8400-e29b-41d4-a716-44665544000b';

const state = vi.hoisted(() => ({
  tables: {} as Record<string, { data: unknown; error?: unknown }>,
  rpc: vi.fn(),
  staffed: true,
}));

vi.mock('@/lib/supabase/server', () => ({
  createClient: async () => ({
    auth: { getUser: async () => ({ data: { user: { id: 'u1' } } }) },
    rpc: state.rpc,
    from: (table: string) => {
      const answer = { error: null, ...state.tables[table] };
      const chain: object = new Proxy({}, { get: (_, k) => (k === 'then' ? (ok: (v: unknown) => unknown) => Promise.resolve(answer).then(ok) : () => chain) });
      return chain;
    },
  }),
}));
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));
vi.mock('@/lib/server-error-logger', () => ({ logServerError: vi.fn() }));
vi.mock('@/lib/golf/resolve-team', () => ({ validateCoachTeamAccess: async () => state.staffed }));
vi.mock('@/lib/admin/observed-action', () => ({ withAdminObserved: (_n: string, _o: unknown, fn: unknown) => fn }));

import { setGolfTripTravelers } from '../travel';

beforeEach(() => {
  state.staffed = true;
  state.rpc.mockReset().mockResolvedValue({ error: null });
  state.tables = {
    golf_coaches: { data: { id: 'c1', organization_id: 'o1' } },
    golf_travel_itineraries: { data: { team_id: 't1' } },
    golf_team_members: { data: [{ player_id: A }, { player_id: B }] },
  };
});

describe('setGolfTripTravelers', () => {
  it('saves the players once each', async () => {
    expect(await setGolfTripTravelers({ tripId: TRIP, wholeTeam: false, playerIds: [A, B, A] })).toEqual({ success: true, data: { kept: true } });
    expect(state.rpc).toHaveBeenCalledWith('set_golf_trip_travelers', { p_trip_id: TRIP, p_whole_team: false, p_player_ids: [A, B] });
  });

  it('the whole team keeps no list', async () => {
    await setGolfTripTravelers({ tripId: TRIP, wholeTeam: true, playerIds: [A] });
    expect(state.rpc).toHaveBeenCalledWith('set_golf_trip_travelers', { p_trip_id: TRIP, p_whole_team: true, p_player_ids: [] });
  });

  it.each([
    ['nobody chosen', () => {}, []],
    ['a player who isn’t on the team', () => (state.tables.golf_team_members = { data: [{ player_id: A }] }), [A, B]],
    ['someone who isn’t a coach', () => (state.tables.golf_coaches = { data: null }), [A]],
    ['a coach of another team', () => (state.staffed = false), [A]],
    ['a trip that is gone', () => (state.tables.golf_travel_itineraries = { data: null }), [A]],
    ['a roster that didn’t load', () => (state.tables.golf_team_members = { data: null, error: { message: 'down' } }), [A]],
  ])('refuses %s and writes nothing', async (_name, arrange, playerIds) => {
    arrange();
    const res = await setGolfTripTravelers({ tripId: TRIP, wholeTeam: false, playerIds });
    expect(res.success).toBe(false);
    expect(res.error).toBeTruthy();
    expect(state.rpc).not.toHaveBeenCalled();
  });

  it('says a list wasn’t kept when the database can’t keep one yet, and reports a real failure', async () => {
    state.rpc.mockResolvedValue({ error: { code: 'PGRST202', message: 'no function' } });
    expect(await setGolfTripTravelers({ tripId: TRIP, wholeTeam: false, playerIds: [A] })).toEqual({ success: true, data: { kept: false } });
    state.rpc.mockResolvedValue({ error: { code: '42501', message: 'no' } });
    expect((await setGolfTripTravelers({ tripId: TRIP, wholeTeam: false, playerIds: [A] })).success).toBe(false);
  });
});
