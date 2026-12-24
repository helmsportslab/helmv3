/**
 * v3 W19 follow-up — engine-driven goal-suggestion writer.
 *
 * Walks players with standing data, identifies the ONE metric where they sit
 * furthest down their own team (see rowSeverity), filters to
 * metrics that:
 *   - have drill coverage (≥1 `golf_drills.impacts_metric_id = metric_id`)
 *   - the player doesn't already have an active goal targeting
 *   - the player doesn't already have a pending (non-expired) suggestion for
 * …and inserts `golf_goal_suggestions` rows (state='pending', 14-day TTL).
 *
 * The pure {@link selectSuggestionsForPlayer} core is exported separately so
 * unit tests can drive it without touching Supabase.
 *
 * Spec: docs/v3-master-plan.md Part VI.5 — "Engine suggestions".
 * Followup row: docs/v3-wave-sequence.md W19.
 *
 * Note on idempotency: prod schema has no unique constraint on
 * (player_id, metric_id, state='pending'), so we rely on a pre-flight
 * read of pending suggestions per player. Running this writer twice in a
 * row produces zero new rows on the second pass.
 */

import type { SupabaseClient } from '@supabase/supabase-js';
import { isMetricId, type MetricId } from '@/lib/coachhelm/v3/metrics/registry';
import { isStandingTourComparable } from '@/lib/coachhelm/v3/standing/tour-basis';
import { findMetric } from '@/lib/coachhelm/focus-areas/catalog';
import { isWindowedMetric } from './window-metric-ids';

/**
 * One row from `golf_player_standing` plus the metric direction we need
 * to compute a signed "gap to PGA baseline" without bouncing back to the DB.
 */
export interface StandingRowWithDirection {
  player_id: string;
  metric_id: string;
  player_value: number;
  pga_value: number;
  /** Signed (player - pga). Sign meaning depends on direction. */
  pga_delta: number | null;
  direction: 'higher_better' | 'lower_better';
  /** Package 7B (addendum A2) — see standing/tour-basis.ts. */
  basis?: 'on_green' | 'all_shot' | null;
  /**
   * The team average — the target anchor. It replaced the college/division
   * cohort average (`level_avg`) under the owner rule of 11 Dec 2026, "No
   * division comparison ever": a goal never aims at a division's number.
   */
  team_avg?: number | null;
  /** Players behind team_avg. Below MIN_TEAM_N it is not a benchmark. */
  team_n?: number | null;
  /** Player's percentile in the team, direction-adjusted (higher = better). */
  team_pct?: number | null;
}

/** Compact view of an existing active goal — we only need the metric_id. */
export interface ActiveGoalRef {
  player_id: string;
  metric_id: string;
}

/** Compact view of a pending suggestion — same. */
export interface PendingSuggestionRef {
  player_id: string;
  metric_id: string;
}

export interface SelectionInput {
  player_id: string;
  /** All standing rows for this player. */
  standings: StandingRowWithDirection[];
  /** Set of metric_ids that have ≥1 drill in golf_drills. */
  metricsWithDrillCoverage: ReadonlySet<string>;
  /** This player's active goals' metric_ids. */
  activeGoalMetrics: ReadonlySet<string>;
  /** This player's pending/snoozed suggestion metric_ids. */
  pendingSuggestionMetrics: ReadonlySet<string>;
  /** Max suggestions per player (default MAX_ACTIVE_PENDING_PER_PLAYER). */
  maxSuggestions?: number;
}

export interface SuggestionDraft {
  player_id: string;
  metric_id: MetricId;
  suggested_target_value: number;
  /** Worst-first severity score (positive number, higher = worse). */
  severity: number;
}

/**
 * Default % closure toward the anchor used when synthesising
 * `suggested_target_value`: the midpoint of (player_value, team_avg).
 */
const DEFAULT_TARGET_CLOSURE_PCT = 0.5;

