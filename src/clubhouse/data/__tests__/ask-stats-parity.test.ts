import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));
vi.mock('../../lib/track-server', () => ({ chLogServer: vi.fn() }));
vi.mock('@/lib/supabase/server', () => ({ createClient: vi.fn() }));
vi.mock('@/lib/server-error-logger', () => ({ logServerError: vi.fn() }));
vi.mock('@/lib/error-logging', () => ({ logError: vi.fn() }));

import type { ToolContext, ToolResult } from '@/lib/coachhelm/v3/chat/engine/tool';
import { getShots } from '@/lib/coachhelm/v3/chat/readers-direct';
import type { Condition } from '@/lib/coachhelm/v3/chat/work-out/compute';
import { workOutStat, type WorkOutInput } from '@/lib/coachhelm/v3/chat/work-out/tool';
import { generateDemoTeam } from '@/lib/golf/demo/generate';
import { calculateStatsFromShots, type HoleInfo, type RawShot, type RoundInfo } from '@/lib/utils/golf-stats-calculator-shots';
import { hasHoleScores } from '../round-scope';
import { countsForScoring, loadSeasonRounds, type ChRound } from '../season';
import { bandPutts, loadPuttsPaged, PUTT_BANDS, roundsInFilter } from '../stats-common';
import { approachBands, loadApproachShots } from '../stats-detail';
import { filterFor } from '../stats-filter';

/**
 * Ask's own shot tools against the Stats page, figure by figure, for every player of a generated season. Both sides run for real: the
 * Stats page's loaders and calculator over one side, `get_shots` and `work_out_stat` as the model calls them over the other.
 *
 * Owner, 22 Dec 2026: "Wouldn't fixing the root of the ask problem be advantageous rather than keeping fixing the little stuff?" The two
 * sides each had their own idea of what an approach is, and over production's shots from 125 to 175 yards that was 46 feet against 34.
 * A figure that starts to be worked out a second way fails here, before a coach is given two answers to one question.
 */

const TEAM = '11111111-1111-4111-8111-111111111111';
const NOW = new Date('2026-12-21T17:00:00Z');
type Rec = Record<string, unknown>;

/** The generated season, with the awkward shots a real log has: topped shots, yardages on a band's edge, a finish that cannot be right. */
function season(): { rounds: Rec[]; holes: Rec[]; shots: Rec[]; roster: Array<{ id: string; name: string }> } {
  const demo = generateDemoTeam({ teamId: TEAM, today: '2026-12-21', timeZone: 'America/New_York', coachUserId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1', coachId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2' });
  const holes = demo.tables.golf_holes as Rec[];
  const par = new Map(holes.map((h) => [h.id, h.par]));
  let n = 0;
  const shots = (demo.tables.golf_shots as Rec[]).map((s): Rec => {
    const row = { ...s, golf_holes: { par: par.get(s.hole_id) } };
    if (s.shot_type !== 'approach') return row;
    n += 1;
    const from = Number(s.distance_to_hole_before);
    if (n % 23 === 0) return { ...row, result: 'rough', lie_after: 'rough', miss_direction: 'short', distance_to_hole_after: Math.round(from * 0.8), distance_unit_after: 'yards' };
    if (n % 19 === 0) return { ...row, distance_to_hole_before: n % 2 ? 125 : 175 };
    if (n % 211 === 0) return { ...row, result: 'green', lie_after: 'green', distance_to_hole_after: 390, distance_unit_after: 'feet' };
    return row;
  });
  const withRounds = new Set((demo.tables.golf_rounds as Rec[]).map((r) => r.player_id));
  const roster = (demo.tables.golf_players as Rec[]).filter((p) => withRounds.has(p.id)).map((p) => ({ id: String(p.id), name: `${p.first_name} ${p.last_name}` }));
  return { rounds: demo.tables.golf_rounds as Rec[], holes, shots, roster };
}

