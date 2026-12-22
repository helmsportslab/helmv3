/**
 * An approach read is approaches: a chip from beside the green, a drive or a penalty row is not a shot "from 150 and in", and "the
 * last N rounds" are each player's own newest N that Stats counts, for the team as well (22 Dec 2026).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

import type { CoachChatContext } from '../context';
import { getProximityByBand, getShotPattern, type ShotRow } from '../shot-reads';

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date('2026-12-22T16:00:00Z'));
});
afterEach(() => vi.useRealTimers());

const ctx = { coach_id: 'c1', user_id: 'u1', team_id: 'team-1', team_name: 'Finley University', timezone: 'America/New_York', roster: [{ id: 'p-1', name: 'Jonah Okafor' }, { id: 'p-2', name: 'Priya Natarajan' }] } as unknown as CoachChatContext;
const shot = (id: string, shot_type: string | null, yards: number, leftFeet: number, more: Partial<ShotRow> = {}): ShotRow => ({
  id, round_id: 'r-1', hole_id: null, shot_type, miss_direction: null, distance_to_hole_before: yards, distance_unit_before: 'yards', distance_to_hole_after: leftFeet, distance_unit_after: 'feet',
  lie_before: 'fairway', lie_after: 'green', club_type: 'non_driver', is_penalty: false, putt_distance_feet: null, putt_made: null, ...more,
});
const SHOTS = [
  shot('a1', 'approach', 120, 40), shot('a2', 'approach', 60, 12), shot('a3', null, 90, 30),
  shot('c1', 'around_green', 10, 3), shot('c2', 'around_green', 25, 9),
  shot('t1', 'tee', 390, 420, { club_type: 'driver', miss_direction: 'right', lie_after: 'rough' }), shot('t2', 'tee', 148, 60),
  shot('x1', 'penalty', 125, 375, { is_penalty: true }), shot('p1', 'putting', 4, 1, { putt_distance_feet: 12 }),
];
/** A scored 18-hole round as the database holds it. `totalOnly`: posted as a score, with no holes and no shots. */
const round = (id: string, player_id: string, round_date: string, more: Record<string, unknown> = {}, totalOnly = false) => ({
  id, player_id, round_date, created_at: `${round_date}T20:00:00Z`, round_type: 'tournament', course_name: 'Hilltop', holes_played: 18, total_score: 74, score_to_par: 2,
  front_nine: totalOnly ? null : 37, back_nine: totalOnly ? null : 37, total_putts: totalOnly ? null : 31, strokes_gained_total: null, ...more,
});
const ROUNDS = [round('r-1', 'p-1', '2026-07-04'), round('r-2', 'p-1', '2026-09-26')];
/** The filters that decide these reads (days, ids, players) are applied; the rest pass everything through. */
function sb(rounds: Array<ReturnType<typeof round>> = ROUNDS, shots: ShotRow[] = SHOTS, pars: Record<string, number> = {}) {
  return {
    from: (t: string) => {
      let rows: Array<Record<string, unknown>> = t === 'golf_rounds' ? [...rounds] : t === 'golf_holes' ? Object.entries(pars).map(([id, par]) => ({ id, par, round_id: 'r-1' })) : [...(shots as unknown as Array<Record<string, unknown>>)];
      const q: Record<string, unknown> = {
        in: (c: string, v: unknown[]) => ((rows = rows.filter((x) => v.includes(x[c]))), q),
        gte: (c: string, v: string) => ((rows = rows.filter((x) => String(x[c]) >= v)), q),
        eq: (c: string, v: unknown) => ((rows = c === 'player_id' ? rows.filter((x) => x[c] === v) : rows), q),
        range: (from: number, to: number) => Promise.resolve({ data: rows.slice(from, to + 1), error: null }),
        then: (ok: (v: unknown) => unknown) => ok({ data: rows, error: null }),
      };
      for (const k of ['select', 'order']) q[k] = () => q;
      return q;
    },
  } as never;
}
const figures = (env: Awaited<ReturnType<typeof getShotPattern>>) => Object.fromEntries(env.measurements.map((m) => [m.metric_id, m.value]));

