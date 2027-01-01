import { beforeEach, describe, expect, it, vi } from 'vitest';

/** RND-C23: the team's list as the loaders read it, and the course page with and without it. */
type Row = Record<string, unknown>;
type Fake = { data: unknown; error: { code?: string; message?: string } | null };
const db = vi.hoisted(() => ({ tables: {} as Record<string, Row[] | { code: string }>, asked: [] as string[] }));

function client() {
  const from = (table: string) => {
    db.asked.push(table);
    const eq: Array<[string, unknown]> = [];
    let one = false;
    const answer = (): Fake => {
      const t = db.tables[table] ?? [];
      if (!Array.isArray(t)) return { data: null, error: { code: t.code, message: 'refused' } };
      const rows = t.filter((r) => eq.every(([c, v]) => !(c in r) || r[c] === v));
      return { data: one ? (rows[0] ?? null) : rows, error: null };
    };
    const q: Row = {};
    for (const m of ['select', 'order', 'limit', 'range', 'in', 'is', 'neq', 'not', 'gte', 'lte', 'or']) q[m] = () => q;
    q.eq = (c: string, v: unknown) => (eq.push([c, v]), q);
    q.maybeSingle = () => ((one = true), q);
    q.then = (ok: (r: Fake) => unknown, no?: (e: unknown) => unknown) => Promise.resolve(answer()).then(ok, no);
    return q;
  };
  return { from };
}
vi.mock('server-only', () => ({}));
vi.mock('@/lib/supabase/server', () => ({ createClient: async () => client() }));
vi.mock('../../lib/track-server', () => ({ chLogServer: vi.fn() }));
vi.mock('../season', async (orig) => ({ ...(await orig<typeof import('../season')>()), loadTeamZone: async () => 'America/New_York' }));

import { loadCourseHistory } from '../course-history';
import { loadCourseNames } from '@/lib/golf/course-same-names';

const TEAM = 'team-1';
const listed = (over: Row = {}): Row => ({ team_id: TEAM, from_key: 'n-pine', from_name: 'Pine', to_key: 'n-pine%20hollow', to_name: 'Pine Hollow', same_course: true, ...over });
const round = (id: string, name: string, date: string): Row => ({
  id, course_id: null, course_name: name, course_city: null, course_state: null, tee_id: null, tees_played: null, round_date: date, round_type: null, holes_played: 18, total_score: 74, score_to_par: 2,
  front_nine: 37, back_nine: 37, total_putts: null, total_gir: null, total_gir_possible: null, total_fairways_hit: null, total_fairways: null, notes: null,
});
const coach = { role: 'coach' as const, teamId: TEAM, playerId: 'p1' };
const read = (key: string, viewer: Parameters<typeof loadCourseHistory>[1] = coach) => loadCourseHistory(key, viewer, { window: 'all' });

beforeEach(() => {
  db.asked = [];
  db.tables = {
    golf_rounds: [round('a', 'Pine', '2026-10-01'), round('b', 'Pine Hollow', '2026-10-02'), round('c', 'pine', '2026-10-03')],
    golf_team_members: [{ player_id: 'p1' }],
    golf_players: [{ id: 'p1', first_name: 'Lena', last_name: 'Park' }],
    golf_course_same_names: [],
  };
});

describe('the player on a coach’s page', () => {
  it('is named whole for the title, by the first name in the history’s own words', async () => {
    const res = await read('n-pine%20hollow');
    if (res.kind !== 'ok') throw new Error(res.kind);
    expect(res.playerName).toBe('Lena Park');
    expect(res.data.hero.kicker).toMatch(/^Lena’s history/);
  });
});

describe('loadCourseNames', () => {
  const ask = async () => {
    const onError = vi.fn();
    return { got: await loadCourseNames(client() as never, TEAM, onError), errors: onError.mock.calls.length };
  };

  it('reads only this team’s lines', async () => {
    db.tables.golf_course_same_names = [listed(), listed({ team_id: 'team-2', from_key: 'n-oak' })];
    const { got } = await ask();
    expect(got).toEqual({ ready: true, lines: [{ from: 'n-pine', fromName: 'Pine', to: 'n-pine%20hollow', toName: 'Pine Hollow', same: true }] });
  });

  it.each(['42P01', 'PGRST205'])('before the table exists (%s) the list is empty, not ready and no error', async (code) => {
    db.tables.golf_course_same_names = { code };
    expect(await ask()).toEqual({ got: { ready: false, lines: [] }, errors: 0 });
  });

  it('a read that fails is logged, and every course stands on its own', async () => {
    db.tables.golf_course_same_names = { code: '57014' };
    expect(await ask()).toEqual({ got: { ready: false, lines: [] }, errors: 1 });
  });
});

