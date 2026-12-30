import { beforeEach, describe, expect, it, vi } from 'vitest';

/** A player leaves their team: each coach of that team gets one line, and an open round is said before anything is removed. */
type Row = Record<string, unknown>;
type Err = { message: string; code?: string } | null;
const state = vi.hoisted(() => ({
  user: { id: 'user-player' } as { id: string } | null,
  open: [] as Array<Record<string, unknown>>,
  openError: null as { message: string } | null,
  removed: { error: null as { message: string; code?: string } | null, count: 1 as number | null },
  deletes: [] as Array<Array<[string, unknown]>>,
  told: [] as Array<Record<string, unknown>>,
  staffError: null as { message: string } | null,
  /** The places the service role finds when nothing was removed. */
  places: [] as Array<Record<string, unknown>>,
  placesError: null as { message: string } | null,
  log: vi.fn(),
}));
const STAFF: Row[] = [
  { team_id: 'team-w', coach: { user_id: 'user-w-head' } },
  { team_id: 'team-w', coach: { user_id: 'user-w-assistant' } },
  { team_id: 'team-m', coach: { user_id: 'user-m-head' } },
];

function chain(rows: Row[], error: Err = null, count: number | null = null, eqs: Array<[string, unknown]> = []) {
  let left = rows;
  const c: Record<string, unknown> = {};
  for (const m of ['select', 'order', 'limit']) c[m] = () => c;
  c.eq = (col: string, value: unknown) => {
    eqs.push([col, value]);
    left = left.filter((r) => !(col in r) || r[col] === value);
    return c;
  };
  c.maybeSingle = async () => ({ data: error ? null : (left[0] ?? null), error });
  c.then = (done: (v: unknown) => void) => Promise.resolve({ data: error ? null : left, error, count }).then(done);
  return c;
}

vi.mock('@/lib/auth/resilient-get-user', () => ({ getUserResilient: async () => ({ user: state.user }) }));
vi.mock('@/lib/supabase/server', () => ({
  createClient: async () => ({
    from: (table: string) => {
      if (table === 'golf_players') return chain([{ id: 'player-1', user_id: 'user-player', first_name: 'Made', last_name: 'Up' }]);
      if (table === 'golf_teams') return chain([{ id: 'team-w', name: 'Made Up Women’s Golf' }]);
      if (table === 'golf_rounds') return chain(state.open, state.openError);
      const c = chain([]);
      c.delete = () => {
        const eqs: Array<[string, unknown]> = [];
        state.deletes.push(eqs);
        return chain([], state.removed.error, state.removed.count, eqs);
      };
      return c;
    },
  }),
}));
vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: () => ({
    from: (table: string) => {
      if (table === 'golf_team_coach_staff') return chain(STAFF, state.staffError);
      if (table === 'golf_team_members') return chain(state.places, state.placesError);
      const c = chain([]);
      c.insert = (rows: Row[]) => {
        state.told.push(...rows);
        return chain([]);
      };
      return c;
    },
  }),
}));
vi.mock('@/lib/server-error-logger', () => ({ logServerError: state.log, logServerException: vi.fn(), logServerEvent: vi.fn() }));
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));

import { haveILeftGolfTeam, leaveGolfTeam } from '../teams';

const FINISH = 'You have a round in progress. Finish or discard it, then leave.';

beforeEach(() => {
  state.user = { id: 'user-player' };
  state.open = [];
  state.openError = null;
  state.removed = { error: null, count: 1 };
  state.deletes.length = 0;
  state.told.length = 0;
  state.staffError = null;
  state.places = [];
  state.placesError = null;
  state.log.mockReset();
});

describe('a player leaves their team', () => {
  it('only their own place on that team comes off, and each of its coaches gets one line', async () => {
    expect(await leaveGolfTeam('team-w')).toEqual({ success: true });
    expect(state.deletes).toEqual([[['player_id', 'player-1'], ['team_id', 'team-w']]]);
    expect(state.told.map((n) => n.user_id)).toEqual(['user-w-head', 'user-w-assistant']);
    expect(state.told[0]).toMatchObject({ body: 'Made Up left Made Up Women’s Golf. Their rounds no longer show in that team’s Rounds.', read: false });
  });

  it('an open round is said first, with its id, and nothing is removed', async () => {
    state.open = [{ id: 'round-1', player_id: 'player-1', team_id: 'team-w', status: 'in_progress' }];
    expect(await leaveGolfTeam('team-w')).toEqual({ success: false, error: FINISH, data: { roundId: 'round-1' } });
    expect(state.deletes).toEqual([]);
    expect(state.told).toEqual([]);
  });

  it('the database’s own refusal, written for a coach, reads the same way to the player', async () => {
    state.openError = { message: 'down' };
    state.removed = { error: { code: '55000', message: 'This player has a saved round. Have them finish or explicitly discard it before removing them from the team.' }, count: null };
    expect(await leaveGolfTeam('team-w')).toEqual({ success: false, error: FINISH, data: { roundId: null } });
    expect(state.told).toEqual([]);
  });

  it('a player who already left hears that they have, and the coaches aren’t told twice', async () => {
    state.removed = { error: null, count: 0 };
    expect(await leaveGolfTeam('team-w')).toEqual({ success: true });
    expect(state.told).toEqual([]);
  });

  it('a place the database kept, one that can’t be read, or no session, is a failure and tells nobody', async () => {
    const still = { success: false, error: 'You’re still on the team. Try again.' };
    state.removed = { error: null, count: 0 };
    state.places = [{ id: 'place-1', player_id: 'player-1', team_id: 'team-w' }];
    expect(await leaveGolfTeam('team-w')).toEqual(still);
    state.places = [];
    state.placesError = { message: 'down' };
    expect(await leaveGolfTeam('team-w')).toEqual(still);
    state.user = null;
    expect((await leaveGolfTeam('team-w')).success).toBe(false);
    expect(state.told).toEqual([]);
  });

  it('after a lost answer, a place a coach made inactive is still a place: only no place at all is having left', async () => {
    expect(await haveILeftGolfTeam('team-w')).toBe(true);
    state.places = [{ id: 'place-1', player_id: 'player-1', team_id: 'team-w', status: 'inactive' }];
    expect(await haveILeftGolfTeam('team-w')).toBe(false);
    state.places = [];
    state.placesError = { message: 'down' };
    expect(await haveILeftGolfTeam('team-w')).toBe(false);
    state.placesError = null;
    state.user = null;
    expect(await haveILeftGolfTeam('team-w')).toBe(false);
  });

  it('they have still left when the coaches can’t be looked up, and that is written down', async () => {
    state.staffError = { message: 'down' };
    expect(await leaveGolfTeam('team-w')).toEqual({ success: true });
    expect(state.log).toHaveBeenCalledWith(expect.stringMatching(/nobody was notified/), expect.anything(), 'warning');
  });
});
