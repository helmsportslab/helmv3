import { describe, expect, it, vi } from 'vitest';
import type { CoachChatContext } from '../context';
import type { PlayerChatContext, ReadTool, ToolContext, ToolResult } from '../engine/tool';
import { drillTarget, getDrillOutcomes, rateOver, statOver } from '../drill-outcomes';
import { playerChange, teamChange, type TeamPlayerWindow } from '../explain-change';
import { CATALOGUE_ID, REGISTRY_ID, sampleText, sgBasis, STATS_SLUG_ID } from '../readers';
import { toolsFor } from '../registry';
import type { PlayerStatsScreen, ScreenLoaders, StatsRoundRow, StatsSgWindow } from '../screen-loaders';
import { byCourse, byEventRound } from '../stats-splits';
import { METRIC_IDS } from '../../metrics/registry';
import { person, pgrst, type Tables } from './pgrst-double';

vi.mock('server-only', () => ({}));

// Owner package, 11 Dec 2026: attempts beside every rate, tracked or estimated strokes gained always said, trend and splits from the
// Stats page's own loader, explain_change, drill results against outcomes. Fake clients only; no model is called.

const ELI = '00000000-0000-4000-8000-000000000001';
const MAYA = '00000000-0000-4000-8000-000000000002';
const coach: CoachChatContext = { coach_id: 'c1', user_id: 'u1', team_id: 'team-1', team_name: 'Rini University', timezone: 'America/New_York', roster: [person(ELI, 'Eli Brandt'), person(MAYA, 'Maya Ortiz')] };
const maya: PlayerChatContext = { ...coach, roster: [person(MAYA, 'Maya Ortiz')], player_id: MAYA };

function ctxFor(who: CoachChatContext | PlayerChatContext, loaders: ScreenLoaders = {}, tables: Tables = {}): ToolContext {
  const db = pgrst(tables);
  return { sb: db.sb, who, conversationId: 'conv-1', surface: 'player_id' in who ? 'player' : 'ask', loaders, signal: new AbortController().signal, reads: new Map() };
}
const textOf = (r: ToolResult) => (r as ToolResult & { model_text?: string }).model_text ?? '';
const tool = <I>(who: CoachChatContext | PlayerChatContext, name: string) => toolsFor('player_id' in who ? 'player' : 'ask', who).find((t) => t.name === name) as ReadTool<I>;

const round = (i: number, over: Partial<StatsRoundRow> = {}): StatsRoundRow => ({
  id: `r${i}`,
  course: i % 2 ? 'Pine Hill' : 'Oak Run',
  date: 'Oct 1',
  iso: `2026-10-${String(10 + i).padStart(2, '0')}`,
  type: 'tournament',
  holes: 18,
  score: 72 + i,
  toPar: i,
  fairwaysPct: 50,
  girPct: 50,
  scramblePct: 50,
  putts: 30,
  sg: 0,
  sgLegs: [0.1 * i, -0.2, 0, 0.3],
  counts: { gir: { made: 9, of: 18 }, fairways: { made: 7, of: 14 }, scrambling: { made: 3, of: 9 } },
  ...over,
});

const sgWin = (over: Partial<StatsSgWindow> = {}): StatsSgWindow => ({ total: 0, tee: 0, approach: 0, around: 0, putting: 0, rounds: 5, ...over });

function page(over: Partial<PlayerStatsScreen> = {}, extra: Partial<PlayerStatsScreen['extra']> = {}): PlayerStatsScreen {
  return {
    name: 'Eli Brandt',
    win: { rounds: 10, avg: 74, toPar: 2, sgPerRound: 0.1, sgRounds: 10, sgLegs: { tee: 0, approach: 0, around: 0, putting: 0 }, holeRounds: 10, lastRoundDate: '2026-11-02' },
    season: { rounds: 14, avg: 74.5, toPar: 2.5 },
    teamAvg: 75,
    puttBands: [],
    rounds: [round(1), round(2), round(3, { type: 'practice' })],
    comparisons: [
      { label: 'Sand saves', group: 'Short game', you: 37.5, team: 40, bench: null, unit: '%', digits: 0, lowerIsBetter: false, early: 'Needs 10 chances', metric: 'scrambling_pct_sand', sample: { n: 8, made: 3, unit: 'attempts', noun: 'bunker chances' } },
      { label: 'Par 4 scoring', group: 'Scoring', you: 0.31, team: 0.4, bench: null, unit: '', digits: 2, lowerIsBetter: true, metric: 'scoring_par_4', sample: { n: 41, unit: 'holes', noun: 'par 4 holes' } },
    ],
    extra: { toughest: null, pressure: { gap: null, pressureRounds: 0, practiceRounds: 0 }, opening: null, approach: null, holesError: false, approachError: false, puttsError: false, truncated: false, ...extra },
    sgMix: { measured: 6, estimated: 4, estimatedCounted: true },
    roundsError: false,
    statsError: false,
    cacheError: false,
    ...over,
  };
}