/** The reads both sides make, over those rows: filters applied, pages cut, a round's rows found by its id. */
function database(tables: Record<string, Rec[]>) {
  const byRound = new Map(['golf_holes', 'golf_shots'].map((t) => [t, Map.groupBy(tables[t]!, (r) => r.round_id)] as const));
  return {
    rpc: () => Promise.resolve({ data: 1, error: null }),
    from: (table: string) => {
      let rows: Rec[] = tables[table] ?? [];
      const keep = (test: (r: Rec) => boolean) => ((rows = rows.filter(test)), q);
      const q: Rec = {
        select: () => q,
        order: () => q,
        limit: () => q,
        eq: (c: string, v: unknown) => keep((r) => r[c] === v),
        gte: (c: string, v: string) => keep((r) => String(r[c]) >= v),
        lte: (c: string, v: string) => keep((r) => String(r[c]) <= v),
        not: (c: string) => keep((r) => r[c] !== null && r[c] !== undefined),
        in: (c: string, v: unknown[]) => {
          const found = c === 'round_id' && byRound.get(table);
          if (!found) return keep((r) => v.includes(r[c]));
          rows = v.flatMap((id) => found.get(id) ?? []);
          return q;
        },
        range: (a: number, b: number) => Promise.resolve({ data: rows.slice(a, b + 1), error: null }),
        then: (ok: (v: unknown) => unknown) => Promise.resolve({ data: rows, error: null }).then(ok),
      };
      return q;
    },
  };
}

const world = season();
const sb = database({ golf_rounds: world.rounds, golf_holes: world.holes, golf_shots: world.shots });
const ctx = { sb, who: { team_id: TEAM, team_name: 'Finley University', timezone: 'America/New_York', gender: 'mens', coach_id: 'c1', roster: world.roster }, conversationId: 'x', surface: 'ask', loaders: {}, signal: new AbortController().signal, reads: new Map() } as unknown as ToolContext;
const PLAYERS = world.roster.map((p) => [p.name, p.id] as const);

beforeAll(() => void vi.useFakeTimers({ now: NOW, toFake: ['Date'] }));
afterAll(() => void vi.useRealTimers());

/** The player's last ten rounds as the Stats page picks them, those with their holes. */
async function lastTen(playerId: string): Promise<ChRound[]> {
  const { rounds, error } = await loadSeasonRounds(sb as never, [playerId], { surface: 'test', since: '2025-12-21' });
  expect(error).toBe(false);
  return roundsInFilter(rounds.filter(countsForScoring), filterFor('last10'), '2026-08-01').filter(hasHoleScores);
}
/** `work_out_stat` as the model calls it, over the same ten rounds: the figure and what it rests on. */
async function worked(playerId: string, over: Partial<Omit<WorkOutInput, 'where'>> & { where?: Condition[] }): Promise<{ value: number | null; n: number; made: number | null }> {
  const r: ToolResult = await workOutStat.run(ctx, workOutStat.input.parse({ name: 'Parity', of: 'shots', measure: 'rate', window: 'last10', player_ids: [playerId], ...over }) as WorkOutInput);
  const m = r.measurements[0];
  return m ? { value: m.value, n: m.sample_size, made: over.measure === undefined || over.measure === 'rate' ? Math.round(((m.value ?? 0) / 100) * m.sample_size) : null } : { value: null, n: 0, made: null };
}
const is = (field: string, value: string | number | boolean): Condition => ({ field, op: 'eq', value });
const from = (field: string, op: Condition['op'], value: number): Condition => ({ field, op, value });

describe('the season both sides read has what a real log has', () => {
  it('lay-ups, topped shots, shots on a band\'s edge and entries that cannot be right', () => {
    const approaches = world.shots.filter((s) => s.shot_type === 'approach');
    expect(world.roster.length).toBeGreaterThan(5);
    expect(approaches.length).toBeGreaterThan(3000);
    expect(approaches.filter((s) => [125, 175].includes(Number(s.distance_to_hole_before))).length).toBeGreaterThan(50);
    expect(approaches.filter((s) => s.lie_after === 'green' && s.distance_to_hole_after === 390).length).toBeGreaterThan(5);
  });
});

