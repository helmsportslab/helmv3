import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readWaves } from './read-waves';

/**
 * Team stats' reads (perf, 2026-10-01): how deep the loader goes, which rounds each shot read is asked for, and that the season's longest
 * putt is one row from the database. Figures and states are in stats-team.test.tsx.
 */

vi.mock('../lib/track-server', () => ({ chLogServer: vi.fn() }));
const tables = vi.hoisted(() => ({ current: {} as import('./supabase-fake').ChFakeTables, gate: undefined as ((t: string) => Promise<void>) | undefined }));
vi.mock('@/lib/supabase/server', async () => (await import('./supabase-fake')).fakeServer(tables));
vi.mock('@/lib/admin/rls-denial', () => ({ maybeCaptureRlsDenial: vi.fn() }));

import { loadTeamStats } from '../data/stats-team';
import { shotsAnswer } from '../data/__tests__/sg-shots-fake';
import { filterFor } from '../data/stats-filter';
import { SG_BASIS_UNKNOWN, sgPolicy } from '../data/stats-sg-mix';

// These tests pin figures and reads written for every stored strokes gained figure, so they run under `include`. The shipped policy
// (`exclude`, SC-07) and what it changes are pinned in src/clubhouse/data/__tests__/sg-mix.test.ts.
const SG_POLICY_SHIPPED = sgPolicy.estimated;
beforeEach(() => { sgPolicy.estimated = 'include'; });
afterEach(() => { sgPolicy.estimated = SG_POLICY_SHIPPED; });

type Filters = Array<[string, unknown[]]>;
const day = (n: number) => new Date(Date.now() - n * 86_400_000).toISOString().slice(0, 10);
const round = (i: number, player: string) => ({
  id: `${player}-r${i}`, player_id: player, round_date: day(i + 1), total_score: 74 + (i % 5), score_to_par: 2 + (i % 5), front_nine: 37, back_nine: 37 + (i % 5), holes_played: 18, status: 'completed',
  round_type: 'tournament', course_name: 'Pines', tees_played: 'White', total_putts: 31, total_gir: 10, total_gir_possible: 18, strokes_gained_total: 0.5,
});
// Sixteen rounds each: ten in the window, six before it (so there is a previous window), all this season.
const rounds = ['p1', 'p2'].flatMap((p) => Array.from({ length: 16 }, (_, i) => round(i, p)));
const inIds = (f: Filters) => f.find(([k, a]) => k === 'in' && a[0] === 'round_id')?.[1][1] as string[] | undefined;
const isLongest = (f: Filters) => f.some(([k, a]) => k === 'limit' && a[0] === 1);

function base(over: import('./supabase-fake').ChFakeTables = {}): import('./supabase-fake').ChFakeTables {
  return {
    golf_teams: { data: { name: 'Varsity', gender: 'men' } },
    golf_team_members: { data: [{ player: { id: 'p1', first_name: 'Ada', last_name: 'Lin' } }, { player: { id: 'p2', first_name: 'Bo', last_name: 'Fox' } }] },
    golf_rounds: { data: rounds },
    golf_round_stats_cache: { data: rounds.map((r) => ({ round_id: r.id, greens_hit: 10, greens_total: 18, total_putts: 31, scramble_attempts: 6, scrambles_converted: 3, birdies: 2, eagles: 0 })) },
    golf_pga_standards: { data: [{ metric_id: 'gir_pct', pga_tour_value: 67 }] },
    // Every round here was shot-tracked, as every round with strokes gained in production is: one read finds them all.
    golf_shots: shotsAnswer(rounds.map((r) => r.id)),
    ...over,
  };
}

afterEach(() => {
  tables.current = {};
  tables.gate = undefined;
});

