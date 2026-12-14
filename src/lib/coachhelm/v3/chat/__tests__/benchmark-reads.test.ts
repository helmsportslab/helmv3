import { describe, expect, it, vi } from 'vitest';
import type { CoachChatContext } from '../context';

vi.mock('server-only', () => ({}));
vi.mock('@/lib/server-error-logger', () => ({ logServerError: vi.fn(async () => {}) }));
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => { throw new Error('the service client must not be used'); } }));

import { benchmarkSource, getBenchmarks, getMetricDefinitions, STANDING_ID_BY_CHAT_ID, tourForGender } from '../benchmark-reads';
import { type ToolEnvelope } from '../provenance';
import { auditNumericClaims, collectEnvelopeNumbers } from './grounded';
import { person, pgrst, type Tables } from './pgrst-double';

const ctx: CoachChatContext = { coach_id: 'c1', user_id: 'u1', team_id: 'team-1', team_name: 'Varsity', timezone: 'America/New_York', roster: [person('p1', 'Owen Carter'), person('p2', 'Cole Bennett'), person('p3', 'Dylan Reed'), person('p4', 'Ethan Park'), person('p5', 'Max Hill'), person('p6', 'Leo Marsh'), person('p7', 'Sam Cole')] };

const std = (tour: string, metric: string, v: Partial<Record<string, number | null>> = {}) => ({
  tour,
  metric_id: metric,
  season: '2024',
  display_label: metric,
  pga_tour_value: null,
  korn_ferry_value: null,
  div1_avg_value: null,
  div2_avg_value: null,
  div3_avg_value: null,
  hs_avg_value: null,
  pga_p25: null,
  pga_p50: null,
  pga_p75: null,
  source: `${tour} ${metric} source`,
  ...v,
});

const tables = (gender = 'mens', division: string | null = 'D3', orgDivision: string | null = null): Tables => ({
  golf_teams: { rows: [{ id: 'team-1', gender, organization_id: 'org-1' }] },
  organizations: { rows: [{ id: 'org-1', division: orgDivision }] },
  golf_team_seasons: { rows: division ? [{ team_id: 'team-1', season: '2026-27', division }, { team_id: 'team-1', season: '2024-25', division: 'd1' }] : [] },
  golf_pga_standards: {
    rows: [
      std('pga', 'gir_pct', { pga_tour_value: 66, div1_avg_value: 60, div3_avg_value: 50, hs_avg_value: 40, pga_p25: 62, pga_p50: 66, pga_p75: 72 }),
      std('lpga', 'gir_pct', { pga_tour_value: 70, div1_avg_value: 63 }),
      std('pga', 'sg_putting', { pga_tour_value: 0, pga_p25: -0.3, pga_p50: 0, pga_p75: 0.4 }),
      std('lpga', 'sg_putting', { pga_tour_value: 0 }),
      std('pga', 'sg_ott', { pga_tour_value: 0 }),
      std('pga', 'approach_proximity_50_125ft', { pga_tour_value: 18, div1_avg_value: 28 }),
      std('pga', 'putt_miss_bias_high_pct'),
      std('pga', 'scrambling_pct_sand', { pga_tour_value: 50, div1_avg_value: 40 }),
    ],
  },
  golf_metrics: {
    rows: [
      { metric_id: 'gir_pct', display_label: 'GIR %', unit: 'percent', direction: 'higher_better' },
      { metric_id: 'sg_putting', display_label: 'SG: Putting', unit: 'strokes', direction: 'higher_better' },
      { metric_id: 'approach_proximity_50_125ft', display_label: 'Approach Proximity 50-125 yd', unit: 'feet', direction: 'lower_better' },
      { metric_id: 'putt_miss_bias_high_pct', display_label: 'Putt Miss High %', unit: 'percent', direction: 'lower_better' },
    ],
  },
  // Each player's GIR over all recorded rounds (the stats cache): the team's window values. Mean 54.6; Owen is 3rd of 7 (higher is better).
  golf_player_stats_cache: {
    rows: [58.3, 71.9, 40, 50, 55, 62, 45].map((gir, i) => ({ player_id: `p${i + 1}`, rounds_played: 12, gir_percentage: gir, greens_hit: Math.round(gir * 2), greens_total: 200, updated_at: '2026-11-07T00:00:00Z' })),
  },
  golf_player_standing: {
    rows: [
      { player_id: 'p1', metric_id: 'gir_pct', player_value: 58.123, level_avg: 61.5, level_n: 70, level_pct: 30.4, team_avg: 57.2, team_n: 9, team_pct: 55.5, basis: null, computed_at: '2026-11-07T02:20:00+00:00' },
      { player_id: 'p1', metric_id: 'approach_proximity_50_125ft', player_value: 29, level_avg: 27, level_n: 70, level_pct: 40, team_avg: 30, team_n: 3, team_pct: 50, basis: 'on_green', computed_at: '2026-11-07T02:20:00+00:00' },
      { player_id: 'p2', metric_id: 'gir_pct', player_value: 71.9, level_avg: 61.5, level_n: 70, level_pct: 90, team_avg: 57.2, team_n: 9, team_pct: 99, basis: null, computed_at: '2026-11-07T02:20:00+00:00' },
    ],
  },
});