describe('the course page', () => {
  it('asks the coach about the player’s other name for this course', async () => {
    const res = await read('n-pine%20hollow');
    expect(res.kind === 'ok' && { rounds: res.data.rounds.length, names: res.names }).toEqual({
      rounds: 1,
      names: { teamId: TEAM, here: { key: 'n-pine%20hollow', name: 'Pine Hollow' }, joined: [], offer: { key: 'n-pine', name: 'Pine', rounds: 2 } },
    });
  });

  it('counts the joined rounds, says so, and asks nothing more', async () => {
    db.tables.golf_course_same_names = [listed()];
    const res = await read('n-pine%20hollow');
    if (res.kind !== 'ok') throw new Error(res.kind);
    expect(res.data.rounds.map((r) => r.id).sort()).toEqual(['a', 'b', 'c']);
    expect(res.names!.joined).toEqual([{ line: { from: 'n-pine', fromName: 'Pine', to: 'n-pine%20hollow', toName: 'Pine Hollow', same: true }, rounds: 2 }]);
    expect(res.names!.offer).toBeNull();
  });

  it('still says so once the kept name’s rounds count under a library course, and asks nothing about the name just taken off', async () => {
    const lib = 'a0000000-0000-4000-8000-000000000001';
    db.tables.golf_rounds = [...(db.tables.golf_rounds as object[]), { ...round('d', 'Pine Hollow', '2026-10-04'), course_id: lib }] as never;
    db.tables.golf_courses = [{ id: lib, name: 'Pine Hollow Golf Club', city: null, state: null }];
    db.tables.golf_course_same_names = [listed()];
    const res = await read(lib);
    if (res.kind !== 'ok') throw new Error(res.kind);
    expect(res.data.rounds.map((r) => r.id).sort()).toEqual(['a', 'b', 'c', 'd']);
    expect(res.names!.joined).toEqual([{ line: expect.objectContaining({ from: 'n-pine', to: 'n-pine%20hollow' }), rounds: 2 }]);
    expect(res.names!.offer).toBeNull();
  });

  it('still says so when the name that moved is also a library course’s name', async () => {
    const lib = 'a0000000-0000-4000-8000-000000000002';
    db.tables.golf_rounds = [...(db.tables.golf_rounds as object[]), { ...round('d', 'Pine', '2026-10-04'), course_id: lib }] as never;
    db.tables.golf_course_same_names = [listed()];
    const res = await read('n-pine%20hollow');
    if (res.kind !== 'ok') throw new Error(res.kind);
    expect(res.data.rounds.map((r) => r.id).sort()).toEqual(['a', 'b', 'c']);
    expect(res.names!.joined.map((j) => [j.line.from, j.rounds])).toEqual([['n-pine', 2]]);
  });

  it('sends the old name’s address to the course it counts as', async () => {
    db.tables.golf_course_same_names = [listed()];
    expect(await read('n-pine')).toEqual({ kind: 'redirect', to: 'n-pine%20hollow' });
  });

  it('a player’s page counts the joined rounds and offers nothing', async () => {
    db.tables.golf_course_same_names = [listed()];
    const res = await read('n-pine%20hollow', { role: 'player', playerId: 'p1', teamId: TEAM });
    expect(res.kind === 'ok' && { rounds: res.data.rounds.length, names: res.names }).toEqual({ rounds: 3, names: undefined });
  });

  it('offers nothing while the list can’t be kept', async () => {
    db.tables.golf_course_same_names = { code: '42P01' };
    const res = await read('n-pine%20hollow');
    expect(res.kind === 'ok' && { rounds: res.data.rounds.length, names: res.names }).toEqual({ rounds: 1, names: undefined });
  });
});
