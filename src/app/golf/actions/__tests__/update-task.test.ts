/**
 * @vitest-environment node
 *
 * updateTask: a task changed after it is given keeps the work players did on it (HUB-C44).
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const spies = vi.hoisted(() => ({ notify: vi.fn(async () => {}), onTeam: vi.fn() }));

interface Row { task_id: string; player_id: string; status: string | null }
let rows: Row[] = [];
let task: Record<string, unknown> = {};
let removeFilter = '';
let onStaff = true;

/** The two task tables, held in memory; the rest answers with fixed rows. */
function from(table: string) {
  let op = 'select';
  let payload: unknown = null;
  let ids: string[] = [];
  const run = () => {
    if (table === 'golf_task_assignments') {
      if (op === 'upsert') {
        const fresh = (payload as Row[]).filter((r) => !rows.some((x) => x.player_id === r.player_id));
        rows.push(...fresh);
        return fresh;
      }
      if (op === 'delete') {
        rows = rows.filter((r) => !(ids.includes(r.player_id) && (removeFilter === '' || r.status !== 'completed')));
        return [];
      }
      return rows;
    }
    if (table === 'golf_tasks' && op === 'update') {
      task = { ...task, ...(payload as object) };
      return [{ id: 't1' }];
    }
    if (table === 'golf_players') return ids.map((id) => ({ user_id: `u-${id}` }));
    if (table === 'users') return ids.map((id) => ({ id, email: 'p@example.com' }));
    return [];
  };
  const single: Record<string, unknown> = {
    golf_coaches: { id: 'c1', organization_id: 'o1', full_name: 'Coach' },
    golf_tasks: { id: 't1', team_id: 'team1' },
    golf_team_coach_staff: onStaff ? { id: 's1' } : null,
  };
  const one = async () => ({ data: single[table] ?? null, error: null });
  const q: Record<string, unknown> = { single: one, maybeSingle: one };
  for (const m of ['insert', 'update', 'upsert', 'delete']) q[m] = (p: unknown) => ((op = m), (payload = p), q);
  for (const m of ['select', 'eq', 'order', 'limit']) q[m] = () => q;
  q.in = (_c: string, v: string[]) => ((ids = v), q);
  q.or = (f: string) => ((removeFilter = f), q);
  q.then = (resolve: (v: unknown) => void) => resolve({ data: run(), error: null });
  return q;
}

vi.mock('@/lib/supabase/server', () => ({ createClient: async () => ({ auth: { getUser: async () => ({ data: { user: { id: 'u1' } }, error: null }) }, from }) }));
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => ({ from }) }));
vi.mock('next/cache', () => ({ revalidatePath: vi.fn(), updateTag: vi.fn() }));
vi.mock('@/lib/server-error-logger', () => ({ logServerError: vi.fn(async () => {}) }));
vi.mock('@/lib/admin/observed-action', () => ({ withAdminObserved: (_n: string, _o: unknown, fn: unknown) => fn }));
vi.mock('@/lib/notifications', () => ({ notifyTaskAssigned: spies.notify }));
vi.mock('@/lib/auth/verify-player-access', async (real) => ({ ...(await real<object>()), verifyPlayersOnTeam: spies.onTeam }));

const { updateTask } = await import('../tasks');

const same = { title: 'Sign the waiver', description: null, dueDate: '2027-01-08', add: [], remove: [] };
const count = () => `${rows.filter((r) => r.status === 'completed').length} of ${rows.length}`;

beforeEach(() => {
  vi.clearAllMocks();
  spies.onTeam.mockResolvedValue({ ok: true, reason: 'members' });
  onStaff = true;
  removeFilter = '';
  task = { title: 'Sign the waiver', due_date: '2027-01-08' };
  rows = ['p1', 'p2', 'p3', 'p4', 'p5'].map((player_id, i) => ({ task_id: 't1', player_id, status: i < 3 ? 'completed' : 'pending' }));
});

describe('updateTask', () => {
  it('keeps 3 of 5 done when only the date changes, and tells nobody', async () => {
    expect(await updateTask('t1', { ...same, dueDate: '2027-01-15' })).toEqual({ success: true });
    expect(task.due_date).toBe('2027-01-15');
    expect(count()).toBe('3 of 5');
    expect(spies.notify).not.toHaveBeenCalled();
  });

  it('is 3 of 6 once a player is added, and tells only that player, once', async () => {
    const add = { ...same, add: ['p6'] };
    expect(await updateTask('t1', add)).toEqual({ success: true });
    expect(await updateTask('t1', add)).toEqual({ success: true });
    expect(count()).toBe('3 of 6');
    expect(spies.notify).toHaveBeenCalledTimes(1);
    expect((spies.notify.mock.calls as unknown[][])[0]![0]).toBe('u-p6');
  });

  it('takes off a player who hasn’t finished, and never one who has', async () => {
    expect(await updateTask('t1', { ...same, remove: ['p1', 'p4'] })).toEqual({ success: true });
    expect(removeFilter).toBe('status.is.null,status.neq.completed');
    expect(rows.map((r) => r.player_id)).toEqual(['p1', 'p2', 'p3', 'p5']);
  });

  it('changes nothing when an added player isn’t on the team', async () => {
    spies.onTeam.mockResolvedValue({ ok: false, reason: 'not-members' });
    expect(await updateTask('t1', { ...same, title: 'New words', add: ['x1'] })).toEqual({ success: false, error: 'Some selected players are not on this team' });
    expect(task.title).toBe('Sign the waiver');
    expect(count()).toBe('3 of 5');
  });

  it('refuses a coach who isn’t on this team’s staff', async () => {
    onStaff = false;
    expect((await updateTask('t1', { ...same, title: 'New words' })).success).toBe(false);
    expect(task.title).toBe('Sign the waiver');
  });
});