describe('tourForGender', () => {
  it('grades a women’s team against the LPGA, everyone else against the PGA Tour', () => {
    expect(tourForGender('womens')).toBe('lpga');
    expect(tourForGender('mens')).toBe('pga');
    expect(tourForGender(null)).toBe('pga');
  });
});

type Ref = { kind: string; label: string; value: number | null; place_percent: number | null; place: number | null; place_of: number | null; note: string | null; missing_reason: string | null };
type StandingRowOut = { metric_id: string; player_value: number; comparisons: Ref[]; gaps: Record<string, number | null> };
const standingOf = (e: ToolEnvelope) => (e.detail as { standing: { player: string; rows: StandingRowOut[] } }).standing;
const row = (e: ToolEnvelope, id: string) => standingOf(e).rows.find((r) => r.metric_id === id)!;
const kinds = (r: StandingRowOut) => r.comparisons.map((c) => c.kind);

describe('get_benchmarks (coach)', () => {
  // Owner, 11 Dec 2026: no division or level average, ever. Team and Tour stay.
  it('reads a player against the team, then the Tour, each with where the player sits, and never a division', async () => {
    const { sb } = pgrst(tables());
    const e = await getBenchmarks(sb, ctx, benchmarkSource(sb, 'team-1', { ctx }), { metric_ids: ['gir_pct'], player_id: 'p1' }, { role: 'coach' });
    const r = row(e, 'gir_pct');
    expect(kinds(r)).toEqual(['team', 'tour']);
    expect(r.comparisons).toEqual([
      // The team is the roster's values over the figure's own window: here the stats cache's (all recorded rounds), mean 54.6, Owen 3rd of 7.
      { kind: 'team', label: 'Team average of the players’ figures, all rounds on record', value: 54.6, place_percent: null, place: 3, place_of: 7, note: 'Rank 3 of 7 players with a figure; 1 is best.', missing_reason: null },
      { kind: 'tour', label: 'PGA Tour', value: 66, place_percent: null, place: null, place_of: null, note: null, missing_reason: null },
    ]);
    expect(r.gaps).toEqual({ vs_team: 3.7, vs_tour: -7.7 });
    expect(JSON.stringify(e)).not.toMatch(/Division|college|"level"|vs_level|61\.5/i);
    // The row says the window its figures are over; the standing's own all-rounds figure is kept apart.
    expect(r).toMatchObject({ window: 'cache', player_value: 58.3, standing_value: 58.12 });
    expect(standingOf(e).player).toBe('Owen Carter');
    // The teammate’s row is not in it.
    expect(JSON.stringify(e.detail)).not.toContain('71.9');
  });

  it('lists the Tour only, whatever division the team has on record and whatever the table holds for one', async () => {
    for (const division of ['D3', null] as const) {
      const { sb, of } = pgrst(tables('mens', division, 'NCAA D1'));
      const e = await getBenchmarks(sb, ctx, benchmarkSource(sb, 'team-1', { ctx }), { metric_ids: ['gir_pct'] }, { role: 'coach' });
      const d = e.detail as { team_level?: unknown; benchmarks: Array<{ levels: Record<string, { label: string; value: number }>; tour_percentiles?: unknown; source: string }> };
      expect(d.team_level).toBeUndefined();
      expect(d.benchmarks[0]!.levels).toEqual({ pga: { label: 'PGA Tour', value: 66 } });
      expect(d.benchmarks[0]!.tour_percentiles).toEqual({ p25: 62, p50: 66, p75: 72 });
      expect(d.benchmarks[0]!.source).toBe('PGA Tour 2024');
      expect(e.coverage_note ?? '').not.toMatch(/Level|Division/);
      expect(of('golf_team_seasons')).toEqual([]);
      expect(of('organizations')).toEqual([]);
    }
  });

  it('gives the team and the Tour with no division on record; a women’s team gets the LPGA', async () => {
    const mens = pgrst(tables('mens', null));
    const m = row(await getBenchmarks(mens.sb, ctx, benchmarkSource(mens.sb, 'team-1', { ctx }), { metric_ids: ['gir_pct'], player_id: 'p1' }, { role: 'coach' }), 'gir_pct');
    expect(kinds(m)).toEqual(['team', 'tour']);
    expect(m.comparisons[0]).toMatchObject({ kind: 'team', value: 54.6, place: 3, place_of: 7 });
    expect(m.comparisons[1]).toMatchObject({ kind: 'tour', value: 66 });
    expect(m.gaps).toEqual({ vs_team: 3.7, vs_tour: -7.7 });
    const womens = pgrst(tables('womens', null));
    const w = row(await getBenchmarks(womens.sb, ctx, benchmarkSource(womens.sb, 'team-1', { ctx }), { metric_ids: ['gir_pct'], player_id: 'p1' }, { role: 'coach' }), 'gir_pct');
    expect(w.comparisons[1]).toMatchObject({ kind: 'tour', label: 'LPGA Tour', value: 70 });
    expect(womens.of('golf_pga_standards').some((c) => c.method === 'eq' && c.args[0] === 'tour' && c.args[1] === 'lpga')).toBe(true);
  });

  it('lists a missing reference with its reason, never drops it, and never fills it with another', async () => {
    const t = tables();
    t.golf_player_standing!.rows!.push({ player_id: 'p1', metric_id: 'sg_putting', player_value: -0.4, team_avg: 0.1, team_n: 2, team_pct: null, basis: null, computed_at: '2026-11-07T02:20:00+00:00' });
    const { sb } = pgrst(t);
    const e = await getBenchmarks(sb, ctx, benchmarkSource(sb, 'team-1', { ctx }), { metric_ids: ['sg_putting', 'approach_proximity_50_125ft'], player_id: 'p1' }, { role: 'coach' });
    const sg = row(e, 'sg_putting');
    expect(kinds(sg)).toEqual(['team', 'tour']);
    expect(sg.comparisons[0]).toMatchObject({ kind: 'team', value: null, missing_reason: 'fewer than 5 players' });
    expect(sg.comparisons[0]!.note).toMatch(/Fewer than 5 players/);
    expect(sg.comparisons[1]).toMatchObject({ kind: 'tour', value: 0 });
    expect(sg.gaps).toEqual({ vs_team: null, vs_tour: -0.4 });
    // On-green proximity is not measured the way the Tour's is: the Tour is listed as not compared.
    const ap = row(e, 'approach_proximity_50_125ft');
    expect(ap.comparisons[1]).toMatchObject({ kind: 'tour', value: null });
    expect(ap.comparisons[1]!.note).toMatch(/not measured the way/);
    expect(ap.comparisons[1]!.missing_reason).toBe('not compared');
  });

  it('claims no Tour when the team’s tour cannot be read, and refuses a player off the roster before any query', async () => {
    const { sb } = pgrst({ ...tables(), golf_teams: { error: { message: 'down' } } });
    const e = await getBenchmarks(sb, ctx, benchmarkSource(sb, 'team-1', { ctx }), { metric_ids: ['gir_pct'] }, { role: 'coach' });
    expect(e.coverage).toBe('unavailable');
    expect(e.detail).toBeUndefined();
    const other = pgrst(tables());
    await expect(getBenchmarks(other.sb, ctx, benchmarkSource(other.sb, 'team-1', { ctx }), { metric_ids: ['gir_pct'], player_id: 'stranger' }, { role: 'coach' })).rejects.toMatchObject({ status: 403 });
    expect(other.of('golf_player_standing')).toEqual([]);
  });

  it('maps Ask’s own metric names to the standards’ and reports ones with no benchmark', async () => {
    expect(STANDING_ID_BY_CHAT_ID('sg_tee')).toBe('sg_ott');
    expect(STANDING_ID_BY_CHAT_ID('sand_save_pct')).toBe('scrambling_pct_sand');
    expect(STANDING_ID_BY_CHAT_ID('putts_per_round')).toBeNull();
    const { sb } = pgrst(tables());
    expect((await getBenchmarks(sb, ctx, benchmarkSource(sb, 'team-1', { ctx }), { metric_ids: ['putts_per_round'] }, { role: 'coach' })).coverage).toBe('empty');
  });

  it('marks a metric with no published Tour value as partial', async () => {
    const { sb } = pgrst(tables());
    const e = await getBenchmarks(sb, ctx, benchmarkSource(sb, 'team-1', { ctx }), { metric_ids: ['putt_miss_bias_high_pct'] }, { role: 'coach' });
    expect(e.coverage).toBe('partial');
    expect(e.coverage_note).toMatch(/No published Tour value/);
  });
});

