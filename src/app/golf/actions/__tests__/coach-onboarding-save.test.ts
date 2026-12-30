import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * Saving the coach row at the end of head coach sign-up.
 *
 * `golf_coaches` here refuses what production refuses. Since migration 20261112090000 a signed-in account has no SELECT
 * on `email` and `phone`, and an upsert reads each column back through EXCLUDED, which needs SELECT. So an upsert that
 * carries either one is 42501, while a plain insert or update that returns `id` works. The database half of this contract
 * is `supabase/tests/rls/golf_coach_onboarding_save.sql`.
 */

type Row = Record<string, unknown> & { id?: string; user_id?: string };
type Result = { data: unknown; error: null | { code?: string; message: string } };

const PRIVATE_COLUMNS = ['email', 'phone'];
const USER_ID = 'user-coach-1';

const state = {
  coaches: [] as Row[],
  /** A row that lands between the action's own check and its insert (a second tab). */
  racingRow: null as Row | null,
  /** `users.role` for this account: the server set it at sign-up. */
  role: 'coach' as string | null,
  staffError: null as null | { message: string },
  zoneError: null as null | { message: string },
  deletes: [] as Array<{ table: string; id: unknown }>,
  /** Which login each delete ran as: only the service role can see a team that has no staff row yet. */
  deletedAs: [] as Array<{ table: string; as: 'coach' | 'service' }>,
  writes: [] as Array<{ table: string; op: string; admin: boolean; row: Row | null }>,
};

function runCoaches(op: string, row: Row | null, filters: Record<string, unknown>, columns: string): Result {
  const denied: Result = { data: null, error: { code: '42501', message: 'permission denied for table golf_coaches' } };
  const matches = () => state.coaches.filter((c) => Object.entries(filters).every(([k, v]) => c[k] === v));
  if (columns === '*' || PRIVATE_COLUMNS.some((c) => columns.includes(c))) return denied;
  if (op === 'select') return { data: matches()[0] ?? null, error: null };
  if (op === 'upsert' && PRIVATE_COLUMNS.some((c) => c in row!)) return denied;
  if (op === 'insert' || op === 'upsert') {
    if (state.racingRow) {
      state.coaches.push(state.racingRow);
      state.racingRow = null;
    }
    if (state.coaches.some((c) => c.user_id === row!.user_id)) {
      return { data: null, error: { code: '23505', message: 'duplicate key value violates unique constraint "golf_coaches_user_id_key"' } };
    }
    const created = { id: 'coach-new', ...row };
    state.coaches.push(created);
    return { data: { id: created.id }, error: null };
  }
  if (op === 'update') {
    const [hit] = matches();
    if (!hit) return { data: null, error: { code: 'PGRST116', message: 'no rows' } };
    Object.assign(hit, row);
    return { data: { id: hit.id }, error: null };
  }
  state.coaches = state.coaches.filter((c) => !matches().includes(c));
  return { data: null, error: null };
}

function client(admin: boolean) {
  return {
    auth: { getUser: async () => ({ data: { user: { id: USER_ID, email: 'coach@example.test', user_metadata: {} } }, error: null }) },
    from(table: string) {
      let op = 'select';
      let row: Row | null = null;
      let columns = '';
      const filters: Record<string, unknown> = {};
      const run = async (): Promise<Result> => {
        if (op !== 'select') state.writes.push({ table, op, admin, row });
        if (op === 'delete') {
          state.deletes.push({ table, id: filters.id });
          state.deletedAs.push({ table, as: admin ? 'service' : 'coach' });
        }
        if (table === 'users' && op === 'select') return { data: state.role && { role: state.role }, error: null };
        // From the next database step on, a signed-in account can't add its own coach row; the server adds it.
        if (table === 'golf_coaches' && op === 'insert' && !admin) {
          return { data: null, error: { code: '42501', message: 'new row violates row-level security policy for table golf_coaches' } };
        }
        if (table === 'golf_coaches') return runCoaches(op, row, filters, columns);
        if (table === 'golf_team_coach_staff' && op === 'insert') return { data: null, error: state.staffError };
        if (table === 'golf_team_settings') return { data: null, error: state.zoneError };
        if (table === 'organizations' && op === 'insert') return { data: { id: 'org-new' }, error: null };
        if (table === 'golf_teams' && admin) return { data: { id: 'team-new' }, error: null };
        return { data: null, error: null };
      };
      const write = (name: string) => (value?: Row) => {
        op = name;
        row = value ?? null;
        return chain;
      };
      const chain = {
        insert: write('insert'),
        update: write('update'),
        upsert: write('upsert'),
        delete: write('delete'),
        select: (c = '*') => { columns = c; return chain; },
        eq: (k: string, v: unknown) => { filters[k] = v; return chain; },
        single: run,
        maybeSingle: run,
        then: (ok: (r: Result) => unknown, bad: (e: unknown) => unknown) => run().then(ok, bad),
      };
      return chain;
    },
  };
}

