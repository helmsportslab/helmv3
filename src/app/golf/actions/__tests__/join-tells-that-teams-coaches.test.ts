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
const state = vi.hoisted(() => ({ told: [] as Array<Record<string, unknown>>, staffError: null as { message: string } | null, log: vi.fn() }));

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
        c.insert = () => chain([{ id: 'req-1', status: 'pending' }]);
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
vi.mock('@/lib/server-error-logger', () => ({ logServerError: state.log, logServerException: vi.fn(), logServerEvent: vi.fn() }));
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));

import { createTeamJoinRequest, processGolfTeamInvitation } from '../teams';

beforeEach(() => {
  state.told.length = 0;
  state.staffError = null;
  state.log.mockReset();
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
