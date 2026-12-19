import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * The shot-level read of getDetailedStats (queryDetailedStatsWithClient) pages golf_shots past PostgREST's 1,000-row cap. It used to ask for
 * one page after another, so a player with 16,000 shots waited on 17 round trips in a row (Sentry JAVASCRIPT-NEXTJS-17K, an N+1 on
 * /golf/dashboard/stats). It now asks for the pages in growing batches (clubhouse/data/paging.ts), so the same read waits on 5.
 *
 * The mock answers each query after a tick and counts how many "waves" the golf_shots reads came in: a query that starts while none is in
 * flight begins a new wave, so a sequential pager has one wave per page and a batched one has one per batch.
 */

const PAGE = 1000;
const SHOTS = 16 * PAGE;
const shotRows = Array.from({ length: SHOTS }, (_, i) => ({ id: `s${String(i).padStart(6, '0')}`, round_id: 'r1', hole_number: 1 + (i % 18), shot_number: 1 }));
const roundRow = {
  id: 'r1', round_date: '2026-12-01', course_name: 'TPC', round_type: 'practice', total_score: 72, score_to_par: 0, holes_played: 18,
  total_fairways_hit: 10, total_fairways: 14, total_gir: 12, total_gir_possible: 18, total_putts: 30, front_nine: 36, back_nine: 36,
};

const probe = vi.hoisted(() => ({ inFlight: 0, maxInFlight: 0, waves: 0, shotQueries: 0, shotsToCalculator: -1 }));

function makeQuery(table: string) {
  let range: [number, number] | null = null;
  const chain: Record<string, unknown> = {};
  chain.select = vi.fn(() => chain);
  for (const m of ['eq', 'gte', 'lte', 'not', 'order', 'filter', 'in', 'or', 'limit']) chain[m] = vi.fn(() => chain);
  chain.range = vi.fn((from: number, to: number) => {
    range = [from, to];
    return chain;
  });
  chain.then = (resolve: (value: unknown) => unknown) => {
    const isShots = table === 'golf_shots';
    if (isShots) {
      if (probe.inFlight === 0) probe.waves += 1;
      probe.inFlight += 1;
      probe.maxInFlight = Math.max(probe.maxInFlight, probe.inFlight);
      probe.shotQueries += 1;
    }
    const rows = table === 'golf_rounds' ? [roundRow] : isShots ? shotRows : [];
    const out = range ? rows.slice(range[0], range[1] + 1) : rows;
    return new Promise((done) => setTimeout(done, isShots ? 5 : 0))
      .then(() => {
        if (isShots) probe.inFlight -= 1;
        return { data: out, error: null, count: out.length };
      })
      .then(resolve);
  };
  return chain;
}

const mocks = vi.hoisted(() => ({ calculateStatsFromShots: vi.fn() }));
const mockFrom = vi.fn((table: string) => makeQuery(table));

vi.mock('@/lib/supabase/server', () => ({
  createClient: vi.fn(async () => ({
    from: mockFrom,
    rpc: vi.fn(async () => ({ data: 1, error: null })),
    auth: { getUser: vi.fn(async () => ({ data: { user: { id: 'user-1' } }, error: null })) },
  })),
}));
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: vi.fn(() => ({ from: mockFrom, rpc: vi.fn(async () => ({ data: 1, error: null })) })) }));
vi.mock('@/lib/server-error-logger', () => ({
  logServerError: vi.fn(async () => undefined),
  logServerEvent: vi.fn(async () => undefined),
  logServerException: vi.fn(async () => undefined),
}));
vi.mock('@/lib/auth/verify-player-access', () => ({ verifyPlayerAccess: vi.fn(async () => ({ allowed: true, reason: 'self' as const })) }));
vi.mock('@/lib/admin/observed-action', () => ({ withAdminObserved: (_n: string, _m: unknown, fn: unknown) => fn }));
vi.mock('@/lib/utils/golf-stats-calculator-shots', () => ({ calculateStatsFromShots: mocks.calculateStatsFromShots }));

import { getDetailedStats } from '../stats-data';

describe('getDetailedStats: the shot read pages in batches', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    Object.assign(probe, { inFlight: 0, maxInFlight: 0, waves: 0, shotQueries: 0, shotsToCalculator: -1 });
    mocks.calculateStatsFromShots.mockImplementation((shots: unknown[]) => {
      probe.shotsToCalculator = shots.length;
      return { roundsPlayed: 1, holesPlayed: 0 };
    });
  });

  it('reads all 16,000 shots, in 5 waves of requests instead of 17 in a row', async () => {
    await getDetailedStats('player-1', undefined, { preset: 'last5' });
    expect(probe.shotsToCalculator).toBe(SHOTS);
    expect(probe.maxInFlight).toBeGreaterThan(1);
    expect(probe.waves).toBe(5);
    // Batches may ask for pages past the end (each is empty): 23 queries, against the 17 the one-at-a-time read made.
    expect(probe.shotQueries).toBe(23);
  });
});
