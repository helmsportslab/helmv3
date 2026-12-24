/**
 * loadTeeShotsForStrategy reads the player's rounds first and then their tee shots by round_id
 * (pg_stat_statements queryid -7178997803375433190), and prices each hole's opening ball once. Filtering through an embedded
 * `golf_rounds!inner` made Postgres walk every tee shot app-wide; these tests pin the two-step
 * shape and which shots are counted.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));
vi.mock('@/lib/server-error-logger', () => ({ logServerError: vi.fn() }));

type Call = { method: string; args: unknown[] };

const roundCalls: Call[] = [];
const shotCalls: Call[] = [];
let roundRows: Array<{ id: string }> = [];
let shotRows: Array<Record<string, unknown>> = [];
let scale: { data: unknown; error: { message: string } | null } = { data: 1, error: null };

function recorder(calls: Call[], resolveData: () => unknown) {
  const builder: Record<string, unknown> = {};
  for (const method of ['select', 'eq', 'in', 'gte', 'lte', 'order', 'range']) {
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
    rpc: async () => scale,
  }),
}));

vi.mock('@/lib/supabase/untyped', () => ({
  fromUntyped: (_client: unknown, table: string) => {
    if (table !== 'golf_shots') throw new Error(`unexpected untyped table ${table}`);
    return recorder(shotCalls, () => shotRows);
  },
}));

const { loadTeeShotsForStrategy } = await import('@/lib/coachhelm/v3/engine/shot-source');

let nextId = 0;
/** One shot row: a driver from the tee of a 400-yard par 4 unless told otherwise. */
function shot(overrides: Record<string, unknown>) {
  nextId += 1;
  return {
    id: `s-${String(nextId).padStart(4, '0')}`,
    round_id: 'round-1',
    hole_id: 'h-1',
    hole_number: 1,
    shot_number: 1,
    shot_type: 'tee',
    club_type: 'driver',
    lie_before: 'tee',
    lie_after: 'fairway',
    result: 'fairway',
    distance_to_hole_before: 400,
    distance_unit_before: 'yards',
    distance_to_hole_after: 140,
    distance_unit_after: 'yards',
    is_penalty: false,
    putt_made: null,
    miss_direction: null,
    created_at: null,
    lie_after_recovery: null,
    golf_holes: { par: 4 },
    ...overrides,
  };
}

describe('loadTeeShotsForStrategy', () => {
  beforeEach(() => {
    roundCalls.length = 0;
    shotCalls.length = 0;
    roundRows = [];
    shotRows = [];
    scale = { data: 1, error: null };
  });

  it("reads the player's countable rounds, then filters shots by round_id rather than an embedded round filter", async () => {
    roundRows = [{ id: 'round-1' }, { id: 'round-2' }];
    shotRows = [shot({})];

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
    // The first shots of the hole, whatever they are: a drive is priced by the ball played after it.
    expect(shotCalls).toContainEqual({ method: 'lte', args: ['shot_number', 5] });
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

  it('a re-hit after a penalty counts once, with the penalty charged to the first ball', async () => {
    roundRows = [{ id: 'round-1' }];
    const reload = { shot_number: 3, distance_to_hole_after: 150 };
    shotRows = [
      shot({ lie_after: null, result: 'penalty', distance_to_hole_after: null }),
      shot({ shot_number: 2, shot_type: 'penalty', club_type: null, is_penalty: true }),
      shot(reload),
      shot({ shot_number: 4, shot_type: 'approach', club_type: 'non_driver', lie_before: 'fairway', distance_to_hole_before: 150 }),
      // The same drive, found: one more hole, one more shot.
      shot({ hole_id: 'h-2', hole_number: 2 }),
    ];

    const out = await loadTeeShotsForStrategy('player-1');

    expect(out.map((s) => s.hole_number)).toEqual([1, 2]);
    // Hitting again from the same tee costs the shot and the penalty: exactly two strokes.
    expect(out[0]!.strokes_gained).toBeCloseTo(-2, 5);
    expect(out[1]!.strokes_gained).toBeGreaterThan(-1);
    expect(out[0]).toMatchObject({ round_id: 'round-1', club_type: 'driver', par: 4, yards: 400 });
  });

  it('counts opening driver and non-driver tee shots on par 4s and 5s only', async () => {
    roundRows = [{ id: 'round-1' }];
    shotRows = [
      shot({ hole_id: 'h-1', hole_number: 1 }),
      shot({ hole_id: 'h-2', hole_number: 2, club_type: 'non_driver', distance_to_hole_before: 520, distance_to_hole_after: 300, golf_holes: { par: 5 } }),
      shot({ hole_id: 'h-3', hole_number: 3, golf_holes: { par: 3 } }),
      shot({ hole_id: 'h-4', hole_number: 4, club_type: 'putter' }),
      shot({ hole_id: 'h-5', hole_number: 5, golf_holes: null }),
      // The first row is a lone penalty: which club earned it is unknown, so the hole says nothing.
      shot({ hole_id: 'h-6', hole_number: 6, shot_type: 'penalty', club_type: null, is_penalty: true }),
      shot({ hole_id: 'h-6', hole_number: 6, shot_number: 2 }),
      // No finish recorded and no next shot: it cannot be priced.
      shot({ hole_id: 'h-7', hole_number: 7, distance_to_hole_after: null }),
    ];

    const out = await loadTeeShotsForStrategy('player-1');

    expect(out.map((s) => [s.hole_number, s.club_type, s.par, s.yards])).toEqual([
      [1, 'driver', 4, 400],
      [2, 'non_driver', 5, 520],
    ]);
  });

  it('prices nothing without the player\'s own scale, and a failed scale read is an error, never "no read"', async () => {
    roundRows = [{ id: 'round-1' }];
    shotRows = [shot({})];
    scale = { data: null, error: null };
    expect(await loadTeeShotsForStrategy('player-1')).toEqual([]);
    scale = { data: null, error: { message: 'timeout' } };
    await expect(loadTeeShotsForStrategy('player-1')).rejects.toThrow(/sg_scale_for_player/);
  });
});
