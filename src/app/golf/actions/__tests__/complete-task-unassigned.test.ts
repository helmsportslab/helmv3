/**
 * @vitest-environment node
 *
 * completeTask: a player with no place on a task finishes nothing, and nothing is written that would change the
 * coach's done count (HUB-C35).
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const writes: Array<{ table: string; op: string }> = [];
let assignment: { id: string; status: string } | null = null;

function chain(table: string) {
  const q: Record<string, unknown> = {};
  const row: Record<string, unknown> = { golf_players: { id: 'pl1' }, golf_tasks: { id: 't1', team_id: 'team1' }, golf_team_members: { id: 'm1' } };
  for (const op of ['insert', 'update', 'upsert']) {
    q[op] = () => {
      writes.push({ table, op });
      return q;
    };
  }
  q.select = () => q;
  q.eq = () => q;
  q.single = async () => ({ data: row[table] ?? null, error: null });
  q.maybeSingle = async () => ({ data: table === 'golf_task_assignments' ? assignment : null, error: null });
  q.then = (resolve: (v: unknown) => void) => resolve({ data: table === 'golf_task_assignments' ? [{ id: 'as1', status: 'completed' }] : null, error: null });
  return q;
}

vi.mock('@/lib/supabase/server', () => ({
  createClient: async () => ({ auth: { getUser: async () => ({ data: { user: { id: 'u1' } }, error: null }) }, from: chain }),
}));
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => ({ from: chain }) }));
vi.mock('next/cache', () => ({ revalidatePath: vi.fn(), updateTag: vi.fn() }));
vi.mock('@/lib/server-error-logger', () => ({ logServerError: vi.fn() }));
vi.mock('@/lib/admin/observed-action', () => ({ withAdminObserved: (_n: string, _o: unknown, fn: unknown) => fn }));
vi.mock('@/lib/notifications', () => ({ notifyTaskAssigned: vi.fn() }));

const { completeTask } = await import('../tasks');

beforeEach(() => {
  writes.length = 0;
  assignment = null;
});

describe('completeTask', () => {
  it('writes nothing for a player on the team who is not on the task', async () => {
    expect(await completeTask('t1')).toEqual({ success: false, error: "This task isn't on your list any more." });
    expect(writes).toEqual([]);
  });

  it('finishes the player’s own assignment', async () => {
    assignment = { id: 'as1', status: 'pending' };
    expect(await completeTask('t1')).toMatchObject({ success: true });
    expect(writes).toContainEqual({ table: 'golf_task_assignments', op: 'update' });
  });
});
