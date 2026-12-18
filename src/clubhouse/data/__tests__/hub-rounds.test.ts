import { describe, it, expect, vi } from 'vitest';

/**
 * RD-003 PR 1: Team Hub's Recent rounds read (data/hub-rounds.ts) and its pure steps (hub-rounds-shape.ts): the query shape, the
 * chunking, the counts, the greens strip with its null holes, a round posted as a total, and a failed read.
 */

vi.mock('server-only', () => ({}));
vi.mock('@/lib/supabase/server', () => ({ createClient: vi.fn() }));
const logged = vi.fn();
vi.mock('../../lib/track-server', () => ({ chLogServer: (...a: unknown[]) => logged(...a) }));

import { loadHubRounds } from '../hub-rounds';
import { greensStripFor, toHubRounds, HUB_ROUNDS_LIMIT, type ChHubHoleRow, type ChHubRoundRow } from '../hub-rounds-shape';
import { HUB_ROUNDS_COACH, HUB_ROUNDS_LONG, HUB_ROUNDS_PLAYER, HUB_LONG_COURSE, HUB_LONG_NAME } from '../../preview/fixtures-hub-rounds';
import { ID_CHUNK_SIZE } from '@/lib/supabase/chunk-ids';

const row = (id: string, player: string, date: string, over: Partial<ChHubRoundRow> = {}): ChHubRoundRow => ({
  id,
  player_id: player,
  course_name: 'Finley GC',
  tees_played: 'Blue',
  round_date: date,
  holes_played: 18,
  total_score: 74,
  score_to_par: 2,
  front_nine: 37,
  back_nine: 37,
  total_putts: 31,
  total_gir: 13,
  total_gir_possible: 18,
  strokes_gained_total: -0.8,
  ...over,
});

describe('greensStripFor', () => {
  it('is null for a round with no holes (posted as a total)', () => {
    expect(greensStripFor([], 18)).toBeNull();
  });
  it('orders by hole and keeps a null where the hole has no GIR recorded', () => {
    const holes = [
      { hole_number: 3, gir: false },
      { hole_number: 1, gir: true },
      { hole_number: 2, gir: null },
    ];
    expect(greensStripFor(holes, 3)).toEqual([true, null, false]);
  });
  it('places each hole by its number: a hole with no row stays in its own place', () => {
    expect(greensStripFor([{ hole_number: 1, gir: true }, { hole_number: 3, gir: false }], 3)).toEqual([true, null, false]);
  });
  it('draws a nine played from the back as nine segments', () => {
    const back = Array.from({ length: 9 }, (_, i) => ({ hole_number: 10 + i, gir: i % 2 === 0 }));
    expect(greensStripFor(back, 9)).toEqual(back.map((h) => h.gir));
  });
  it('keeps one segment a hole played when fewer holes were entered', () => {
    expect(greensStripFor([{ hole_number: 1, gir: true }], 9)).toHaveLength(9);
    expect(greensStripFor([{ hole_number: 1, gir: true }], 9)!.slice(1).every((g) => g === null)).toBe(true);
  });
});

describe('toHubRounds', () => {
  const names = new Map([['a', 'Ava Lindqvist'], ['b', 'Eli Brandt']]);

  it('lists newest first, then by id, capped at 20', () => {
    const rows = Array.from({ length: 25 }, (_, i) => row(`r${String(i).padStart(2, '0')}`, 'a', `2026-10-${String(1 + (i % 25)).padStart(2, '0')}`));
    const out = toHubRounds(rows, [], names, new Map([['a', 25]]));
    expect(out).toHaveLength(HUB_ROUNDS_LIMIT);
    expect(out[0]!.date >= out[1]!.date).toBe(true);
    const sameDay = toHubRounds([row('a1', 'a', '2026-10-01'), row('a2', 'a', '2026-10-01')], [], names, new Map());
    expect(sameDay.map((r) => r.id)).toEqual(['a2', 'a1']);
  });

  it('carries the figures a slip draws and the player’s posted count', () => {
    const [r] = toHubRounds([row('r1', 'b', '2026-10-13T00:00:00+00')], [], names, new Map([['b', 4]]));
    expect(r).toMatchObject({ player: 'Eli Brandt', date: '2026-10-13', course: 'Finley GC', tee: 'Blue tees', teeColor: 'blue', holes: 18, score: 74, toPar: 2, putts: 31, sg: -0.8, posted: 4, greens: { hit: 13, of: 18 } });
  });

  it('builds the strip from the round’s own holes; a round with none is posted as a total', () => {
    const holes: ChHubHoleRow[] = [{ round_id: 'r1', hole_number: 1, gir: true }, { round_id: 'r1', hole_number: 2, gir: false }];
    const out = toHubRounds([row('r1', 'a', '2026-10-13', { holes_played: 2 }), row('r2', 'a', '2026-10-12')], holes, names, new Map());
    expect(out.find((r) => r.id === 'r1')!.greensStrip).toEqual([true, false]);
    expect(out.find((r) => r.id === 'r2')!.greensStrip).toBeNull();
  });

  it('corrects a stored total that has drifted from the nines, as the Rounds page does', () => {
    const [r] = toHubRounds([row('r1', 'a', '2026-10-13', { total_score: 75, score_to_par: 3, front_nine: 37, back_nine: 37 })], [], names, new Map());
    expect(r).toMatchObject({ score: 74, toPar: 2 });
  });

  it('leaves out what was not recorded: putts of 0, no greens possible, no score', () => {
    const [r] = toHubRounds([row('r1', 'a', '2026-10-13', { total_putts: 0, total_gir_possible: null, total_gir: null, total_score: null, score_to_par: 3, front_nine: null, back_nine: null, strokes_gained_total: null })], [], names, new Map());
    expect(r).toMatchObject({ putts: null, greens: null, score: null, toPar: null, sg: null });
  });

  it('names a player the roster does not know, and counts the round itself as posted', () => {
    const [r] = toHubRounds([row('r1', 'zz', '2026-10-13')], [], names, new Map());
    expect(r).toMatchObject({ player: 'Player', posted: 1 });
  });
});

