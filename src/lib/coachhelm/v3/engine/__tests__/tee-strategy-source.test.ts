/**
 * loadTeeShotsForStrategy reads the player's rounds first and then their tee shots by round_id
 * (pg_stat_statements queryid -7178997803375433190). Filtering through an embedded
 * `golf_rounds!inner` made Postgres walk every tee shot app-wide; these tests pin the two-step
 * shape and that the mapping is unchanged.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));
vi.mock('@/lib/server-error-logger', () => ({ logServerError: vi.fn() }));

type Call = { method: string; args: unknown[] };

const roundCalls: Call[] = [];
const shotCalls: Call[] = [];
let roundRows: Array<{ id: string }> = [];
let shotRows: Array<Record<string, unknown>> = [];

function recorder(calls: Call[], resolveData: () => unknown) {
  const builder: Record<string, unknown> = {};
  for (const method of ['select', 'eq', 'in', 'gte', 'order', 'range']) {
    builder[method] = (...args: unknown[]) => {
      calls.push({ method, args });
      return builder;
    };
  }
  builder.then = (resolve: (v: { data: unknown; error: null }) => void) =>
    Promise.resolve(resolve({ data: resolveData(), error: null }));
  return builder;
}

vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: () => ({
    from: (table: string) => {
      if (table !== 'golf_rounds') throw new Error(`unexpected typed table ${table}`);
      return recorder(roundCalls, () => roundRows);
    },
  }),
}));

vi.mock('@/lib/supabase/untyped', () => ({
  fromUntyped: (_client: unknown, table: string) => {
    if (table !== 'golf_shots') throw new Error(`unexpected untyped table ${table}`);
    return recorder(shotCalls, () => shotRows);
  },
}));

const { loadTeeShotsForStrategy } = await import('@/lib/coachhelm/v3/engine/shot-source');

function tee(overrides: Record<string, unknown>) {
  return {
    round_id: 'round-1',
    hole_number: 1,
    club_type: 'driver',
    lie_after: 'fairway',
    shot_distance: 260,
    distance_to_hole_after: 140,
    is_penalty: false,
    golf_holes: { par: 4, yardage: 400, fairway_hit: true },
    ...overrides,
  };
}

describe('loadTeeShotsForStrategy', () => {
  beforeEach(() => {
    roundCalls.length = 0;
    shotCalls.length = 0;
    roundRows = [];
    shotRows = [];
  });

  it("reads the player's countable rounds, then filters shots by round_id rather than an embedded round filter", async () => {
    roundRows = [{ id: 'round-1' }, { id: 'round-2' }];
    shotRows = [tee({})];

    await loadTeeShotsForStrategy('player-1', 90);

    expect(roundCalls).toEqual(
      expect.arrayContaining([
        { method: 'select', args: ['id'] },
        { method: 'eq', args: ['player_id', 'player-1'] },
        { method: 'eq', args: ['is_test', false] },
        { method: 'eq', args: ['status', 'completed'] },
      ]),
    );
    expect(roundCalls.some((c) => c.method === 'gte' && c.args[0] === 'round_date')).toBe(true);

    expect(shotCalls).toContainEqual({ method: 'in', args: ['round_id', ['round-1', 'round-2']] });
    expect(shotCalls).toContainEqual({ method: 'eq', args: ['shot_type', 'tee'] });
    // No filter on an embedded golf_rounds resource, and no golf_rounds embed at all.
    expect(shotCalls.some((c) => typeof c.args[0] === 'string' && (c.args[0] as string).startsWith('golf_rounds.'))).toBe(false);
    const selected = String(shotCalls.find((c) => c.method === 'select')?.args[0] ?? '');
    expect(selected).not.toContain('golf_rounds');
    expect(selected).toContain('golf_holes!inner');
    // Stable paging key is kept.
    expect(shotCalls).toContainEqual({ method: 'order', args: ['id', { ascending: true }] });
  });

  it('returns no shots and makes no shot read when the player has no rounds in the window', async () => {
    roundRows = [];
    const out = await loadTeeShotsForStrategy('player-1');
    expect(out).toEqual([]);
    expect(shotCalls).toHaveLength(0);
  });

  it('keeps the mapping: par-4/5 driver and non_driver only, recorded or derived distance, hole fairway flag', async () => {
    roundRows = [{ id: 'round-1' }];
    shotRows = [
      tee({ hole_number: 1 }),
      tee({ hole_number: 2, club_type: 'non_driver', shot_distance: null, golf_holes: { par: 5, yardage: 520, fairway_hit: false } }),
      tee({ hole_number: 3, golf_holes: { par: 3, yardage: 170, fairway_hit: null } }),
      tee({ hole_number: 4, club_type: 'putter' }),
      tee({ hole_number: 5, golf_holes: null }),
    ];

    const out = await loadTeeShotsForStrategy('player-1');

    expect(out).toEqual([
      {
        round_id: 'round-1',
        hole_number: 1,
        club_type: 'driver',
        par: 4,
        fairway_hit: true,
        shot_distance: 260,
        distance_method: 'recorded',
        is_penalty: false,
      },
      {
        round_id: 'round-1',
        hole_number: 2,
        club_type: 'non_driver',
        par: 5,
        fairway_hit: false,
        shot_distance: 380,
        distance_method: 'derived_progress',
        is_penalty: false,
      },
    ]);
  });
});
