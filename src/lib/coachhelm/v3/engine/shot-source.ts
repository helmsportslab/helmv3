/**
 * v3 engine shot-source helper.
 *
 * Centralized read of `golf_shots` for v3 generators that operate at
 * shot level (ApproachMiss, TeeStrategy, future composite rules).
 *
 * IMPORTANT — 3-bucket club model:
 *   golf_shots.club_type is one of: 'driver' | 'non_driver' | 'putter'.
 *   No per-iron / per-wedge distinction at the data layer (master plan
 *   Part V.1.5). Generators must NOT assume "long iron" vs "wedge" —
 *   bucket by APPROACH DISTANCE instead.
 *
 * Default window: 90 days, completed rounds only.
 */

import 'server-only';
import { createAdminClient } from '@/lib/supabase/admin';
import { fromUntyped } from '@/lib/supabase/untyped';
import { fetchAllRowsResult } from '@/lib/supabase/fetch-all-rows';
import { logServerError } from '@/lib/server-error-logger';
import { OPENING_SHOT_LIMIT, openingTeeShots, type OpeningShotRow, type TeeStrategyShot } from './opening-tee-shots';

export type ApproachBucket = '50_125ft' | '125_175ft' | '175_plus_ft';

export interface ApproachShot {
  round_id: string;
  hole_number: number | null;
  shot_number: number | null;
  distance_to_hole_before: number; // yards
  distance_to_hole_after: number;  // raw, in the unit named by distance_unit_after — normalize to feet before use
  distance_unit_after: string | null; // 'feet' | 'yards' (mixed in prod) — drives the proximity→feet conversion
  /** Unit of `distance_to_hole_before` — 'feet' | 'yards', mixed in prod like
   *  its `_after` sibling. Drives the approach-band bucketing; assuming yards
   *  put a 43-yd shot in the 125-175 yd band. */
  distance_unit_before: string | null;
  lie_before: string | null;
  /** Lie the ball came to rest in ('green' when the approach found the putting surface).
   *  Used with `result` to tell on-green finishes (proximity, feet) from off-green misses. */
  lie_after: string | null;
  /** Per-shot result ('green'|'hole'|'gir' ⇒ found the green; 'fairway'|'rough'|'sand'|'other' ⇒ missed). */
  result: string | null;
  is_penalty: boolean;
  miss_direction: string | null;
  /**
   * The hole's par, from `golf_holes.par`, or null when the shot has no hole
   * row. Needed because the 175+ yd band pools two different shots: measured
   * 2026-08-18, 1,094 of the 1,435 approaches from 175+ (76%) are par-5 second
   * shots converting 15.8%, against 341 par-4 approaches converting 27.9%. A
   * deliberate lay-up to a wedge number records as an approach that missed the
   * green, so pooling them understates long-approach skill.
   *
   * LEFT-joined on purpose. `!inner` here would silently drop every shot whose
   * hole row is missing from the whole approach analysis — a much worse
   * outcome than an unknown par, which the consumers count separately.
   */
  par: number | null;
}

/** A GREENSIDE-bunker shot resolved against its hole so the ScramblingGenerator
 *  can split escape-failure from reached-green-then-lag.
 *
 *  Scope MUST match the engine's `sand_save_percentage` denominator
 *  (golf-stats-calculator-shots `aroundGreenShot`): a sand shot is greenside
 *  when it is shot_type='around_green' OR a non-approach/non-putt/non-tee shot
 *  within AROUND_GREEN_THRESHOLD_YARDS (50yd) of the hole. Fairway-bunker
 *  *approach* shots (lie_before='sand' but shot_type='approach', often
 *  90-220yd out) are EXCLUDED — including them would make the scrambling card
 *  print a different attempts count + sand-save % than the app's stat surfaces
 *  (e.g. Nick Rini: 32 all-sand vs 20 greenside). */