/** A Supabase stand-in that records each query and answers from per-table handlers. */
function client(answers: { rounds?: (q: Q) => { data: unknown[] | null; error: unknown }; holes?: (q: Q) => { data: unknown[] | null; error: unknown } }) {
  const queries: Q[] = [];
  const from = (table: string) => {
    const q: Q = { table, select: '', filters: [], orders: [], limit: null, range: null };
    queries.push(q);
    const chain: Record<string, unknown> = {};
    const make = (name: string) => (...args: unknown[]) => {
      if (name === 'select') q.select = String(args[0]);
      else if (name === 'order') q.orders.push(String(args[0]));
      else if (name === 'limit') q.limit = Number(args[0]);
      else if (name === 'range') q.range = [Number(args[0]), Number(args[1])];
      else q.filters.push([name, ...args]);
      return chain;
    };
    for (const n of ['select', 'in', 'eq', 'gte', 'order', 'limit', 'range']) chain[n] = make(n);
    chain.then = (resolve: (v: unknown) => unknown) => {
      const a = table === 'golf_holes' ? answers.holes : answers.rounds;
      return Promise.resolve(a ? a(q) : { data: [], error: null }).then(resolve);
    };
    return chain;
  };
  return { supabase: { from } as never, queries };
}
type Q = { table: string; select: string; filters: unknown[][]; orders: string[]; limit: number | null; range: [number, number] | null };

const input = (over: Partial<Parameters<typeof loadHubRounds>[1]> = {}) => ({
  teamId: 't1',
  role: 'coach' as const,
  viewerPlayerId: null,
  roster: [{ id: 'a', name: 'Ava Lindqvist' }, { id: 'b', name: 'Eli Brandt' }],
  seasonStart: '2026-08-01',
  ...over,
});

