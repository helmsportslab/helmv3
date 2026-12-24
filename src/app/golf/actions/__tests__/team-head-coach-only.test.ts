import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * Two things the database does without an error, which the team actions have to notice:
 *
 * - A new team has no staff row yet, so the read rule hides it from its own coach. Deleting it as the coach matches no
 *   row, and the half-made team stayed: the next try was told the program already has that team.
 * - A team update the rules refuse changes no row. It has to be said, not shown as saved.
 */

type Call = { as: 'coach' | 'service'; table: string; op: string; id: unknown };

const db = {
  calls: [] as Call[],
  staffInsertFails: false,
  updateHidden: false,
};
const NEW_TEAM = { id: 'team-new', name: 'Women', season: '2026-2027', join_code: 'ABCD2345', created_at: '2026-12-01T00:00:00Z', organization_id: 'org-1' };

function client(as: Call['as']) {
  return {
    auth: { getUser: async () => ({ data: { user: { id: 'user-1' } }, error: null }) },
    rpc: async () => ({ data: null, error: null }),
    from(table: string) {
      let op = 'select';
      let id: unknown;
      const run = async () => {
        if (op !== 'select') db.calls.push({ as, table, op, id });
        if (table === 'golf_coaches') return { data: { id: 'coach-1', organization_id: 'org-1' }, error: null };
        if (table === 'golf_team_coach_staff') return op === 'insert' && db.staffInsertFails ? { data: null, error: { message: 'refused' } } : { data: { id: 'staff-1', team_id: 'team-1', is_primary: true }, error: null };
        if (table === 'golf_teams' && as === 'service') return { data: NEW_TEAM, error: null };
        if (table === 'golf_teams' && op === 'update') return { data: db.updateHidden ? null : { ...NEW_TEAM, id: 'team-1' }, error: null };
        return { data: { id: 'team-1', gender: 'mens' }, error: null };
      };
      const set = (name: string) => () => ((op = name), chain);
      const same = () => chain;
      const chain = {
        insert: set('insert'), update: set('update'), delete: set('delete'),
        select: same, in: same, order: same, limit: same, neq: same,
        eq: (k: string, v: unknown) => { if (k === 'id') id = v; return chain; },
        single: async () => {
          const r = await run();
          return r.data ? r : { data: null, error: { code: 'PGRST116', message: 'no rows' } };
        },
        maybeSingle: run,
        then: (ok: (r: unknown) => unknown, bad: (e: unknown) => unknown) => run().then(ok, bad),
      };
      return chain;
    },
  };
}

vi.mock('@/lib/supabase/server', () => ({ createClient: vi.fn(async () => client('coach')) }));
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: vi.fn(() => client('service')) }));
vi.mock('@/lib/golf/resolve-team-server', () => ({ resolveCoachTeamIdWithCookie: vi.fn(async () => 'team-1') }));
vi.mock('@/lib/server-error-logger', () => ({ logServerError: vi.fn(), logServerException: vi.fn(), logServerEvent: vi.fn() }));
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));

import { addSecondTeam, updateTeam } from '../teams';

describe('team actions the database refuses without an error', () => {
  beforeEach(() => Object.assign(db, { calls: [], staffInsertFails: false, updateHidden: false }));

  it('removes a half-made second team as the service role, and only the team it just made', async () => {
    db.staffInsertFails = true;

    expect(await addSecondTeam('Women', 'womens')).toEqual({ success: false, error: 'Failed to add team. Please try again.' });
    expect(db.calls.filter((c) => c.op === 'delete')).toEqual([{ as: 'service', table: 'golf_teams', op: 'delete', id: 'team-new' }]);
  });

  it('deletes nothing when the second team is added', async () => {
    expect(await addSecondTeam('Women', 'womens')).toMatchObject({ success: true });
    expect(db.calls.filter((c) => c.op === 'delete')).toEqual([]);
  });

  it('tells an assistant that only the head coach can change the team', async () => {
    db.updateHidden = true;

    expect(await updateTeam('team-1', { name: 'New name' })).toEqual({ success: false, error: 'Only the head coach can change this.' });
  });

  it('answers with the saved team for the head coach', async () => {
    expect(await updateTeam('team-1', { name: 'New name' })).toMatchObject({ success: true, data: { id: 'team-1' } });
  });
});