describe('attempts beside every rate', () => {
  it('says "3 of 8 bunker chances" for a rate and "over 41 par 4 holes" for an average, never the window\'s rounds', () => {
    const [sand, par4] = page().comparisons;
    expect(sampleText(sand!, 10)).toBe('3 of 8 bunker chances');
    expect(sampleText(par4!, 10)).toBe('over 41 par 4 holes');
    expect(sampleText({ unit: '%', sample: undefined }, 10)).toMatch(/10 rounds/);
  });

  it('carries the denominator and its unit on the measurement, and an early read is partial with the floor said', async () => {
    const out = await tool<{ player_ids: string[]; window: string; sections: string[] }>(coach, 'get_player_stats').run(ctxFor(coach, { playerStats: async () => page() }), { player_ids: [ELI], window: 'last10', sections: [] });
    const sand = out.measurements.find((m) => m.metric_id === 'sand_save_pct')!;
    expect(sand).toMatchObject({ sample_size: 8, sample_unit: 'attempts', denominator: 8, coverage: 'partial' });
    expect(sand.coverage_note).toMatch(/Needs 10 chances/);
    expect(out.measurements.find((m) => m.metric_id === 'scoring_par_4')).toMatchObject({ sample_size: 41, sample_unit: 'holes' });
    expect(textOf(out)).toContain('3 of 8 bunker chances');
    expect(textOf(out)).toContain('an early read under the Stats page');
  });
});

describe('one metric id per stat', () => {
  it('maps Stats rows to the registry id, or to Ask\'s own catalogue id, or to one allowlisted slug', () => {
    for (const id of Object.values(REGISTRY_ID)) expect(METRIC_IDS).toContain(id);
    expect(Object.values(STATS_SLUG_ID)).toEqual(['three_putts_per_round']);
    expect(CATALOGUE_ID['Sand saves']).toBe('sand_save_pct');
  });
});

describe('shot-tracked or estimated, always said', () => {
  it('counts the shot-tracked rounds when the Stats page knows, and says so when it does not', () => {
    expect(sgBasis(undefined, { measured: 6, estimated: 3, estimatedCounted: true }, 9)).toMatchObject({ known: true, line: expect.stringMatching(/6 of 9/) });
    const unknown = sgBasis(undefined, null, 9);
    expect(unknown).toMatchObject({ known: false, line: ', shot-tracked or estimated from the scorecard not known' });
    expect(unknown.note).toMatch(/Not known how many/);
    expect(sgBasis(undefined, { measured: 0, estimated: 0, estimatedCounted: true, unknown: true }, 9).known).toBe(false);
    expect(sgBasis(9, null, 9)).toMatchObject({ known: true, note: null });
  });
});