describe('loadHubRounds', () => {
  it('reads completed, non-test rounds newest first, the season’s player ids, and the holes for the rounds it lists', async () => {
    const { supabase, queries } = client({
      rounds: (q) => (q.select === 'player_id' ? { data: [{ player_id: 'a' }, { player_id: 'a' }, { player_id: 'b' }], error: null } : { data: [row('r2', 'a', '2026-10-13'), row('r1', 'b', '2026-10-12')], error: null }),
      holes: () => ({ data: [{ round_id: 'r2', hole_number: 1, gir: true }, { round_id: 'r2', hole_number: 2, gir: false }], error: null }),
    });
    const out = await loadHubRounds(supabase, input());
    expect(out.error).toBe(false);
    expect(out.total).toBe(3);
    expect(out.rows.map((r) => [r.id, r.posted, r.player])).toEqual([['r2', 2, 'Ava Lindqvist'], ['r1', 1, 'Eli Brandt']]);
    expect(out.rows[0]!.greensStrip).toEqual([true, false, ...Array(16).fill(null)]);
    expect(out.rows[1]!.greensStrip).toBeNull();

    const list = queries.find((q) => q.table === 'golf_rounds' && q.select !== 'player_id')!;
    expect(list.select).toContain('strokes_gained_total');
    expect(list.filters).toEqual(expect.arrayContaining([['eq', 'is_test', false], ['eq', 'status', 'completed'], ['in', 'player_id', ['a', 'b']]]));
    expect(list.orders).toEqual(['round_date', 'id']);
    expect(list.limit).toBe(HUB_ROUNDS_LIMIT);
    const count = queries.find((q) => q.select === 'player_id')!;
    expect(count.filters).toEqual(expect.arrayContaining([['gte', 'round_date', '2026-08-01'], ['eq', 'is_test', false], ['eq', 'status', 'completed']]));
    const holes = queries.find((q) => q.table === 'golf_holes')!;
    expect(holes.select).toBe('round_id, hole_number, gir');
    expect(holes.filters).toEqual(expect.arrayContaining([['in', 'round_id', ['r2', 'r1']]]));
  });

  it('chunks a long roster, merges the chunks newest first, and counts them all', async () => {
    const roster = Array.from({ length: ID_CHUNK_SIZE + 5 }, (_, i) => ({ id: `p${i}`, name: `P ${i}` }));
    const { supabase, queries } = client({
      rounds: (q) => {
        const ids = (q.filters.find((f) => f[0] === 'in')![2] as string[]).slice(0, 1);
        return q.select === 'player_id' ? { data: ids.map((player_id) => ({ player_id })), error: null } : { data: [row(`r-${ids[0]}`, ids[0]!, ids[0] === 'p0' ? '2026-10-01' : '2026-10-09')], error: null };
      },
    });
    const out = await loadHubRounds(supabase, input({ roster }));
    expect(queries.filter((q) => q.table === 'golf_rounds' && q.select !== 'player_id')).toHaveLength(2);
    expect(out.total).toBe(2);
    expect(out.rows.map((r) => r.date)).toEqual(['2026-10-09', '2026-10-01']);
  });

  it('reads only the player’s own rounds for a player', async () => {
    const { supabase, queries } = client({ rounds: () => ({ data: [], error: null }) });
    const out = await loadHubRounds(supabase, input({ role: 'player', viewerPlayerId: 'me', roster: [] }));
    expect(out).toEqual({ rows: [], total: 0, error: false });
    expect(queries.every((q) => q.table !== 'golf_rounds' || q.filters.some((f) => f[0] === 'in' && JSON.stringify(f[2]) === '["me"]'))).toBe(true);
  });

  it('makes no query for a team with nobody on it, and it is not an error', async () => {
    const { supabase, queries } = client({});
    expect(await loadHubRounds(supabase, input({ roster: [] }))).toEqual({ rows: [], total: 0, error: false });
    expect(queries).toHaveLength(0);
  });

  it('flags a failed rounds read, a failed count and a failed holes read, never an empty list', async () => {
    const bad = { message: 'boom' };
    for (const answers of [
      { rounds: (q: Q) => (q.select === 'player_id' ? { data: [], error: null } : { data: null, error: bad }) },
      { rounds: (q: Q) => (q.select === 'player_id' ? { data: null, error: bad } : { data: [row('r1', 'a', '2026-10-13')], error: null }) },
      { rounds: () => ({ data: [row('r1', 'a', '2026-10-13')], error: null }), holes: () => ({ data: null, error: bad }) },
    ]) {
      logged.mockClear();
      const out = await loadHubRounds(client(answers).supabase, input());
      expect(out).toEqual({ rows: [], total: 0, error: true });
      expect(logged).toHaveBeenCalled();
    }
  });
});

describe('the preview samples', () => {
  const all = [HUB_ROUNDS_COACH, HUB_ROUNDS_PLAYER, HUB_ROUNDS_LONG];
  it('draw one segment a hole, with greens that agree with their strip', () => {
    for (const r of all.flatMap((s) => s.rows)) {
      if (!r.greensStrip) {
        expect(r.greens).toBeNull();
        continue;
      }
      expect(r.greensStrip).toHaveLength(r.holes);
      expect(r.greens).toEqual({ hit: r.greensStrip.filter((g) => g === true).length, of: r.greensStrip.filter((g) => g != null).length });
    }
  });
  it('are newest first, with each player’s posted count the rounds they have in the list', () => {
    expect(HUB_ROUNDS_COACH.rows.map((r) => r.date)).toEqual([...HUB_ROUNDS_COACH.rows.map((r) => r.date)].sort().reverse());
    for (const r of HUB_ROUNDS_COACH.rows) expect(r.posted).toBe(HUB_ROUNDS_COACH.rows.filter((x) => x.playerId === r.playerId).length);
    expect(HUB_ROUNDS_COACH.total).toBe(HUB_ROUNDS_COACH.rows.length);
    expect(HUB_ROUNDS_PLAYER.total).toBe(HUB_ROUNDS_PLAYER.rows.length);
    expect(HUB_ROUNDS_COACH.rows.some((r) => r.greensStrip === null)).toBe(true);
  });
  it('the long sample is 25 posted with 20 shown, at 60 and 39 characters', () => {
    expect(HUB_ROUNDS_LONG.rows).toHaveLength(HUB_ROUNDS_LIMIT);
    expect(HUB_ROUNDS_LONG.total).toBe(25);
    expect(HUB_LONG_COURSE).toHaveLength(59);
    expect(HUB_LONG_NAME.length).toBeGreaterThanOrEqual(39);
  });
});