describe('get_benchmarks (player)', () => {
  it('reads the session’s own standing against the team and the Tour, whatever the input names, and shows no teammate', async () => {
    const { sb, of } = pgrst(tables());
    const solo = { ...ctx, roster: [person('p1', 'Owen Carter')] };
    const e = await getBenchmarks(sb, solo, benchmarkSource(sb, 'team-1', { ctx: solo, role: 'player' }), { metric_ids: ['gir_pct'], player_id: 'p2' }, { role: 'player', playerId: 'p1' });
    const wire = JSON.stringify(e);
    expect(of('golf_player_standing').filter((c) => c.method === 'eq').map((c) => c.args)).toEqual([['player_id', 'p1']]);
    expect(wire).not.toContain('"player_id":"p2"');
    expect(wire).not.toContain('Cole Bennett');
    expect(wire).not.toContain('71.9');
    expect(standingOf(e).player).toBe('You');
    const r = row(e, 'gir_pct');
    expect(kinds(r)).toEqual(['team', 'tour']);
    // A player's team figure is the standing's, over all recorded rounds (a player cannot read teammates' windowed figures), with a share, not a rank.
    expect(r.comparisons[0]).toMatchObject({ label: 'Team average over all recorded rounds', value: 57.2, place_percent: 56, place: null, place_of: 9 });
  });
});