/** Default suggested window (days) — matches `golf_goal_suggestions.suggested_window_days` default. */
const DEFAULT_SUGGESTED_WINDOW_DAYS = 30;

/** Default TTL (days) before evaluator flips state→'expired'. */
export const DEFAULT_SUGGESTION_TTL_DAYS = 14;

/**
 * Direction-aware "is the player behind the anchor" test — the same sign
 * convention `rowSeverity` uses, exported so the goal modal's auto-target
 * (`suggestGoalTarget`) refuses to offer a midpoint that would sit on the
 * wrong side of a player who is already at or past the anchor.
 */
export function isWorseThanAnchor(
  playerValue: number,
  anchorValue: number,
  direction: 'higher_better' | 'lower_better',
): boolean {
  if (!Number.isFinite(playerValue) || !Number.isFinite(anchorValue)) return false;
  const rawDelta = playerValue - anchorValue;
  return (direction === 'higher_better' ? -rawDelta : rawDelta) > 0;
}

/** Team size below which team_avg is a handful of players, not a benchmark (the standing refresh's own floor). */
export const MIN_TEAM_N = 5;

/**
 * Severity for one standing row: how far down their own team the player
 * sits, as `100 - team_pct` (so worse is larger, and feet, percentages and
 * strokes rank on one scale). `null` = ineligible.
 *
 * Audit row 21 (2026-09-28): anchored to the Tour, 68% of targets sat past
 * what college players average and 22% asked an above-average player for
 * more; 2 of 768 suggestions were ever accepted. So goals anchor to a peer
 * average, with the Tour as secondary context. That peer average was the
 * college/division cohort until the owner rule of 11 Dec 2026 ("No division
 * comparison ever"); it is now the player's own team. A row is eligible only
 * when:
 *   - its progress can be measured over a goal window (createGoal refuses the
 *     rest, so a suggestion on them could never be accepted);
 *   - a real team figure exists (team_n >= MIN_TEAM_N, team_avg and team_pct);
 *   - the player is behind that team average.
 * Ranking by the raw gap used to mix units, so proximity (feet) always won.
 */
function rowSeverity(row: StandingRowWithDirection): number | null {
  if (!isMetricId(row.metric_id) || !isWindowedMetric(row.metric_id)) return null;
  if (row.team_avg == null || !Number.isFinite(row.team_avg)) return null;
  if (row.team_pct == null || !Number.isFinite(row.team_pct)) return null;
  if ((row.team_n ?? 0) < MIN_TEAM_N) return null;
  if (!isWorseThanAnchor(row.player_value, row.team_avg, row.direction)) return null;
  return 100 - row.team_pct;
}

/**
 * Eligible severity for a metric_id from a player's standing rows, applying
 * the same filters as {@link selectSuggestionsForPlayer} (canonical metric,
 * drill coverage, worse-than-baseline). Returns `null` when the metric is no
 * longer a valid improvement target — which marks any pending suggestion on it
 * as stale and eligible for expiry (P1-08).
 */
export function severityForMetric(
  standings: StandingRowWithDirection[],
  metricId: string,
  metricsWithDrillCoverage: ReadonlySet<string>,
): number | null {
  if (!isMetricId(metricId)) return null;
  if (!metricsWithDrillCoverage.has(metricId)) return null;
  const row = standings.find((s) => s.metric_id === metricId);
  if (!row) return null;
  return rowSeverity(row);
}

/**
 * Pure selector. Given everything the writer knows about a player,
 * returns up to {@link SelectionInput.maxSuggestions} drafts ordered
 * worst-first.
 */
