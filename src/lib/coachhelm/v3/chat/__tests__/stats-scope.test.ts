import { describe, expect, it, vi } from 'vitest';
import type { CoachChatContext } from '../context';
import type { PlayerChatContext, ReadTool, ToolContext, ToolResult } from '../engine/tool';
import { ranked } from '../readers';
import { toolsFor } from '../registry';
import type { PlayerStatsScreen, ScreenLoaders, TeamStatsScreen } from '../screen-loaders';
import { lastSeasonDays, loaderArgs, readScope, type ReadScope, type ScopeInput } from '../stats-scope';
import { person, pgrst } from './pgrst-double';

vi.mock('server-only', () => ({}));

/** "Strokes gained putting by player, tournaments only": Stats' own filters (a kind of round, a stretch of days) on the Stats reads. */

const TZ = 'America/New_York';
const NOW = new Date('2026-11-20T17:00:00Z');
const scopeOf = (input: Partial<ScopeInput>): ReadScope => {
  const r = readScope({ window: 'last10', ...input }, TZ, NOW);
  if ('error' in r) throw new Error(r.error);
  return r;
};

describe('readScope: what was asked, in words and as the filter the loader takes', () => {
  it('a window alone has no filter, and the loader is asked for exactly what it always was', () => {
    for (const [window, words] of [['last5', 'last 5 rounds'], ['last10', 'last 10 rounds'], ['last20', 'last 20 rounds'], ['season', 'this season']] as const) {
      const r = scopeOf({ window });
      expect([r.window, r.scope, r.words, r.only]).toEqual([window, null, words, null]);
      expect(loaderArgs(r)).toEqual([window]);
      expect(r.over(8)).toBe('over 8 rounds');
    }
    expect(scopeOf({}).none).toBe('No rounds that count in the past year.');
    expect(scopeOf({ window: 'season' }).none).toBe('No rounds that count this season.');
  });

  it('a kind of round is named in the window, in the sample and in "none"', () => {
    const r = scopeOf({ round_type: 'tournament' });
    expect(loaderArgs(r)).toEqual(['last10', { round_type: 'tournament' }]);
    expect(r.words).toBe('last 10 tournament rounds');
    expect([r.over(8), r.over(1), r.count(1), r.count(3)]).toEqual(['over 8 tournament rounds', 'over 1 tournament round', '1 tournament round', '3 tournament rounds']);
    expect(r.none).toBe('No tournament rounds that count in the past year.');
    expect(r.only).toBe('Only tournament rounds are counted here, in every figure, average and place: each player\u2019s newest 10 of them.');
    expect(scopeOf({ window: 'season', round_type: 'qualifier' })).toMatchObject({ words: 'qualifier rounds this season', none: 'No qualifier rounds that count this season.', only: 'Only qualifier rounds are counted here, in every figure, average and place.' });
  });

  it('last season is its days, 1 August to 31 July on the team\u2019s calendar', () => {
    expect(lastSeasonDays(NOW, TZ)).toEqual({ from: '2025-08-01', to: '2026-07-31' });
    // 11 pm on 31 July in New York is already August in UTC: the season has not turned yet.
    expect(lastSeasonDays(new Date('2026-08-01T03:00:00Z'), TZ)).toEqual({ from: '2024-08-01', to: '2025-07-31' });
    const r = scopeOf({ window: 'last_season', round_type: 'tournament' });
    expect(loaderArgs(r)).toEqual(['season', { round_type: 'tournament', from: '2025-08-01', to: '2026-07-31' }]);
    expect([r.words, r.past]).toEqual(['tournament rounds last season', true]);
    expect([scopeOf({ window: 'last_season' }).words, scopeOf({ window: 'last_season' }).none]).toEqual(['last season', 'No rounds that count last season.']);
    expect(scopeOf({ window: 'season' }).past).toBe(false);
  });

  it('days take the place of the window, in either order, and one that is not on the calendar is refused', () => {
    const r = scopeOf({ from: '2026-10-31', to: '2026-10-01' });
    expect(loaderArgs(r)).toEqual(['season', { from: '2026-10-01', to: '2026-10-31' }]);
    expect(r.words).toBe('from October 1 to October 31');
    expect(scopeOf({ from: '2026-10-01', round_type: 'practice' }).words).toBe('practice rounds since October 1');
    expect(readScope({ window: 'last10', from: '2026-02-30' }, TZ, NOW)).toEqual({ error: '2026-02-30 is not a day on the calendar.' });
  });
});