describe('Team Stats rates under their floor', () => {
  it('a rate with Team Stats\' early tag is partial and says the floor; the shared coverage line in `note` does not count', async () => {
    const teamPage = {
      teamName: 'Rini University', activeCount: 2, roundCount: 3, sgRounds: 0, sgMix: null,
      figures: [
        { key: 'gir', label: 'Greens in regulation', value: 55, unit: '%' as const, digits: 0, delta: null, lowerIsBetter: false, context: '', note: 'Early read · 3 rounds', early: 'Early read · 3 rounds', sample: { n: 54, made: 30, unit: 'holes' as const, noun: 'greens' } },
        { key: 'scramble', label: 'Scrambling', value: 40, unit: '%' as const, digits: 0, delta: null, lowerIsBetter: false, context: '', note: '2 of 3 rounds have holes', sample: { n: 20, made: 8, unit: 'attempts' as const, noun: 'scramble chances' } },
      ],
      team: { sgMean: null, scoreMean: null }, grid: [], legTotals: [null, null, null, null], putting: null, bests: [], roundsError: false,
    };
    const out = await tool<{ window: string; rank_by?: string }>(coach, 'get_team_stats').run(ctxFor(coach, { teamStats: async () => teamPage as never }), { window: 'last10' });
    const gir = out.measurements.find((m) => m.metric_id === 'gir_pct')!;
    expect(gir).toMatchObject({ coverage: 'partial', denominator: 54, sample_unit: 'holes' });
    expect(gir.coverage_note).toMatch(/Early read · 3 rounds: under the Team Stats page's floor/);
    expect(out.measurements.find((m) => m.metric_id === 'scrambling_pct')).toMatchObject({ coverage: 'complete', denominator: 20 });
    expect(textOf(out)).toContain("an early read under the Team Stats page's floor");
  });
});

describe('splits the app holds', () => {
  it('groups by course, most rounds first, with greens as counts', () => {
    const rounds = [round(1), round(2), round(3), round(5)];
    const got = byCourse(rounds);
    expect(got.map((g) => [g.label, g.rounds])).toEqual([['Pine Hill', 3], ['Oak Run', 1]]);
    expect(got[0]!.gir).toEqual({ made: 27, of: 54 });
  });

  it('groups tournament rounds by their round of the event and leaves out rounds with no event round', () => {
    const got = byEventRound([round(1), round(2), round(3)], new Map([['r1', 1], ['r2', 2], ['r3', 1]]));
    expect(got.map((g) => [g.label, g.rounds])).toEqual([['round 1', 2], ['round 2', 1]]);
    expect(byEventRound([round(4)], new Map())).toEqual([]);
  });

  it('get_player_stats splits: round type, hole conversions with denominators, putts by break, driving distance with its shots', async () => {
    const p = page(
      {
        stats: {
          drivingDistanceAvg: 281.4,
          drivingDistanceShots: 42,
          puttingByBreak: {
            left_to_right: { totalPutts: 30, overallMakePct: 40, makePct3_5: 80, count3_5: 10, makePct5_10: 50, count5_10: 8 },
            right_to_left: { totalPutts: 0, overallMakePct: null, makePct3_5: null, count3_5: 0, makePct5_10: null, count5_10: 0 },
            straight: { totalPutts: 0, overallMakePct: null, makePct3_5: null, count3_5: 0, makePct5_10: null, count5_10: 0 },
            multiple: { totalPutts: 0, overallMakePct: null, makePct3_5: null, count3_5: 0, makePct5_10: null, count5_10: 0 },
          },
        },
      },
      {
        holeSplits: { birdieConversion: { made: 6, of: 40 }, parOrBetter: { made: 120, of: 180 }, bounceBack: { made: 2, of: 20 }, rounds: 10 },
        byType: [{ type: 'tournament', rounds: 2, avg: 73.5, toPar: 1.5, sg: 0.2, sgRounds: 2, gir: { made: 18, of: 36 }, fairways: { made: 14, of: 28 }, scrambling: { made: 6, of: 18 }, putts: 30, puttRounds: 2 }],
      },
    );
    const out = await tool<{ player_ids: string[]; window: string; sections: string[] }>(coach, 'get_player_stats').run(ctxFor(coach, { playerStats: async () => p }), { player_ids: [ELI], window: 'last10', sections: ['splits'] });
    const m = (id: string) => out.measurements.find((x) => x.metric_id === id);
    expect(m('birdie_conversion_pct')).toMatchObject({ value: 15, sample_size: 40, denominator: 40 });
    expect(m('bounce_back_pct')).toMatchObject({ sample_size: 20, denominator: 20 });
    expect(m('gir_pct_tournament')).toMatchObject({ value: 50, sample_size: 36, denominator: 36 });
    expect(m('driving_distance_average')).toMatchObject({ value: 281, sample_size: 42, sample_unit: 'shots' });
    expect(m('putt_make_pct_left_to_right')).toMatchObject({ sample_size: 30 });
    // Every id is unique: two figures never share an id with different values.
    const ids = out.measurements.map((x) => x.metric_id);
    expect(new Set(ids).size).toBe(ids.length);
  });
});

describe('trend against the previous window', () => {
  it('states the change from the loader\'s compare and the strokes gained by area, with both windows\' rounds', async () => {
    const p = page({}, {
      compare: { lastRounds: 10, previousRounds: 10, lastHoleRounds: 10, previousHoleRounds: 10, rows: [{ label: 'Scoring avg', last: 73, previous: 75, unit: '', digits: 1, lowerIsBetter: true, se: null }] },
      sgCompare: { last: sgWin({ approach: 0.5, rounds: 10 }), previous: sgWin({ approach: -0.5, rounds: 10 }) },
    });
    const out = await tool<{ player_ids: string[]; window: string; sections: string[] }>(coach, 'get_player_stats').run(ctxFor(coach, { playerStats: async () => p }), { player_ids: [ELI], window: 'last10', sections: [] });
    expect(out.measurements.find((m) => m.metric_id === 'scoring_average_change')).toMatchObject({ value: -2 });
    expect(out.measurements.find((m) => m.metric_id === 'scoring_average_previous')).toMatchObject({ value: 75, sample_size: 10 });
  });
});

describe('explain_change', () => {
  it('splits a player\'s scoring change into strokes gained areas and a remainder that sums to the change, largest first', () => {
    const got = playerChange(page({}, {
      compare: { lastRounds: 10, previousRounds: 8, lastHoleRounds: 10, previousHoleRounds: 8, rows: [{ label: 'Scoring avg', last: 73, previous: 75, unit: '', digits: 1, lowerIsBetter: true, se: null }] },
      sgCompare: { last: sgWin({ approach: 1, putting: 0.2 }), previous: sgWin({ approach: -0.5, putting: 0.4 }) },
    }))!;
    expect(got.change).toBe(-2);
    expect(got.parts[0]).toMatchObject({ key: 'sg_approach', strokes: -1.5 });
    expect(got.parts.reduce((s, p) => s + p.strokes, 0)).toBeCloseTo(-2, 10);
    expect(playerChange(page())).toBeNull();
  });

  it('splits the team\'s pooled change exactly into each player\'s part', () => {
    const players: TeamPlayerWindow[] = [
      { id: 'a', name: 'A', last: 72, previous: 75, lastRounds: 5, previousRounds: 5, sg: null },
      { id: 'b', name: 'B', last: 76, previous: 75, lastRounds: 5, previousRounds: 5, sg: null },
      { id: 'c', name: 'C', last: 70, previous: 70, lastRounds: 0, previousRounds: 3, sg: null },
    ];
    const got = teamChange(players)!;
    expect(got.change).toBeCloseTo(-1, 10);
    expect(got.players.map((p) => p.key)).toEqual(['a', 'b']);
    expect(got.players.reduce((s, p) => s + p.strokes, 0)).toBeCloseTo(got.change, 10);
  });

  it('the team\'s areas carry the rest as their own part, so they add up to the change', () => {
    const sg = (approach: number, putting: number, rounds = 5) => sgWin({ approach, putting, rounds });
    const players: TeamPlayerWindow[] = [
      { id: 'a', name: 'A', last: 72, previous: 75, lastRounds: 5, previousRounds: 5, sg: { last: sg(0.5, 0.1), previous: sg(-0.5, 0.2) } },
      { id: 'b', name: 'B', last: 76, previous: 75, lastRounds: 5, previousRounds: 5, sg: null },
    ];
    const got = teamChange(players)!;
    expect(got.areas.find((a) => a.key === 'other')).toBeDefined();
    expect(got.areas.reduce((s, a) => s + a.strokes, 0)).toBeCloseTo(got.change, 10);
    expect(teamChange([{ ...players[1]!, id: 'c' }])!.areas).toEqual([]);
  });

  it('a player\'s own read is always theirs, and the coach\'s team read names each part as a measurement', async () => {
    const compare = (last: number, previous: number) => ({ lastRounds: 5, previousRounds: 5, lastHoleRounds: 5, previousHoleRounds: 5, rows: [{ label: 'Scoring avg', last, previous, unit: '' as const, digits: 1, lowerIsBetter: true, se: null }] });
    const loads: string[] = [];
    const playerStats = async (id: string) => (loads.push(id), page({}, { compare: id === ELI ? compare(72, 75) : compare(76, 75) }));
    const own = await tool<{ player_id?: string; window: string }>(maya, 'explain_change').run(ctxFor(maya, { playerStats }), { player_id: ELI, window: 'last10' });
    expect(loads).toEqual([MAYA]);
    expect(own.measurements.find((m) => m.metric_id === 'scoring_average_change')?.value).toBe(1);
    const team = await tool<{ player_id?: string; window: string }>(coach, 'explain_change').run(ctxFor(coach, { playerStats }), { window: 'last10' });
    const parts = team.measurements.filter((m) => m.metric_id === 'score_change_contribution');
    expect(parts.map((m) => m.entity.label)).toEqual(['Eli Brandt', 'Maya Ortiz']);
    expect(parts.map((m) => m.value)).toEqual([-1.5, 0.5]);
    expect(textOf(team)).not.toMatch(/rounding/);
  });

  it('a team read that runs out of time answers with the players it has and names the rest as not read in time', async () => {
    vi.useFakeTimers();
    try {
      const compare = { lastRounds: 5, previousRounds: 5, lastHoleRounds: 5, previousHoleRounds: 5, rows: [{ label: 'Scoring avg', last: 72, previous: 75, unit: '' as const, digits: 1, lowerIsBetter: true, se: null }] };
      const playerStats = (id: string) => (id === ELI ? Promise.resolve(page({}, { compare })) : new Promise<PlayerStatsScreen>(() => {}));
      const run = tool<{ player_id?: string; window: string }>(coach, 'explain_change').run(ctxFor(coach, { playerStats }), { window: 'last10' });
      await vi.advanceTimersByTimeAsync(21_000);
      const out = await run;
      expect(out.coverage).toBe('partial');
      expect(out.coverage_note).toMatch(/Not read in time: Maya Ortiz/);
      expect(out.measurements.filter((m) => m.metric_id === 'score_change_contribution').map((m) => m.entity.label)).toEqual(['Eli Brandt']);
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('drill results against outcomes', () => {
  it('maps a drill to the stat it targets, from its library metric or else its area', () => {
    expect(drillTarget('putts_made_3_5ft_pct', null)).toEqual({ stat: 'sg_putting', rate: null });
    expect(drillTarget(null, 'bunker')).toEqual({ stat: 'sg_around_green', rate: 'scrambling' });
    expect(drillTarget(null, 'approach')).toEqual({ stat: 'sg_approach', rate: 'gir' });
    expect(drillTarget(null, 'mental')).toBeNull();
  });

  it('averages a stat over rounds (a nine counts half) and pools a rate\'s counts', () => {
    expect(statOver([round(0, { score: 72 }), round(1, { score: 36, holes: 9 })], 'scoring_average')).toEqual({ value: 72, rounds: 2 });
    expect(statOver([round(1), round(2, { sgLegs: [null, null, null, null] })], 'sg_tee')).toEqual({ value: 0.1, rounds: 1 });
    expect(rateOver([round(1), round(2)], 'gir')).toEqual({ made: 18, of: 36 });
    expect(rateOver([round(1, { counts: undefined })], 'gir')).toBeNull();
  });

  it('shows the targeted stat before and after the player started the drill, with the attempts, and says it is not a cause', async () => {
    const recent = new Date(Date.now() - 5 * 86_400_000).toISOString();
    const start = recent.slice(0, 10);
    const before = round(1, { iso: '2026-01-01', counts: { gir: { made: 6, of: 18 }, fairways: null, scrambling: null }, sgLegs: [0, -1, 0, 0] });
    const after = round(2, { iso: start, counts: { gir: { made: 12, of: 18 }, fairways: null, scrambling: null }, sgLegs: [0, 0.5, 0, 0] });
    const { sb } = pgrst({
      golf_practice_drill_results: { rows: [{ team_id: 'team-1', player_id: ELI, drill_id: 'd1', format: 'makes', value: 6, attempts: 10, entered_at: recent }] },
      golf_team_drills: { rows: [{ team_id: 'team-1', id: 'd1', name: 'Wedge ladder', area: 'approach', copied_from_drill_id: null }] },
    });
    const out = await getDrillOutcomes(sb as never, coach, { since_days: 30 }, async () => page({ rounds: [after, before] }));
    const m = (id: string) => out.measurements.find((x) => x.metric_id === id);
    expect(m('sg_approach_before_drill_1')).toMatchObject({ value: -1, sample_size: 1 });
    expect(m('sg_approach_after_drill_1')).toMatchObject({ value: 0.5, sample_size: 1 });
    expect(m('gir_pct_after_drill_1')).toMatchObject({ value: 66.7, sample_size: 18, denominator: 18, sample_unit: 'holes' });
    expect(out.model_text).toContain('Eli Brandt, Wedge ladder');
    expect(out.model_text).toContain('6 of 18 greens');
    expect(out.model_text).toMatch(/not a cause/);
    expect(out.model_text).toContain('a round that day counts as after');
  });

  it('splits on the day the player FIRST scored the drill, even when that was before the read\'s window', async () => {
    const recent = new Date(Date.now() - 5 * 86_400_000).toISOString();
    const before = round(1, { iso: '2026-01-01', sgLegs: [0, -1, 0, 0] });
    const between = round(2, { iso: '2026-02-15', sgLegs: [0, 0.4, 0, 0] });
    const { sb } = pgrst({
      golf_practice_drill_results: { rows: [
        { team_id: 'team-1', player_id: ELI, drill_id: 'd1', format: 'makes', value: 6, attempts: 10, entered_at: recent },
        { team_id: 'team-1', player_id: ELI, drill_id: 'd1', format: 'makes', value: 3, attempts: 10, entered_at: '2026-02-01T15:00:00Z' },
        { team_id: 'team-1', player_id: ELI, drill_id: 'd1', format: 'makes', value: 2, attempts: 10, entered_at: '2026-01-20T15:00:00Z' },
      ] },
      golf_team_drills: { rows: [{ team_id: 'team-1', id: 'd1', name: 'Wedge ladder', area: 'approach', copied_from_drill_id: null }] },
    });
    const out = await getDrillOutcomes(sb as never, coach, { since_days: 30 }, async () => page({ rounds: [between, before] }));
    // First scored 20 Jan: the 15 Feb round is after, not before.
    expect(out.measurements.find((m) => m.metric_id === 'sg_approach_before_drill_1')).toMatchObject({ value: -1, sample_size: 1 });
    expect(out.measurements.find((m) => m.metric_id === 'sg_approach_after_drill_1')).toMatchObject({ value: 0.4, sample_size: 1 });
    expect(out.model_text).toContain('first scored January 20, 2026');
    expect(out.coverage).toBe('complete');
  });

  it('at the row cap keeps the newest results, drops the oldest, and says so', async () => {
    const now = Date.now();
    const rows = Array.from({ length: 1001 }, (_, i) => ({ team_id: 'team-1', player_id: ELI, drill_id: 'd1', format: 'points', value: i, attempts: null, entered_at: new Date(now - (i + 1) * 60_000).toISOString() }));
    const { sb } = pgrst({ golf_practice_drill_results: { rows }, golf_team_drills: { rows: [{ team_id: 'team-1', id: 'd1', name: 'Ladder', area: 'mental', copied_from_drill_id: null }] } });
    const out = await getDrillOutcomes(sb as never, coach, { since_days: 30 }, undefined);
    expect(out.coverage).toBe('partial');
    expect(out.coverage_note).toMatch(/at most 1000 drill results, the newest/);
    // The newest (value 0, a minute ago) is the latest said; the oldest (value 1000) is the one left out.
    expect(out.model_text).toContain('the latest 0 points');
    expect(out.model_text).toContain('1000 scored sessions');
  });

  it('no results is empty, never an error', async () => {
    const { sb } = pgrst({ golf_practice_drill_results: { rows: [] } });
    const out = await getDrillOutcomes(sb as never, coach, { since_days: 30 }, undefined);
    expect(out.coverage).toBe('empty');
  });
});