describe.each(PLAYERS)('%s: Ask and the Stats page give one answer', (_name, playerId) => {
  it('approach proximity in the page\'s three bands, from get_shots and from work_out_stat, and greens hit from them', async () => {
    const page = approachBands((await loadApproachShots(sb as never, (await lastTen(playerId)).map((r) => r.id))).rows, new Map());
    const shots = await getShots.run(ctx, getShots.input.parse({ player_id: playerId, bands: [[50, 125], [125, 175], [175, 300]], last_rounds: 10 }));
    const ids = ['approach_proximity_50_125ft', 'approach_proximity_125_175ft', 'approach_proximity_175_plus_ft'];
    const edges: Condition[][] = [[from('from_yards', 'gte', 50), from('from_yards', 'lt', 125)], [from('from_yards', 'gte', 125), from('from_yards', 'lt', 175)], [from('from_yards', 'gte', 175)]];
    for (const [i, band] of page.entries()) {
      expect(band.shots, band.label).toBeGreaterThan(0);
      const mine = shots.measurements.find((m) => m.metric_id === ids[i]);
      expect(mine?.sample_size, `get_shots, ${band.label}`).toBe(band.shots);
      const left = await worked(playerId, { measure: 'average', field: 'left_feet', where: [is('at_green', 'yes'), ...edges[i]!] });
      expect(left.n, `work_out_stat, ${band.label}`).toBe(band.shots);
      const hit = await worked(playerId, { where: [is('at_green', 'yes'), ...edges[i]!], made: [is('on_green', 'yes')] });
      // The page shows no average under its floor of ten; the two tools still agree with each other there.
      if (band.value === null) expect(left.value).toBeCloseTo(mine!.value!, 0);
      else {
        expect(mine!.value, `get_shots, ${band.label}`).toBe(band.value);
        expect(Math.abs(left.value! - band.value), `work_out_stat, ${band.label}`).toBeLessThanOrEqual(0.056);
        // A shot entered as on the green 390 feet away is out of the page's rate; the tool has it as a green hit with no distance.
        // Those shots, and nothing else, are the difference.
        const impossible = hit.n - band.shots;
        const pageHits = Math.round((band.greenHitPct! / 100) * band.shots);
        expect(impossible, `impossible shots, ${band.label}`).toBeGreaterThanOrEqual(0);
        expect(impossible, `impossible shots, ${band.label}`).toBeLessThanOrEqual(2);
        expect(Math.abs(hit.value! - ((pageHits + impossible) / (band.shots + impossible)) * 100), `greens hit, ${band.label}`).toBeLessThanOrEqual(0.056);
      }
    }
  });

  it('make rate in the page\'s six putting bands', async () => {
    const { rows } = await loadPuttsPaged(sb as never, (await lastTen(playerId)).map((r) => r.id));
    const page = bandPutts(rows, new Map());
    const edges = [[0, 3], [3, 5], [5, 10], [10, 15], [15, 25], [25, 999]] as const;
    expect(page).toHaveLength(PUTT_BANDS.length);
    for (const [lo, hi] of edges.slice(edges.length - page.length)) {
      const band = page[edges.slice(edges.length - page.length).findIndex(([x]) => x === lo)]!;
      const mine = await worked(playerId, { where: [is('type', 'putt'), ...(lo ? [from('from_feet', 'gt', lo)] : []), from('from_feet', 'lte', hi)], made: [is('holed', 'yes')] });
      expect([mine.n, mine.made], band.label).toEqual([band.attempts, band.made]);
    }
  });

  it('greens, fairways, scrambling, sand saves, three-putts, putts and greens by lie, over the holes', async () => {
    const ids = new Set((await lastTen(playerId)).map((r) => r.id));
    const pick = <T>(rows: Rec[], key: string) => rows.filter((r) => ids.has(r[key] as string)) as unknown as T[];
    const page = calculateStatsFromShots(pick<RawShot>(world.shots, 'round_id'), pick<HoleInfo>(world.holes, 'round_id'), pick<RoundInfo>(world.rounds, 'id'));
    const holes = (over: Parameters<typeof worked>[1]) => worked(playerId, { of: 'holes', ...over });
    const near = (mine: number | null, theirs: number | null, what: string) => expect(Math.abs((mine ?? 0) - (theirs ?? 0)), `${what}: ${mine} against ${theirs}`).toBeLessThanOrEqual(0.051);
    near((await holes({ made: [is('green_hit', 'yes')] })).value, page.girPercentage, 'greens');
    near((await holes({ made: [is('fairway_hit', 'yes')] })).value, page.fairwayPercentage, 'fairways');
    const saves = await holes({ where: [is('scramble_chance', 'yes')], made: [is('scramble_made', 'yes')] });
    expect([saves.made, saves.n], 'scrambling').toEqual([page.scramblesMade, page.scrambleAttempts]);
    expect((await holes({ measure: 'count', where: [is('three_putt', 'yes')] })).value, 'three-putts').toBe(page.threePuttsTotal);
    near((await holes({ measure: 'total', field: 'putts', per_18: true })).value, page.puttsPerRound, 'putts a round');
    for (const [lie, pct, of] of [['fairway', page.girPctFromFairway, page.girCountFromFairway], ['rough', page.girPctFromRough, page.girCountFromRough]] as const) {
      const mine = await holes({ where: [is('approach_lie', lie)], made: [is('approach_on_green', 'yes')] });
      expect(mine.n, `greens from the ${lie}`).toBe(of);
      near(mine.value, pct, `greens from the ${lie}`);
    }
  });
});