describe('get_shots: what counts as a shot at the green', () => {
  it('from 150 and in is the approaches, never the chips, a drive, the penalty row or a putt', async () => {
    const env = await getShotPattern(sb(), ctx, { player_id: 'p-1', from_yards: 0, to_yards: 150, since_days: 60, last_rounds: 10 });
    expect(figures(env)).toEqual({ shots_logged: 3, shots_inside_15ft: 1, shots_inside_25ft: 1 });
    expect(env.summary).toBe('Jonah Okafor: 3 approach shots, last 2 rounds.');
  });

  it('a range that ends inside 50 yards is asking about the short game, so chips count', async () => {
    const env = await getShotPattern(sb(), ctx, { player_id: 'p-1', to_yards: 30, since_days: 60, last_rounds: 10 });
    expect(figures(env)).toEqual({ shots_logged: 2, shots_inside_15ft: 2, shots_inside_25ft: 2 });
  });

  it('rounds chosen by number start at the oldest of them, not sixty days ago; a window of days keeps its own start', async () => {
    const byRounds = await getShotPattern(sb(), ctx, { player_id: 'p-1', since_days: 60, last_rounds: 10 });
    expect((byRounds.detail as { since: string }).since).toBe('2026-07-04');
    expect(byRounds.detail).toMatchObject({ last_rounds: 10, rounds: 2 });
    expect(byRounds.detail).not.toHaveProperty('since_days');
    const recent = [round('r-1', 'p-1', '2026-11-20')];
    const byDays = await getShotPattern(sb(recent), ctx, { player_id: 'p-1', since_days: 60 });
    expect((byDays.detail as { since: string }).since).toBe('2026-10-23');
    expect(byDays.summary).toBe('Jonah Okafor: 3 approach shots, last 60 days.');
  });

  it('where the misses go leaves drives out, unless the driver is the club asked about', async () => {
    const all = await getShotPattern(sb(), ctx, { player_id: 'p-1', since_days: 60, last_rounds: 10 });
    expect((all.detail as { pattern: { wedges: Array<{ count: number }> } }).pattern.wedges.every((w) => w.count === 0)).toBe(true);
    const driver = await getShotPattern(sb(), ctx, { player_id: 'p-1', club_type: 'driver', since_days: 60, last_rounds: 10 });
    expect(figures(driver).shots_logged).toBe(1);
    expect(driver.summary).toBe('Jonah Okafor: 1 tee shot, last 2 rounds.');
  });

  it('a distance band counts the same shots: no drive from inside its yardage, no chip unless the band ends there', async () => {
    const env = await getProximityByBand(sb(), ctx, { player_id: 'p-1', bands: [[0, 50], [50, 150]], since_days: 60, last_rounds: 10 });
    expect((env.detail as { bands: unknown[] }).bands).toEqual([
      { from_yards: 0, to_yards: 50, shots: 2, missing_finish: 0, avg_left_ft: 6 },
      { from_yards: 50, to_yards: 150, shots: 3, missing_finish: 0, avg_left_ft: 27.3 },
    ]);
  });
});