const ELI = '00000000-0000-4000-8000-000000000001';
const MAYA = '00000000-0000-4000-8000-000000000002';
const NOAH = '00000000-0000-4000-8000-000000000003';
const coach: CoachChatContext = { coach_id: 'c1', user_id: 'u1', team_id: 'team-1', team_name: 'Rini University', timezone: TZ, roster: [person(ELI, 'Eli Brandt'), person(MAYA, 'Maya Ortiz'), person(NOAH, 'Noah Kim')] };
const maya: PlayerChatContext = { ...coach, roster: [person(MAYA, 'Maya Ortiz')], player_id: MAYA };
type Read = ToolResult & { model_text: string };
const run = async (who: CoachChatContext | PlayerChatContext, name: string, input: unknown, loaders: ScreenLoaders): Promise<Read> => {
  const tool = toolsFor('player_id' in who ? 'player' : 'ask', who).find((t) => t.name === name) as ReadTool<unknown>;
  const ctx: ToolContext = { sb: pgrst({}).sb, who, conversationId: 'conv-1', surface: 'player_id' in who ? 'player' : 'ask', loaders, signal: new AbortController().signal, reads: new Map() };
  return (await tool.run(ctx, tool.input.parse(input))) as Read;
};

const teamPage = (over: Partial<TeamStatsScreen> = {}): TeamStatsScreen => ({
  teamName: 'Rini University', activeCount: 3, roundCount: 11,
  figures: [
    { key: 'score', label: 'Scoring avg', value: 74.3, unit: '', digits: 1, delta: null, lowerIsBetter: true, context: '' },
    { key: 'gir', label: 'Greens in regulation', value: 60, unit: '%', digits: 0, delta: null, lowerIsBetter: false, context: '', sample: { n: 90, made: 54, unit: 'holes', noun: 'greens' }, early: 'After 90 holes' },
  ],
  team: { sgMean: 0.1, scoreMean: 74.3 },
  // Noah has no tournament round, so the page's grid does not list him.
  grid: [
    { id: ELI, name: 'Eli Brandt', rounds: 6, sgRounds: 5, legs: [0.1, -0.3, 0.2, -0.4], total: -0.4, change: null, avg: 74.2 },
    { id: MAYA, name: 'Maya Ortiz', rounds: 5, sgRounds: 5, legs: [0.3, 0.2, 0.1, 0.9], total: 1.5, change: null, avg: 73.9 },
  ],
  legTotals: [0.2, -0.05, 0.15, 0.25],
  putting: null,
  bests: [{ label: 'Low round', playerId: ELI, name: 'Eli Brandt', value: '67', meta: 'Pine Hill, 2 Oct' }],
  sgRounds: 10, sgShotRounds: 10,
  roundsError: false, cacheError: false, puttsError: false,
  ...over,
});

