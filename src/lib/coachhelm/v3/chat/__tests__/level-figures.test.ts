import { describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

import { benchmarkSource, comparisonsFor, getBenchmarks, type StandingLite } from '../benchmark-reads';
import { pgrst } from './pgrst-double';

// Owner, 11 Dec 2026: Ask never compares a player or a team with a Division I, II or III average or any other college or high-school
// "level" average. Team and Tour comparisons stay. (This file used to test how a level figure was sourced; the level is gone.)

const row = (over: Record<string, unknown> = {}) =>
  ({ metric_id: 'gir_pct', season: '2024', display_label: 'GIR', pga_tour_value: 66, korn_ferry_value: 64, div1_avg_value: 58, div2_avg_value: 52, div3_avg_value: 48, hs_avg_value: 40, pga_p25: 62, pga_p50: 66, pga_p75: 70, source: 'Tour', ...over }) as never;
const standing: StandingLite = { player_id: 'p1', metric_id: 'gir_pct', player_value: 60, team_avg: 57, team_n: 9, team_pct: 50, basis: null };

describe('no division or level comparison, ever', () => {
  it('a player’s figure carries the team and the Tour, and nothing else', () => {
    const team = { kind: 'missing' as const, reason: 'x', note: 'x' };
    const got = comparisonsFor({ metricId: 'gir_pct', std: row(), tour: 'pga', standing, team, teamFigure: false });
    expect(got.map((c) => c.kind)).toEqual(['team', 'tour']);
    expect(JSON.stringify(got)).not.toMatch(/Division|college|"level"|58|52|48/i);
  });

  it('a team’s own figure carries the Tour only', () => {
    const team = { kind: 'missing' as const, reason: 'x', note: 'x' };
    const got = comparisonsFor({ metricId: 'gir_pct', std: row(), tour: 'pga', standing: null, team, teamFigure: true });
    expect(got.every((c) => c.kind !== 'level')).toBe(true);
  });

  it('the source has no division read, and the standards read selects no college or high-school column', async () => {
    const { sb, calls } = pgrst({ golf_pga_standards: { rows: [] }, golf_team_seasons: { rows: [{ division: 'D1' }] }, golf_division_cohort: { rows: [] } });
    const source = benchmarkSource(sb, 'team-1') as unknown as Record<string, unknown>;
    expect(source.level).toBeUndefined();
    expect(source.divisionCohort).toBeUndefined();
    await benchmarkSource(sb, 'team-1').standards();
    const selects = calls.filter((c) => c.method === 'select').map((c) => String(c.args[0]));
    expect(selects.join(' ')).not.toMatch(/div\d|hs_avg|korn_ferry|level_/);
    expect(calls.some((c) => c.table === 'golf_division_cohort' || c.table === 'golf_team_seasons')).toBe(false);
  });

  it('the benchmarks read lists the Tour only, with no level label, even when the table holds division columns', async () => {
    const source = {
      tour: async () => 'pga' as const,
      standards: async () => new Map([['gir_pct', row()]]),
      standing: async () => new Map(),
      cohort: async () => null,
      role: 'coach' as const,
    };
    const { sb } = pgrst({ golf_metric_definitions: { rows: [] } });
    const ctx = { coach_id: 'c1', user_id: 'u1', team_id: 'team-1', team_name: 'Varsity', timezone: 'America/New_York', roster: [] } as never;
    const env = await getBenchmarks(sb, ctx, source as never, { metric_ids: ['gir_pct'] }, { role: 'coach' });
    const text = JSON.stringify(env);
    expect(text).not.toMatch(/Division|D1|d1|d2|d3|"hs"|college|team_level/);
    expect((env.detail as { benchmarks: Array<{ levels: Record<string, unknown> }> }).benchmarks[0]!.levels).toEqual({ pga: { label: expect.any(String), value: 66 } });
  });
});
