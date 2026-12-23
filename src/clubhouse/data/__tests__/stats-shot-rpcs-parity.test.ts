import { describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));
vi.mock('../../lib/track-server', () => ({ chLogServer: vi.fn() }));

import { evalClient, type EvalDb, type Row } from '../../__tests__/supabase-eval-fake';
import { loadMeasuredRounds, loadMeasuredRoundsPaged, loadPutts, loadPuttsPaged, measuredFromTrackedHoles } from '../stats-common';

/**
 * Sentry JAVASCRIPT-NEXTJS-17K: `loadMeasuredRounds` and `loadPutts` paged raw golf_shots rows through PostgREST and reduced them
 * here. They now call `golf_round_tracked_holes` and `golf_round_putts` (migration 20261216153200). This holds the new path to the
 * old one on the same shots: the old path is the paged table reads (`…Paged`, run by the evaluating fake), the new path is the
 * loader with the two functions answering as their SQL does (`sqlTrackedHoles`, `sqlRoundPutts`: each a line-for-line reading of
 * the function body). The fixture is large enough to page (over 1,000 rows a read) and to chunk (over 200 rounds).
 */

type Supabase = Parameters<typeof loadPutts>[0];

/** golf_round_tracked_holes, as its SQL reads. */
function sqlTrackedHoles(shots: Row[], ids: string[]): unknown {
  const asked = new Set(ids);
  const byRound = new Map<string, { first: Set<number>; any: Set<number> }>();
  for (const s of shots) {
    if (!asked.has(s.round_id as string)) continue;
    if (s.shot_type == null || s.lie_before == null) continue;
    if (!(s.distance_to_hole_before != null && (s.distance_to_hole_before as number) > 0)) continue;
    if (!(s.distance_to_hole_after != null || s.putt_made === true || s.result === 'holed' || s.result === 'hole')) continue;
    const g = byRound.get(s.round_id as string) ?? { first: new Set<number>(), any: new Set<number>() };
    if (s.hole_number != null) {
      g.any.add(s.hole_number as number);
      if (s.shot_number === 1) g.first.add(s.hole_number as number);
    }
    byRound.set(s.round_id as string, g);
  }
  return [...byRound]
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([round_id, g]) => ({ round_id, first: g.first.size, any: g.any.size }));
}

/** golf_round_putts, as its SQL reads. */
function sqlRoundPutts(shots: Row[], ids: string[]): unknown {
  const asked = new Set(ids);
  return shots
    .filter((s) => asked.has(s.round_id as string) && s.putt_made != null && s.putt_distance_feet != null)
    .filter((s) => (s.putt_distance_feet as number) >= 0 && (s.putt_distance_feet as number) <= 120)
    .sort((a, b) => ((a.id as string) < (b.id as string) ? -1 : (a.id as string) > (b.id as string) ? 1 : 0))
    .map((s) => [s.round_id, s.putt_distance_feet, s.putt_made]);
}

/** A small seeded generator, so a failure reproduces. */
function rng(seed: number) {
  let x = seed >>> 0;
  return () => {
    x = (Math.imul(x, 1664525) + 1013904223) >>> 0;
    return x / 2 ** 32;
  };
}

function uuidOf(r: () => number): string {
  const hex = () => Math.floor(r() * 16).toString(16);
  const part = (n: number) => Array.from({ length: n }, hex).join('');
  return `${part(8)}-${part(4)}-4${part(3)}-8${part(3)}-${part(12)}`;
}

/** Rounds of every kind the passes tell apart: fully tracked, tracked except shot 1, below the floor, nine holes, no shots at all. */
function fixture(seed: number, roundCount: number) {
  const r = rng(seed);
  const pick = <T,>(xs: readonly T[]) => xs[Math.floor(r() * xs.length)]!;
  const rounds: Array<{ id: string; holes_played: number | null }> = [];
  const shots: Row[] = [];
  for (let i = 0; i < roundCount; i++) {
    const id = uuidOf(r);
    const holes = pick([18, 18, 18, 9, null] as const);
    rounds.push({ id, holes_played: holes });
    const kind = pick(['full', 'full', 'late', 'thin', 'none', 'messy'] as const);
    if (kind === 'none') continue;
    const holeCount = holes ?? 18;
    for (let h = 1; h <= holeCount; h++) {
      if (kind === 'thin' && r() < 0.6) continue;
      const shotCount = 2 + Math.floor(r() * 4);
      for (let n = 1; n <= shotCount; n++) {
        const last = n === shotCount;
        const putting = n >= shotCount - 1;
        // 'late': shot 1 is unusable on about a third of the holes, a later shot is usable.
        const unusableFirst = kind === 'late' && n === 1 && r() < 0.35;
        const messy = kind === 'messy' && r() < 0.25;
        shots.push({
          id: uuidOf(r),
          round_id: id,
          hole_number: h,
          shot_number: n,
          shot_type: unusableFirst || (messy && r() < 0.3) ? null : putting ? 'putting' : 'approach',
          lie_before: messy && r() < 0.3 ? null : putting ? 'green' : 'fairway',
          distance_to_hole_before: messy && r() < 0.3 ? pick([0, null, -3] as const) : 10 + Math.floor(r() * 400),
          distance_to_hole_after: last ? (r() < 0.5 ? null : 0) : messy && r() < 0.5 ? null : 5 + Math.floor(r() * 100),
          result: last ? pick(['holed', 'hole', null] as const) : null,
          putt_made: putting ? (last ? pick([true, true, null] as const) : pick([false, null] as const)) : null,
          // Feet with fractions, out-of-range distances and missing ones, as real putts have.
          putt_distance_feet: putting ? pick([null, -1, 0, 0.5, 2, 3, 3.5, 5, 7.25, 10, 14, 20, 33, 60, 120, 120.5, 150] as const) : null,
        });
      }
    }
  }
  return { rounds, shots };
}