export function selectSuggestionsForPlayer(input: SelectionInput): SuggestionDraft[] {
  const cap = input.maxSuggestions ?? MAX_ACTIVE_PENDING_PER_PLAYER;
  if (cap <= 0) return [];

  const drafts: SuggestionDraft[] = [];
  for (const row of input.standings) {
    if (!isMetricId(row.metric_id)) continue;
    if (input.activeGoalMetrics.has(row.metric_id)) continue;
    if (input.pendingSuggestionMetrics.has(row.metric_id)) continue;
    if (!input.metricsWithDrillCoverage.has(row.metric_id)) continue;

    // Severity = how far below the PGA baseline the player is, signed
    // for direction so "worse" is always positive. `null` ⇒ ineligible
    // (not worse than baseline, or no finite PGA baseline to aim at).
    const severity = rowSeverity(row);
    if (severity == null) continue;

    drafts.push({
      player_id: row.player_id,
      metric_id: row.metric_id as MetricId,
      // rowSeverity guarantees team_avg is present and ahead of the player.
      suggested_target_value: computeTargetValue({
        playerValue: row.player_value,
        anchorValue: row.team_avg as number,
        metricId: row.metric_id,
      }),
      severity,
    });
  }

  // Worst-first; deterministic tiebreaker by metric_id alphabetically.
  drafts.sort((a, b) => {
    if (b.severity !== a.severity) return b.severity - a.severity;
    return a.metric_id.localeCompare(b.metric_id);
  });

  return drafts.slice(0, cap);
}

/**
 * v3 metric id -> focus-area catalog key whose `improveStep` bounds one goal
 * window's realistic move (NUM-36). Metrics with no catalog counterpart (SG,
 * putt make % by distance, miss bias, penalties, pressure deltas) keep the
 * plain midpoint.
 */
const STEP_CATALOG_KEY: Partial<Record<MetricId, string>> = {
  scrambling_pct_sand: 'sand_save_pct',
  scrambling_pct_rough: 'scrambling_pct',
  scrambling_pct_fairway: 'scrambling_pct',
  gir_pct: 'gir_pct',
  approach_proximity_50_125ft: 'proximity',
  approach_proximity_125_175ft: 'proximity',
  approach_proximity_175_plus_ft: 'proximity',
  scoring_par_3: 'par3_avg',
  scoring_par_4: 'par4_avg',
  scoring_par_5: 'par5_avg',
};

/** The per-window improvement step for a v3 metric, or null when uncapped. */
export function improveStepForMetric(metricId: string | null | undefined): number | null {
  if (!metricId || !isMetricId(metricId)) return null;
  const key = STEP_CATALOG_KEY[metricId];
  if (!key) return null;
  const step = findMetric(key)?.improveStep;
  return typeof step === 'number' && step > 0 ? step : null;
}

/**
 * Midpoint heuristic: aim halfway between the player's current value and the
 * anchor (the team average for suggestions — see rowSeverity), then cap the
 * move at the metric's catalog `improveStep` when one exists (NUM-36: a 5%
 * sand scrambler was told to aim for 28%). Pure. Rounded to 4dp.
 */
export function computeTargetValue(args: {
  playerValue: number;
  anchorValue: number;
  metricId?: string | null;
}): number {
  const gap = (args.anchorValue - args.playerValue) * DEFAULT_TARGET_CLOSURE_PCT;
  const step = improveStepForMetric(args.metricId);
  const move = step == null ? gap : Math.sign(gap) * Math.min(Math.abs(gap), step);
  const t = args.playerValue + move;
  return Math.round(t * 10_000) / 10_000;
}

// ---------------------------------------------------------------------------
// Reconciliation (P1-08) — keep at most TWO active pending suggestions per
// player, replacing stale lower-value ones with higher-value candidates.
// ---------------------------------------------------------------------------

/**
 * Hard ceiling on simultaneously-active pending suggestions per player. One:
 * the single metric where the player sits furthest down their team. Two per
 * player produced 768 suggestions and 2 acceptances (audit row 21).
 */
export const MAX_ACTIVE_PENDING_PER_PLAYER = 1;

/** An existing pending suggestion as the writer needs to reconcile it. */
export interface ExistingPendingSuggestion {
  id: string;
  metric_id: string;
}

