import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * A school with two teams. Someone with no team asks to join, or joins, the women's team: its coaches hear about it
 * and the men's coach doesn't. The player's own client can't see any coach (they share no school yet), so this only
 * works when the server looks the coaches up.
 */
const WOMENS = { id: 'team-w', name: 'Made Up Women’s Golf', organization_id: 'org-1' };
type Row = Record<string, unknown>;
const STAFF: Row[] = [
  { team_id: 'team-w', coach: { user_id: 'user-w-head' } },
  { team_id: 'team-w', coach: { user_id: 'user-w-assistant' } },
  { team_id: 'team-w', coach: { user_id: null } },
  { team_id: 'team-m', coach: { user_id: 'user-m-head' } },
];
const state = vi.hoisted(() => ({ told: [] as Array<Record<string, unknown>>, staffError: null as { message: string } | null, insertError: null as { message: string; code: string } | null, log: vi.fn(), events: vi.fn() }));

/** One table's rows, filtered by the `.eq()` calls made on it. */
function chain(rows: Row[], error: { message: string } | null = null) {
  let left = rows;
  const c: Record<string, unknown> = {};
  for (const m of ['select', 'order', 'limit', 'insert', 'in']) c[m] = () => c;
  c.eq = (col: string, value: unknown) => {
    left = left.filter((r) => !(col in r) || r[col] === value);
    return c;
  };
  const one = async () => ({ data: error ? null : (left[0] ?? null), error });
  c.single = one;
  c.maybeSingle = one;
  c.then = (done: (v: unknown) => void) => Promise.resolve({ data: error ? null : left, error }).then(done);
  return c;
}

vi.mock('@/lib/supabase/server', () => ({
  createClient: async () => ({
    auth: { getUser: async () => ({ data: { user: { id: 'user-player' } }, error: null }) },
    rpc: async (fn: string) => ({ data: fn === 'golf_team_by_join_code' ? [WOMENS] : null, error: null }),
    from: (table: string) => {
      if (table === 'golf_players') return chain([{ id: 'player-1', user_id: 'user-player', first_name: 'Made', last_name: 'Up', onboarding_completed: true }]);
      if (table === 'golf_team_join_requests') {
        const c = chain([]);
        c.insert = () => chain([{ id: 'req-1', status: 'pending' }], state.insertError);
        return c;
      }
      return chain([]); // golf_coaches and golf_team_members: nothing this person may see
    },
  }),
}));
vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: () => ({
    from: (table: string) => {
      if (table === 'golf_team_coach_staff') return chain(STAFF, state.staffError);
      const c = chain([]);
      c.insert = (rows: Array<Record<string, unknown>>) => {
        if (table === 'notifications') state.told.push(...rows);
        return chain([]);
      };
      return c;
    },
  }),
}));
vi.mock('@/lib/golf/new-player-events', () => ({ comingEventsWithoutPlayer: state.events }));
vi.mock('@/lib/server-error-logger', () => ({ logServerError: state.log, logServerException: vi.fn(), logServerEvent: vi.fn() }));
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));

import { createTeamJoinRequest, processGolfTeamInvitation } from '../teams';

beforeEach(() => {
  state.told.length = 0;
  state.staffError = null;
  state.insertError = null;
  state.log.mockReset();
  state.events.mockReset().mockResolvedValue({ data: [], error: null });
});

describe.each([
  ['asks to join', () => createTeamJoinRequest('MADEUP01', 'player-1'), 'Made Up has requested to join Made Up Women’s Golf'],
  ['joins', () => processGolfTeamInvitation('MADEUP01', 'player-1'), 'Made Up has joined Made Up Women’s Golf'],
])('when a player with no team %s one of a school’s two teams', (_what, act, body) => {
  it('each coach of that team gets one line naming the team, and the other team’s coach gets none', async () => {
    expect(await act()).toEqual(expect.objectContaining({ success: true }));
    expect(state.told.map((n) => n.user_id)).toEqual(['user-w-head', 'user-w-assistant']);
    expect(state.told.every((n) => n.body === body)).toBe(true);
  });

  it('still goes through when the coaches can’t be looked up, and that is written down', async () => {
    state.staffError = { message: 'down' };
    expect(await act()).toEqual(expect.objectContaining({ success: true }));
    expect(state.told).toEqual([]);
    expect(state.log).toHaveBeenCalledWith(expect.stringMatching(/nobody was notified/), expect.anything(), 'warning');
  });
});

describe('the one notice asks about the coming events the new player isn’t on (calendar-11)', () => {
  const join = () => processGolfTeamInvitation('MADEUP01', 'player-1');

  it('gives the count and opens the question on the roster', async () => {
    state.events.mockResolvedValue({ data: Array.from({ length: 14 }, (_, i) => `event-${i}`), error: null });
    expect(await join()).toEqual(expect.objectContaining({ success: true }));
    expect(state.events).toHaveBeenCalledExactlyOnceWith(expect.anything(), { teamId: 'team-w', playerId: 'player-1' });
    expect(state.told).toHaveLength(2);
    expect(state.told[0]).toMatchObject({
      body: 'Made Up has joined Made Up Women’s Golf. Add them to 14 coming events?',
      action_url: '/golf/dashboard/roster?newPlayer=player-1',
    });
  });

  it('stays the plain notice with no such event, or when they can’t be read, which is written down', async () => {
    await join();
    state.events.mockResolvedValue({ data: null, error: { message: 'down' } });
    await join();
    expect(state.told).toHaveLength(4);
    expect(state.told.every((n) => n.body === 'Made Up has joined Made Up Women’s Golf' && n.action_url === '/golf/dashboard/roster')).toBe(true);
    expect(state.log).toHaveBeenCalledWith(expect.stringMatching(/coming events unread/), expect.anything(), 'warning');
  });
});

describe('two taps on Request at once', () => {
  it('says the first request is waiting, and tells the coaches nothing twice', async () => {
    state.insertError = { message: 'duplicate key value violates unique constraint', code: '23505' };
    const res = await createTeamJoinRequest('MADEUP01', 'player-1');
    expect(res).toEqual({ success: false, error: 'You already have a pending request to join this team' });
    expect(state.told).toEqual([]);
  });

  it('still says any other failed save plainly', async () => {
    state.insertError = { message: 'connection reset', code: '08006' };
    const res = await createTeamJoinRequest('MADEUP01', 'player-1');
    expect(res).toEqual({ success: false, error: 'Failed to submit request. Please try again.' });
  });
});
