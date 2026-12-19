import { describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

import type { ToolContext } from '../engine/tool';
import { getDistanceReport, getMyDistanceReport } from '../readers';
import { calculateStatsFromShots } from '@/lib/utils/golf-stats-calculator-shots';
import { GOLDEN_ROUND_INFOS, g1HoleInfos, g1RawShots, g2HoleInfos } from '@/clubhouse/__tests__/stats-golden.fixtures';

const ME = '11111111-1111-4111-8111-111111111111';
const OTHER = '22222222-2222-4222-8222-222222222222';
const roster = [{ id: ME, name: 'Synthetic Golfer' }, { id: OTHER, name: 'Synthetic Teammate' }];
const golden = () => calculateStatsFromShots(g1RawShots(), [...g1HoleInfos({ stored: true }), ...g2HoleInfos()], [...GOLDEN_ROUND_INFOS]);
const page = (stats: unknown, extra: object = {}) => ({ stats, statsError: false, rounds: [], win: { rounds: 10, lastRoundDate: '2026-02-01' }, ...extra });

function ctx(kind: 'coach' | 'player', playerStats: (id: string, w: string) => Promise<unknown>): ToolContext {
  const who = kind === 'coach' ? { coach_id: 'c1', user_id: 'u1', team_id: 't', team_name: 'Synthetic University', timezone: 'America/New_York', roster } : { player_id: ME, user_id: 'u2', team_id: 't', team_name: 'Synthetic University', timezone: 'America/New_York', roster };
  return { who, sb: {}, loaders: { playerStats } } as unknown as ToolContext;
}

describe('get_distance_report reads the Stats page, nothing else', () => {
  it('asks the page loader for the window named, and answers with the page’s cells and their samples', async () => {
    const load = vi.fn(async (_id: string, _w: string) => page(golden()));
    const out = (await getDistanceReport.run(ctx('coach', load), { player_id: ME, window: 'last10' })) as { measurements: Array<{ metric_id: string; sample_size: number; unit: string }>; window_label?: string; coverage: string };
    expect(load).toHaveBeenCalledWith(ME, 'last10');
    expect(out.window_label).toBe('last 10 rounds');
    expect(out.measurements.length).toBeGreaterThan(0);
    expect(out.measurements.every((m) => m.sample_size > 0 && /^(strokes_to_finish|proximity_green_hit)_/.test(m.metric_id))).toBe(true);
    expect(out.measurements.some((m) => /sg_|strokes_gained/.test(m.metric_id))).toBe(false);
    expect(out.coverage).toBe('complete');
  });

  it('a player is only ever given their own table, whatever id is asked for', async () => {
    const load = vi.fn(async (_id: string, _w: string) => page(golden()));
    await getMyDistanceReport.run(ctx('player', load), { window: 'last10' });
    expect(load).toHaveBeenCalledTimes(1);
    expect(load.mock.calls[0]![0]).toBe(ME);
  });

  it('a stats read from before counts existed shows no sample it cannot stand behind', async () => {
    const { approachCells: _a, atgCells: _b, ...noCounts } = golden();
    void _a;
    void _b;
    const out = (await getDistanceReport.run(ctx('coach', async () => page(noCounts)), { player_id: ME, window: 'last10' })) as { measurements: unknown[]; coverage: string; coverage_note: string | null };
    expect(out.measurements).toEqual([]);
    expect(out.coverage).toBe('partial');
    expect(out.coverage_note).toMatch(/counts/i);
  });

  it('an unreadable page is unread, never zeros', async () => {
    const out = (await getDistanceReport.run(ctx('coach', async () => page(null, { statsError: true })), { player_id: ME, window: 'last10' })) as { measurements: unknown[]; coverage: string };
    expect(out.measurements).toEqual([]);
    expect(out.coverage).toBe('partial');
  });

  it('a window with no approaches is empty, not a table of zeros', async () => {
    const out = (await getDistanceReport.run(ctx('coach', async () => page(calculateStatsFromShots([], [], []))), { player_id: ME, window: 'season' })) as { measurements: unknown[]; coverage: string };
    expect(out.measurements).toEqual([]);
    expect(out.coverage).toBe('empty');
  });
});

describe('get_distance_report with ask_influence_v1', () => {
  const cell = (v: readonly number[]) => (v.length ? { n: v.length, sum: v.reduce((a, x) => a + x, 0), ss: v.reduce((a, x) => a + x * x, 0), min: Math.min(...v), max: Math.max(...v) } : { n: 0, sum: 0 });
  const bands = (f: readonly number[], r: readonly number[]) => ({ '125_150': { fairway: cell(f), rough: cell(r), sand: cell([]), greenHit: cell([]) } });
  const shown = { approachEff125_150: { fairway: 3, rough: 4, sand: null }, approachProx125_150: null };
  const NOW = { ...shown, approachCells: bands([3, 3.1, 2.9, 3, 3, 3.1, 2.9, 3], [4, 4.1, 3.9, 4, 4, 4.1, 3.9, 4]) };
  const WIDE = { ...shown, approachCells: bands([3, 3.1, 2.9, 3, 3, 3.1, 2.9, 3, 3, 3.1, 2.9, 3, 3, 3.1, 2.9, 3], [4, 4.1, 3.9, 4, 4, 4.1, 3.9, 4, 4, 4.1, 3.9, 4, 4, 4.1, 3.9, 4]) };
  const withFlag = (on: boolean, playerStats: (id: string, w: string) => Promise<unknown>): ToolContext => {
    const c = ctx('coach', playerStats) as unknown as { loaders: Record<string, unknown> };
    c.loaders.askInfluence = on;
    return c as unknown as ToolContext;
  };
  type Out = { detail: { report: unknown; influence?: { prior: { compared: boolean; rounds: number | null }; counts: Record<string, number> } }; measurements: Array<{ metric_id: string; value: number; sample_size: number }>; model_text?: string };

  it('off: the report is exactly what it was, there is no influence, and only one page is read', async () => {
    const load = vi.fn(async (_id: string, w: string) => page(w === 'last10' ? NOW : WIDE, { win: { rounds: w === 'last10' ? 10 : 20, lastRoundDate: '2026-02-01' } }));
    const off = (await getDistanceReport.run(withFlag(false, load), { player_id: ME, window: 'last10' })) as unknown as Out;
    expect(load).toHaveBeenCalledTimes(1);
    expect(off.detail.influence).toBeUndefined();
    expect(off.measurements.some((m) => m.metric_id.startsWith('lie_gap_'))).toBe(false);
  });

  it('on: the original report and measurements are unchanged, the influence is added beside them, and the earlier rounds are the wider window minus this one', async () => {
    const load = vi.fn(async (_id: string, w: string) => page(w === 'last10' ? NOW : WIDE, { win: { rounds: w === 'last10' ? 10 : 20, lastRoundDate: '2026-02-01' } }));
    const off = (await getDistanceReport.run(withFlag(false, load), { player_id: ME, window: 'last10' })) as unknown as Out;
    load.mockClear();
    const on = (await getDistanceReport.run(withFlag(true, load), { player_id: ME, window: 'last10' })) as unknown as Out;
    expect(load.mock.calls.map((c) => c[1])).toEqual(['last10', 'last20']);
    expect(on.detail.report).toEqual(off.detail.report);
    // The figures, not the timestamps: each read stamps its own time.
    const figures = (ms: Out['measurements']) => ms.map((m) => ({ id: m.metric_id, value: m.value, n: m.sample_size }));
    expect(figures(on.measurements.filter((m) => !m.metric_id.startsWith('lie_gap_')))).toEqual(figures(off.measurements));
    expect(on.detail.influence!.prior).toMatchObject({ compared: true, rounds: 10 });
    expect(on.detail.influence!.counts.steady).toBe(1);
    expect((on.detail as unknown as { experiments: Array<{ lie: string; brief: { eligible: boolean } }> }).experiments).toEqual([expect.objectContaining({ lie: 'rough', brief: expect.objectContaining({ eligible: true }) })]);
    expect(on.model_text ?? JSON.stringify(on)).toMatch(/draft_practice_plan/);
    expect((off.detail as unknown as { experiments?: unknown }).experiments).toBeUndefined();
    expect(on.model_text ?? JSON.stringify(on)).toMatch(/125 to 150 yards rough against fairway: \+1\.00 .*: steady/);
  });

  it('on with a window that has no wider one, or an unreadable wider page: still read, and says the earlier rounds were not compared', async () => {
    const season = (await getDistanceReport.run(withFlag(true, async () => page(NOW)), { player_id: ME, window: 'season' })) as unknown as Out;
    expect(season.detail.influence!.prior.compared).toBe(false);
    const wideFails = (await getDistanceReport.run(withFlag(true, async (_id, w) => (w === 'last10' ? page(NOW) : Promise.reject(new Error('down')))), { player_id: ME, window: 'last10' })) as unknown as Out;
    expect(wideFails.detail.influence!.prior.compared).toBe(false);
    expect(wideFails.detail.influence!.counts.steady).toBe(1);
  });

  it('on with an empty window: no influence, the empty answer as before', async () => {
    const out = (await getDistanceReport.run(withFlag(true, async () => page(calculateStatsFromShots([], [], []))), { player_id: ME, window: 'season' })) as unknown as Out & { coverage: string };
    expect(out.detail.influence).toBeUndefined();
    expect(out.coverage).toBe('empty');
  });
});

describe('ask_metric_scope_v1, the kill switch', () => {
  const withScope = (value: boolean | undefined, who: 'coach' | 'player', load: (id: string, w: string) => Promise<unknown>): ToolContext => {
    const c = ctx(who, load) as unknown as { loaders: Record<string, unknown> };
    if (value !== undefined) c.loaders.askMetricScope = value;
    return c as unknown as ToolContext;
  };

  it('off: no figure, no page read, a pointer to the Stats page, for a coach and for a player', async () => {
    const load = vi.fn(async (_id: string, _w: string) => page(golden()));
    const coach = (await getDistanceReport.run(withScope(false, 'coach', load), { player_id: ME, window: 'last10' })) as unknown as { measurements: unknown[]; summary: string; coverage: string };
    const mine = (await getMyDistanceReport.run(withScope(false, 'player', load), { window: 'last10' })) as unknown as { measurements: unknown[]; summary: string };
    expect(load).not.toHaveBeenCalled();
    for (const out of [coach, mine]) {
      expect(out.measurements).toEqual([]);
      expect(JSON.stringify(out)).toMatch(/switched off/);
      expect(JSON.stringify(out)).toMatch(/Strokes to hole out/);
    }
  });

  it('on, or not set: the report as before', async () => {
    const load = vi.fn(async (_id: string, _w: string) => page(golden()));
    for (const v of [true, undefined]) {
      const out = (await getDistanceReport.run(withScope(v, 'coach', load), { player_id: ME, window: 'last10' })) as unknown as { measurements: unknown[] };
      expect(out.measurements.length).toBeGreaterThan(0);
    }
  });
});

describe('ask_distance_report_v1 stamps the form on the read', () => {
  it('table when explicitly off, matrix when on or not set; the figures are the same', async () => {
    const load = async () => page(golden());
    const read = async (v: boolean | undefined) => {
      const c = ctx('coach', load) as unknown as { loaders: Record<string, unknown> };
      if (v !== undefined) c.loaders.askDistanceReport = v;
      return (await getDistanceReport.run(c as unknown as ToolContext, { player_id: ME, window: 'last10' })) as unknown as { detail: { render: string; report: unknown } };
    };
    const [off, on, unset] = [await read(false), await read(true), await read(undefined)];
    expect([off.detail.render, on.detail.render, unset.detail.render]).toEqual(['table', 'matrix', 'matrix']);
    expect(off.detail.report).toEqual(on.detail.report);
  });
});

describe('get_distance_report with a cell', () => {
  it('lists the holes behind that cell from the same read, and nothing extra when no cell is asked', async () => {
    const s = golden();
    const row = (s.approachCells ? Object.entries(s.approachCells) : []).flatMap(([bucket, c]) => (['rough', 'fairway', 'sand'] as const).filter((l) => c[l].n > 0).map((l) => ({ bucket, l }))).find((x) => x.bucket === '125_150' || x.bucket === '100_125')!;
    const [from, to] = row.bucket === '125_150' ? [125, 150] : [100, 125];
    const load = vi.fn(async () => page(s));
    const withCell = (await getDistanceReport.run(ctx('coach', load), { player_id: ME, window: 'last10', cell: `${from}-${to} ${row.l}` })) as unknown as { detail: { cell?: { n: number; reconciles: boolean; holes: unknown[] } }; model_text?: string };
    expect(load).toHaveBeenCalledTimes(1);
    expect(withCell.detail.cell).toMatchObject({ reconciles: true });
    expect(withCell.detail.cell!.holes.length).toBeGreaterThan(0);
    expect(JSON.stringify(withCell)).toMatch(/holes behind/);
    const without = (await getDistanceReport.run(ctx('coach', load), { player_id: ME, window: 'last10' })) as unknown as { detail: { cell?: unknown } };
    expect(without.detail.cell).toBeUndefined();
  });

  it('a cell that is not a cell is said so, and the report is still read', async () => {
    const out = (await getDistanceReport.run(ctx('coach', async () => page(golden())), { player_id: ME, window: 'last10', cell: 'the rough one' })) as unknown as { detail: { cell?: unknown }; measurements: unknown[]; model_text?: string };
    expect(out.detail.cell).toBeUndefined();
    expect(out.measurements.length).toBeGreaterThan(0);
    expect(JSON.stringify(out)).toMatch(/is not a cell/);
  });
});
