import 'server-only';
import type { createClient } from '@/lib/supabase/server';
import { chunkIds } from '@/lib/supabase/chunk-ids';
import { getSprayChartData } from '@/app/golf/actions/stats-data';
import type { SprayChartShotGroup } from '@/app/golf/actions/stats-data-types';
import { getGolfAuthUser } from '@/lib/auth/session';
import { verifyPlayerAccess } from '@/lib/auth/verify-player-access';
import { runWithStatsActionContext, type StatsActionContext } from '@/lib/golf/stats-action-context';
import { aggregateApproachBuckets, type ApproachShotRow, type PgaRef } from '@/lib/golf/leak-map-buckets';
import { chLogServer } from '../lib/track-server';
import { fetchAllRowsTogether } from './paging';
import type { ChHoleRow } from './stats-figures';

type Supabase = Awaited<ReturnType<typeof createClient>>;

/**
 * The viewer's identity and access to this player, answered once for the shot-level actions (getDetailedStats, getSprayChartData).
 * Each of those is a server action that checks both itself (a sign-in read, then an access read) unless it runs inside the shared stats
 * context, as the Fairway stats page does: the two actions then spend two sign-in reads and two access checks on the same answer. Here
 * the sign-in is the request's own (the session already asked the auth server) and the access check is the actions' own
 * (`verifyPlayerAccess`, the canonical one), started with the first reads, so by the time the shot reads begin they cost nothing.
 * Null (an unreadable or degraded session, no access, any failure) leaves each action to check for itself, which is what it did before.
 */
export async function statsActionContext(supabase: Supabase, playerId: string): Promise<StatsActionContext | null> {
  try {
    const { user, degraded } = await getGolfAuthUser();
    if (!user || degraded) return null;
    const authorization = await verifyPlayerAccess(playerId, user.id, supabase);
    if (!authorization.allowed) return null;
    return { supabase, user, requestedPlayerId: playerId, authorization: { ...authorization, allowed: true } };
  } catch (err) {
    // The actions still check for themselves, so the page is unchanged; the throw is reported so a slow or broken check is seen.
    chLogServer('stats', 'actionContext', err, 'stats_analytics');
    return null;
  }
}

/** Runs `read` in the shared stats context once it is known (see `statsActionContext`); without one, as it is. */
export async function inStatsContext<T>(context: Promise<StatsActionContext | null>, read: () => Promise<T>): Promise<T> {
  const ctx = await context;
  return ctx ? runWithStatsActionContext(ctx, read) : read();
}

/** Every scored hole on these rounds (hole, par, score, green in regulation), for the toughest holes, the opening hole and Ask's hole splits. */
export async function loadHoles(supabase: Supabase, roundIds: string[]): Promise<{ rows: ChHoleRow[]; error: boolean }> {
  const rows: ChHoleRow[] = [];
  const results = await Promise.all(
    chunkIds(roundIds).map((ids) =>
      fetchAllRowsTogether<{ round_id: string; hole_number: number; par: number | null; score: number | null; gir?: boolean | null }>(
        (from, to) =>
          supabase
            .from('golf_holes')
            .select('round_id, hole_number, par, score, gir')
            .in('round_id', ids)
            .not('score', 'is', null)
            .order('id', { ascending: true })
            .range(from, to),
        undefined,
        { table: 'golf_holes', action: 'clubhouse.stats.holes', feature: 'stats_analytics', sport: 'golf' },
      ),
    ),
  );
  for (const res of results) {
    if (res.error) {
      chLogServer('stats', 'holes', res.error, 'stats_analytics');
      return { rows: [], error: true };
    }
    for (const r of res.data ?? []) {
      if (typeof r.par === 'number' && typeof r.score === 'number') rows.push({ round_id: r.round_id, hole_number: r.hole_number, par: r.par, score: r.score, ...(typeof r.gir === 'boolean' ? { gir: r.gir } : {}) });
    }
  }
  return { rows, error: false };
}

type ApproachRead = Omit<ApproachShotRow, 'par'> & { round_id: string; golf_holes: { par: number | null } | Array<{ par: number | null }> | null };