describe('what a coach would miss if it were left out', () => {
  const on = (id: string, n: number, yards: number, left: number, more: Record<string, unknown> = {}) => ({ ...shot(id, 'approach', yards, left, more as Partial<ShotRow>), hole_id: 'h-1', hole_number: 1, shot_number: n }) as ShotRow;
  const read = { player_id: 'p-1', since_days: 60, last_rounds: 10 };

  it('approaches that drew a penalty are counted, though the penalty row itself is no approach', async () => {
    const shots = [on('a1', 2, 150, 200, { lie_after: 'water' }), on('x1', 3, 150, 0, { shot_type: 'penalty', is_penalty: true }), on('a2', 4, 150, 20)];
    const env = await getShotPattern(sb(ROUNDS, shots, { 'h-1': 4 }), ctx, read);
    expect((env.detail as { pattern: unknown }).pattern).toMatchObject({ total: 2, penalties: 1 });
  });

  it('a Stats band beside another band keeps the Stats edges and id, and no shot falls between or counts twice', async () => {
    const shots = [on('a', 2, 125, 30), on('b', 2, 175, 60), on('c', 2, 200, 90)];
    const env = await getProximityByBand(sb(ROUNDS, shots, { 'h-1': 4 }), ctx, { ...read, bands: [[50, 125], [125, 175], [175, 200]] });
    expect((env.detail as { bands: Array<{ shots: number; avg_left_ft: number | null }> }).bands.map((b) => [b.shots, b.avg_left_ft])).toEqual([[0, null], [1, 30], [2, 75]]);
    expect(env.measurements.map((m) => m.metric_id)).toEqual(['approach_proximity_125_175ft', 'proximity_175_200_yards']);
    const below = await getProximityByBand(sb(ROUNDS, shots, { 'h-1': 4 }), ctx, { ...read, bands: [[100, 125], [125, 175]] });
    expect((below.detail as { bands: Array<{ shots: number }> }).bands.map((b) => b.shots)).toEqual([0, 1]);
  });

  it('"not in the window" is what those rounds passed over, not a year of practice', async () => {
    const rounds = [round('r-1', 'p-1', '2026-09-26'), round('old', 'p-1', '2026-03-01', { round_type: 'practice' }), round('new', 'p-1', '2026-10-09', { round_type: 'practice' })];
    const env = await getShotPattern(sb(rounds), ctx, { ...read, last_rounds: 1 });
    expect((env.detail as { how_counted: string }).how_counted).toContain('Not in the window: 1 practice round(s).');
  });
});

describe('a lay-up is not a miss of the green', () => {
  // The Stats page's rule: a par 5 shot from 175 yards or more that missed the green and was left 50 yards or more short.
  const far = (id: string, par: number, leftFeet: number, more: Record<string, unknown> = {}) => ({ ...shot(id, 'approach', 240, leftFeet, { lie_after: 'fairway', miss_direction: 'short', ...more }), hole_id: `h-par${par}` }) as ShotRow;
  const PARS = { 'h-par4': 4, 'h-par5': 5 };
  const shots = [far('lay', 5, 300), far('go', 5, 90, { miss_direction: 'right' }), far('par4', 4, 300), far('green', 5, 45, { lie_after: 'green', miss_direction: null })];

  it('is out of the miss read and the bands, and counted apart', async () => {
    const env = await getShotPattern(sb(ROUNDS, shots, PARS), ctx, { player_id: 'p-1', since_days: 60, last_rounds: 10 });
    const d = env.detail as { pattern: { total: number; wedges: Array<{ direction: string; count: number }> }; how_counted: string };
    expect(d.pattern.total).toBe(3);
    // The model is told what was left out, so a figure that differs from another can be traced to why.
    expect(d.how_counted).toBe('Approach shots, by the Stats page\'s rule, from the 1 round with shots logged, misses included; left out: 1 lay-up.');
    expect(d.pattern.wedges.filter((w) => w.count).map((w) => [w.direction, w.count])).toEqual([['short', 1], ['right', 1]]);
    const bands = await getProximityByBand(sb(ROUNDS, shots, PARS), ctx, { player_id: 'p-1', bands: [[175, 300]], since_days: 60, last_rounds: 10 });
    expect((bands.detail as { bands: unknown[] }).bands).toEqual([{ from_yards: 175, to_yards: 300, shots: 3, missing_finish: 0, layups_left_out: 1, avg_left_ft: 145 }]);
    expect(bands.measurements[0]).toMatchObject({ metric_id: 'approach_proximity_175_plus_ft', value: 145, sample_size: 3 });
  });

  it('is found by its hole number when the shot was logged without its hole\u2019s id', async () => {
    const db = { ...far('lay', 5, 300), hole_id: null, hole_number: 7 } as ShotRow;
    const holes = { from: (t: string) => { const q = (sb(ROUNDS, [db], PARS) as unknown as { from: (t: string) => Record<string, unknown> }).from(t); return t === 'golf_holes' ? { ...q, range: () => Promise.resolve({ data: [{ id: 'h-par5', par: 5, round_id: 'r-1', hole_number: 7 }], error: null }), ...Object.fromEntries(['select', 'order', 'in'].map((k) => [k, function (this: unknown) { return this; }])) } : q; } };
    const env = await getShotPattern(holes as never, ctx, { player_id: 'p-1', since_days: 60, last_rounds: 10 });
    expect((env.detail as { how_counted: string }).how_counted).toContain('left out: 1 lay-up');
  });

  it('agrees with the Stats page over the same shots', async () => {
    const { aggregateApproachBuckets } = await import('@/lib/golf/leak-map-buckets');
    const many = Array.from({ length: 24 }, (_, i) => far(`m${i}`, [4, 5, 5][i % 3]!, 30 + i * 14, i % 4 === 0 ? { lie_after: 'green', miss_direction: null } : {}));
    const page = aggregateApproachBuckets(many.map((s) => ({ ...s, result: null, par: PARS[s.hole_id as keyof typeof PARS] })) as never, new Map()).find((b) => b.bucket_id === '175_plus')!;
    const env = await getProximityByBand(sb(ROUNDS, many, PARS), ctx, { player_id: 'p-1', bands: [[175, 300]], since_days: 60, last_rounds: 10 });
    const [band] = (env.detail as { bands: Array<{ shots: number; avg_left_ft: number; layups_left_out: number }> }).bands;
    expect(page.excluded_layups).toBeGreaterThan(0);
    expect([band!.shots, band!.avg_left_ft, band!.layups_left_out]).toEqual([page.sample_n, page.team_value, page.excluded_layups]);
  });
});