export interface ReconcileInput {
  /** Pending (non-expired) suggestions already in the DB for this player. */
  existing: ExistingPendingSuggestion[];
  /**
   * Freshly-ranked candidate drafts for this player (worst-first), already
   * filtered to exclude metrics with an active goal. May include metrics that
   * are ALSO currently pending — those are de-duped here, not at selection time.
   */
  candidates: SuggestionDraft[];
  /** Severity for each currently-pending metric, derived from live standings. */
  severityByExistingMetric: ReadonlyMap<string, number>;
  /** Defaults to {@link MAX_ACTIVE_PENDING_PER_PLAYER}. */
  cap?: number;
}

export interface ReconcilePlan {
  /** New suggestion drafts to insert. */
  toInsert: SuggestionDraft[];
  /** Ids of existing pending suggestions to expire (replaced or over-cap). */
  toExpireIds: string[];
}

/**
 * Decide the minimal set of inserts + expirations so that, after the writer
 * runs, the player holds at most `cap` active pending suggestions — and those
 * are the highest-severity ones available across {existing ∪ candidates}.
 *
 * Rules (deterministic):
 *  - An existing pending suggestion whose metric no longer appears in live
 *    standings (no severity) is treated as stale → eligible for expiry.
 *  - Across the union of (existing-with-severity, candidate), the top `cap`
 *    by severity are kept. Existing rows already in the keep-set stay; the
 *    rest are expired. Candidates in the keep-set are inserted (skipping any
 *    metric already held by a kept existing row — never double-suggest a
 *    metric).
 *  - Ties broken by metric_id ascending (matches selectSuggestionsForPlayer).
 *
 * Re-running with no standings change is idempotent: the kept existing rows
 * already satisfy the cap, so `toInsert` is empty and `toExpireIds` is empty.
 */
export function reconcileSuggestionsForPlayer(input: ReconcileInput): ReconcilePlan {
  const cap = input.cap ?? MAX_ACTIVE_PENDING_PER_PLAYER;
  if (cap <= 0) {
    return { toInsert: [], toExpireIds: input.existing.map((e) => e.id) };
  }

  // Build a unified, ranked pool. Each entry knows whether it's an existing
  // row (carry its id) or a new candidate (carry its draft).
  type PoolEntry = {
    metric_id: string;
    severity: number;
    existingId: string | null;
    draft: SuggestionDraft | null;
  };

  const pool = new Map<string, PoolEntry>();

  // Existing rows first — they win the metric slot so we never expire a row
  // only to re-insert the same metric.
  for (const e of input.existing) {
    const severity = input.severityByExistingMetric.get(e.metric_id);
    pool.set(e.metric_id, {
      metric_id: e.metric_id,
      // No live standing → stale; severity -Infinity sinks it to expiry.
      severity: severity ?? Number.NEGATIVE_INFINITY,
      existingId: e.id,
      draft: null,
    });
  }

  // Candidates fill metrics not already pending.
  for (const c of input.candidates) {
    if (pool.has(c.metric_id)) continue;
    pool.set(c.metric_id, {
      metric_id: c.metric_id,
      severity: c.severity,
      existingId: null,
      draft: c,
    });
  }

  // Rank worst-first; deterministic tiebreak by metric_id.
  const ranked = Array.from(pool.values()).sort((a, b) => {
    if (b.severity !== a.severity) return b.severity - a.severity;
    return a.metric_id.localeCompare(b.metric_id);
  });

  // A stale existing row (severity -Infinity) is never "kept" even if it lands
  // inside the cap window — it must be expired.
  const keep = ranked
    .filter((e) => Number.isFinite(e.severity))
    .slice(0, cap);
  const keepSet = new Set(keep.map((e) => e.metric_id));

  const toInsert: SuggestionDraft[] = [];
  const toExpireIds: string[] = [];

  for (const entry of ranked) {
    const kept = keepSet.has(entry.metric_id);
    if (entry.existingId) {
      if (!kept) toExpireIds.push(entry.existingId);
    } else if (kept && entry.draft) {
      toInsert.push(entry.draft);
    }
  }

  return { toInsert, toExpireIds };
}

