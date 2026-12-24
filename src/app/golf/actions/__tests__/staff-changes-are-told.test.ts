import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/** login-12, login-13 and settings-64: who hears when someone is let onto a team, and where. */
type Row = Record<string, unknown>;
const TEAM = '11111111-1111-4111-8111-111111111111';
const WOMENS = '33333333-3333-4333-8333-333333333333';
const ORG = '22222222-2222-4222-8222-222222222222';
const state = vi.hoisted(() => ({ user: { id: 'user-new', email: 'new@example.com' }, tables: {} as Record<string, Row[]>, writes: [] as Array<{ table: string; rows: Row[] }>, push: vi.fn(), email: vi.fn() }));

function chain(table: string) {
  let left = state.tables[table] ?? [];
  const c: Record<string, unknown> = {};
  for (const m of ['select', 'order', 'limit', 'delete', 'update', 'is', 'in']) c[m] = () => c;
  c.eq = (col: string, value: unknown) => {
    left = left.filter((r) => !(col in r) || r[col] === value);
    return c;
  };
  const write = (rows: Row | Row[]) => {
    const list = Array.isArray(rows) ? rows : [rows];
    state.writes.push({ table, rows: list });
    left = list.map((r) => ({ id: 'coach-new', ...r }));
    return c;
  };
  c.insert = write;
  c.upsert = write;
  c.single = async () => ({ data: left[0] ?? null, error: null });
  c.maybeSingle = c.single;
  c.then = (done: (v: unknown) => void) => Promise.resolve({ data: left, error: null }).then(done);
  return c;
}
const client = () => ({ auth: { getUser: async () => ({ data: { user: state.user }, error: null }) }, from: chain });
vi.mock('@/lib/supabase/server', () => ({ createClient: async () => client() }));
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => client() }));
vi.mock('@/lib/golf/resolve-team-server', () => ({ resolveCoachTeamIdWithCookie: async () => TEAM }));
vi.mock('@/lib/notifications/push', () => ({ sendPushNotification: state.push }));
vi.mock('@/lib/notifications/email', () => ({ sendEmailNotification: state.email }));
vi.mock('@/lib/server-error-logger', () => ({ logServerError: vi.fn(), logServerException: vi.fn(), logServerEvent: vi.fn() }));
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));

import { acceptJoinRequest, approvePendingAssistantCoach, redeemStaffInvite } from '../teams';
import { signStaffInvite } from '@/lib/golf/staff-invite';

const told = () => state.writes.filter((w) => w.table === 'notifications').flatMap((w) => w.rows);
const secret = process.env.COACHHELM_INTERNAL_SECRET;

beforeEach(() => {
  process.env.COACHHELM_INTERNAL_SECRET = 'test-secret-for-staff-invites';
  state.writes.length = 0;
  state.push.mockReset().mockResolvedValue({ success: true });
  state.email.mockReset().mockResolvedValue({ success: true });
  state.user = { id: 'user-new', email: 'new@example.com' };
  state.tables = {
    golf_teams: [
      { id: TEAM, name: 'Made Up Men’s Golf', gender: 'mens', organization_id: ORG },
      { id: WOMENS, name: 'Made Up Women’s Golf', gender: 'womens', organization_id: ORG },
    ],
    golf_team_coach_staff: [
      { id: 's1', team_id: TEAM, coach_id: 'coach-head', role: 'head_coach', coach: { user_id: 'user-head' } },
      { id: 's2', team_id: TEAM, coach_id: 'coach-second', role: 'assistant_coach', coach: { user_id: 'user-second' } },
      { id: 's3', team_id: WOMENS, coach_id: 'coach-w', role: 'head_coach', coach: { user_id: 'user-w' } },
    ],
    golf_coaches: [],
  };
});
afterEach(() => {
  if (secret === undefined) delete process.env.COACHHELM_INTERNAL_SECRET;
  else process.env.COACHHELM_INTERNAL_SECRET = secret;
});

describe('a coach who joins by invite', () => {
  it('gives each other coach on that team one line, opening Settings at Staff', async () => {
    expect((await redeemStaffInvite(signStaffInvite(TEAM, ORG, 'coach')!, 'Pat Example')).success).toBe(true);
    expect(told().map((n) => n.user_id)).toEqual(['user-head', 'user-second']);
    for (const n of told()) {
      expect(n.body).toBe('Pat Example joined Made Up Men’s Golf as an assistant coach.');
      expect(n.action_url).toBe('/golf/dashboard/settings#set-staff');
    }
  });
  it('tells both teams’ coaches when a program admin joins, each about their own team', async () => {
    await redeemStaffInvite(signStaffInvite(TEAM, ORG, 'admin')!, 'Pat Example');
    expect(told().map((n) => [n.user_id, n.body])).toEqual([
      ['user-head', 'Pat Example joined Made Up Men’s Golf as a head coach.'],
      ['user-second', 'Pat Example joined Made Up Men’s Golf as a head coach.'],
      ['user-w', 'Pat Example joined Made Up Women’s Golf as a head coach.'],
    ]);
  });
  it('has the email they signed in with on their coach row', async () => {
    await redeemStaffInvite(signStaffInvite(TEAM, ORG, 'coach')!, 'Pat Example');
    expect(state.writes.find((w) => w.table === 'golf_coaches')!.rows[0]).toEqual(expect.objectContaining({ email: 'new@example.com' }));
  });
});

describe('an approval', () => {
  it('reaches a player by push and email once each, beside the line in the bell', async () => {
    state.user = { id: 'user-head', email: 'head@example.com' };
    state.tables.golf_coaches = [{ id: 'coach-head', user_id: 'user-head', organization_id: ORG }];
    state.tables.users = [{ id: 'user-player', email: 'player@example.com' }];
    state.tables.golf_team_join_requests = [
      { id: 'req-1', team_id: TEAM, player_id: 'p1', status: 'pending', player: { id: 'p1', first_name: 'Sam', last_name: 'Example', user_id: 'user-player' }, team: { id: TEAM, name: 'Made Up Men’s Golf', organization_id: ORG } },
    ];
    expect((await acceptJoinRequest('req-1')).success).toBe(true);
    const data = { teamName: 'Made Up Men’s Golf', as: 'player' };
    expect(state.push.mock.calls).toEqual([['team_join_approved', 'user-player', data]]);
    expect(state.email.mock.calls).toEqual([['team_join_approved', 'user-player', 'player@example.com', data]]);
    expect(told()).toHaveLength(1);
  });
  it('reaches an assistant coach the same way, and tells the team’s other coaches but not the one who approved', async () => {
    state.user = { id: 'user-head', email: 'head@example.com' };
    state.tables.golf_coaches = [
      { id: 'coach-head', user_id: 'user-head', organization_id: ORG },
      { id: 'coach-new', user_id: 'user-new', full_name: 'Pat Example', organization_id: ORG, onboarding_completed: false },
    ];
    state.tables.users = [{ id: 'user-new', email: 'new@example.com' }];
    expect(await approvePendingAssistantCoach('coach-new', TEAM)).toEqual({ success: true });
    expect(state.push).toHaveBeenCalledTimes(1);
    expect(state.email).toHaveBeenCalledTimes(1);
    expect(told().map((n) => [n.user_id, n.title])).toEqual([['user-new', "You're on the team"], ['user-second', 'New coach on staff']]);
  });
});