describe('benchmarks in the audit', () => {
  const named = [{ id: 'p1', name: 'Owen Carter' }];
  const audit = (e: ToolEnvelope, text: string) => auditNumericClaims(text, e.measurements, e.series, collectEnvelopeNumbers(e), [], 'America/New_York', { players: named }).map((c) => c.value);

  it('grounds the team and the Tour, and the gap to each, in a sentence that names its source', async () => {
    const { sb } = pgrst(tables());
    const e = await getBenchmarks(sb, ctx, benchmarkSource(sb, 'team-1', { ctx }), { metric_ids: ['gir_pct'], player_id: 'p1' }, { role: 'coach' });
    expect(audit(e, 'Owen hits 58.3% of greens, 3.7 above the team average of 54.6%, and 7.7 behind the 66% PGA Tour mark.')).toEqual([]);
  });


});

describe('a standing that could not be read is not a player with no standing', () => {
  const down = (): Tables => ({ ...tables(), golf_player_standing: { error: { code: '57014', message: 'canceling statement due to statement timeout' } } });

  it('the source answers null for a failed read and an empty map for a player with no rows', async () => {
    const failed = benchmarkSource(pgrst(down()).sb, 'team-1', { ctx });
    expect(await failed.standing(['p1'], ['gir_pct'])).toBeNull();
    const none = await benchmarkSource(pgrst(tables()).sb, 'team-1', { ctx }).standing(['p9'], ['gir_pct']);
    expect(none).toBeInstanceOf(Map);
    expect(none!.size).toBe(0);
  });

  it('logs the failed read', async () => {
    const { logServerError } = await import('@/lib/server-error-logger');
    vi.mocked(logServerError).mockClear();
    await benchmarkSource(pgrst(down()).sb, 'team-1', { ctx }).standing(['p1'], ['gir_pct']);
    expect(vi.mocked(logServerError)).toHaveBeenCalledTimes(1);
    expect(vi.mocked(logServerError).mock.calls[0]![1]).toMatchObject({ action: 'coachhelm.ask.benchmarks', errorCode: '57014', handled: true });
  });
});

