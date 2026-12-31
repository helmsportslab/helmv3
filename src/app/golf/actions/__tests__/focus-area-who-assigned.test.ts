/**
 * A focus made from a round review or a CoachHelm read is saved under the coach who tapped, on a team that coach and the
 * player share: the coach's selected team when the player is on it. It used to take the player's first team and that
 * team's first staff row, whoever was signed in. A player making their own keeps what it always wrote.
 * The access check and the team resolver are the real ones, over an in-memory copy of the tables they read.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/server-error-logger', () => ({ logServerError: vi.fn(async () => {}), logServerException: vi.fn(async () => {}), logServerEvent: vi.fn(async () => {}) }));
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));
vi.mock('@/lib/notifications', () => ({ notifyDevPlanAssigned: vi.fn(async () => {}) }));
vi.mock('@/lib/coachhelm/v3/effectiveness/event-ledger', () => ({ recordInsightAction: vi.fn(async () => {}) }));
vi.mock('@/lib/coachhelm/v3/verdicts/stamp-prescription', () => ({ stampPrescriptionFromRead: vi.fn(async () => {}) }));
vi.mock('@/lib/admin/observed-action', () => ({ withAdminObserved: (_n: string, _o: unknown, impl: unknown) => impl }));

const state = vi.hoisted(() => ({ userId: 'u-head', cookie: null as string | null, failing: new Set<string>() }));
vi.mock('next/headers', () => ({ cookies: async () => ({ get: () => (state.cookie ? { value: state.cookie } : undefined) }) }));

type Row = Record<string, unknown>;
let tables: Record<string, Row[]> = {};
const inserted: Array<{ client: 'scoped' | 'admin'; payload: Row }> = [];

/** Honours eq, in, order and limit, so the answer depends on what the code asked for. */
function query(table: string, client: 'scoped' | 'admin') {
  let rows = [...(tables[table] ?? [])];
  const orders: Array<[string, boolean]> = [];
  const read = () => {
    if (state.failing.has(table)) return { data: null, error: { message: 'boom', code: 'XX000' } };
    const cmp = (a: unknown, b: unknown) => (a === b ? 0 : String(a) < String(b) ? -1 : 1);
    return {
      data: [...rows].sort((a, b) => {
        for (const [col, asc] of orders) {
          const d = cmp(a[col], b[col]);
          if (d) return asc ? d : -d;
        }
        return 0;
      }),
      error: null,
    };
  };
  const one = async () => {
    const r = read();
    return r.error ? r : { data: r.data?.[0] ?? null, error: null };
  };
  const q = {
    select: () => q,
    eq: (col: string, v: unknown) => ((rows = rows.filter((r) => r[col] === v)), q),
    in: (col: string, v: unknown[]) => ((rows = rows.filter((r) => v.includes(r[col]))), q),
    order: (col: string, o?: { ascending?: boolean }) => (orders.push([col, o?.ascending !== false]), q),
    limit: (n: number) => (orders.length ? q : ((rows = rows.slice(0, n)), q)),
    maybeSingle: one,
    single: one,
    insert: (payload: Row) => {
      inserted.push({ client, payload });
      return { select: () => ({ single: async () => ({ data: { id: 'fa-1' }, error: null }) }) };
    },
    then: (ok: (v: unknown) => unknown, no?: (e: unknown) => unknown) => Promise.resolve(read()).then(ok, no),
  };
  return q;
}
const client = (which: 'scoped' | 'admin') => ({
  auth: { getUser: async () => ({ data: { user: { id: state.userId } }, error: null }) },
  from: (table: string) => query(table, which),
  // verify_coach_owns_player: the caller staffs a team the player is a member of.
  rpc: async (_fn: string, a: { p_player_id: string; p_user_id: string }) => {
    const coach = tables.golf_coaches!.find((c) => c.user_id === a.p_user_id);
    const teams = tables.golf_team_members!.filter((m) => m.player_id === a.p_player_id).map((m) => m.team_id);
    return { data: tables.golf_team_coach_staff!.some((s) => s.coach_id === coach?.id && teams.includes(s.team_id)), error: null };
  },
});
vi.mock('@/lib/supabase/server', () => ({ createClient: async () => client('scoped') }));
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => client('admin') }));

import { createFocusAreaFromInsightV2, createFocusAreaFromReview } from '../development';

const staff = (team_id: string, coach_id: string, user_id: string, created_at: string, is_primary = false): Row => ({ id: `${team_id}-${coach_id}`, team_id, coach_id, is_primary, created_at, golf_coaches: { user_id } });