describe('get_team_stats with a kind of round', () => {
  it('"strokes gained putting by player, tournaments only": one read, from the Team Stats page with that filter on', async () => {
    const teamStats = vi.fn(async () => teamPage());
    const out = await run(coach, 'get_team_stats', { window: 'last10', rank_by: 'sg_putting', round_type: 'tournament' }, { teamStats });
    expect(teamStats.mock.calls).toEqual([['last10', { round_type: 'tournament' }]]);
    expect(out.summary).toBe('Rini University: Team Stats, last 10 tournament rounds.');
    expect(out.window_label).toBe('last 10 tournament rounds');
    const lines = out.model_text.split('\n').map((l) => l.trim());
    expect(lines).toContain('Only tournament rounds are counted here, in every figure, average and place: each player\u2019s newest 10 of them.');
    expect(lines).toContain('Rini University, last 10 tournament rounds: 3 active players, 11 rounds in the window; strokes gained is measured against the Tour benchmark on 10 of them, all 10 shot-tracked. Source: Team Stats page.');
    expect(lines).toContain('Rini University team average, strokes gained putting, last 10 tournament rounds: +0.25 against the Tour benchmark, over 10 tournament rounds, all 10 shot-tracked');
    expect(lines).toContain(`place 1 of 2: Maya Ortiz, strokes gained putting +0.90 against the Tour benchmark, over 5 tournament rounds [player ${MAYA}]`);
    // The sample is the rounds the strokes gained rests on (5), not every tournament round played (6).
    expect(lines).toContain(`place 2 of 2: Eli Brandt, strokes gained putting \u22120.40 against the Tour benchmark, over 5 tournament rounds [player ${ELI}]`);
    expect(out.measurements.find((m) => m.metric_id === 'sg_putting' && m.entity.id === ELI)).toMatchObject({ value: -0.4, sample_size: 5 });
    // A player with none of these rounds is said, not silently missing.
    expect(lines).toContain('No tournament rounds that count in the past year: Noah Kim.');
    // An early read stays one under the filter.
    expect(out.model_text).toContain('54 of 90 greens, After 90 holes, an early read under the Team Stats page\'s floor');
    // The page's bests are the season's whatever its filter, and are said to be.
    expect(out.model_text).toContain('This season\u2019s bests (practice left out; no other filter narrows them): Low round 67');
    expect(out.model_text).not.toContain('Bests in the window');
  });

  it('with no filter, a strokes gained place still rests on the rounds that carry strokes gained, and scoring on every round', async () => {
    const sg = await run(coach, 'get_team_stats', { rank_by: 'sg_putting' }, { teamStats: async () => teamPage() });
    expect(sg.measurements.find((m) => m.metric_id === 'sg_putting' && m.entity.id === ELI)).toMatchObject({ sample_size: 5 });
    const avg = await run(coach, 'get_team_stats', { rank_by: 'scoring_average' }, { teamStats: async () => teamPage() });
    expect(avg.measurements.find((m) => m.metric_id === 'scoring_average' && m.entity.id === ELI)).toMatchObject({ sample_size: 6 });
  });

  it('says how many rounds were played when a player has no strokes gained yet', async () => {
    const page = teamPage();
    const out = await run(coach, 'get_team_stats', { rank_by: 'sg_putting', round_type: 'tournament' }, { teamStats: async () => ({ ...page, grid: [{ ...page.grid[0]!, rounds: 2, sgRounds: 0, legs: [null, null, null, null], total: null }] }) });
    expect(out.model_text).toContain('no place: Eli Brandt, strokes gained putting no figure, 2 tournament rounds played');
  });

  it('a column the grid does not hold is read per player with the same filter', async () => {
    const playerFigures = vi.fn(async () => null);
    const out = await run(coach, 'get_team_stats', { window: 'season', rank_by: 'putts_per_round', round_type: 'qualifier' }, { teamStats: async () => teamPage(), playerFigures });
    expect(playerFigures.mock.calls).toEqual([[[ELI, MAYA, NOAH], 'season', { round_type: 'qualifier' }]]);
    expect(out.coverage).toBe('partial');
  });

  it('nobody with such a round is empty, and says how far back Stats looked', async () => {
    const out = await run(coach, 'get_team_stats', { round_type: 'qualifier' }, { teamStats: async () => teamPage({ roundCount: 0, figures: [], grid: [], legTotals: [null, null, null, null], sgRounds: 0, sgShotRounds: 0, bests: [] }) });
    expect([out.coverage, out.coverage_note]).toEqual(['empty', 'No qualifier rounds that count in the past year.']);
  });

  it('last season is the same page over last season\u2019s days, and says it is today\u2019s roster', async () => {
    const teamStats = vi.fn(async () => teamPage());
    const out = await run(coach, 'get_team_stats', { window: 'last_season', round_type: 'tournament' }, { teamStats });
    // The page's bests are always this season's, so a read of last season does not carry them.
    expect(out.model_text).not.toMatch(/bests/i);
    expect(out.detail).not.toHaveProperty('bests');
    expect(teamStats.mock.calls).toEqual([['season', { round_type: 'tournament', ...lastSeasonDays(new Date(), TZ) }]]);
    expect(out.window_label).toBe('tournament rounds last season');
    expect(out.model_text).toContain('Players on the roster today only: anyone who has left since is not in it.');
  });

  it('without a filter nothing changes: the call, the words and the bests', async () => {
    const teamStats = vi.fn(async () => teamPage());
    const out = await run(coach, 'get_team_stats', {}, { teamStats });
    expect(teamStats.mock.calls).toEqual([['last10']]);
    expect(out.model_text).toContain('Bests in the window: Low round 67');
    expect(out.model_text).not.toMatch(/Only|that count in the past year|roster today/);
  });
});

