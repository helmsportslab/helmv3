/**
 * Ask's distance-band read, captured against the failure behind "efficiency scores and proximity within 150 yards" (CoachHelm Ask
 * handoff, section 1). Synthetic golfer, synthetic ids: nothing here is a real row.
 *
 * These were captured first as `it.fails` (they failed against the old read) and now hold: `getProximityByBand` reads the rounds it
 * is given (`round_ids`, or the newest `last_rounds`) before any calendar window, drops standalone penalty rows, gives each band its
 * top yardage (and the bottom only for the first of a run), and reports swings with no finish as `missing_finish` instead of
 * counting them in the sample behind the mean.
 */
import { describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

import type { CoachChatContext } from '../context';
import { getProximityByBand, type ShotRow } from '../shot-reads';
import { fakeSupabase, type FakeCall } from '../../verdicts/__tests__/fake-supabase';

const DAY = 86_400_000;
const dayStr = (daysAgo: number) => new Date(Date.now() - daysAgo * DAY).toISOString().slice(0, 10);

const PLAYER = 'syn-player-1';
const ctx = { team_id: 'syn-team', team_name: 'Synthetic University', roster: [{ id: PLAYER, name: 'Synthetic Golfer' }] } as unknown as CoachChatContext;

/** Ten completed tournament rounds, newest first. Only the first three fall inside the default 60 days. */
const ROUND_AGES = [10, 25, 40, 70, 85, 100, 115, 130, 145, 160];
const ROUNDS = ROUND_AGES.map((age, i) => ({
  id: `syn-r${i + 1}`, round_date: dayStr(age), course_name: 'Synthetic CC', player_id: PLAYER,
  created_at: `${dayStr(age)}T20:00:00Z`, round_type: 'tournament', holes_played: 18, total_score: 74, score_to_par: 2, front_nine: 37, back_nine: 37, total_putts: 31, strokes_gained_total: null,
}));
const ids = (n: number) => ROUNDS.slice(0, n).map((r) => r.id);

let seq = 0;
/** A swing that starts `fromYd` yards out and leaves `leftFt` feet (null: the finish was never logged). */
const swing = (round: string, fromYd: number, leftFt: number | null, extra: Partial<ShotRow> = {}): ShotRow => ({
  id: `syn-s${++seq}`,
  round_id: round,
  hole_id: `${round}-h1`,
  miss_direction: null,
  distance_to_hole_before: fromYd,
  distance_unit_before: 'yards',
  distance_to_hole_after: leftFt,
  distance_unit_after: 'feet',
  lie_before: 'fairway',
  lie_after: null,
  club_type: 'wedge',
  is_penalty: false,
  putt_distance_feet: null,
  putt_made: null,
  ...extra,
});
/** A standalone penalty entry: it carries the previous swing's distances and is not a physical shot. */
const penalty = (round: string, fromYd: number, leftFt: number): ShotRow => swing(round, fromYd, leftFt, { is_penalty: true });

function clientFor(shots: ShotRow[]) {
  return fakeSupabase((call: FakeCall) => {
    if (call.table === 'golf_rounds') {
      const arg = (m: string) => call.steps.find(([x]) => x === m)?.[1];
      const since = arg('gte')?.[1] as string | undefined;
      const [column, named] = (arg('in') ?? []) as [('id' | 'player_id')?, string[]?];
      const page = arg('range') as [number, number] | undefined;
      const picked = ROUNDS.filter((r) => (!since || r.round_date >= since) && (!column || !named || named.includes(r[column]))).sort((a, b) => b.round_date.localeCompare(a.round_date));
      return { data: page ? picked.slice(page[0], page[1] + 1) : picked, error: null };
    }
    const inIds = (call.steps.find(([m]) => m === 'in')?.[1][1] as string[] | undefined) ?? [];
    const range = call.steps.find(([m]) => m === 'range')?.[1] as [number, number] | undefined;
    const rows = shots.filter((s) => inIds.includes(s.round_id as string));
    return { data: range ? rows.slice(range[0], range[1] + 1) : rows, error: null };
  });
}

type Band = { from_yards: number; to_yards: number; shots: number; avg_left_ft: number | null; missing_finish?: number };
const run = async (shots: ShotRow[], input: Record<string, unknown>) => {
  const env = await getProximityByBand(clientFor(shots).client as never, ctx, { player_id: PLAYER, since_days: 60, ...input } as never);
  const detail = (env.detail ?? {}) as { bands?: Band[]; rounds?: number };
  return { env, rows: detail.bands ?? [], rounds: detail.rounds };
};

const BAND_50_100: Array<[number, number]> = [[50, 100]];

describe('a penalty row is not a swing (the October 19 hole)', () => {
  // Round 1, one hole: the 50-yard swing leaves 150 ft, a penalty row repeats it, the next swing leaves 60 ft.
  const hole = [swing('syn-r1', 50, 150), penalty('syn-r1', 50, 150), swing('syn-r1', 50, 60)];
  const rest = [swing('syn-r2', 80, 20), swing('syn-r3', 90, 30), swing('syn-r3', 70, null)];

  it('counts the two physical swings from that hole, not three rows', async () => {
    const { rows } = await run([...hole, ...rest], { bands: BAND_50_100 });
    // Physical attempts with a finish: 150, 60, 20, 30 -> 4 shots, mean 65.0 ft. Today the penalty row makes it 6 rows and 82.0 ft.
    expect(rows[0]).toMatchObject({ shots: 4, avg_left_ft: 65 });
  });

  it('metamorphic: adding a standalone penalty row changes nothing about the attempts or the mean', async () => {
    const without = await run([hole[0]!, hole[2]!, ...rest], { bands: BAND_50_100 });
    const withRow = await run([...hole, ...rest], { bands: BAND_50_100 });
    expect(withRow.rows[0]).toEqual(without.rows[0]);
  });
});

describe('a count is the sample behind its average', () => {
  const shots = [swing('syn-r1', 60, 30), swing('syn-r1', 70, 50), swing('syn-r2', 80, null)];

  it('says how many swings had no finish instead of counting them in the sample', async () => {
    const { rows } = await run(shots, { bands: BAND_50_100 });
    // Two finishes are averaged (40.0 ft); the third has none. Today `shots` says 3 while the mean uses 2.
    expect(rows[0]).toMatchObject({ shots: 2, avg_left_ft: 40, missing_finish: 1 });
  });
});

describe('band edges belong to exactly one band, and the top of the range is included', () => {
  const two: Array<[number, number]> = [[50, 100], [100, 150]];

  it('a swing that starts at exactly 150 yards is in the 100–150 band', async () => {
    const { rows } = await run([swing('syn-r1', 150, 30)], { bands: two });
    expect(rows[1]).toMatchObject({ shots: 1, avg_left_ft: 30 });
  });

  it('a swing at exactly 100 yards is counted once, in the lower band', async () => {
    const { rows } = await run([swing('syn-r1', 100, 30)], { bands: two });
    expect([rows[0]?.shots, rows[1]?.shots]).toEqual([1, 0]);
  });

  it('a swing at exactly 50 yards is in the first band (already true)', async () => {
    const { rows } = await run([swing('syn-r1', 50, 30)], { bands: two });
    expect(rows[0]).toMatchObject({ shots: 1, avg_left_ft: 30 });
  });
});

describe('one authorized set of rounds', () => {
  const everyRound = ROUNDS.map((r) => swing(r.id, 80, 25));

  it('without a round scope the calendar window still applies: three of the ten rounds', async () => {
    const { rounds, rows } = await run(everyRound, { bands: BAND_50_100 });
    expect(rounds).toBe(3);
    expect(rows[0]?.shots).toBe(3);
  });

  it('reads the newest N rounds when asked for the last N, whatever the calendar says', async () => {
    const { rounds, rows } = await run(everyRound, { bands: BAND_50_100, last_rounds: 10 });
    expect(rounds).toBe(10);
    expect(rows[0]?.shots).toBe(10);
  });

  it('a smaller N takes the newest rounds only', async () => {
    const newestFirst = [swing('syn-r1', 80, 10), swing('syn-r2', 80, 20), swing('syn-r10', 80, 900)];
    const { rounds, rows } = await run(newestFirst, { bands: BAND_50_100, last_rounds: 2 });
    expect(rounds).toBe(2);
    expect(rows[0]).toMatchObject({ shots: 2, avg_left_ft: 15 });
  });

  it('reads exactly the rounds it is given, whatever the calendar says', async () => {
    const { rounds, rows } = await run(everyRound, { bands: BAND_50_100, round_ids: ids(10) });
    expect(rounds).toBe(10);
    expect(rows[0]?.shots).toBe(10);
  });
});

describe('zero data (already true)', () => {
  it('reports an empty result with no figures, not a zero', async () => {
    const { env, rows } = await run([], { bands: BAND_50_100 });
    expect(env.coverage).toBe('empty');
    expect(env.measurements).toEqual([]);
    expect(rows[0]).toMatchObject({ shots: 0, avg_left_ft: null });
  });
});