export interface SandShot {
  round_id: string;
  hole_number: number | null;
  /** Did the bunker shot find the green? */
  reached_green: boolean;
  /** Leave distance in FEET when it reached the green; null otherwise. */
  leave_distance_feet: number | null;
  /** Number of putts taken on that hole AFTER this bunker shot (lag signal). */
  putts_after: number;
  /** Authoritative greenside-bunker up-and-down result from golf_holes.sand_save
   *  (the SAME source the DB cache + stat-formulas use). true=saved, false=not,
   *  null=flag not recorded. The generator's printed sand-save % reads this so it
   *  reconciles with the displayed `sand_save_percentage`; reached/leave/putts
   *  drive only the escape-vs-lag DIAGNOSIS. */
  sand_save_flag: boolean | null;
}

export interface TeeShot {
  round_id: string;
  hole_number: number | null;
  /** 'driver' | 'non_driver' */
  club_type: string;
  lie_after: string | null;
  is_penalty: boolean;
}

/** Bucket a yards-to-hole value into v3 approach metric buckets. */
/**
 * Which approach band a shot belongs to.
 *
 * `distance` is RAW, in the unit named by the row's `distance_unit_before` —
 * the same "mixed in prod" caveat the `ApproachShot` fields carry. This used to
 * take a bare number and assume yards, while `loadApproachShots` declined to
 * select the unit column at all (the sand loader below has always selected
 * both). Measured 2026-08-17: 6,800 of 6,801 approach shots record yards and
 * exactly one records feet — 128 ft, i.e. 43 yd, which is under the 50-yd floor
 * and should not be an approach at all. It was counting as a 128-YARD approach.
 *
 * `unit` omitted or unrecognised means yards, which is what the writer emits
 * almost always and what every existing caller relied on.
 */
export function bucketApproachDistance(
  distance: number,
  unit?: string | null,
): ApproachBucket | null {
  const yards = unit === 'feet' ? distance / FEET_PER_YARD : distance;
  if (yards >= 50 && yards < 125) return '50_125ft';
  if (yards >= 125 && yards < 175) return '125_175ft';
  if (yards >= 175) return '175_plus_ft';
  return null;
}

const FEET_PER_YARD = 3;

/**
 * Did an approach find the green? `result` is the canonical signal; `lie_after`
 * corroborates on older rows that only recorded the lie. The one definition
 * the approach generator (`reachedGreen`) and the team pool both use.
 */
export function approachFoundGreen(s: { result: string | null; lie_after: string | null }): boolean {
  const r = (s.result ?? '').toLowerCase();
  if (r === 'green' || r === 'hole' || r === 'gir') return true;
  return (s.lie_after ?? '').toLowerCase() === 'green';
}

const DEFAULT_WINDOW_DAYS = 90;

/**
 * Load this player's approach shots in the last N days. Joined to
 * completed rounds only. Returns the raw shots — generators bucket
 * + aggregate themselves.
 */
export async function loadApproachShots(
  playerId: string,
  windowDays = DEFAULT_WINDOW_DAYS,
): Promise<ApproachShot[]> {
  const supabase = createAdminClient();
  const since = new Date(Date.now() - windowDays * 86400_000).toISOString().slice(0, 10);

  // First get round_ids for this player in the window (completed only)
  const { data: rounds, error: rErr } = await supabase
    .from('golf_rounds')
    .select('id')
    .eq('player_id', playerId)
    .eq('is_test', false)
    .eq('status', 'completed')
    .gte('round_date', since);
  if (rErr) throw new Error(`shot-source rounds query failed: ${rErr.message}`);
  if (!rounds || rounds.length === 0) return [];
  const roundIds = rounds.map((r) => r.id);

  type RawApproachRow = Omit<ApproachShot, 'par'> & {
    // PostgREST returns an embedded row as an object, or an array on some
    // relationship shapes — normalize both. Absent when the hole row is
    // missing, which the LEFT join permits by design.
    golf_holes?: { par: number | null } | Array<{ par: number | null }> | null;
  };

  const { data, error } = await fetchAllRowsResult<RawApproachRow>((from, to) =>
    fromUntyped(supabase, 'golf_shots')
      .select(
        'round_id, hole_number, shot_number, distance_to_hole_before, distance_unit_before, distance_to_hole_after, distance_unit_after, lie_before, lie_after, result, is_penalty, miss_direction, golf_holes ( par )',
      )
      .eq('shot_type', 'approach')
      .in('round_id', roundIds)
      .order('id', { ascending: true })
      .range(from, to)); // paginate past PostgREST 1000-row cap
  if (error) throw new Error(`shot-source shots query failed: ${error.message}`);
  if (!data) return [];
  return data
    .filter(
      (s) =>
        typeof s.distance_to_hole_before === 'number' &&
        typeof s.distance_to_hole_after === 'number',
    )
    .map(({ golf_holes, ...shot }) => {
      const hole = Array.isArray(golf_holes) ? golf_holes[0] : golf_holes;
      const par = hole?.par;
      return { ...shot, par: typeof par === 'number' ? par : null };
    });
}