describe('the last N rounds are the rounds Stats counts', () => {
  const at = (id: string, round_id: string, left: number) => shot(id, 'approach', 120, left, { round_id });

  it('a team read takes each player’s own newest N, not the team’s newest N of anyone', async () => {
    // The three newest rounds of the team were posted as totals: by date alone, "the last 2" held no shot at all.
    const rounds = [
      round('b-3', 'p-2', '2026-12-10', {}, true), round('b-2', 'p-2', '2026-12-08', {}, true), round('b-1', 'p-2', '2026-12-01'),
      round('a-2', 'p-1', '2026-10-02'), round('a-1', 'p-1', '2026-10-01'), round('a-0', 'p-1', '2026-09-01'),
    ];
    const shots = [at('s1', 'a-2', 20), at('s2', 'a-1', 40), at('s0', 'a-0', 900), at('s3', 'b-1', 900)];
    const env = await getProximityByBand(sb(rounds, shots), ctx, { bands: [[50, 150]], since_days: 60, last_rounds: 2 });
    expect((env.detail as { bands: unknown[] }).bands).toEqual([{ from_yards: 50, to_yards: 150, shots: 2, missing_finish: 0, avg_left_ft: 30 }]);
    expect(env.summary).toContain('each player\'s last 2 rounds, 4 in all');
    expect(env.coverage).toBe('partial');
    expect(env.coverage_note).toBe('2 of these 4 rounds were posted as a total only and have no shots.');
  });

  it('practice stays out, and two rounds on one day go by when they were posted', async () => {
    const rounds = [
      round('early', 'p-1', '2026-10-02', { created_at: '2026-10-02T12:00:00Z' }), round('late', 'p-1', '2026-10-02', { created_at: '2026-10-02T21:00:00Z' }),
      round('range', 'p-1', '2026-10-09', { round_type: 'practice' }),
    ];
    const env = await getShotPattern(sb(rounds, [at('s1', 'early', 10), at('s2', 'late', 30), at('s3', 'range', 5)]), ctx, { player_id: 'p-1', since_days: 60, last_rounds: 1 });
    expect(figures(env)).toEqual({ shots_logged: 1, shots_inside_15ft: 0, shots_inside_25ft: 0 });
    expect(env.coverage).toBe('complete');
  });

  it('a failed read of the rounds is said as a failure, never as no shots', async () => {
    const q: Record<string, unknown> = { range: () => Promise.resolve({ data: null, error: { message: 'down' } }) };
    for (const k of ['select', 'in', 'eq', 'gte', 'order']) q[k] = () => q;
    const env = await getShotPattern({ from: () => q } as never, ctx, { player_id: 'p-1', since_days: 60, last_rounds: 5 });
    expect(env.coverage).toBe('unavailable');
  });
});
