import { beforeEach, describe, expect, it, vi } from 'vitest';

/** One render: `cache()` hands every caller the same value until the render ends. `renders.memo.clear()` starts the next one. */
const renders = vi.hoisted(() => ({ memo: new Map<unknown, unknown>(), on: true }));
vi.mock('react', async (orig) => ({
  ...(await orig<typeof import('react')>()),
  cache: <A extends unknown[], R>(fn: (...a: A) => R) =>
    (...a: A): R => {
      if (!renders.on || a.length) return fn(...a);
      if (!renders.memo.has(fn)) renders.memo.set(fn, fn(...a));
      return renders.memo.get(fn) as R;
    },
}));
vi.mock('server-only', () => ({}));
vi.mock('next/headers', () => ({ cookies: vi.fn(), headers: vi.fn() }));
vi.mock('@/lib/supabase/server', () => ({ createClient: vi.fn() }));

import { readActiveTeamMembersForRequest, readTeamForRequest, readTeamStaffForRequest } from '../dashboard-request-cache';

type Answer = { data: unknown; error: { message: string } | null };
function client(answers: Record<string, Answer>) {
  const reads: string[] = [];
  const from = (table: string) => {
    const chain: Record<string, unknown> = {};
    for (const m of ['select', 'eq', 'order', 'limit', 'range', 'maybeSingle']) chain[m] = () => chain;
    chain.then = (done: (a: Answer) => unknown) => {
      reads.push(table);
      return Promise.resolve(answers[table] ?? { data: null, error: null }).then(done);
    };
    return chain;
  };
  return { sb: { from } as never, reads };
}

const team = { data: { id: 't1', name: 'Wolves' }, error: null };
const staff = { data: [{ coach_id: 'c1', role: 'head_coach', is_primary: true }], error: null };
const members = { data: [{ player_id: 'p1' }], error: null };

describe('the team, its staff and its players are read once per request (every-page-35)', () => {
  beforeEach(() => {
    renders.on = true;
    renders.memo.clear();
  });

  it('the shell and the page under it share one read of each', async () => {
    const { sb, reads } = client({ golf_teams: team, golf_team_coach_staff: staff, golf_team_members: members });
    const shellAndPage = await Promise.all([1, 2, 3].map(() => Promise.all([readTeamForRequest(sb, 't1'), readTeamStaffForRequest(sb, 't1'), readActiveTeamMembersForRequest(sb, 't1')])));
    expect([...reads].sort()).toEqual(['golf_team_coach_staff', 'golf_team_members', 'golf_teams']);
    for (const [t, s, m] of shellAndPage) {
      expect(t.data).toMatchObject({ name: 'Wolves' });
      expect(s.data).toHaveLength(1);
      expect(m.data).toHaveLength(1);
    }
  });

  it('another team is its own read, and the next request reads again', async () => {
    const { sb, reads } = client({ golf_teams: team });
    await Promise.all([readTeamForRequest(sb, 't1'), readTeamForRequest(sb, 't2')]);
    expect(reads).toHaveLength(2);
    renders.memo.clear();
    await readTeamForRequest(sb, 't1');
    expect(reads).toHaveLength(3);
  });

  it('a failed read says so to every caller, never "no team"', async () => {
    const { sb } = client({ golf_teams: { data: null, error: { message: 'down' } } });
    const both = await Promise.all([readTeamForRequest(sb, 't1'), readTeamForRequest(sb, 't1')]);
    expect(both.map((r) => r.error?.message)).toEqual(['down', 'down']);
  });

  it('outside a render nothing is shared (a server action)', async () => {
    renders.on = false;
    const { sb, reads } = client({ golf_teams: team });
    await Promise.all([readTeamForRequest(sb, 't1'), readTeamForRequest(sb, 't1')]);
    expect(reads).toHaveLength(2);
  });
});