/** One raw golf_shots row as {@link resolveSandShots} reads it. */
export interface SandSourceRow {
  round_id: string;
  hole_number: number | null;
  shot_number: number | null;
  shot_type: string | null;
  lie_before: string | null;
  lie_after: string | null;
  result: string | null;
  is_penalty: boolean | null;
  distance_to_hole_before: number | null;
  distance_unit_before: string | null;
  distance_to_hole_after: number | null;
  distance_unit_after: string | null;
}

/** Greenside-bunker threshold (yards from hole). Mirrors
 *  golf-stats-calculator-shots `AROUND_GREEN_THRESHOLD_YARDS` so this loader's
 *  denominator matches the engine's `sand_save_percentage`. */
const AROUND_GREEN_THRESHOLD_YARDS = 50;

/**
 * Load this player's GREENSIDE-bunker shots in the window, each resolved against
 * its hole's subsequent putts + canonical sand_save flag. The escape signal
 * comes from result/lie_after; the leave distance (feet) + putts_after give the
 * "reached the green but lagged" read the sand-save % alone can't.
 *
 * Scope: shot_type='around_green' OR (non-approach/non-putt/non-tee within 50yd
 * of the hole). Fairway-bunker *approach* shots (lie_before='sand',
 * shot_type='approach') are excluded so the scrambling card's attempts +
 * sand-save % reconcile with the engine/cache (which count greenside only).
 */
export async function loadSandShots(
  playerId: string,
  windowDays = DEFAULT_WINDOW_DAYS,
): Promise<SandShot[]> {
  const supabase = createAdminClient();
  const since = new Date(Date.now() - windowDays * 86400_000).toISOString().slice(0, 10);

  const { data: rounds, error: rErr } = await supabase
    .from('golf_rounds')
    .select('id')
    .eq('player_id', playerId)
    .eq('is_test', false)
    .eq('status', 'completed')
    .gte('round_date', since);
  if (rErr) throw new Error(`shot-source rounds query failed: ${rErr.message}`);
  if (!rounds || rounds.length === 0) return [];
  const roundIds = rounds.map((r) => r.id);

  // All shots in those rounds (we need putting rows to count putts_after).
  const { data, error } = await fetchAllRowsResult<SandSourceRow>((from, to) =>
    fromUntyped(supabase, 'golf_shots')
      .select(
        'round_id, hole_number, shot_number, shot_type, lie_before, lie_after, result, is_penalty, distance_to_hole_before, distance_unit_before, distance_to_hole_after, distance_unit_after',
      )
      .in('round_id', roundIds)
      .order('id', { ascending: true })
      .range(from, to)); // paginate past PostgREST 1000-row cap
  if (error) throw new Error(`shot-source shots query failed: ${error.message}`);
  if (!data) return [];

  // Authoritative greenside-bunker up-and-down flags, keyed (round, hole). Same
  // source (golf_holes.sand_save) the DB cache + stat-formulas use, so the
  // generator's printed sand-save % matches the displayed stat. Resilient to a
  // missing/empty result (treated as "no flag recorded").
  interface HoleFlagRow {
    round_id: string;
    hole_number: number | null;
    sand_save: boolean | null;
  }
  const flagByHole = new Map<string, boolean | null>();
  try {
    // Paginate past the PostgREST 1000-row cap — a >1000-hole window (~55+
    // rounds/90d) would otherwise truncate, dropping later holes' flags and
    // silently demoting those attempts to the heuristic. Same pattern + stable
    // order key as the golf_shots fetch above.
    const { data: holes, error: holesError } = await fetchAllRowsResult<HoleFlagRow>((from, to) =>
      fromUntyped(supabase, 'golf_holes')
        .select('round_id, hole_number, sand_save')
        .in('round_id', roundIds)
        .order('id', { ascending: true })
        .range(from, to));
    if (holesError) {
      await logServerError(
        'shot-source sand_save flag read failed — falling back to the shot-derived heuristic for this window',
        {
          action: 'shot-source.sandSaveFlags',
          featureArea: 'coachhelm.engine',
          metadata: { dbError: holesError as unknown },
        },
      );
    }
    for (const h of holes ?? []) {
      if (h.hole_number == null) continue;
      flagByHole.set(`${h.round_id}:${h.hole_number}`, h.sand_save ?? null);
    }
  } catch {
    // No flags available — generator falls back to the shot-derived save heuristic.
  }

  return resolveSandShots(data, flagByHole);
}