function statsPage(over: Partial<PlayerStatsScreen> = {}): PlayerStatsScreen {
  return {
    name: 'Maya Ortiz',
    win: { rounds: 6, avg: 74.2, toPar: 2.2, sgPerRound: 0.42, sgRounds: 5, sgShotRounds: 5, sgLegs: { tee: 0.1, approach: -0.31, around: 0.22, putting: 0.41 }, holeRounds: 6, lastRoundDate: '2026-11-02' },
    season: { rounds: 14, avg: 74.61, toPar: 2.6 },
    teamAvg: 75.1,
    puttBands: null,
    rounds: [{ id: 'round-1', course: 'Pine Hill', date: 'Nov 2', iso: '2026-11-02', type: 'tournament', holes: 18, score: 73, toPar: 1, fairwaysPct: 60, girPct: 61, scramblePct: 50, putts: 31, sg: 0.5, sgLegs: [0.1, 0.1, 0.1, 0.2] }],
    comparisons: [
      { label: 'SG putting', group: 'Strokes gained', you: 0.41, team: 0.05, bench: null, unit: '', digits: 2, lowerIsBetter: false, signed: true },
      { label: 'Scoring avg', group: 'Scoring', you: 74.2, team: 75.1, bench: null, unit: '', digits: 1, lowerIsBetter: true },
    ],
    extra: { toughest: null, pressure: { gap: null, pressureRounds: 0, practiceRounds: 0 }, opening: null, approach: null, holesError: false, approachError: false, puttsError: false, truncated: false, compare: null, byType: [{ type: 'tournament', rounds: 6, avg: 74.2, toPar: 2.2, gir: null, fairways: null, scrambling: null, putts: null, puttRounds: 0, sg: null, sgRounds: 0 }] },
    roundsError: false, statsError: false, cacheError: false,
    ...over,
  } as PlayerStatsScreen;
}

describe('get_player_stats with a kind of round', () => {
  it('reads the Stats page with the filter on, and every line says so', async () => {
    const playerStats = vi.fn(async () => statsPage());
    const out = await run(coach, 'get_player_stats', { player_ids: [MAYA], round_type: 'tournament', sections: ['splits'] }, { playerStats });
    expect(playerStats.mock.calls).toEqual([[MAYA, 'last10', { round_type: 'tournament' }]]);
    expect([out.summary, out.window_label]).toEqual(['Maya Ortiz: Stats, last 10 tournament rounds.', 'last 10 tournament rounds']);
    expect(out.model_text).toContain('Maya Ortiz, strokes gained putting, last 10 tournament rounds: +0.41 against the Tour benchmark, over 5 tournament rounds, all 5 shot-tracked | team average +0.05');
    expect(out.model_text).toContain('Maya Ortiz, scoring average, last 10 tournament rounds: 74.2, over 6 tournament rounds | team average 75.1');
    // The split by kind of round is one kind here: nothing is "left out above", since the figures above are that kind too.
    expect(out.model_text).not.toContain('practice included here');
  });

  it('a season asked for by its days has no earlier window, and says it the way a season does', async () => {
    const out = await run(coach, 'get_player_stats', { player_ids: [MAYA], window: 'last_season' }, { playerStats: async () => statsPage() });
    expect(out.model_text).toContain('Stats has no earlier window to compare last season with (a season has none).');
  });

  it('a player\u2019s own read is as it was: their own page and no filter, whatever the model adds', async () => {
    const playerStats = vi.fn(async () => statsPage());
    // The schema offers neither field, so a call that adds one is refused before anything is read.
    for (const extra of [{ round_type: 'qualifier' }, { player_ids: [ELI] }, { from: '2026-09-01' }]) await expect(run(maya, 'get_player_stats', extra, { playerStats })).rejects.toThrow();
    expect(playerStats).not.toHaveBeenCalled();
    await run(maya, 'get_player_stats', {}, { playerStats });
    expect(playerStats.mock.calls).toEqual([[MAYA, 'last10']]);
  });

  it('a day that is not on the calendar is said, and nothing is read', async () => {
    const playerStats = vi.fn(async () => statsPage());
    const out = await run(coach, 'get_player_stats', { player_ids: [MAYA], from: '2026-02-30' }, { playerStats });
    expect([out.coverage, playerStats.mock.calls.length]).toEqual(['unavailable', 0]);
    expect(out.coverage_note).toContain('2026-02-30 is not a day on the calendar.');
  });
});

describe('places', () => {
  it('two players on the same figure as it is said share a place, whatever decimals lie behind it', () => {
    const rows = [{ id: 'a', value: 74.16 }, { id: 'b', value: 74.24 }, { id: 'c', value: 74.31 }, { id: 'd', value: null }];
    expect(ranked(rows, true, 1).map((r) => [r.id, r.place])).toEqual([['a', 1], ['b', 1], ['c', 3], ['d', null]]);
    expect(ranked(rows, false, 2).map((r) => [r.id, r.place])).toEqual([['c', 1], ['b', 2], ['a', 3], ['d', null]]);
  });
});