/** Every approach with a distance before and after, as the production leak map reads them (misses included). */
export async function loadApproachShots(supabase: Supabase, roundIds: string[]): Promise<{ rows: ApproachShotRow[]; error: boolean }> {
  const rows: ApproachShotRow[] = [];
  const results = await Promise.all(
    chunkIds(roundIds).map((ids) =>
      fetchAllRowsTogether<ApproachRead>(
        (from, to) =>
          supabase
            .from('golf_shots')
            .select('round_id, distance_to_hole_before, distance_unit_before, distance_to_hole_after, distance_unit_after, result, lie_after, golf_holes ( par )')
            .in('round_id', ids)
            .eq('shot_type', 'approach')
            .not('distance_to_hole_before', 'is', null)
            .not('distance_to_hole_after', 'is', null)
            .order('id', { ascending: true })
            .range(from, to),
        undefined,
        { table: 'golf_shots', action: 'clubhouse.stats.approach', feature: 'stats_analytics', sport: 'golf' },
      ),
    ),
  );
  for (const res of results) {
    if (res.error) {
      chLogServer('stats', 'approachShots', res.error, 'stats_analytics');
      return { rows: [], error: true };
    }
    for (const { golf_holes, round_id: _round, ...shot } of res.data ?? []) {
      const hole = Array.isArray(golf_holes) ? golf_holes[0] : golf_holes;
      rows.push({ ...shot, par: typeof hole?.par === 'number' ? hole.par : null });
    }
  }
  return { rows, error: false };
}

export interface ChApproachBand {
  label: string;
  /** Average finish in feet over every approach from the band (hit or missed, lay-ups out); null under the floor. */
  value: number | null;
  bench: number | null;
  shots: number;
  belowFloor: boolean;
  floor: number;
  greenHitPct: number | null;
}

/** Approach proximity against the Tour in production's three bands, by its own aggregator (every approach, lay-ups out, 10 shots to grade). */
export function approachBands(rows: ApproachShotRow[], bench: Map<string, number>): ChApproachBand[] {
  const refs = new Map<string, PgaRef>([...bench].map(([k, v]) => [k, { pga_tour_value: v, div1_avg_value: null }]));
  return aggregateApproachBuckets(rows, refs).map((b) => ({
    label: b.label,
    value: b.team_value,
    bench: b.pga_value,
    shots: b.sample_n,
    belowFloor: !!b.below_floor,
    floor: b.min_n ?? 10,
    greenHitPct: b.green_hit_pct ?? null,
  }));
}

export interface ChSprayBand {
  /** The sector key: long_left, long, long_right, left, center, right, short_left, short, short_right. */
  sector: string;
  label: string;
  count: number;
  pct: number;
  avgForward: number | null;
  avgRemaining: number | null;
}
export interface ChSprayGroup {
  shots: number;
  avgForward: number | null;
  avgRemaining: number | null;
  playable: number;
  trouble: number;
  penalty: number;
  dominant: string | null;
  bands: ChSprayBand[];
}
export interface ChSpray {
  driving: ChSprayGroup;
  approach: ChSprayGroup;
}

const slim = (g: SprayChartShotGroup): ChSprayGroup => ({
  shots: g.plottedShots,
  avgForward: g.averageForwardDistance,
  avgRemaining: g.averageRemainingDistance,
  playable: g.playableCount,
  trouble: g.troubleCount,
  penalty: g.penaltyCount,
  dominant: g.dominantSector ? (g.summaryBands.find((b) => b.sector === g.dominantSector)?.label ?? null) : null,
  bands: g.summaryBands.map((b) => ({ sector: b.sector, label: b.label, count: b.count, pct: b.percentage, avgForward: b.avgForwardDistance, avgRemaining: b.avgRemainingDistance })),
});

/**
 * Where tee shots and approaches finish, by sector, over exactly these rounds (production's spray read; the dots
 * are not passed on, only the counts and averages). Production's action answers a failed read with empty groups
 * flagged `failed` (it logged the cause), and that is an error here, never "none logged" (CH-5212, not CH-5315).
 */
export async function loadSpray(playerId: string, roundIds: string[]): Promise<{ spray: ChSpray | null; error: boolean }> {
  try {
    const r = await getSprayChartData(playerId, roundIds);
    if (r.failed) {
      chLogServer('stats', 'spray', new Error('the spray read answered failed'), 'stats_analytics');
      return { spray: null, error: true };
    }
    return { spray: { driving: slim(r.driving), approach: slim(r.approach) }, error: false };
  } catch (e) {
    chLogServer('stats', 'spray', e, 'stats_analytics');
    return { spray: null, error: true };
  }
}