// ---------------------------------------------------------------------------
// Live writer
// ---------------------------------------------------------------------------

export interface WriterResult {
  players_considered: number;
  players_with_standings: number;
  suggestions_inserted: number;
  /** Stale lower-value pending suggestions expired during reconciliation (P1-08). */
  suggestions_expired: number;
  /**
   * Standing rows never ranked because their metric's Tour anchor is not on
   * the player value's basis (addendum A2 — approach proximity). Stated, not
   * silent: a non-zero count here is the size of the approach category the
   * writer is deliberately not suggesting goals for.
   */
  rows_skipped_basis_mismatch: number;
  per_player: Array<{ player_id: string; inserted: number; metric_ids: string[] }>;
  duration_ms: number;
  error?: string;
}

/**
 * Runs the writer against live Supabase. Only call from the cron route or
 * a test-double Supabase client (typing pinned to {@link SupabaseClient}).
 */
export async function runSuggestionWriter(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  supabase: SupabaseClient<any, any, any>,
): Promise<WriterResult> {
  const startedAt = Date.now();
  const result: WriterResult = {
    players_considered: 0,
    players_with_standings: 0,
    suggestions_inserted: 0,
    suggestions_expired: 0,
    rows_skipped_basis_mismatch: 0,
    per_player: [],
    duration_ms: 0,
  };

  // 1. Pull metric directions (small static table — 28 rows).
  const { data: metricRows, error: metricsErr } = await supabase
    .from('golf_metrics')
    .select('metric_id, direction, active')
    .eq('active', true);
  if (metricsErr) {
    result.error = `metrics: ${metricsErr.message}`;
    result.duration_ms = Date.now() - startedAt;
    return result;
  }
  const directionByMetric = new Map<string, 'higher_better' | 'lower_better'>();
  for (const m of metricRows ?? []) {
    if (m.direction === 'higher_better' || m.direction === 'lower_better') {
      directionByMetric.set(m.metric_id, m.direction);
    }
  }

  // 2. Pull drill coverage (which metrics have ≥1 drill).
  const { data: drillRows, error: drillsErr } = await supabase
    .from('golf_drills')
    .select('impacts_metric_id')
    .not('impacts_metric_id', 'is', null);
  if (drillsErr) {
    result.error = `drills: ${drillsErr.message}`;
    result.duration_ms = Date.now() - startedAt;
    return result;
  }
  const metricsWithDrillCoverage = new Set<string>();
  for (const d of drillRows ?? []) {
    if (d.impacts_metric_id) metricsWithDrillCoverage.add(d.impacts_metric_id);
  }

  // 3. Pull all standing rows, grouped by player.
  const { data: standingRows, error: standingErr } = await supabase
    .from('golf_player_standing')
    .select('player_id, metric_id, player_value, pga_value, pga_delta, basis, team_avg, team_n, team_pct');
  if (standingErr) {
    result.error = `standing: ${standingErr.message}`;
    result.duration_ms = Date.now() - startedAt;
    return result;
  }

  const standingsByPlayer = new Map<string, StandingRowWithDirection[]>();
  for (const s of standingRows ?? []) {
    const dir = directionByMetric.get(s.metric_id);
    if (!dir) continue; // Inactive or unknown metric — skip.
    // Informational: these metrics are also not windowed, so rowSeverity
    // refuses them on that ground before basis matters.
    if (!isStandingTourComparable(s.metric_id, s.basis)) result.rows_skipped_basis_mismatch += 1;
    const list = standingsByPlayer.get(s.player_id) ?? [];
    list.push({
      player_id: s.player_id,
      metric_id: s.metric_id,
      player_value: Number(s.player_value),
      pga_value: Number(s.pga_value),
      pga_delta: s.pga_delta == null ? null : Number(s.pga_delta),
      direction: dir,
      basis: s.basis ?? null,
      team_avg: s.team_avg == null ? null : Number(s.team_avg),
      team_n: s.team_n == null ? null : Number(s.team_n),
      team_pct: s.team_pct == null ? null : Number(s.team_pct),
    });
    standingsByPlayer.set(s.player_id, list);
  }

  result.players_with_standings = standingsByPlayer.size;

  if (standingsByPlayer.size === 0) {
    result.duration_ms = Date.now() - startedAt;
    return result;
  }

  // 4. Pull active goals + pending suggestions only for the players we'll touch.
  const playerIds = Array.from(standingsByPlayer.keys());
  result.players_considered = playerIds.length;

  const { data: activeGoals, error: goalsErr } = await supabase
    .from('golf_goals')
    .select('player_id, metric_id')
    .eq('state', 'active')
    .in('player_id', playerIds);
  if (goalsErr) {
    result.error = `goals: ${goalsErr.message}`;
    result.duration_ms = Date.now() - startedAt;
    return result;
  }
  const activeGoalsByPlayer = new Map<string, Set<string>>();
  for (const g of activeGoals ?? []) {
    const set = activeGoalsByPlayer.get(g.player_id) ?? new Set<string>();
    set.add(g.metric_id);
    activeGoalsByPlayer.set(g.player_id, set);
  }

  const nowIso = new Date().toISOString();
  const { data: pendingSugs, error: sugsErr } = await supabase
    .from('golf_goal_suggestions')
    .select('id, player_id, metric_id, state, expires_at')
    .in('player_id', playerIds)
    .in('state', ['pending', 'snoozed'])
    .gt('expires_at', nowIso);
  if (sugsErr) {
    result.error = `suggestions: ${sugsErr.message}`;
    result.duration_ms = Date.now() - startedAt;
    return result;
  }
  // Keep the full pending rows per player (id + metric_id) so we can reconcile
  // (replace stale lower-value rows) — not just dedupe by metric (P1-08).
  const pendingByPlayer = new Map<string, ExistingPendingSuggestion[]>();
  for (const s of pendingSugs ?? []) {
    const list = pendingByPlayer.get(s.player_id) ?? [];
    list.push({ id: s.id, metric_id: s.metric_id });
    pendingByPlayer.set(s.player_id, list);
  }

  // 5. Reconcile per player (P1-08): keep at most two active pending
  //    suggestions, replacing stale lower-value ones with higher-value
  //    candidates. Collect inserts + the ids of rows to expire.
  const inserts: Array<{
    player_id: string;
    metric_id: string;
    suggested_target_value: number;
    suggested_window_days: number;
    expires_at: string;
  }> = [];
  const expireIds: string[] = [];
  const expiresAtIso = new Date(
    Date.now() + DEFAULT_SUGGESTION_TTL_DAYS * 86_400_000,
  ).toISOString();

  for (const playerId of playerIds) {
    const standings = standingsByPlayer.get(playerId) ?? [];
    const existing = pendingByPlayer.get(playerId) ?? [];

    // Candidate pool: do NOT pre-exclude pending metrics (reconcile de-dupes),
    // and widen the pool past the cap so a stronger candidate can replace a
    // weaker pending row. Active-goal metrics are still excluded at source.
    const candidates = selectSuggestionsForPlayer({
      player_id: playerId,
      standings,
      metricsWithDrillCoverage,
      activeGoalMetrics: activeGoalsByPlayer.get(playerId) ?? new Set(),
      pendingSuggestionMetrics: new Set(),
      maxSuggestions: MAX_ACTIVE_PENDING_PER_PLAYER * 2,
    });

    // Live severity for each currently-pending metric (absent ⇒ stale).
    const severityByExistingMetric = new Map<string, number>();
    for (const e of existing) {
      const sev = severityForMetric(standings, e.metric_id, metricsWithDrillCoverage);
      if (sev != null) severityByExistingMetric.set(e.metric_id, sev);
    }

    const plan = reconcileSuggestionsForPlayer({
      existing,
      candidates,
      severityByExistingMetric,
    });

    for (const d of plan.toInsert) {
      inserts.push({
        player_id: d.player_id,
        metric_id: d.metric_id,
        suggested_target_value: d.suggested_target_value,
        suggested_window_days: DEFAULT_SUGGESTED_WINDOW_DAYS,
        expires_at: expiresAtIso,
      });
    }
    expireIds.push(...plan.toExpireIds);

    result.per_player.push({
      player_id: playerId,
      inserted: plan.toInsert.length,
      metric_ids: plan.toInsert.map((d) => d.metric_id),
    });
  }

  // 6a. Expire stale/replaced pending rows first so the cap holds even if the
  //     insert below fails midway.
  if (expireIds.length > 0) {
    const { error: expireErr } = await supabase
      .from('golf_goal_suggestions')
      .update({ state: 'expired', acted_at: new Date().toISOString() })
      .in('id', expireIds);
    if (expireErr) {
      result.error = `expire: ${expireErr.message}`;
      result.duration_ms = Date.now() - startedAt;
      return result;
    }
    result.suggestions_expired = expireIds.length;
  }

  if (inserts.length === 0) {
    result.duration_ms = Date.now() - startedAt;
    return result;
  }

  // 6b. Batch-insert. state defaults to 'pending', suggested_at defaults to now().
  const { error: insertErr, count } = await supabase
    .from('golf_goal_suggestions')
    .insert(inserts, { count: 'exact' });

  if (insertErr) {
    result.error = `insert: ${insertErr.message}`;
    result.duration_ms = Date.now() - startedAt;
    return result;
  }
  result.suggestions_inserted = count ?? inserts.length;
  result.duration_ms = Date.now() - startedAt;
  return result;
}