/**
 * Pure: resolve raw golf_shots rows (every shot in the window's rounds, putts
 * included) into greenside-bunker shots with their escape result, leave
 * distance and putts after. `flagByHole` maps `${round_id}:${hole_number}` to
 * golf_holes.sand_save. Exported so the escape/lag read can be recomputed from
 * raw shots in a test (audit row 28).
 */
export function resolveSandShots(
  data: readonly SandSourceRow[],
  flagByHole: ReadonlyMap<string, boolean | null>,
): SandShot[] {
  const out: SandShot[] = [];
  for (const s of data) {
    if ((s.lie_before ?? '').toLowerCase() !== 'sand') continue;
    if (s.shot_number == null || s.hole_number == null) continue;

    // Greenside gate — matches the engine's aroundGreenShot detection so the
    // sand-save denominator reconciles. Explicit around_green type always
    // qualifies; otherwise the shot must be a non-approach/non-putt/non-tee
    // shot within the around-green threshold (distance measured from the hole).
    const stype = (s.shot_type ?? '').toLowerCase();
    let greenside: boolean;
    if (stype === 'around_green') {
      greenside = true;
    } else if (stype === 'approach' || stype === 'putting' || stype === 'tee') {
      greenside = false; // fairway-bunker approaches etc. are NOT sand saves
    } else if (!s.is_penalty && typeof s.distance_to_hole_before === 'number') {
      // Exclude penalty shots from the distance-based branch to match the
      // engine's aroundGreenShot predicate exactly — a penalty-flagged sand
      // shot ≤50yd must never inflate the greenside (sand-save) denominator.
      const distYards =
        s.distance_unit_before === 'feet'
          ? s.distance_to_hole_before / 3
          : s.distance_to_hole_before;
      greenside = distYards <= AROUND_GREEN_THRESHOLD_YARDS;
    } else {
      greenside = false; // untyped/unmeasured/penalty → can't confirm greenside
    }
    if (!greenside) continue;

    const r = (s.result ?? '').toLowerCase();
    const reached = r === 'green' || r === 'hole' || r === 'gir'
      || (s.lie_after ?? '').toLowerCase() === 'green';
    // Putts on this hole that came AFTER this bunker shot = the lag signal.
    const puttsAfter = data.filter(
      (p) =>
        p.round_id === s.round_id &&
        p.hole_number === s.hole_number &&
        p.shot_type === 'putting' &&
        p.shot_number != null &&
        p.shot_number > (s.shot_number as number),
    ).length;
    const leaveRaw = s.distance_to_hole_after;
    const leaveFeet =
      reached && typeof leaveRaw === 'number'
        ? (s.distance_unit_after === 'yards' ? leaveRaw * 3 : leaveRaw)
        : null;
    out.push({
      round_id: s.round_id,
      hole_number: s.hole_number,
      reached_green: reached,
      leave_distance_feet: leaveFeet,
      putts_after: puttsAfter,
      sand_save_flag: flagByHole.get(`${s.round_id}:${s.hole_number}`) ?? null,
    });
  }
  return out;
}

/**
 * Load this player's tee shots in the last N days. Per 3-bucket model
 * club_type is 'driver' or 'non_driver'. Combine with hole outcome to
 * detect driver-vs-layback strategy patterns.
 */