beforeEach(() => {
  vi.clearAllMocks();
  inserted.length = 0;
  state.userId = 'u-head';
  state.cookie = null;
  state.failing.clear();
  tables = {
    golf_players: [{ id: 'p1', user_id: 'u-player' }],
    golf_coaches: [
      { id: 'c-head', user_id: 'u-head', organization_id: 'org', full_name: 'Head' },
      { id: 'c-asst', user_id: 'u-asst', organization_id: null, full_name: 'Assistant' },
      { id: 'c-other', user_id: 'u-other', organization_id: 'org2', full_name: 'Other' },
    ],
    golf_team_members: [{ player_id: 'p1', team_id: 't-a', status: 'active' }],
    golf_team_coach_staff: [
      staff('t-a', 'c-head', 'u-head', '2026-01-01', true),
      staff('t-a', 'c-asst', 'u-asst', '2026-02-01', true),
      staff('t-z', 'c-other', 'u-other', '2026-01-01', true),
    ],
    golf_player_focus_areas: [],
    golf_coach_insights: [],
  };
});

const common = { playerId: 'p1', title: 'Lag putting', description: 'x', areaType: 'putting' };
describe.each([
  ['a round review', () => createFocusAreaFromReview({ ...common, reviewId: 'r1' })],
  ['a CoachHelm read', () => createFocusAreaFromInsightV2({ ...common, insightId: 'i1' })],
])('a focus from %s', (_name, assign) => {
  it.each([
    ['head coach', 'u-head', 'c-head'],
    ['assistant', 'u-asst', 'c-asst'],
  ])('the %s who taps is the coach saved', async (_who, userId, coachId) => {
    state.userId = userId;
    expect(await assign()).toMatchObject({ success: true });
    expect(inserted).toEqual([{ client: 'scoped', payload: expect.objectContaining({ coach_id: coachId, team_id: 't-a', status: 'proposed', started_at: null }) }]);
  });

  it('a player on two teams: saved on the one the coach shares with them', async () => {
    tables.golf_team_members = [{ player_id: 'p1', team_id: 't-z', status: 'active' }, { player_id: 'p1', team_id: 't-a', status: 'active' }];
    await assign();
    expect(inserted[0]!.payload).toMatchObject({ coach_id: 'c-head', team_id: 't-a' });
  });

  it('a coach and player who share two teams: the coach’s selected team, else the coach’s first one', async () => {
    tables.golf_team_members = [{ player_id: 'p1', team_id: 't-a', status: 'active' }, { player_id: 'p1', team_id: 't-b', status: 'active' }];
    tables.golf_team_coach_staff!.push(staff('t-b', 'c-head', 'u-head', '2026-03-01'));
    state.cookie = 't-b';
    await assign();
    state.cookie = null;
    await assign();
    expect(inserted.map((i) => [i.payload.coach_id, i.payload.team_id])).toEqual([['c-head', 't-b'], ['c-head', 't-a']]);
  });

  it('a selected team the player is not on is never the one saved', async () => {
    tables.golf_team_coach_staff!.push(staff('t-b', 'c-head', 'u-head', '2026-03-01'));
    state.cookie = 't-b';
    await assign();
    expect(inserted[0]!.payload).toMatchObject({ coach_id: 'c-head', team_id: 't-a' });
  });

  it('no active team in common, or a read that fails: refused, nothing saved', async () => {
    tables.golf_team_members = [{ player_id: 'p1', team_id: 't-a', status: 'inactive' }, { player_id: 'p1', team_id: 't-z', status: 'active' }];
    expect(await assign()).toMatchObject({ success: false });
    tables.golf_team_members = [{ player_id: 'p1', team_id: 't-a', status: 'active' }];
    state.failing.add('golf_team_coach_staff');
    expect(await assign()).toMatchObject({ success: false });
    expect(inserted).toEqual([]);
  });

  it('a player’s own is unchanged: active at once, on their team, through the service-role client', async () => {
    state.userId = 'u-player';
    expect(await assign()).toMatchObject({ success: true });
    expect(inserted).toEqual([{ client: 'admin', payload: expect.objectContaining({ coach_id: 'c-head', team_id: 't-a', status: 'active' }) }]);
  });

  it('a coach from another team is still refused', async () => {
    state.userId = 'u-other';
    expect(await assign()).toMatchObject({ success: false, error: 'Forbidden' });
    expect(inserted).toEqual([]);
  });
});
