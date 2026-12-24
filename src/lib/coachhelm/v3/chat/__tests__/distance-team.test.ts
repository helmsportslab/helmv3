import { describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

import { g1HoleInfos, g1RawShots, G1_ID, GOLDEN_ROUND_INFOS } from '@/clubhouse/__tests__/stats-golden.fixtures';
import { calculateStatsFromShots } from '@/lib/utils/golf-stats-calculator-shots';
import type { CoachChatContext } from '../context';
import { distanceInfluenceOf, withinPlayers } from '../distance-influence';
import { poolDistance, shotsIn } from '../distance-pool';
import { DISTANCE_BANDS, distanceReportOf } from '../distance-report';
import { seasonChangeLines, seasonChangesOf } from '../distance-seasons';
import type { PlayerChatContext, ReadTool, ToolContext, ToolResult } from '../engine/tool';
import { toolsFor } from '../registry';
import type { DistanceStats, PlayerStatsScreen, ScreenLoaders, TeamDistancePart } from '../screen-loaders';
import { lastSeasonDays } from '../stats-scope';
import { person, pgrst } from './pgrst-double';

/**
 * "What is the team's strokes-to-finish by distance, and how does it compare with last season?" The pool adds the Stats calculator's own
 * cells, so it is held against one run of that calculator over everyone's shots. Synthetic shots and players only.
 */

const ELI = '00000000-0000-4000-8000-000000000001';
const MAYA = '00000000-0000-4000-8000-000000000002';
const NOAH = '00000000-0000-4000-8000-000000000003';
const TZ = 'America/New_York';

describe('poolDistance is the calculator over everyone\u2019s shots', () => {
  const infoA = GOLDEN_ROUND_INFOS.find((r) => r.id === G1_ID)!;
  const infoB = { ...infoA, id: 'round-b', course_name: 'Other Course' };
  const holesA = g1HoleInfos({ stored: true });
  const holesB = holesA.map((h) => ({ ...h, id: `b-${h.hole_number}`, round_id: 'round-b' }));
  const shotsA = g1RawShots();
  // A second player: the same round from ten yards closer, with every fairway lie a rough one, so the two fill different cells.
  const shotsB = shotsA.map((s) => ({ ...s, id: `b-${s.id}`, round_id: 'round-b', hole_id: `round-b-h${s.hole_number}`, lie_before: s.lie_before === 'fairway' ? 'rough' : s.lie_before, distance_to_hole_before: s.distance_unit_before === 'yards' && s.shot_type !== 'tee' && (s.distance_to_hole_before ?? 0) > 60 ? (s.distance_to_hole_before as number) - 10 : s.distance_to_hole_before }));
  const a = calculateStatsFromShots(shotsA, holesA, [infoA]);
  const b = calculateStatsFromShots(shotsB, holesB, [infoB]);
  const both = calculateStatsFromShots([...shotsA, ...shotsB], [...holesA, ...holesB], [infoA, infoB]);

  it('every average and every count of the table is the same one', () => {
    const pooled = distanceReportOf(poolDistance([a, b]));
    expect(shotsIn(both).approaches).toBeGreaterThan(shotsIn(a).approaches);
    expect(shotsIn(both).short_game).toBeGreaterThan(0);
    expect(distanceReportOf(a)).not.toEqual(distanceReportOf(b));
    expect(pooled).toEqual(distanceReportOf(both));
  });

  it('the verdicts and the holes behind a cell come out the same too', () => {
    const pooled = poolDistance([a, b]);
    expect(distanceInfluenceOf(pooled)).toEqual(distanceInfluenceOf(both));
    for (const band of DISTANCE_BANDS) for (const lie of ['fairway', 'rough', 'sand'] as const) {
      const sort = (xs: ReadonlyArray<{ r: string; h: number; s: number }> | undefined) => [...(xs ?? [])].sort((x, y) => x.r.localeCompare(y.r) || x.h - y.h);
      expect(sort(pooled.approachCellHoles?.[band.key]?.[lie])).toEqual(sort(both.approachCellHoles?.[band.key]?.[lie]));
    }
  });

  it('nobody\u2019s shots is an empty table, not zeros', () => {
    expect(distanceReportOf(poolDistance([])).rows.every((r) => r.strokes.fairway.value === null && r.strokes.fairway.n === 0)).toBe(true);
  });
});

// ── Synthetic cells, built from their values exactly as the calculator builds them ──
type Vals = readonly number[];
const cell = (v: Vals) => (v.length ? { n: v.length, sum: v.reduce((t, x) => t + x, 0), ss: v.reduce((t, x) => t + x * x, 0), min: Math.min(...v), max: Math.max(...v) } : { n: 0, sum: 0 });
const mean = (v: Vals) => (v.length ? Math.round((v.reduce((t, x) => t + x, 0) / v.length) * 100) / 100 : null);
const spread = (at: number, n: number): number[] => Array.from({ length: n }, (_, i) => at + [0, 0.1, -0.1][i % 3]!);
/** One player's 125 to 150 yard row, with the holes behind it. */
const table = (over: { fairway?: Vals; rough?: Vals; feet?: Vals; short?: Vals }, round = 'round-1'): DistanceStats => ({
  approachEff125_150: { fairway: mean(over.fairway ?? []), rough: mean(over.rough ?? []), sand: null },
  approachProx125_150: mean(over.feet ?? []),
  approachCells: { '125_150': { fairway: cell(over.fairway ?? []), rough: cell(over.rough ?? []), sand: cell([]), greenHit: cell(over.feet ?? []) } },
  approachCellHoles: { '125_150': { fairway: (over.fairway ?? []).map((s, i) => ({ r: round, h: i + 1, s })), rough: (over.rough ?? []).map((s, i) => ({ r: round, h: i + 1, s })), sand: [] } },
  approachCellRounds: { [round]: { date: '2026-10-02', course: 'Pine Hill' } },
  atgEffByDistanceLie: { '20_30': { fairway: mean(over.short ?? []), rough: null, sand: null } },
  atgCells: { '20_30': { fairway: { n: over.short?.length ?? 0, sum: (over.short ?? []).reduce((t, x) => t + x, 0) }, rough: { n: 0, sum: 0 }, sand: { n: 0, sum: 0 } } },
}) as DistanceStats;

describe('seasonChangesOf: this season against last, and how much each change can bear', () => {
  const only = (now: DistanceStats, last: DistanceStats, players?: Parameters<typeof seasonChangesOf>[2]) => seasonChangesOf(now, last, players).cells[0]!;

  it('a clear change that every check holds up is steady, and is the two shown averages apart', () => {
    const c = only(table({ fairway: spread(2.8, 12) }), table({ fairway: spread(3.1, 12) }));
    expect(c).toMatchObject({ area: 'approach', band: '>125–150', lie: 'fairway', this_season: 2.8, last_season: 3.1, n_this: 12, n_last: 12, change: -0.3, verdict: 'steady', reasons: [] });
    expect(c.range95!.high).toBeLessThan(0);
  });

  it('a range with zero in it is tentative; under five shots in either season is thin', () => {
    expect(only(table({ fairway: [2, 4, 3, 5, 2, 4] }), table({ fairway: [3, 4, 2, 5, 3, 4] }))).toMatchObject({ verdict: 'tentative', reasons: expect.arrayContaining(['the range includes zero']) });
    expect(only(table({ fairway: spread(2.8, 12) }), table({ fairway: spread(3.1, 4) })).verdict).toBe('thin');
  });

  it('one blow-up shot is not a worse season', () => {
    const c = only(table({ fairway: [...spread(3, 11), 9] }), table({ fairway: spread(3, 12) }));
    expect(c.verdict).toBe('tentative');
    expect(c.reasons.join(' ')).toMatch(/without one shot the change is gone|one shot is more than half of the change/);
  });

  it('a change that is only who hit the shots is not a change: each player is the same in both seasons', () => {
    // Eli at 2.8 and Noah at 3.4 both seasons; Noah hit most of them last season and Eli most of them now.
    const eli = { now: table({ fairway: spread(2.8, 18) }), last: table({ fairway: spread(2.8, 6) }) };
    const noah = { now: table({ fairway: spread(3.4, 6) }), last: table({ fairway: spread(3.4, 18) }) };
    const c = only(poolDistance([eli.now, noah.now]), poolDistance([eli.last, noah.last]), [eli, noah]);
    expect(c.change).toBe(-0.3);
    expect(c.same_players).toEqual({ diff: 0, players: 2 });
    expect(c).toMatchObject({ verdict: 'tentative', reasons: expect.arrayContaining([expect.stringMatching(/inside each player the change is gone|which players hit the shots/)]) });
  });

  it('a short-game cell keeps no spread, so its change is never called steady', () => {
    const c = seasonChangesOf(table({ short: spread(2.4, 12) }), table({ short: spread(2.9, 12) })).cells.find((x) => x.area === 'around_green')!;
    expect(c).toMatchObject({ change: -0.5, range95: null, verdict: 'tentative', reasons: ['the page keeps no spread for this cell, so chance is not ruled out'] });
  });

  it('says what it could not compare instead of leaving it out', () => {
    const lines = seasonChangeLines(seasonChangesOf(table({ fairway: spread(3, 12), rough: spread(3.4, 6) }), table({ fairway: spread(3, 3) })));
    expect(lines[0]).toBe('This season against last season: no cell has enough shots in both seasons to compare.');
    expect(lines.join('\n')).toContain('1 more cell has fewer than 5 shots in one of the seasons, too few to compare.');
    expect(lines.join('\n')).toContain('1 cell has shots in only one of the seasons.');
  });
});

describe('a lie\u2019s cost on a pooled team is checked inside each player', () => {
  it('a weaker player who is always in the rough is not the rough', () => {
    const eli = table({ fairway: spread(2.8, 20), rough: spread(2.8, 4) });
    const noah = table({ fairway: spread(3.6, 4), rough: spread(3.6, 20) });
    const pool = poolDistance([eli, noah]);
    // Pooled, and with no idea who hit what, the rough reads as clearly dearer.
    expect(distanceInfluenceOf(pool)!.contrasts[0]).toMatchObject({ verdict: 'steady' });
    const c = distanceInfluenceOf(pool, null, [eli, noah])!.contrasts[0]!;
    expect(c.matched_players).toEqual({ diff: 0, players: 2 });
    expect(c).toMatchObject({ verdict: 'tentative', reasons: ['inside each player the gap is gone'] });
  });

  it('withinPlayers is null when nobody has both', () => {
    expect(withinPlayers([[cell([3]), undefined], [undefined, cell([3])]])).toBeNull();
  });
});

const coach: CoachChatContext = { coach_id: 'c1', user_id: 'u1', team_id: 'team-1', team_name: 'Rini University', timezone: TZ, roster: [person(ELI, 'Eli Brandt'), person(MAYA, 'Maya Ortiz'), person(NOAH, 'Noah Kim')] };
const maya: PlayerChatContext = { ...coach, roster: [person(MAYA, 'Maya Ortiz')], player_id: MAYA };
type Read = ToolResult & { model_text: string };
const run = async (who: CoachChatContext | PlayerChatContext, input: unknown, loaders: ScreenLoaders): Promise<Read> => {
  const tool = toolsFor('player_id' in who ? 'player' : 'ask', who).find((t) => t.name === 'get_distance_report') as ReadTool<unknown>;
  const ctx: ToolContext = { sb: pgrst({}).sb, who, conversationId: 'conv-1', surface: 'player_id' in who ? 'player' : 'ask', loaders, signal: new AbortController().signal, reads: new Map() };
  return (await tool.run(ctx, tool.input.parse(input))) as Read;
};
const share = (player_id: string, stats: DistanceStats | null, rounds = 6): TeamDistancePart => ({ player_id, rounds, window_start: '2026-09-01', window_end: '2026-10-20', stats });
const NOW = [share(ELI, table({ fairway: spread(2.8, 14), rough: spread(3.3, 8), feet: spread(22, 9), short: spread(2.5, 7) }, 'eli-1')), share(MAYA, table({ fairway: spread(2.8, 10) }, 'maya-1'), 4), share(NOAH, {}, 0)];
const LAST = [share(ELI, table({ fairway: spread(3.1, 12) }, 'eli-0')), share(MAYA, table({ fairway: spread(3.1, 9) }, 'maya-0')), share(NOAH, {}, 0)];
const page = (stats: DistanceStats | null): PlayerStatsScreen => ({ stats, statsError: false, rounds: [], win: { rounds: 10, lastRoundDate: '2026-10-20' } }) as unknown as PlayerStatsScreen;

describe('get_distance_report for the whole team', () => {
  it('with no player it pools the active roster, says who is in it, and keeps the verdicts', async () => {
    const teamDistance = vi.fn(async () => NOW);
    const out = await run(coach, { window: 'season' }, { teamDistance });
    expect(teamDistance.mock.calls).toEqual([['season']]);
    expect(out.summary).toBe('Rini University: strokes to finish by lie and distance through 150 yards, and the finish on green hits, this season.');
    expect(out.coverage).toBe('complete');
    expect(out.measurements.find((m) => m.metric_id === 'strokes_to_finish_125_150_fairway')).toMatchObject({ entity: { kind: 'team', id: 'team-1' }, sample_size: 24, value: 2.8, window_start: '2026-09-01', window_end: '2026-10-20' });
    expect(out.model_text).toContain('Rini University, this season (10 rounds), strokes to finish');
    expect(out.model_text).toContain('fairway 2.8 (24); rough 3.31 (8)');
    expect(out.model_text).toMatch(/20 to 50 yards, around the green: fairway 2\.\d+ \(7\)/);
    expect(out.model_text).toContain('Who is in it: Eli Brandt 22 approaches and 7 shots around the green over 6 rounds; Maya Ortiz 10 approaches and 0 shots around the green over 4 rounds. No shots from these distances: Noah Kim.');
    expect(out.model_text).toMatch(/rough against fairway: .*inside the 1 player who hit from both .*: steady/);
    expect(out.detail).toMatchObject({ team_id: 'team-1', kind: 'distance_report', players: expect.arrayContaining([{ player_id: ELI, player: 'Eli Brandt', rounds: 6, approaches: 22, short_game: 7 }]) });
    // A practice experiment is measured on one player's next window; a pooled team offers none.
    expect(out.detail).not.toHaveProperty('experiments');
  });

  it('with compare_last_season: both seasons\u2019 tables, each cell\u2019s change, and whose shots they are', async () => {
    const teamDistance = vi.fn(async (_w: string, scope?: { from?: string }) => (scope?.from ? LAST : NOW));
    const out = await run(coach, { compare_last_season: true }, { teamDistance });
    expect(teamDistance.mock.calls).toEqual([['season'], ['season', lastSeasonDays(new Date(), TZ)]]);
    expect(out.window_label).toBe('this season');
    expect(out.summary).toContain('this season against last season');
    expect(out.model_text).toContain('Rini University, last season (12 rounds), the same table:');
    expect(out.model_text).toMatch(/fairway: 2\.80 this season \(24 shots\), 3\.10 last season \(21\), change \u22120\.30, range \u22120\.\d+ to \u22120\.\d+, inside the 2 players with both \u22120\.\d+: steady/);
    expect(out.model_text).toContain('Players on the roster today only: anyone who has left since last season is not in it.');
    expect(out.measurements.find((m) => m.metric_id === 'strokes_to_finish_125_150_fairway_last_season')).toMatchObject({ value: 3.1, sample_size: 21 });
    expect(out.measurements.find((m) => m.metric_id === 'strokes_to_finish_125_150_fairway_season_change')).toMatchObject({ value: -0.3, sample_size: 21 });
    // The last season stands where "the rounds before" would, and is called by its name.
    expect(out.model_text).not.toMatch(/rounds before the window|wider Stats window/);
    expect((out.detail as { last_season: { rounds: number; changes: unknown[] } }).last_season).toMatchObject({ rounds: 12, changes: expect.any(Array) });
  });

  it('a kind of round narrows both seasons', async () => {
    const teamDistance = vi.fn(async () => NOW);
    const out = await run(coach, { compare_last_season: true, round_type: 'tournament' }, { teamDistance });
    expect(teamDistance.mock.calls).toEqual([['season', { round_type: 'tournament' }], ['season', { round_type: 'tournament', ...lastSeasonDays(new Date(), TZ) }]]);
    expect(out.window_label).toBe('tournament rounds this season');
  });

  it('a player whose shots could not be read is named, and the figures are partial', async () => {
    const out = await run(coach, { window: 'season' }, { teamDistance: async () => [NOW[0]!, share(MAYA, null, 4)] });
    expect(out.coverage).toBe('partial');
    expect(out.coverage_note).toContain('Could not read the shots of Maya Ortiz');
    expect(out.model_text).not.toContain('Maya Ortiz 0 approaches');
  });

  it('nothing read is never an empty table; nothing logged is', async () => {
    expect((await run(coach, { window: 'season' }, { teamDistance: async () => null })).coverage).toBe('unavailable');
    expect((await run(coach, { window: 'season' }, {})).coverage).toBe('unavailable');
    const down = await run(coach, { window: 'season' }, { teamDistance: async () => [share(ELI, null)] });
    expect([down.coverage, down.measurements]).toEqual(['partial', []]);
    const none = await run(coach, { window: 'season' }, { teamDistance: async () => [share(ELI, {}, 0)] });
    expect(none.coverage).toBe('empty');
  });

  it('no last season on record, or one that failed, is said, and this season is still read', async () => {
    const empty = await run(coach, { compare_last_season: true }, { teamDistance: async (_w, s) => (s?.from ? [share(ELI, {}, 0)] : NOW) });
    expect([empty.coverage, empty.coverage_note]).toEqual(['partial', 'No shots from these distances are logged for last season, so there is nothing to compare with.']);
    const broken = await run(coach, { compare_last_season: true }, { teamDistance: async (_w, s) => (s?.from ? null : NOW) });
    expect(broken.coverage_note).toBe('Last season could not be read, so nothing is set beside this one.');
    expect(broken.measurements.some((m) => m.metric_id === 'strokes_to_finish_125_150_fairway')).toBe(true);
  });

  it('the holes behind a team cell say whose they are', async () => {
    const out = await run(coach, { window: 'season', cell: '125-150 rough' }, { teamDistance: async () => NOW });
    expect(out.model_text).toMatch(/, Eli Brandt, Pine Hill, hole \d+: 3\.\d+ strokes \[round eli-1\]/);
  });

  it('one player beside last season reads the Stats page twice and nothing of the team', async () => {
    const playerStats = vi.fn(async (_id: string, _w: string, s?: { from?: string }) => page(s?.from ? LAST[0]!.stats : NOW[0]!.stats));
    const teamDistance = vi.fn(async () => NOW);
    const out = await run(coach, { player_id: ELI, compare_last_season: true }, { playerStats, teamDistance });
    expect(playerStats.mock.calls).toEqual([[ELI, 'season'], [ELI, 'season', lastSeasonDays(new Date(), TZ)]]);
    expect(teamDistance).not.toHaveBeenCalled();
    expect(out.model_text).toMatch(/2\.81 this season \(14 shots\), 3\.10 last season \(12\), change \u22120\.29/);
    expect(out.model_text).not.toContain('roster today');
  });
});

describe('a player\u2019s Ask never reads the team\u2019s table', () => {
  it('its schema has no player, and leaving one out is their own page, even with a team loader within reach', async () => {
    const playerStats = vi.fn(async () => page(NOW[1]!.stats));
    const teamDistance = vi.fn(async () => NOW);
    const out = await run(maya, { window: 'season' }, { playerStats, teamDistance });
    expect(teamDistance).not.toHaveBeenCalled();
    expect(playerStats.mock.calls).toEqual([[MAYA, 'season']]);
    expect(out.model_text).not.toMatch(/Eli Brandt|Who is in it/);
    const tool = toolsFor('player', maya).find((t) => t.name === 'get_distance_report')!;
    expect(JSON.stringify(tool.input.safeParse({ player_id: ELI, window: 'season' }).data ?? {})).not.toContain(ELI);
    expect(tool.description).not.toMatch(/roster|player_id/);
  });
});