describe('get_metric_definitions', () => {
  const defs: Tables = {
    golf_metrics: {
      rows: [
        { metric_id: 'putts_made_3_5ft_pct', display_label: 'Putts Made 3-5 ft', category: 'putting', unit: 'percent', direction: 'higher_better', description: 'Make percentage from 3-5 feet (Tour ~85%, the highest-leverage short-putt zone).', active: true },
        { metric_id: 'penalty_rate_per_round', display_label: 'Penalties per Round', category: 'course_mgmt', unit: 'count', direction: 'lower_better', description: 'Average penalty strokes per round. 70% of double bogeys start with a penalty (Part V.4 causal chain).', active: true },
        { metric_id: 'sg_ott', display_label: 'SG: Off the Tee', category: 'sg', unit: 'strokes', direction: 'higher_better', description: 'Strokes gained on par-4 and par-5 tee shots only.', active: true },
        { metric_id: 'old_metric', display_label: 'Old', category: 'sg', unit: 'strokes', direction: 'higher_better', description: 'x', active: false },
      ],
    },
  };

  it('gives label, unit, direction and a description without the Tour figures or the internal references the table quotes', async () => {
    const { sb } = pgrst(defs);
    const e = await getMetricDefinitions(sb, { metric_ids: ['putts_made_3_5ft_pct', 'penalty_rate_per_round', 'sg_tee'] });
    const d = (e.detail as { definitions: Array<{ metric_id: string; description?: string; direction: string }> }).definitions;
    expect(d.map((x) => x.metric_id).sort()).toEqual(['penalty_rate_per_round', 'putts_made_3_5ft_pct', 'sg_ott']);
    expect(d.find((x) => x.metric_id === 'putts_made_3_5ft_pct')!.description).toBe('Make percentage from 3-5 feet.');
    expect(JSON.stringify(e.detail)).not.toMatch(/Part V|85%/);
    expect(JSON.stringify(e.detail)).not.toContain('old_metric');
  });

  it('adds the stats-cache metrics the standards table does not carry', async () => {
    const { sb } = pgrst(defs);
    const e = await getMetricDefinitions(sb, { metric_ids: ['scoring_average'] });
    expect((e.detail as { definitions: Array<{ metric_id: string; direction: string }> }).definitions).toEqual([expect.objectContaining({ metric_id: 'scoring_average', direction: 'lower_better' })]);
  });

  it('says it could not read, rather than that nothing exists', async () => {
    const { sb } = pgrst({ golf_metrics: { error: { message: 'down' } } });
    expect((await getMetricDefinitions(sb, {})).coverage).toBe('unavailable');
  });
});