/**
 * How many goals CoachHelm suggested to each player in the week up to `now` that still wait on them, for the weekly notice.
 * The writer runs every night so suggestions stay current; the player hears about them once a week.
 */
export async function weeklySuggestionCounts(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  supabase: SupabaseClient<any, any, any>,
  now: Date,
): Promise<Map<string, number>> {
  const PAGE = 1000;
  const weekAgo = new Date(now.getTime() - 7 * 86_400_000).toISOString();
  const counts = new Map<string, number>();
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await supabase
      .from('golf_goal_suggestions')
      .select('id, player_id')
      .eq('state', 'pending')
      .gte('suggested_at', weekAgo)
      .order('id')
      .range(from, from + PAGE - 1);
    if (error) throw new Error(`weekly suggestions: ${error.message}`);
    const rows = (data ?? []) as Array<{ player_id: string }>;
    for (const row of rows) counts.set(row.player_id, (counts.get(row.player_id) ?? 0) + 1);
    if (rows.length < PAGE) return counts;
  }
}

// ---------------------------------------------------------------------------
// Evaluator
// ---------------------------------------------------------------------------

export interface EvaluatorResult {
  expired: number;
  duration_ms: number;
  error?: string;
}

/**
 * Flips any pending/snoozed suggestion whose `expires_at` is in the past
 * to `state='expired'`, recording `acted_at = now()` for audit.
 *
 * Idempotent — re-running selects the empty set on the second pass.
 */
export async function runSuggestionEvaluator(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  supabase: SupabaseClient<any, any, any>,
): Promise<EvaluatorResult> {
  const startedAt = Date.now();
  const nowIso = new Date().toISOString();

  const { data, error } = await supabase
    .from('golf_goal_suggestions')
    .update({ state: 'expired', acted_at: nowIso })
    .in('state', ['pending', 'snoozed'])
    .lt('expires_at', nowIso)
    .select('id');

  if (error) {
    return { expired: 0, duration_ms: Date.now() - startedAt, error: error.message };
  }
  return {
    expired: (data ?? []).length,
    duration_ms: Date.now() - startedAt,
  };
}
