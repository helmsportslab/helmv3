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
