import { beforeEach, describe, expect, it, vi } from 'vitest';

/** RND-C23: a coach joins two course names, tells them apart, or takes a line off the team's list. */
type Row = Record<string, unknown>;
const db = vi.hoisted(() => ({ user: { id: 'coach-1' } as { id: string } | null, list: [] as Row[], refuse: null as { code: string; message: string } | null, inserts: [] as Row[], touched: [] as string[] }));

function client() {
  const from = (table: string) => {
    db.touched.push(table);
    let op = 'select';
    const eq: Row = {};
    const hit = (r: Row) => Object.entries(eq).every(([c, v]) => r[c] === v);
    const answer = async () => {
      if (table === 'golf_courses') return { data: eq.id === LIB ? { name: 'UNC Finley' } : null, error: null };
      if (op !== 'select' && db.refuse) return { data: null, error: db.refuse };
      if (op === 'insert') return { data: { id: 'new' }, error: null };
      const rows = db.list.filter(hit);
      if (op === 'delete') db.list = db.list.filter((r) => !hit(r));
      return { data: rows, error: null };
    };
    const q: Row = {};
    for (const m of ['select', 'order', 'limit']) q[m] = () => q;
    q.insert = (row: Row) => ((op = 'insert'), db.inserts.push(row), q);
    q.delete = () => ((op = 'delete'), q);
    q.eq = (c: string, v: unknown) => ((eq[c] = v), q);
    q.single = answer;
    q.maybeSingle = answer;
    q.then = (ok: (r: unknown) => unknown, no?: (e: unknown) => unknown) => answer().then(ok, no);
    return q;
  };
  return { from, auth: { getUser: async () => ({ data: { user: db.user } }) } };
}
vi.mock('@/lib/supabase/server', () => ({ createClient: vi.fn(async () => client()) }));
vi.mock('@/lib/admin/observed-action', () => ({ withAdminObserved: (_n: string, _o: unknown, fn: unknown) => fn }));
vi.mock('@/lib/server-error-logger', () => ({ logServerError: vi.fn() }));
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));

import { logServerError } from '@/lib/server-error-logger';
import { removeCourseName, saveCourseName } from '../course-names';

const LIB = '0b3c6a1e-1111-4222-8333-944455556666';
const TEAM = '00000000-0000-4000-8000-0000000000a1';
const PINE = { key: 'n-pine', name: 'Pine' };
const HOLLOW = { key: 'n-pine%20hollow', name: 'Pine Hollow' };
const join = (over: Partial<Parameters<typeof saveCourseName>[0]> = {}) => saveCourseName({ teamId: TEAM, from: PINE, to: HOLLOW, same: true, ...over });
const CHANGED = { success: false, error: 'That name was already changed. Refresh to see it' };

beforeEach(() => {
  Object.assign(db, { user: { id: 'coach-1' }, list: [], refuse: null, inserts: [], touched: [] });
  vi.mocked(logServerError).mockClear();
});

describe('saveCourseName', () => {
  it('adds one line to the team’s list and touches no round', async () => {
    expect(await join()).toEqual({ success: true });
    expect(db.inserts).toEqual([{ team_id: TEAM, from_key: 'n-pine', from_name: 'Pine', to_key: 'n-pine%20hollow', to_name: 'Pine Hollow', same_course: true, created_by: 'coach-1' }]);
    expect(db.touched).not.toContain('golf_rounds');
  });

  it('keeps a library course’s own name, whatever the screen sent', async () => {
    expect(await join({ from: { key: 'n-finley', name: 'Finley' }, to: { key: LIB, name: 'Something else' } })).toEqual({ success: true });
    expect(db.inserts[0]).toMatchObject({ to_key: LIB, to_name: 'UNC Finley' });
  });

  it('remembers that two are different courses', async () => {
    expect(await join({ same: false })).toEqual({ success: true });
    expect(db.inserts[0]).toMatchObject({ same_course: false });
  });

  it.each([
    ['a library course moved under a typed name', { from: { key: LIB, name: 'UNC Finley' } }],
    ['a name that is not that key’s', { from: { key: 'n-pine', name: 'Oak' } }],
    ['a course joined to itself', { to: PINE }],
    ['a key that is no course', { to: { key: 'nonsense', name: 'Oak' } }],
    ['a library course that is not there', { to: { key: '1b3c6a1e-1111-4222-8333-944455556666', name: 'Oak' } }],
    ['no team', { teamId: 'x' }],
  ])('refuses %s, and writes nothing', async (_what, over) => {
    expect(await join(over)).toEqual({ success: false, error: 'Those courses are not available' });
    expect(db.inserts).toEqual([]);
  });

  it('refuses to join back a course that already counts as this one', async () => {
    db.list = [{ team_id: TEAM, from_key: 'n-pine%20hollow', from_name: 'Pine Hollow', to_key: 'n-pine', to_name: 'Pine', same_course: true }];
    expect(await join()).toEqual(CHANGED);
    expect(db.inserts).toEqual([]);
  });

  it.each([
    ['42501', 'Only a coach of this team can do that', 0],
    ['23505', CHANGED.error, 0],
    ['42P01', 'Joining course names is not available yet', 0],
    ['PGRST205', 'Joining course names is not available yet', 0],
    ['08006', 'Could not save. Try again', 1],
  ])('a write refused with %s reads "%s"', async (code, error, logged) => {
    db.refuse = { code, message: 'no' };
    expect(await join()).toEqual({ success: false, error });
    expect(vi.mocked(logServerError)).toHaveBeenCalledTimes(logged);
  });

  it('asks for a sign-in', async () => {
    db.user = null;
    expect(await join()).toEqual({ success: false, error: 'You must be signed in' });
  });
});

describe('removeCourseName', () => {
  const off = () => removeCourseName({ teamId: TEAM, from: 'n-pine', to: 'n-pine%20hollow' });

  it('takes off this one line only', async () => {
    const other = { team_id: TEAM, from_key: 'n-oak', to_key: 'n-oak%20hill' };
    db.list = [{ team_id: TEAM, from_key: 'n-pine', to_key: 'n-pine%20hollow' }, other];
    expect(await off()).toEqual({ success: true });
    expect(db.list).toEqual([other]);
  });

  it('says so when it was already gone, rather than claiming it worked', async () => {
    expect(await off()).toEqual(CHANGED);
  });

  it('says only a coach may', async () => {
    db.refuse = { code: '42501', message: 'no' };
    expect(await off()).toEqual({ success: false, error: 'Only a coach of this team can do that' });
  });
});