vi.mock('@/lib/supabase/server', () => ({ createClient: vi.fn(async () => client(false)) }));
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: vi.fn(() => client(true)) }));
vi.mock('@/lib/server-error-logger', () => ({ logServerError: vi.fn(), logServerException: vi.fn(), logServerEvent: vi.fn() }));
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));
vi.mock('@/lib/golf/coach-entry-path', () => ({ resolveGolfCoachEntry: vi.fn(async () => ({ path: '/golf/coach', reason: 'no-program' })) }));

import { completeCoachOnboarding } from '../onboarding';

const FORM = {
  orgName: 'State University',
  fullName: 'Jane Coach',
  title: 'Head Coach',
  email: 'coach@example.test',
  phone: '555-0100',
  gender: 'womens' as const,
};
const ROW = { user_id: USER_ID, organization_id: 'org-new', full_name: 'Jane Coach', email: 'coach@example.test', phone: '555-0100', onboarding_completed: true };

describe('completeCoachOnboarding: saving the coach row', () => {
  beforeEach(() => {
    Object.assign(state, { coaches: [], racingRow: null, role: 'coach', staffError: null, zoneError: null, deletes: [], deletedAs: [], writes: [] });
  });

  it('finishes for a brand new head coach who gives an e-mail and a phone', async () => {
    const result = await completeCoachOnboarding(FORM);

    expect(result).toMatchObject({ success: true, data: { organizationId: 'org-new', teamId: 'team-new' } });
    expect(state.coaches).toEqual([expect.objectContaining(ROW)]);
  });

  it('finishes for a coach whose row already exists, on that same row', async () => {
    state.coaches = [{ id: 'coach-old', user_id: USER_ID, onboarding_completed: false }];

    expect(await completeCoachOnboarding(FORM)).toMatchObject({ success: true });
    expect(state.coaches).toEqual([expect.objectContaining({ id: 'coach-old', ...ROW })]);
  });

  it('finishes when the row appears between the check and the save', async () => {
    state.racingRow = { id: 'coach-other-tab', user_id: USER_ID, onboarding_completed: false };

    expect(await completeCoachOnboarding(FORM)).toMatchObject({ success: true });
    expect(state.coaches).toEqual([expect.objectContaining({ id: 'coach-other-tab', ...ROW })]);
  });

  it.each([
    ['was already there', { coaches: [{ id: 'coach-old', user_id: USER_ID }] }],
    ['appeared during the save', { racingRow: { id: 'coach-old', user_id: USER_ID } }],
  ])('never deletes a coach row that %s when a later step fails', async (_when, seed) => {
    Object.assign(state, seed, { staffError: { message: 'staff insert failed' } });

    expect(await completeCoachOnboarding(FORM)).toMatchObject({ success: false });
    expect(state.deletes.filter((d) => d.table === 'golf_coaches')).toEqual([]);
    expect(state.coaches).toHaveLength(1);
  });

  it('still removes the coach row it made itself when a later step fails', async () => {
    state.staffError = { message: 'staff insert failed' };

    expect(await completeCoachOnboarding(FORM)).toMatchObject({ success: false });
    expect(state.deletes).toContainEqual({ table: 'golf_coaches', id: 'coach-new' });
    expect(state.coaches).toEqual([]);
  });
  it('takes away the half-made team, coach and school as the service role, so the next try starts clean', async () => {
    state.staffError = { message: 'staff insert failed' };

    expect(await completeCoachOnboarding(FORM)).toMatchObject({ success: false });
    expect(state.deletes).toEqual([
      { table: 'golf_teams', id: 'team-new' },
      { table: 'golf_coaches', id: 'coach-new' },
      { table: 'organizations', id: 'org-new' },
    ]);
    expect(state.deletedAs.map((d) => d.as)).toEqual(['service', 'service', 'service']);
  });

  it('saves the team timezone the coach signed up with', async () => {
    expect(await completeCoachOnboarding({ ...FORM, timezone: 'America/Denver' })).toMatchObject({ success: true });
    expect(state.writes).toContainEqual({ table: 'golf_team_settings', op: 'upsert', admin: true, row: { team_id: 'team-new', timezone: 'America/Denver' } });
  });

  it.each([undefined, 'Nowhere/Real'])('signs up without a timezone it can’t use (%s)', async (timezone) => {
    expect(await completeCoachOnboarding({ ...FORM, timezone })).toMatchObject({ success: true });
    expect(state.writes.filter((w) => w.table === 'golf_team_settings')).toEqual([]);
  });

  it('starts clean when the timezone can’t be saved, so no team keeps the wrong clock', async () => {
    state.zoneError = { message: 'settings write failed' };
    expect(await completeCoachOnboarding({ ...FORM, timezone: 'America/Denver' })).toMatchObject({ success: false, error: expect.stringContaining('timezone') });
    expect(state.deletes.map((d) => d.table)).toEqual(['golf_teams', 'golf_coaches', 'organizations']);
  });

  it.each(['player', null])('makes nothing for an account the server never made a coach (%s)', async (role) => {
    state.role = role;

    expect(await completeCoachOnboarding(FORM)).toMatchObject({ success: false, error: expect.stringContaining('set up for a coach') });
    expect(state.writes).toEqual([]);
  });

  it('never writes the account\'s own role', async () => {
    await completeCoachOnboarding(FORM);
    expect(state.writes.filter((w) => w.table === 'users')).toEqual([]);
  });
});