export async function loadTeeShots(
  playerId: string,
  windowDays = DEFAULT_WINDOW_DAYS,
): Promise<TeeShot[]> {
  const supabase = createAdminClient();
  const since = new Date(Date.now() - windowDays * 86400_000).toISOString().slice(0, 10);

  const { data: rounds, error: rErr } = await supabase
    .from('golf_rounds')
    .select('id')
    .eq('player_id', playerId)
    .eq('is_test', false)
    .eq('status', 'completed')
    .gte('round_date', since);
  if (rErr) throw new Error(`shot-source rounds query failed: ${rErr.message}`);
  if (!rounds || rounds.length === 0) return [];
  const roundIds = rounds.map((r) => r.id);

  const { data, error } = await fetchAllRowsResult<TeeShot>((from, to) =>
    fromUntyped(supabase, 'golf_shots')
      .select('round_id, hole_number, club_type, lie_after, is_penalty')
      .eq('shot_type', 'tee')
      .in('round_id', roundIds)
      .order('id', { ascending: true })
      .range(from, to)); // paginate past PostgREST 1000-row cap
  if (error) throw new Error(`shot-source shots query failed: ${error.message}`);
  if (!data) return [];
  return data.filter((s) => s.club_type === 'driver' || s.club_type === 'non_driver');
}

/** What pricing a tee shot needs: `RawShotRow`, and its hole's par. */
const OPENING_SHOT_COLUMNS =
  'id, round_id, hole_id, hole_number, shot_number, shot_type, club_type, lie_before, lie_after, result, ' +
  'distance_to_hole_before, distance_unit_before, distance_to_hole_after, distance_unit_after, is_penalty, ' +
  'putt_made, miss_direction, created_at, lie_after_recovery, golf_holes!inner ( par )';

/**
 * This player's opening tee shot on each par 4 and par 5, priced in strokes
 * gained at their own scale (`openingTeeShots`). Used by TeeStrategyGenerator.
 * The hole's first shots are read, not only its tee shots, because a drive is
 * priced by where the next ball is played from and by the penalties between.
 */
export async function loadTeeShotsForStrategy(
  playerId: string,
  windowDays = DEFAULT_WINDOW_DAYS,
): Promise<TeeStrategyShot[]> {
  const supabase = createAdminClient();
  const since = new Date(Date.now() - windowDays * 86400_000).toISOString().slice(0, 10);

  // The player's rounds first, then their shots by round_id, as the sibling
  // loaders above do. Filtering through an embedded `golf_rounds!inner` made
  // Postgres walk every tee shot app-wide in id order and probe its round
  // (production 2026-12-16, EXPLAIN ANALYZE: 16,768 shots read for 197 rows,
  // 3.0 s; pg_stat_statements queryid -7178997803375433190, 627 ms mean).
  // `round_id IN (...)` is an index range on idx_golf_shots_round_id_covering.
  const { data: rounds, error: rErr } = await supabase
    .from('golf_rounds')
    .select('id')
    .eq('player_id', playerId)
    // QA rounds never feed a player's tee read (audit row 29: 14 test-round
    // tee shots sat in the 90-day window and one stored row included them).
    .eq('is_test', false)
    .eq('status', 'completed')
    .gte('round_date', since);
  if (rErr) throw new Error(`shot-source rounds query failed: ${rErr.message}`);
  if (!rounds || rounds.length === 0) return [];
  const roundIds = rounds.map((r) => r.id);

  // No fallback to a scale of 1: without the player's own scale nothing is priced, so nothing is said.
  const { data: rawScale, error: scaleErr } = await supabase.rpc('sg_scale_for_player', { p_player_id: playerId });
  // Thrown, not read as "nothing to say": an empty answer would close the player's open driver read.
  if (scaleErr) throw new Error(`shot-source sg_scale_for_player failed: ${scaleErr.message}`);
  const scale = Number(rawScale);
  if (!(scale > 0)) return [];

  const { data, error } = await fetchAllRowsResult<OpeningShotRow>((from, to) =>
    fromUntyped(supabase, 'golf_shots')
      .select(OPENING_SHOT_COLUMNS)
      .lte('shot_number', OPENING_SHOT_LIMIT)
      .in('round_id', roundIds)
      .order('id', { ascending: true })
      .range(from, to)); // paginate past PostgREST 1000-row cap
  if (error) throw new Error(`shot-source shots query failed: ${error.message}`);
  return openingTeeShots(data ?? [], scale);
}