describe('Team stats reads', () => {
  it('three round trips: the team and its players; the rounds and the Tour’s averages; then the round figures, both putt reads and the shot-tracked read together', async () => {
    const waves = readWaves();
    tables.gate = waves.gate;
    tables.current = base();
    const { result, waves: depth } = await waves.run(loadTeamStats({ teamId: 't1', window: 'last10', filter: filterFor('last10') }));
    // The team's zone (the season's turn, owner decision 9) is read in the first wave, beside the team.
    // So is its list of names that mean one course (RND-C23).
    expect(depth).toEqual([['golf_course_same_names', 'golf_team_members', 'golf_team_settings', 'golf_teams'], ['golf_pga_standards', 'golf_rounds'], ['golf_round_stats_cache', 'golf_shots', 'golf_shots', 'golf_shots']]);
    expect(result.roundCount).toBe(20);
    expect(result.sgMix).toEqual({ measured: 20, estimated: 0, estimatedCounted: true });
  });

  it('the ledger’s tournaments and calendar start with the round figures, as soon as the rounds are in: no fourth step', async () => {
    const waves = readWaves();
    tables.gate = waves.gate;
    tables.current = base();
    const { waves: depth } = await waves.run(loadTeamStats({ teamId: 't1', window: 'last10', filter: filterFor('last10'), ledger: true }));
    expect(depth).toHaveLength(3);
    expect(depth[2]).toEqual(expect.arrayContaining(['golf_round_stats_cache', 'golf_shots', 'golf_tournaments', 'golf_events']));
  });

  it('a course under two spellings: the filter finds both, and every shot read is asked for both (RND-C23)', async () => {
    // Every second round was typed "Pines GC"; the coach said it is Pines.
    const typed = rounds.map((r, i) => (i % 2 ? { ...r, course_name: 'Pines GC' } : r));
    const asked: string[][] = [];
    tables.current = base({
      golf_rounds: { data: typed },
      golf_course_same_names: { data: [{ from_key: 'n-pines%20gc', from_name: 'Pines GC', to_key: 'n-pines', to_name: 'Pines', same_course: true }] },
      golf_shots: (f) => {
        if (!isLongest(f)) asked.push(inIds(f) ?? []);
        return { data: [] };
      },
    });
    const stats = await loadTeamStats({ teamId: 't1', window: 'last10', filter: { ...filterFor('last10'), courses: ['Pines'] } });
    expect(stats.roundCount).toBe(20);
    expect(new Set(asked[0])).toEqual(new Set(typed.filter((r) => Number(r.id.split('-r')[1]) < 10).map((r) => r.id)));
  });

  it('which rounds were shot-tracked: the first shot of every hole of the window’s rounds, then only the rounds that did not reach the coverage floor', async () => {
    const asked: Array<{ ids: string[]; narrowed: boolean }> = [];
    const isMeasured = (f: Filters) => f.some(([k, a]) => k === 'select' && String(a[0]).includes('distance_to_hole_after'));
    // p2's two newest rounds have no shot rows: their strokes gained was estimated from the scorecard.
    const tracked = rounds.filter((r) => !(r.player_id === 'p2' && Number(r.id.split('-r')[1]) < 2)).map((r) => r.id);
    tables.current = base({
      golf_shots: (f) => {
        if (!isMeasured(f)) return { data: [] };
        const ids = inIds(f) ?? [];
        // S3 (stats audit 2026-12-02): coverage counts holes, so the first pass is the first shot of every hole (18 rows a round at most).
        asked.push({ ids, narrowed: f.some(([k, a]) => k === 'eq' && a[0] === 'shot_number' && a[1] === 1) && !f.some(([k, a]) => k === 'in' && a[0] === 'hole_number') });
        return { data: tracked.filter((id) => ids.includes(id)).flatMap((id) => Array.from({ length: 18 }, (_, i) => ({ round_id: id, hole_number: i + 1, distance_to_hole_after: 100, putt_made: null, result: null }))) };
      },
    });
    const stats = await loadTeamStats({ teamId: 't1', window: 'last10', filter: filterFor('last10') });
    // The window's twenty rounds, the first shot of each hole; then the two that had no such shot, every shot.
    expect(asked).toHaveLength(2);
    expect(asked[0]!.narrowed).toBe(true);
    expect(asked[0]!.ids).toHaveLength(20);
    expect(asked[1]!.narrowed).toBe(false);
    expect([...asked[1]!.ids].sort()).toEqual(['p2-r0', 'p2-r1']);
    expect(stats.sgMix).toEqual({ measured: 18, estimated: 2, estimatedCounted: true });
    // Each player's own split rides on the grid row; "with shots" is no longer said of rounds that had none.
    expect(stats.grid.find((g) => g.id === 'p1')!.sgMix).toEqual({ measured: 10, estimated: 0, estimatedCounted: true });
    expect(stats.grid.find((g) => g.id === 'p2')!.sgMix).toEqual({ measured: 8, estimated: 2, estimatedCounted: true });
    expect(stats.figures.find((x) => x.key === 'sg')!.context).not.toMatch(/with shots/);
  });

  it('the shot-tracked read failing leaves the page whole: every figure as it was, and says the strokes gained basis is unknown', async () => {
    const isMeasured = (f: Filters) => f.some(([k, a]) => k === 'select' && String(a[0]).includes('distance_to_hole_after'));
    tables.current = base({ golf_shots: (f) => (isMeasured(f) ? { error: { message: 'boom' } } : { data: [] }) });
    const stats = await loadTeamStats({ teamId: 't1', window: 'last10', filter: filterFor('last10') });
    // S2 (stats audit 2026-12-02): a failed read no longer passes silently; the figures stay and the basis is flagged unknown.
    expect(stats.sgMix).toEqual(SG_BASIS_UNKNOWN);
    expect(stats.team.sgMean).toBeCloseTo(0.5, 9);
    expect(stats.puttsError).toBe(false);
  });

  it('the bands read asks for the window’s rounds only, and the season’s longest putt for the season’s rounds', async () => {
    const asked: Array<{ ids: string[]; longest: boolean }> = [];
    tables.current = base({
      golf_shots: (f) => {
        asked.push({ ids: inIds(f) ?? [], longest: isLongest(f) });
        return { data: [] };
      },
    });
    const stats = await loadTeamStats({ teamId: 't1', window: 'last10', filter: filterFor('last10') });
    expect(stats.roundCount).toBe(20);
    const bands = asked.find((a) => !a.longest)!;
    const longest = asked.find((a) => a.longest)!;
    // The window is each player's newest ten; the previous six and the rest of the season are not asked for putts.
    expect(bands.ids).toHaveLength(20);
    expect(bands.ids.every((id) => Number(id.split('-r')[1]) < 10)).toBe(true);
    // The longest putt is the season's: every round with its holes this season.
    expect(longest.ids).toHaveLength(32);
  });

  it('the season’s longest putt made comes from the one row the database answers with (the longest, made, 0 to 120 feet)', async () => {
    const calls: Filters[] = [];
    tables.current = base({
      golf_shots: (f) => {
        calls.push(f);
        return isLongest(f) ? { data: [{ round_id: 'p2-r3', putt_distance_feet: 61.4, putt_made: true }] } : { data: [{ round_id: 'p1-r0', putt_distance_feet: 8, putt_made: true }] };
      },
    });
    const stats = await loadTeamStats({ teamId: 't1', window: 'last10', filter: filterFor('last10') });
    expect(stats.bests.find((b) => b.label === 'Longest putt made')).toMatchObject({ playerId: 'p2', name: 'Bo Fox', value: '61 ft' });
    const query = calls.find(isLongest)!;
    expect(query).toEqual(
      expect.arrayContaining([
        ['eq', ['putt_made', true]],
        ['gte', ['putt_distance_feet', 0]],
        ['lte', ['putt_distance_feet', 120]],
        ['order', ['putt_distance_feet', { ascending: false }]],
        ['limit', [1]],
      ]),
    );
    // The bands are the window's putts only: the 8-footer is on a window round, and the 61-footer is not counted in them.
    expect(stats.putting?.putts).toBe(1);
  });

  it('a season of more than 200 rounds is asked for in chunks of 200 (the URL stays short), and the longest is the longest across the chunks', async () => {
    const asked: number[] = [];
    // One chunk answers 40 ft, another 75 ft, another 61 ft: the 75 is the season's.
    const feetByChunk = [40, 75, 61];
    const chain = (ids: string[]) => {
      const n = asked.push(ids.length);
      const feet = feetByChunk[n - 1] ?? 0;
      const q: Record<string, unknown> = {};
      for (const m of ['select', 'in', 'eq', 'gte', 'lte', 'order', 'limit']) q[m] = () => q;
      q.then = (ok: (v: unknown) => unknown) => Promise.resolve({ data: [{ round_id: `r-${n}`, putt_distance_feet: feet, putt_made: true }], error: null }).then(ok);
      return q;
    };
    const supabase = { from: () => ({ select: () => ({ in: (_c: string, ids: string[]) => chain(ids) }) }) };
    const { loadLongestPutt } = await import('../data/stats-common');
    const res = await loadLongestPutt(supabase as never, Array.from({ length: 450 }, (_, i) => `round-${i}`));
    expect(asked.sort((a, b) => b - a)).toEqual([200, 200, 50]);
    expect(res).toEqual({ longest: { roundId: 'r-2', feet: 75, made: true }, error: false });
  });

  it('a tie in the longest putt goes to the lowest round id, whichever chunk answers first (the rule is stated on loadLongestPutt)', async () => {
    const { loadLongestPutt } = await import('../data/stats-common');
    const rounds = Array.from({ length: 450 }, (_, i) => `round-${i}`);
    // Three chunks (450 rounds) each answer 75 ft, from rounds r-3, r-1 and r-2.
    const run = async (answers: Array<{ id: string; feet: number }>) => {
      let n = 0;
      const chain = () => {
        const a = answers[n++]!;
        const q: Record<string, unknown> = {};
        for (const m of ['select', 'in', 'eq', 'gte', 'lte', 'order', 'limit']) q[m] = () => q;
        q.then = (ok: (v: unknown) => unknown) => Promise.resolve({ data: [{ round_id: a.id, putt_distance_feet: a.feet, putt_made: true }], error: null }).then(ok);
        return q;
      };
      const supabase = { from: () => ({ select: () => ({ in: chain }) }) };
      return (await loadLongestPutt(supabase as never, rounds)).longest;
    };
    const tied = [
      { id: 'r-3', feet: 75 },
      { id: 'r-1', feet: 75 },
      { id: 'r-2', feet: 75 },
    ];
    expect(await run(tied)).toEqual({ roundId: 'r-1', feet: 75, made: true });
    expect(await run([...tied].reverse())).toEqual({ roundId: 'r-1', feet: 75, made: true });
    // A longer putt beats the lower id.
    expect(await run([...tied.slice(0, 2), { id: 'r-9', feet: 80 }])).toEqual({ roundId: 'r-9', feet: 80, made: true });
  });

  it('a longest-putt read that fails leaves the best out and is logged; the putting card and the rest of the page are unaffected', async () => {
    tables.current = base({ golf_shots: (f) => (isLongest(f) ? { error: { message: 'boom' } } : { data: [{ round_id: 'p1-r0', putt_distance_feet: 8, putt_made: true }] }) });
    const stats = await loadTeamStats({ teamId: 't1', window: 'last10', filter: filterFor('last10') });
    expect(stats.bests.some((b) => b.label === 'Longest putt made')).toBe(false);
    expect(stats.bests.some((b) => b.label === 'Low round')).toBe(true);
    expect(stats.puttsError).toBe(false);
    expect(stats.putting?.putts).toBe(1);
  });

  it('a putt read that fails flags the putting card, as before', async () => {
    tables.current = base({ golf_shots: (f) => (isLongest(f) ? { data: [] } : { error: { message: 'boom' } }) });
    const stats = await loadTeamStats({ teamId: 't1', window: 'last10', filter: filterFor('last10') });
    expect(stats.puttsError).toBe(true);
    expect(stats.putting).toBeNull();
  });
});