function clients(shots: Row[]) {
  const tables = { golf_shots: shots };
  const paged = evalClient({ current: { tables } as EvalDb }) as unknown as Supabase;
  const viaRpc = evalClient({
    current: {
      tables,
      rpc: {
        golf_round_tracked_holes: (args) => sqlTrackedHoles(shots, args.p_round_ids as string[]),
        golf_round_putts: (args) => sqlRoundPutts(shots, args.p_round_ids as string[]),
      },
    } as EvalDb,
  }) as unknown as Supabase;
  return { paged, viaRpc };
}

describe('golf_round_tracked_holes: loadMeasuredRounds answers as the paged passes did', () => {
  it.each([
    [1, 40],
    [2, 260],
    [3, 450],
  ])('seed %i, %i rounds: same measured rounds and the same tracked counts', async (seed, n) => {
    const { rounds, shots } = fixture(seed, n);
    const { paged, viaRpc } = clients(shots);
    const before = await loadMeasuredRoundsPaged(paged, rounds, 'stats');
    const after = await loadMeasuredRounds(viaRpc, rounds, 'stats');
    expect(before.error).toBe(false);
    expect(after.error).toBe(false);
    expect([...after.ids]).toEqual([...before.ids]);
    expect(new Map([...after.tracked].sort())).toEqual(new Map([...before.tracked].sort()));
    // The fixture exercises every branch: rounds measured, rounds dropped with some holes, rounds with none.
    expect(before.ids.size).toBeGreaterThan(0);
    expect([...before.tracked.keys()].some((id) => !before.ids.has(id))).toBe(true);
    expect(rounds.some((r) => !before.tracked.has(r.id))).toBe(true);
  });

  it('plain ids read as 18-hole rounds on both paths', async () => {
    const { rounds, shots } = fixture(4, 60);
    const { paged, viaRpc } = clients(shots);
    const ids = rounds.map((r) => r.id);
    const before = await loadMeasuredRoundsPaged(paged, ids, 'stats');
    const after = await loadMeasuredRounds(viaRpc, ids, 'stats');
    expect([...after.ids]).toEqual([...before.ids]);
    expect(new Map([...after.tracked].sort())).toEqual(new Map([...before.tracked].sort()));
  });

  it('a round settled by its first shots keeps the first-shot count; one that was not takes the any-shot count', () => {
    const holes = new Map<string, number | null>([
      ['a', 18],
      ['b', 18],
      ['c', 9],
      ['d', 18],
    ]);
    const out = measuredFromTrackedHoles(holes, [
      { roundId: 'a', first: 15, any: 17 },
      { roundId: 'b', first: 10, any: 14 },
      { roundId: 'c', first: 3, any: 5 },
      { roundId: 'x', first: 18, any: 18 },
    ]);
    expect([...out.ids]).toEqual(['a', 'b']);
    expect(out.tracked).toEqual(
      new Map([
        ['a', 15],
        ['b', 14],
        ['c', 5],
      ]),
    );
  });

  it('falls back to the paged reads while the function is missing, and makes no call for no rounds', async () => {
    const { rounds, shots } = fixture(5, 30);
    const { paged } = clients(shots);
    const before = await loadMeasuredRoundsPaged(paged, rounds, 'stats');
    const fallback = await loadMeasuredRounds(paged, rounds, 'stats');
    expect([...fallback.ids]).toEqual([...before.ids]);
    expect(fallback.tracked).toEqual(before.tracked);
    expect(await loadMeasuredRounds(paged, [], 'stats')).toEqual({ ids: new Set(), tracked: new Map(), error: false });
  });

  it('reports a failed call as an error and claims nothing', async () => {
    const failing = { rpc: () => Promise.resolve({ data: null, error: { code: '57014', message: 'canceling statement due to statement timeout' } }) } as unknown as Supabase;
    expect(await loadMeasuredRounds(failing, ['r1'], 'stats')).toEqual({ ids: new Set(), tracked: new Map(), error: true });
  });
});

describe('golf_round_putts: loadPutts answers as the paged read did', () => {
  it.each([
    [11, 40],
    [12, 260],
    [13, 450],
  ])('seed %i, %i rounds: the same putts in the same order', async (seed, n) => {
    const { rounds, shots } = fixture(seed, n);
    const { paged, viaRpc } = clients(shots);
    const ids = rounds.map((r) => r.id);
    const before = await loadPuttsPaged(paged, ids);
    const after = await loadPutts(viaRpc, ids);
    expect(before.error).toBe(false);
    expect(after).toEqual(before);
    // The two larger fixtures read past one 1,000-row page.
    expect(before.rows.length).toBeGreaterThan(n > 100 ? 1000 : 0);
  });

  it('falls back to the paged read while the function is missing', async () => {
    const { rounds, shots } = fixture(14, 50);
    const { paged } = clients(shots);
    const ids = rounds.map((r) => r.id);
    expect(await loadPutts(paged, ids)).toEqual(await loadPuttsPaged(paged, ids));
  });

  it('reports a failed call as an error with no putts', async () => {
    const failing = { rpc: () => Promise.resolve({ data: null, error: { code: '42501', message: 'permission denied' } }) } as unknown as Supabase;
    expect(await loadPutts(failing, ['r1'])).toEqual({ rows: [], error: true });
  });
});
