import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/** The course page's two newest reads (1 Jan 2027): the team's next event there, and which rounds' strokes gained were measured. */
type Row = Record<string, unknown>;
const db = vi.hoisted(() => ({ tables: {} as Record<string, Row[]>, failed: new Set<string>(), tracked: [] as Row[], logged: [] as string[] }));

function client() {
  const from = (table: string) => {
    const tests: Array<(r: Row) => boolean> = [];
    let one = false;
    const q: Row = {};
    for (const m of ['select', 'order', 'limit', 'range']) q[m] = () => q;
    q.eq = (c: string, v: unknown) => (tests.push((r) => !(c in r) || r[c] === v), q);
    q.neq = (c: string, v: unknown) => (tests.push((r) => r[c] != null && r[c] !== v), q);
    q.is = (c: string, v: unknown) => (tests.push((r) => (r[c] ?? null) === v), q);
    q.in = (c: string, vs: unknown[]) => (tests.push((r) => vs.includes(r[c])), q);
    q.gte = (c: string, v: string) => (tests.push((r) => String(r[c]) >= v), q);
    q.maybeSingle = () => ((one = true), q);
    q.then = (ok: (r: unknown) => unknown, no?: (e: unknown) => unknown) => {
      if (db.failed.has(table)) return Promise.resolve({ data: null, error: { message: 'refused' } }).then(ok, no);
      const rows = (db.tables[table] ?? []).filter((r) => tests.every((t) => t(r)));
      return Promise.resolve({ data: one ? (rows[0] ?? null) : rows, error: null }).then(ok, no);
    };
    return q;
  };
  return { from, rpc: async () => (db.failed.has('tracked') ? { data: null, error: { message: 'refused' } } : { data: db.tracked, error: null }) };
}
vi.mock('server-only', () => ({}));
vi.mock('@/lib/supabase/server', () => ({ createClient: async () => client() }));
vi.mock('../../lib/track-server', () => ({ chLogServer: (_s: string, what: string) => db.logged.push(what) }));
vi.mock('../season', async (orig) => ({ ...(await orig<typeof import('../season')>()), loadTeamZone: async () => 'America/New_York' }));

import { loadCourseHistory } from '../course-history';

const TEAM = 'team-1';
const PINE = '11111111-1111-4111-8111-111111111111';
const event = (id: string, day: string, over: Row = {}): Row => ({ id, team_id: TEAM, course_id: PINE, title: id, event_type: 'tournament', status: 'scheduled', cancelled_at: null, start_time: `${day}T12:00:00+00:00`, end_time: null, all_day: false, ...over });
const sg = (tee: number): Row => ({ strokes_gained_tee: tee, strokes_gained_approach: 0.5, strokes_gained_around_green: null, strokes_gained_putting: null });
const round = (id: string, here: boolean, tee: number): Row => ({
  id, course_id: here ? PINE : null, course_name: here ? 'Pine' : 'Oak', course_city: null, course_state: null, tee_id: null, tees_played: null, round_date: '2026-10-01', round_type: 'qualifier', holes_played: 18, total_score: 74, score_to_par: 2,
  front_nine: 37, back_nine: 37, total_putts: null, total_gir: null, total_gir_possible: null, total_fairways_hit: null, total_fairways: null, notes: null, course_rating: null, course_slope: null, ...sg(tee),
});
const read = async (key = PINE) => {
  const res = await loadCourseHistory(key, { role: 'player', playerId: 'p1', teamId: TEAM }, { window: 'all' });
  if (res.kind !== 'ok') throw new Error(res.kind);
  return res.data;
};

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-10-10T15:00:00Z'));
  db.failed = new Set();
  db.logged = [];
  db.tracked = [];
  db.tables = { golf_courses: [{ id: PINE, name: 'Pine', city: null, state: null }], golf_rounds: [1, 2, 3].flatMap((i) => [round(`h${i}`, true, -2), round(`a${i}`, false, 0)]), golf_events: [] };
});
afterEach(() => vi.useRealTimers());

describe('the next event here', () => {
  it('is the team’s first one on this course that is not over, a class or cancelled', async () => {
    db.tables.golf_events = [
      event('Another team', '2026-10-11', { team_id: 'team-2' }),
      event('Another course', '2026-10-11', { course_id: 'c-2' }),
      event('Cancelled', '2026-10-12', { status: 'cancelled', cancelled_at: '2026-10-01T00:00:00Z' }),
      event('A class', '2026-10-12', { event_type: 'class' }),
      event('Over', '2026-10-08'),
      // No status written: the column allows it, and the event is still on.
      event('Fall Invitational', '2026-10-14', { status: null }),
      event('Later', '2026-10-20'),
    ];
    expect((await read()).next).toMatchObject({ id: 'Fall Invitational', date: '2026-10-14', days: 4 });
  });
  it('is left out, and logged, when its read fails', async () => {
    db.failed.add('golf_events');
    expect((await read()).next).toBeNull();
    expect(db.logged).toContain('next-event');
  });
});

describe('strokes gained here', () => {
  const all = ['h1', 'h2', 'h3', 'a1', 'a2', 'a3'];
  const tracked = (ids: string[]) => ids.map((id) => ({ round_id: id, first: 18, any: 18 }));
  it('comes from rounds measured shot by shot', async () => {
    db.tracked = tracked(all);
    expect((await read()).parts).toMatchObject({ here: 3, elsewhere: 3, legs: [{ key: 'tee', here: -2, elsewhere: 0 }, { key: 'approach' }] });
  });
  it('is not shown when an estimated round would be needed to reach the floor', async () => {
    db.tracked = tracked(all.slice(1));
    expect((await read()).parts).toBeNull();
  });
  it('is not shown when what was measured can’t be read', async () => {
    db.failed.add('tracked');
    expect((await read()).parts).toBeNull();
    expect(db.logged).toContain('sgMeasured');
  });
});
