import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/** settings-08: a head coach changes a coach's role, takes one off the staff, and sees and cancels open staff invites. */
type Row = Record<string, unknown>;
const TEAM = '11111111-1111-4111-8111-111111111111';
const ORG = '22222222-2222-4222-8222-222222222222';
const state = vi.hoisted(() => ({
  user: { id: 'user-head' },
  tables: {} as Record<string, Row[]>,
  fail: {} as Record<string, { code?: string; message: string }>,
  rpc: vi.fn(),
}));

function chain(table: string) {
  let left = state.tables[table] ?? [];
  let error: { code?: string; message: string } | null = state.fail[table] ?? null;
  const c: Record<string, unknown> = {};
  for (const m of ['select', 'order', 'limit']) c[m] = () => c;
  const keep = (test: (r: Row) => boolean) => {
    left = left.filter(test);
    return c;
  };
  c.eq = (col: string, v: unknown) => keep((r) => !(col in r) || r[col] === v);
  c.gt = (col: string, v: string) => keep((r) => String(r[col]) > v);
  c.in = (col: string, vs: unknown[]) => keep((r) => vs.includes(r[col]));
  c.insert = (rows: Row | Row[]) => {
    const list = Array.isArray(rows) ? rows : [rows];
    const all = (state.tables[table] ??= []);
    if (table === 'golf_staff_invite_redemptions' && all.some((r) => list.some((n) => n.nonce === r.nonce))) error = { code: '23505', message: 'duplicate key' };
    else if (!error) all.push(...list);
    return c;
  };
  c.maybeSingle = async () => ({ data: error ? null : (left[0] ?? null), error });
  c.single = c.maybeSingle;
  c.then = (done: (v: unknown) => void) => Promise.resolve({ data: error ? null : left, error }).then(done);
  return c;
}
const client = () => ({ auth: { getUser: async () => ({ data: { user: state.user }, error: null }) }, from: chain, rpc: state.rpc });
vi.mock('@/lib/supabase/server', () => ({ createClient: async () => client() }));
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => ({ from: chain }) }));
vi.mock('@/lib/server-error-logger', () => ({ logServerError: vi.fn(), logServerException: vi.fn(), logServerEvent: vi.fn() }));
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));

import { cancelStaffInvite, listOpenStaffInvites, removeTeamCoach, setTeamCoachRole } from '../teams';
import { signStaffInvite, verifyStaffInvite } from '@/lib/golf/staff-invite';

const told = () => (state.tables.notifications ?? []).map((n) => [n.user_id, n.title, n.body]);
const invite = (code: string, role: 'coach' | 'admin', now = Date.now(), team = TEAM) => {
  const token = signStaffInvite(team, ORG, role, now)!;
  return { code, token, role, team_id: team, expires_at: new Date(now + 72 * 3_600_000).toISOString() };
};
const nonce = (row: { token: string }) => {
  const v = verifyStaffInvite(row.token);
  return v.ok ? v.payload.n : '';
};
const secret = process.env.COACHHELM_INTERNAL_SECRET;

beforeEach(() => {
  process.env.COACHHELM_INTERNAL_SECRET = 'test-secret-for-staff-invites';
  state.user = { id: 'user-head' };
  state.fail = {};
  state.rpc.mockReset().mockResolvedValue({ data: null, error: null });
  state.tables = {
    golf_teams: [{ id: TEAM, name: 'Made Up Men’s Golf', organization_id: ORG }],
    golf_coaches: [
      { id: 'coach-head', user_id: 'user-head', full_name: 'Head Example', organization_id: ORG },
      { id: 'coach-pat', user_id: 'user-pat', full_name: 'Pat Example', organization_id: ORG },
    ],
    golf_team_coach_staff: [
      { id: 's1', team_id: TEAM, coach_id: 'coach-head', role: 'head_coach', coach: { user_id: 'user-head' } },
      { id: 's2', team_id: TEAM, coach_id: 'coach-pat', role: 'assistant_coach', coach: { user_id: 'user-pat' } },
      { id: 's3', team_id: TEAM, coach_id: 'coach-third', role: 'assistant_coach', coach: { user_id: 'user-third' } },
    ],
  };
});
afterEach(() => {
  if (secret === undefined) delete process.env.COACHHELM_INTERNAL_SECRET;
  else process.env.COACHHELM_INTERNAL_SECRET = secret;
});

