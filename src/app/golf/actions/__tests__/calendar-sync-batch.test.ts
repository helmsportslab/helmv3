/**
 * Class calendar sync and removal in one call (Guilford, 8 Dec 2026): a five-class schedule took five server actions, and a page's
 * server actions run one at a time, each re-rendering the page because it revalidates. The batch does the checks and the zone
 * once, runs the classes side by side, revalidates once, and still answers per class, in the order given.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

interface Call { name: string; args: unknown[] }
interface Op { table: string; calls: Call[] }

let adminOps: Op[];
let getUserCalls: number;
let authedUser: string | null;
let playerRow: { id: string } | null;
let teamIds: string[];
let classOwners: Record<string, string>;

function adminBuilder(table: string) {
  const op: Op = { table, calls: [] };
  adminOps.push(op);
  const b: Record<string, unknown> = {};
  for (const m of ['select', 'eq', 'like', 'order', 'in', 'insert', 'update', 'delete', 'limit', 'is']) {
    b[m] = vi.fn((...args: unknown[]) => {
      op.calls.push({ name: m, args });
      return b;
    });
  }
  b.maybeSingle = vi.fn(async () => ({ data: null, error: null }));
  b.range = vi.fn(async () => ({ data: [], error: null }));
  b.then = (ok?: ((v: unknown) => unknown) | null, bad?: ((r: unknown) => unknown) | null) => {
    if (table === 'golf_player_classes') {
      const ids = (op.calls.find((c) => c.name === 'in')?.args[1] ?? []) as string[];
      return Promise.resolve({ data: ids.filter((id) => id in classOwners).map((id) => ({ id, player_id: classOwners[id] })), error: null }).then(ok, bad);
    }
    return Promise.resolve({ data: null, error: null }).then(ok, bad);
  };
  return b;
}

vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => ({ from: (t: string) => adminBuilder(t) }) }));

vi.mock('@/lib/supabase/server', () => ({
  createClient: vi.fn(async () => ({
    auth: {
      getUser: vi.fn(async () => {
        getUserCalls++;
        return { data: { user: authedUser ? { id: authedUser } : null }, error: null };
      }),
    },
    from: (table: string) => {
      const filters: Array<[string, unknown]> = [];
      const chain: Record<string, unknown> = {
        select: () => chain,
        eq: (c: string, v: unknown) => {
          filters.push([c, v]);
          return chain;
        },
      };
      if (table === 'golf_players') {
        chain.single = async () => (playerRow ? { data: playerRow, error: null } : { data: null, error: { message: 'none' } });
        chain.maybeSingle = async () => ({ data: playerRow, error: null });
      } else if (table === 'golf_team_members') {
        chain.maybeSingle = async () => {
          const team = filters.find(([c]) => c === 'team_id')?.[1] as string | undefined;
          return { data: team && teamIds.includes(team) ? { team_id: team } : null, error: null };
        };
        chain.then = (ok?: ((v: unknown) => unknown) | null, bad?: ((r: unknown) => unknown) | null) =>
          Promise.resolve({ data: teamIds.map((team_id) => ({ team_id })), error: null }).then(ok, bad);
      } else if (table === 'golf_player_classes') {
        chain.maybeSingle = async () => {
          const id = filters.find(([c]) => c === 'id')?.[1] as string;
          const owner = filters.find(([c]) => c === 'player_id')?.[1];
          return id in classOwners && classOwners[id] === owner ? { data: { id, semester: 'Winter 2025' }, error: null } : { data: null, error: null };
        };
      } else throw new Error(`unexpected table ${table}`);
      return chain;
    },
  })),
}));

const revalidatePath = vi.fn();
vi.mock('next/cache', () => ({ revalidatePath: (...a: unknown[]) => revalidatePath(...a) }));
vi.mock('@/lib/server-error-logger', () => ({ logServerError: vi.fn(async () => {}) }));

import { removeClassesFromCalendar, syncClassesToCalendar } from '../calendar-sync';

const TEAM = 'team-1';
const ME = 'player-1';

function data(overrides: Record<string, unknown> = {}) {
  return {
    course_code: 'BIO101',
    course_name: 'Biology',
    instructor: 'Dr. X',
    days: ['M'],
    start_time: '09:00',
    end_time: '10:15',
    location: '',
    building: '',
    room: '',
    credits: 3,
    semester: 'Winter 2025',
    semesterStartDate: '2025-12-15',
    color: '#16A34A',
    notes: '',
    ...overrides,
  };
}

const inserts = () => adminOps.filter((o) => o.table === 'golf_events' && o.calls.some((c) => c.name === 'insert'));
const zoneReads = () => adminOps.filter((o) => o.table === 'golf_team_terms' || o.table === 'golf_team_settings');

beforeEach(() => {
  adminOps = [];
  getUserCalls = 0;
  authedUser = 'user-1';
  playerRow = { id: ME };
  teamIds = [TEAM];
  classOwners = { a: ME, b: ME, c: ME };
  revalidatePath.mockClear();
});

describe('syncClassesToCalendar: a schedule in one call', () => {
  it('signs in once, reads the team zone once, writes every class and revalidates once', async () => {
    const results = await syncClassesToCalendar(
      [
        { classId: 'a', classData: data({ course_code: 'A 1' }) },
        { classId: 'b', classData: data({ course_code: 'B 2', days: ['T'] }) },
        { classId: 'c', classData: data({ course_code: 'C 3', days: ['W'] }) },
      ],
      ME,
      TEAM,
    );
    expect(results.map((r) => [r.classId, r.success])).toEqual([['a', true], ['b', true], ['c', true]]);
    expect(getUserCalls).toBe(1);
    expect(zoneReads().filter((o) => o.table === 'golf_team_terms')).toHaveLength(1);
    expect(inserts()).toHaveLength(3);
    expect(revalidatePath).toHaveBeenCalledTimes(1);
  });

  it('answers per class: one that is not the caller’s fails alone', async () => {
    classOwners = { a: ME, b: 'someone-else', c: ME };
    const results = await syncClassesToCalendar(
      [
        { classId: 'a', classData: data() },
        { classId: 'b', classData: data() },
        { classId: 'c', classData: data() },
      ],
      ME,
      TEAM,
    );
    expect(results.map((r) => r.success)).toEqual([true, false, true]);
    expect(results[1]!.error).toBe('Not authorized to sync this class');
    expect(inserts()).toHaveLength(2);
  });

  it('refuses every class, and writes nothing, for a caller who is not that player or not on that team', async () => {
    const items = [{ classId: 'a', classData: data() }, { classId: 'b', classData: data() }];
    playerRow = { id: 'someone-else' };
    const wrongPlayer = await syncClassesToCalendar(items, ME, TEAM);
    expect(wrongPlayer.map((r) => r.error)).toEqual(['Not authorized to sync this calendar', 'Not authorized to sync this calendar']);
    playerRow = { id: ME };
    teamIds = ['other-team'];
    const wrongTeam = await syncClassesToCalendar(items, ME, TEAM);
    expect(wrongTeam.every((r) => !r.success && r.error === 'Player is not a member of this team')).toBe(true);
    authedUser = null;
    const signedOut = await syncClassesToCalendar(items, ME, TEAM);
    expect(signedOut.every((r) => r.error === 'Not authenticated')).toBe(true);
    expect(adminOps).toHaveLength(0);
    expect(revalidatePath).not.toHaveBeenCalled();
  });

  it('takes at most 20 classes and an empty list answers nothing', async () => {
    expect(await syncClassesToCalendar([], ME, TEAM)).toEqual([]);
    const many = Array.from({ length: 21 }, (_, i) => ({ classId: `k${i}`, classData: data() }));
    const results = await syncClassesToCalendar(many, ME, TEAM);
    expect(results).toHaveLength(21);
    expect(results.every((r) => !r.success)).toBe(true);
    expect(adminOps).toHaveLength(0);
  });

  it('does not revalidate when nothing landed', async () => {
    classOwners = {};
    const results = await syncClassesToCalendar([{ classId: 'a', classData: data() }], ME, TEAM);
    expect(results[0]!.success).toBe(false);
    expect(revalidatePath).not.toHaveBeenCalled();
  });
});

describe('removeClassesFromCalendar: delete all in one call', () => {
  const deletes = () => adminOps.filter((o) => o.table === 'golf_events' && o.calls.some((c) => c.name === 'delete'));

  it('checks the caller once, reads who owns the classes once, deletes each class’s events and revalidates once', async () => {
    const results = await removeClassesFromCalendar(['a', 'b', 'c']);
    expect(results.map((r) => [r.classId, r.success])).toEqual([['a', true], ['b', true], ['c', true]]);
    expect(getUserCalls).toBe(1);
    expect(adminOps.filter((o) => o.table === 'golf_player_classes')).toHaveLength(1);
    expect(deletes()).toHaveLength(3);
    for (const [i, id] of ['a', 'b', 'c'].entries()) {
      const like = deletes()[i]!.calls.find((c) => c.name === 'like')!;
      expect(like.args[1]).toBe(`%[class:${id}]%`);
      expect(deletes()[i]!.calls.find((c) => c.name === 'in')!.args).toEqual(['team_id', [TEAM]]);
    }
    expect(revalidatePath).toHaveBeenCalledTimes(1);
  });

  it('never removes a class that is someone else’s, and still removes the rest', async () => {
    classOwners = { a: ME, b: 'someone-else', c: ME };
    const results = await removeClassesFromCalendar(['a', 'b', 'c']);
    expect(results.map((r) => r.success)).toEqual([true, false, true]);
    expect(results[1]!.error).toBe('Not authorized to remove this class');
    expect(deletes()).toHaveLength(2);
  });

  it('cleans up the events of a class whose row is already gone (a retry after a lost answer)', async () => {
    classOwners = {};
    const results = await removeClassesFromCalendar(['a']);
    expect(results[0]!.success).toBe(true);
    expect(deletes()).toHaveLength(1);
  });

  it('answers success with nothing to do for a player on no team, and refuses a signed-out caller', async () => {
    teamIds = [];
    expect((await removeClassesFromCalendar(['a', 'b'])).every((r) => r.success)).toBe(true);
    expect(adminOps).toHaveLength(0);
    teamIds = [TEAM];
    authedUser = null;
    expect((await removeClassesFromCalendar(['a'])).map((r) => r.error)).toEqual(['Not authenticated']);
  });

  it('refuses a team the player is not on', async () => {
    const results = await removeClassesFromCalendar(['a'], 'not-mine');
    expect(results[0]).toMatchObject({ success: false, error: 'Player is not a member of this team' });
    expect(deletes()).toHaveLength(0);
  });
});
