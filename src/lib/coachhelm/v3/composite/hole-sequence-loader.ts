/**
 * W30.5 — supplemental data loaders for composite rules that need
 * raw hole-sequence or lie-typed shot rows beyond what Tier-1
 * insights expose.
 *
 * All three loaders share a window (default 90 days, completed
 * rounds only) and return `[]` on failure so rules can no-op
 * gracefully when data is missing.
 */

import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@/lib/types/database';
import { fromUntyped } from '@/lib/supabase/untyped';
import { createAdminClient } from '@/lib/supabase/admin';
import { fetchAllRowsResult } from '@/lib/supabase/fetch-all-rows';
import { logServerError } from '@/lib/server-error-logger';
import { describeError } from '@/lib/utils/describe-error';
import type {
  CompositeContext,
  HoleScore,
  ShortGameShot,
} from './types';

type Sb = SupabaseClient<Database>;

const DEFAULT_WINDOW_DAYS = 90;

async function recentCompletedRoundIds(
  supabase: Sb,
  playerId: string,
  windowDays: number,
): Promise<string[]> {
  const since = new Date(Date.now() - windowDays * 86400_000).toISOString().slice(0, 10);
  const { data } = await supabase
    .from('golf_rounds')
    .select('id')
    .eq('player_id', playerId)
    .eq('is_test', false)
    .eq('status', 'completed')
    .gte('round_date', since);
  return (data ?? []).map((r) => r.id);
}

/**
 * Per-hole scores for the player's recent rounds. Used by closing-hole
 * fatigue, doubles-after-bogey, and front-9 starter rules.
 */
export async function loadHoleScores(
  playerId: string,
  windowDays = DEFAULT_WINDOW_DAYS,
): Promise<HoleScore[]> {
  const supabase = createAdminClient();
  const roundIds = await recentCompletedRoundIds(supabase, playerId, windowDays);
  if (roundIds.length === 0) return [];

  const { data, error } = await fetchAllRowsResult((from, to) => supabase
    .from('golf_holes')
    .select('round_id, hole_number, par, score')
    .in('round_id', roundIds)
    .not('score', 'is', null)
    .order('id', { ascending: true })
    .range(from, to)); // paginate past PostgREST 1000-row cap
  if (error || !data) {
    if (error) {
      await logServerError(
        `hole-sequence-loader.loadHoleScores query failed: ${describeError(error)}`,
        { action: 'coachhelm.holeSequenceLoader.loadHoleScores', metadata: { playerId } },
      );
    }
    // Deliberate, not a swallow — this module's own header states the
    // policy: all three loaders return [] on failure so the composite
    // rules they feed can no-op gracefully rather than fabricate a
    // detection from missing data. Failure is now logged.
    return [];
  }

  return data
    .filter((r) => r.score !== null && typeof r.par === 'number')
    .map((r) => ({
      round_id: r.round_id,
      hole_number: r.hole_number,
      par: r.par,
      score: r.score as number,
    }));
}

/**
 * Short-game shots: pitch/chip from rough or bunker, started within
 * 40 yards of the green. Approximation of "short side" attempts.
 */
export async function loadShortGameShots(
  playerId: string,
  windowDays = DEFAULT_WINDOW_DAYS,
): Promise<ShortGameShot[]> {
  const supabase = createAdminClient();
  const roundIds = await recentCompletedRoundIds(supabase, playerId, windowDays);
  if (roundIds.length === 0) return [];

  const { data, error } = await fromUntyped(supabase, 'golf_shots')
    .select(
      'round_id, hole_number, lie_before, distance_to_hole_before, distance_unit_before, distance_to_hole_after, distance_unit_after, result, lie_after',
    )
    .in('round_id', roundIds)
    // Migration 040's CHECK constraint allows only the 5 canonical values
    // (tee | approach | around_green | putting | penalty), so post-040
    // short-game shots are stored as 'around_green'. Pre-040 prod data may
    // still carry legacy 'chip'/'pitch' values — accept all three for the
    // window to keep historical reads aligned with shot-analytics.ts:410.
    .in('shot_type', ['around_green', 'chip', 'pitch'])
    // golf_shots.lie CHECK allows only tee|fairway|rough|sand|green|other|penalty
    // (prod_public_baseline). 'heavy_rough'/'light_rough'/'bunker' are NOT valid
    // values → they matched 0 rows and silently dropped every real greenside
    // 'sand' recovery (sscc-1). Use the two canonical recovery lies so the
    // short-side-scrambling-chain composite (detect() keys off 'sand') sees them.
    .in('lie_before', ['rough', 'sand']) as {
      data: ShortGameShot[] | null;
      error: { message: string } | null;
    };
  if (error || !data) {
    if (error) {
      await logServerError(
        `hole-sequence-loader.loadShortGameShots query failed: ${describeError(error)}`,
        { action: 'coachhelm.holeSequenceLoader.loadShortGameShots', metadata: { playerId } },
      );
    }
    // See loadHoleScores above — same documented "no-op gracefully" policy.
    return [];
  }

  // P2-20: the "within 40 yards of the green" gate is in YARDS, but
  // golf_shots.distance_to_hole_before is stored in mixed units
  // (distance_unit_before defaults to 'yards' but greenside leaves are often
  // 'feet'). Comparing a feet value against a yards threshold let ~120 ft
  // (= 40 yd) shots through as if they were 120 yd, and conversely is
  // inconsistent across rows — so normalize to yards before the gate
  // (CANON: UNITS — never compare mixed units).
  const toYardsBefore = (s: ShortGameShot): number =>
    s.distance_unit_before === 'feet' ? s.distance_to_hole_before / 3 : s.distance_to_hole_before;

  return data.filter(
    (s) =>
      typeof s.distance_to_hole_before === 'number' &&
      toYardsBefore(s) <= 40 &&
      typeof s.distance_to_hole_after === 'number' &&
      typeof s.lie_before === 'string',
  );
}

/** Load both supplemental sources in parallel. */
export async function loadCompositeContext(playerId: string): Promise<CompositeContext> {
  const [hole_scores, short_game_shots] = await Promise.all([loadHoleScores(playerId), loadShortGameShots(playerId)]);
  return { hole_scores, short_game_shots };
}