describe('changing the staff', () => {
  it('removes a coach as the signed-in head coach, and tells the coaches still there, not the one removed', async () => {
    expect(await removeTeamCoach('coach-pat', TEAM)).toEqual({ success: true });
    expect(state.rpc).toHaveBeenCalledWith('golf_team_remove_coach', { p_team_id: TEAM, p_coach_id: 'coach-pat' });
    expect(told()).toEqual([['user-third', 'A coach left the staff', 'Pat Example is no longer on the staff of Made Up Men’s Golf.']]);
  });
  it('changes a role, and tells that coach too', async () => {
    expect(await setTeamCoachRole('coach-pat', TEAM, 'head_coach')).toEqual({ success: true });
    expect(state.rpc).toHaveBeenCalledWith('golf_team_set_coach_role', { p_team_id: TEAM, p_coach_id: 'coach-pat', p_role: 'head_coach' });
    const body = 'Pat Example is now a head coach of Made Up Men’s Golf.';
    expect(told()).toEqual([
      ['user-pat', 'Staff role changed', body],
      ['user-third', 'Staff role changed', body],
    ]);
  });
  it('an assistant is refused before anything is sent', async () => {
    state.user = { id: 'user-pat' };
    expect((await removeTeamCoach('coach-head', TEAM)).success).toBe(false);
    expect((await setTeamCoachRole('coach-pat', TEAM, 'head_coach')).success).toBe(false);
    expect((await listOpenStaffInvites(TEAM)).success).toBe(false);
    expect((await cancelStaffInvite('ANY', TEAM)).success).toBe(false);
    expect(state.rpc).not.toHaveBeenCalled();
  });
  it.each([
    [{ code: 'PGRST202', message: 'no function' }, /isn't ready yet\. Nothing was changed/],
    [{ code: '22023', message: 'staff_change_self' }, /your own place/],
    [{ code: '42501', message: 'staff_change_forbidden' }, /Only a head coach/],
    [{ code: 'P0002', message: 'staff_change_not_on_staff' }, /no longer on this team's staff/],
    [{ code: '57014', message: 'timeout' }, /didn’t go through/],
  ])('says why when the database refuses (%o), and tells nobody', async (error, words) => {
    state.rpc.mockResolvedValue({ data: null, error });
    const r = await removeTeamCoach('coach-pat', TEAM);
    expect(r.success).toBe(false);
    expect(r.error).toMatch(words);
    expect(told()).toEqual([]);
  });
});

describe('open staff invites', () => {
  it('lists the ones that still work, never the token: not the used, the run out or another team’s', async () => {
    const open = invite('OPEN1', 'admin');
    const used = invite('USED1', 'coach');
    state.tables.golf_staff_invite_codes = [open, used, invite('OLD1', 'coach', Date.now() - 80 * 3_600_000), invite('OTHER', 'coach', Date.now(), 'other-team')];
    state.tables.golf_staff_invite_redemptions = [{ nonce: nonce(used), redeemed_by: 'user-third' }];
    expect(await listOpenStaffInvites(TEAM)).toEqual({ success: true, invites: [{ code: 'OPEN1', role: 'admin', expiresAt: open.expires_at }] });
  });
  it('a failed read of either table is a failure, never "none open"', async () => {
    state.tables.golf_staff_invite_codes = [invite('OPEN1', 'coach')];
    state.fail = { golf_staff_invite_redemptions: { message: 'down' } };
    expect((await listOpenStaffInvites(TEAM)).success).toBe(false);
    state.fail = { golf_staff_invite_codes: { message: 'down' } };
    expect((await listOpenStaffInvites(TEAM)).success).toBe(false);
  });
  it('cancelling spends it with nobody written down, so it is no longer listed; twice is still cancelled', async () => {
    const open = invite('OPEN1', 'coach');
    state.tables.golf_staff_invite_codes = [open];
    expect(await cancelStaffInvite('OPEN1', TEAM)).toEqual({ success: true });
    expect(state.tables.golf_staff_invite_redemptions).toEqual([{ nonce: nonce(open), team_id: TEAM, organization_id: ORG, role: 'coach' }]);
    expect(await listOpenStaffInvites(TEAM)).toEqual({ success: true, invites: [] });
    expect(await cancelStaffInvite('OPEN1', TEAM)).toEqual({ success: true });
  });
  it('says so when someone already joined with it', async () => {
    const used = invite('USED1', 'coach');
    state.tables.golf_staff_invite_codes = [used];
    state.tables.golf_staff_invite_redemptions = [{ nonce: nonce(used), redeemed_by: 'user-third' }];
    expect((await cancelStaffInvite('USED1', TEAM)).error).toMatch(/Someone already joined/);
  });
  it('another team’s invite can’t be cancelled from here', async () => {
    state.tables.golf_staff_invite_codes = [invite('OTHER', 'coach', Date.now(), 'other-team')];
    expect((await cancelStaffInvite('OTHER', TEAM)).success).toBe(false);
    expect(state.tables.golf_staff_invite_redemptions ?? []).toEqual([]);
  });
});
