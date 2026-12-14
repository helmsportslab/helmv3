'use server';

/**
 * v3 Goals server actions (W19).
 *
 * RLS handles authz; these actions resolve the auth user and write
 * through the standard server-side Supabase client.
 *
 * Soft-cap discipline: when a player creates a 6th active goal, the
 * action succeeds but returns `{ ok: true, warning: 'soft_cap_exceeded' }`
 * so the UI can surface a non-blocking warning per locked decision.
 */

import { createClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { fromUntyped } from '@/lib/supabase/untyped';
import { revalidatePath } from 'next/cache';
import { logServerError } from '@/lib/server-error-logger';
import { ACTIVE_GOAL_SOFT_CAP, resolveGoalWindow } from '@/lib/coachhelm/v3/goals/types';
import type {
  GoalCoachAssignmentMode,
  GoalOrigin,
  GoalTargetSource,
} from '@/lib/coachhelm/v3/goals/types';
import type { MetricId } from '@/lib/coachhelm/v3/metrics/registry';
import { isMetricId } from '@/lib/coachhelm/v3/metrics/registry';
import { loadStandingForMetric } from '@/lib/coachhelm/v3/standing/loader';
import type { PgaOmissionReason } from '@/lib/coachhelm/v3/standing/types';
import { validateCoachTeamAccess } from '@/lib/golf/resolve-team';
import { verifyPlayerAccess } from '@/lib/auth/verify-player-access';
import {
  MIN_TEAM_N,
  computeTargetValue,
  isWorseThanAnchor,
} from '@/lib/coachhelm/v3/goals/suggestion-writer';
import {
  getMetricRenderConfig,
  type MetricRenderConfig,
} from '@/lib/coachhelm/v3/standing/metric-config';
import { withAdminObserved } from '@/lib/admin/observed-action';
import {
  GOAL_RULE_MESSAGES,
  PRE_START_BASELINE_DAYS,
  checkGoalMetric,
  checkGoalTarget,
  preStartBaseline,
} from '@/lib/coachhelm/v3/goals/goal-rules';
import { loadPlayerWindowRounds } from '@/lib/coachhelm/v3/goals/window-metric';
import { describeError } from '@/lib/utils/describe-error';
import { notifyCoachAssignedGoal } from '@/lib/coachhelm/v3/notifications/notify';

export interface CreateGoalInput {
  metric_id: MetricId;
  title: string;
  category: string;
  ends_at: string; // ISO timestamp
  target_value: number | null;
  target_source: GoalTargetSource | null;
  /**
   * Ignored since audit row 20: the server measures the baseline itself from
   * the player's pre-start rounds (see createGoalImpl). Kept for callers.
   */
  baseline_value: number | null;
  shared_with_coach?: boolean;
  // Coach-only inputs:
  team_id?: string | null;
  player_id_if_coach_creating?: string;
  coach_assignment_mode?: GoalCoachAssignmentMode;
  // Provenance — defaults to 'manual'. Engine-suggested acceptances pass
  // 'engine_suggested' + the originating suggestion's insight id so the goal
  // carries an auditable lineage (P1-07).
  origin?: GoalOrigin;
  origin_insight_id?: string | null;
  /**
   * Optional. A uuid that becomes the goal's id, so the same request sent twice (a retry after a lost response)
   * answers with the first goal: no second one and no second notification. Left out, nothing changes.
   */
  requestId?: string;
}

const REQUEST_ID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export interface ActionResult {
  ok: boolean;
  warning?: 'soft_cap_exceeded';
  error?: string;
  goal_id?: string;
}

/**
 * Create a goal. Either:
 *  - Player creating for themselves (player_id derived from auth)
 *  - Coach creating for a player (coach_id + player_id_if_coach_creating)
 */
async function createGoalImpl(input: CreateGoalInput): Promise<ActionResult> {
  try {
    if (!isMetricId(input.metric_id)) {
      return { ok: false, error: 'Unknown metric_id' };
    }
    // Audit row 20: a goal on a metric we cannot measure over its window can
    // only ever snapshot the all-time standing — a frozen progress series.
    const metricRule = checkGoalMetric(input.metric_id);
    if (metricRule) return { ok: false, error: GOAL_RULE_MESSAGES[metricRule] };

    // Resolve the span before touching the DB — an out-of-range window would
    // otherwise surface as a raw `golf_goals_window_range` constraint error.
    const goalWindow = resolveGoalWindow(input.ends_at);
    if (!goalWindow.ok) {
      return { ok: false, error: goalWindow.error };
    }
    if (input.requestId !== undefined && !REQUEST_ID_RE.test(input.requestId)) {
      return { ok: false, error: 'Invalid request' };
    }

    const supabase = await createClient();
    const { data: { user }, error: userErr } = await supabase.auth.getUser();
    if (userErr || !user) return { ok: false, error: 'Unauthorized' };

    // Resolve creator role + player/coach IDs from session.
    const { data: playerRow } = await supabase
      .from('golf_players')
      .select('id, user_id')
      .eq('user_id', user.id)
      .maybeSingle();
    const { data: coachRow } = await supabase
      .from('golf_coaches')
      // organization_id is needed by validateCoachTeamAccess below.
      .select('id, user_id, organization_id')
      .eq('user_id', user.id)
      .maybeSingle();

    let creator_role: 'player' | 'coach';
    let player_id: string;
    let coach_id_if_assigned: string | null;
    let team_id: string | null = input.team_id ?? null;

    if (coachRow && input.player_id_if_coach_creating) {
      creator_role = 'coach';
      coach_id_if_assigned = coachRow.id;
      if (!team_id) {
        return { ok: false, error: 'Coach-created goal requires team_id' };
      }

      // BOTH ids arrive from the caller, and until now neither was checked here.
      //
      // The DB was supposed to be the backstop, and it is not: the hardened
      // `goals_coach_create` policy that binds player_id to team_id was written
      // twice (20260526180000, re-authored replay-safe as 20260528010000) and
      // NEVER LANDED IN PROD. Verified 2026-08-19 against pg_policies — the live
      // WITH CHECK is still
      //   is_team_coach(team_id) AND creator_role='coach'
      //     AND coach_id_if_assigned = current_coach_id()
      // with no golf_team_members clause. So `player_id` was unconstrained at
      // both layers at once.
      //
      // That mattered beyond the row itself: the baseline read below runs on
      // the SERVICE-ROLE client and reads the rounds of whatever player_id it
      // is handed, then the value is persisted as this goal's baseline — a row the coach can read back. A coach could therefore
      // exfiltrate another program's player's real per-metric standing, one
      // metric per goal, without ever touching that team.
      //
      // Check the team first (it scopes the membership probe), then membership.
      const teamAllowed = await validateCoachTeamAccess(
        supabase,
        coachRow.id,
        team_id,
        coachRow.organization_id,
      );
      if (!teamAllowed) {
        return { ok: false, error: 'Not authorized for this team' };
      }

      // Deliberately the ADMIN client: this is a boolean authorization probe,
      // not a data read. Under the session client an RLS-hidden row and a
      // genuinely absent row are indistinguishable, and "I could not see it"
      // would silently become "deny" for legitimate coaches too. It returns
      // nothing to the caller either way.
      const { data: membership, error: membershipError } = await createAdminClient()
        .from('golf_team_members')
        .select('id')
        .eq('team_id', team_id)
        .eq('player_id', input.player_id_if_coach_creating)
        .eq('status', 'active')
        .maybeSingle();

      if (membershipError) {
        // Fail CLOSED. An authorization check that could not run must not pass.
        await logServerError(
          `createGoal: membership check failed for player ${input.player_id_if_coach_creating} on team ${team_id}: ${membershipError.message}`,
          { action: 'v3.goals.create' },
        );
        return { ok: false, error: 'Could not verify roster membership' };
      }
      if (!membership) {
        return { ok: false, error: 'That player is not an active member of this team' };
      }

      player_id = input.player_id_if_coach_creating;
    } else if (playerRow) {
      creator_role = 'player';
      player_id = playerRow.id;
      coach_id_if_assigned = null;
      // Try to derive team_id from active membership when not provided.
      if (!team_id) {
        const { data: m } = await supabase
          .from('golf_team_members')
          .select('team_id')
          .eq('player_id', playerRow.id)
          .eq('status', 'active')
          .maybeSingle();
        team_id = m?.team_id ?? null;
      }
    } else {
      return { ok: false, error: 'Not a player or coach' };
    }

    // Soft-cap check (non-blocking)
    let warning: ActionResult['warning'];
    const { count } = await supabase
      .from('golf_goals')
      .select('id', { count: 'exact', head: true })
      .eq('player_id', player_id)
      .eq('state', 'active');
    if ((count ?? 0) >= ACTIVE_GOAL_SOFT_CAP) {
      warning = 'soft_cap_exceeded';
    }

    // #1244: capture the baseline HERE rather than trusting every caller to
    // (the accept and team fan-out paths pass null).
    //
    // Audit row 20 (2026-09-28): the baseline is the SAME windowed aggregate
    // progress is measured with, over this player's countable rounds in the
    // PRE_START_BASELINE_DAYS before the goal starts — not the all-time
    // standing, which is a different quantity (sg_putting goals stored -6.475
    // against a pre-start average of -2.77) and not a caller-supplied number
    // (19 of 21 goals shared a round-number baseline with another player). No
    // rounds before the start → null, and the card reads "baseline pending".
    const startedAt = goalWindow.window.started_at;
    const preStart = await loadPlayerWindowRounds(
      createAdminClient(),
      player_id,
      new Date(Date.parse(startedAt) - PRE_START_BASELINE_DAYS * 86_400_000).toISOString(),
      startedAt,
    );
    const baselineValue = preStartBaseline(input.metric_id, preStart, startedAt);

    // A target on the wrong side of the baseline is achieved by construction.
    const direction = getMetricRenderConfig(input.metric_id)?.direction ?? 'higher_better';
    const targetRule = checkGoalTarget({
      baseline: baselineValue,
      target: input.target_value,
      direction,
    });
    if (targetRule) return { ok: false, error: GOAL_RULE_MESSAGES[targetRule] };

    const insertPayload = {
      ...(input.requestId ? { id: input.requestId } : {}),
      player_id,
      team_id,
      created_by_user_id: user.id,
      creator_role,
      coach_id_if_assigned,
      metric_id: input.metric_id,
      title: input.title,
      category: input.category,
      // `window_days` is deliberately absent: it is GENERATED ALWAYS from
      // `ends_at - started_at`. Both ends of that span are pinned here so the
      // generated value is an exact integer inside the CHECK range.
      started_at: goalWindow.window.started_at,
      ends_at: goalWindow.window.ends_at,
      baseline_value: baselineValue,
      current_value: baselineValue, // start equal; cron updates
      target_value: input.target_value,
      target_source: input.target_source,
      // Coach-mandatory goals are auto-accepted on insert
      coach_assignment_mode: creator_role === 'coach' ? (input.coach_assignment_mode ?? 'suggested') : null,
      player_accepted_at:
        creator_role === 'coach' && input.coach_assignment_mode === 'mandatory'
          ? new Date().toISOString()
          : null,
      shared_with_coach: input.shared_with_coach ?? false,
      shared_at: input.shared_with_coach ? new Date().toISOString() : null,
      origin: input.origin ?? ('manual' as const),
      origin_insight_id: input.origin_insight_id ?? null,
    };

    const { data, error } = await supabase
      .from('golf_goals')
      .insert(insertPayload)
      .select('id')
      .single();

    // The same request again: the goal it made the first time is the answer (the id is the request's, and it is this
    // player's). The player was told then, so nobody is told twice.
    if (error?.code === '23505' && input.requestId) {
      const { data: first, error: firstError } = await supabase
        .from('golf_goals')
        .select('id')
        .eq('id', input.requestId)
        .eq('player_id', player_id)
        .maybeSingle();
      // A failed look falls through to the createGoal failure below; it is recorded so it is not read as "no first goal".
      if (firstError) {
        await logServerError(`createGoal: request lookup failed after a duplicate goal: ${firstError.message}`, {
          action: 'v3.goals.create',
        }, 'warning');
      }
      if (first) return { ok: true, goal_id: first.id, warning };
    }

    if (error || !data) {
      await logServerError(`createGoal failed: ${error?.message ?? 'no row'}`, {
        action: 'v3.goals.create',
      });
      return { ok: false, error: error?.message ?? 'Insert failed' };
    }

    // Audit row 53: a coach-assigned goal reaches the player (never throws).
    if (creator_role === 'coach') {
      await notifyCoachAssignedGoal({ player_id, goal_id: data.id, goal_title: input.title });
    }

    // Clubhouse addresses: the old Fairway ones only redirect now (GAP-R-14).
    revalidatePath('/golf/dashboard/stats');
    revalidatePath('/golf/dashboard/coachhelm');
    return { ok: true, goal_id: data.id, warning };
  } catch (err) {
    await logServerError(
      `createGoal exception: ${describeError(err)}`,
      { action: 'v3.goals.create' },
    );
    return { ok: false, error: 'Unexpected error' };
  }
}

const observedCreateGoal = withAdminObserved(
  'createGoal',
  { sport: 'golf', feature: 'coachhelm_v3_goals' },
  createGoalImpl,
);

export async function createGoal(input: CreateGoalInput): Promise<ActionResult> {
  return observedCreateGoal(input);
}

/* ───────────────────────────────────────────────────────────────────────────
 * Auto-fill engine — "choose a stat, the target fills in"
 * ----------------------------------------------------------------------------
 * The shared driver behind the create flow's auto-fill: given a metric, read
 * the player's LIVE standing and propose a target that aims halfway from their
 * current value to their team's average (computeTargetValue, the same rule the
 * engine's suggestion-writer uses, so manual + suggested goals land on the same
 * scale). A player already at or past the team average is aimed halfway to the
 * Tour instead; the Tour is otherwise context only (audit row 21). The anchor
 * was the college/division cohort average until the owner rule of 11 Dec 2026,
 * "No division comparison ever". Returns the baseline (current observed value) too,
 * so the create flow can stamp `baseline_value` and the progress track has a
 * real starting tick from day one.
 *
 * Honest: when the cron hasn't populated a standing row for the metric yet,
 * `hasStanding` is false and target/baseline are null — the UI then asks for a
 * manual target rather than inventing one. Player resolves their own standing;
 * a coach may pass an explicit `playerId` — gated by verifyPlayerAccess, i.e.
 * only for a player they actually staff — to pre-fill a goal they are assigning.
 * ────────────────────────────────────────────────────────────────────────── */

export interface GoalTargetSuggestion {
  ok: boolean;
  metric_id: MetricId;
  display_label: string;
  unit: MetricRenderConfig['unit'];
  direction: MetricRenderConfig['direction'];
  /** Whether a live standing reading exists to base a suggestion on. */
  hasStanding: boolean;
  /** The player's current observed value on this metric → the goal baseline. */
  baseline: number | null;
  /** The (gender-anchored) Tour reference for this metric. Null when the
   *  loader omitted it (`no_target_reason` says why). Context, not the anchor,
   *  unless the player is already past their team's average. */
  pga_value: number | null;
  /** The team's average, when the team is big enough to count (never a division's: owner rule, 11 Dec 2026). */
  team_value: number | null;
  /** What `suggested_target` aims toward. */
  anchor: 'team' | 'tour' | null;
  /** Midpoint-to-Tour suggested target, or null when no standing exists or
   *  no honest midpoint can be offered (see `no_target_reason`). */
  suggested_target: number | null;
  /**
   * Why `suggested_target` is null while a standing reading exists:
   *   - `basis_mismatch`: the player value is on-green-only proximity and the
   *     Tour figure is all-shot (addendum A2) — no comparable anchor to aim at.
   *   - `no_womens_anchor`: women's cohort, no credible women's benchmark.
   *   - `already_ahead`: the player is at or better than the Tour anchor; a
   *     midpoint would point backwards.
   * Null when a target was suggested or no standing exists.
   */
  no_target_reason: NoTargetReason | null;
}

export type NoTargetReason = PgaOmissionReason | 'already_ahead';

async function suggestGoalTargetImpl(
  metricId: MetricId,
  opts?: { playerId?: string },
): Promise<GoalTargetSuggestion> {
  const cfg = getMetricRenderConfig(metricId);
  const base: GoalTargetSuggestion = {
    ok: false,
    metric_id: metricId,
    display_label: cfg?.display_label ?? metricId,
    unit: cfg?.unit ?? 'count',
    direction: cfg?.direction ?? 'higher_better',
    hasStanding: false,
    baseline: null,
    pga_value: null,
    team_value: null,
    anchor: null,
    suggested_target: null,
    no_target_reason: null,
  };

  if (!isMetricId(metricId) || !cfg) return base;

  try {
    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return base;

    // Resolve the target player. Self by default; a coach may pass an explicit
    // playerId, bound to this caller before we read that player's standing.
    let playerId = opts?.playerId ?? null;
    if (!playerId) {
      const { data: playerRow } = await supabase
        .from('golf_players')
        .select('id')
        .eq('user_id', user.id)
        .maybeSingle();
      playerId = playerRow?.id ?? null;
    } else {
      // DS-B2: the supplied playerId was only checked for "is a coach at all",
      // with no relationship to that player — and loadStandingForMetric below
      // reads golf_player_standing through the admin client, which bypasses
      // golf_player_standing_coach_read. Restore that scope in the app layer.
      const access = await verifyPlayerAccess(playerId, user.id, supabase);
      if (!access.allowed) return base;
    }
    if (!playerId) return base;

    const standing = await loadStandingForMetric(playerId, metricId);
    if (!standing) return { ...base, ok: true };

    const teamValue =
      standing.team_avg != null &&
      Number.isFinite(standing.team_avg) &&
      (standing.team_n ?? 0) >= MIN_TEAM_N
        ? standing.team_avg
        : null;
    const tourValue = standing.pga_omitted ? null : standing.pga_value;
    const withStanding = {
      ...base,
      ok: true,
      hasStanding: true,
      baseline: standing.player_value,
      pga_value: tourValue,
      team_value: teamValue,
    };

    // Anchor to the team's average when the player is behind it (audit row 21).
    if (teamValue != null && isWorseThanAnchor(standing.player_value, teamValue, cfg.direction)) {
      return {
        ...withStanding,
        anchor: 'team',
        suggested_target: computeTargetValue({
          playerValue: standing.player_value,
          anchorValue: teamValue,
          metricId,
        }),
      };
    }

    // The loader suppressed the Tour reference (women's row with no credible
    // anchor, or the approach-proximity basis mismatch — addendum A2). A
    // midpoint toward a number that is not comparable is not a target; return
    // the baseline alone and say why.
    if (tourValue == null) {
      return {
        ...withStanding,
        no_target_reason: standing.pga_omitted_reason ?? 'no_womens_anchor',
      };
    }

    // Already at or past the anchor: the midpoint would sit on the wrong side
    // of the player's own number (a 22-ft player "aiming" for 26 ft). Offer no
    // auto-target; the modal asks for one to hold or extend.
    if (!isWorseThanAnchor(standing.player_value, tourValue, cfg.direction)) {
      return { ...withStanding, no_target_reason: 'already_ahead' };
    }

    // Past the team's average but behind the Tour: the next step is toward the Tour.
    return {
      ...withStanding,
      anchor: 'tour',
      suggested_target: computeTargetValue({
        playerValue: standing.player_value,
        anchorValue: tourValue,
        metricId,
      }),
    };
  } catch (err) {
    await logServerError(
      `suggestGoalTarget exception: ${describeError(err)}`,
      { action: 'v3.goals.suggestTarget' },
    );
    return base;
  }
}

const observedSuggestGoalTarget = withAdminObserved(
  'suggestGoalTarget',
  { sport: 'golf', feature: 'coachhelm_v3_goals' },
  suggestGoalTargetImpl,
);

export async function suggestGoalTarget(metricId: MetricId, opts?: { playerId?: string }): Promise<GoalTargetSuggestion> {
  return observedSuggestGoalTarget(metricId, opts);
}

/**
 * Pause an active goal. Callable by the goal's own player, or by a coach who
 * staffs that player's team AND can see the goal (coach-assigned or shared) —
 * see transitionGoal for how each of those is authorised.
 */
async function pauseGoalImpl(goalId: string): Promise<ActionResult> {
  return transitionGoal(goalId, 'paused');
}

const observedPauseGoal = withAdminObserved(
  'pauseGoal',
  { sport: 'golf', feature: 'coachhelm_v3_goals' },
  pauseGoalImpl,
);

export async function pauseGoal(goalId: string): Promise<ActionResult> {
  return observedPauseGoal(goalId);
}

/**
 * Abandon a goal. Records the decline reason if provided — those columns are
 * player-attributed, and the coach UI passes no reason (see transitionGoal).
 */
async function abandonGoalImpl(goalId: string, reason?: string): Promise<ActionResult> {
  return transitionGoal(goalId, 'abandoned', reason);
}

const observedAbandonGoal = withAdminObserved(
  'abandonGoal',
  { sport: 'golf', feature: 'coachhelm_v3_goals' },
  abandonGoalImpl,
);

export async function abandonGoal(goalId: string, reason?: string): Promise<ActionResult> {
  return observedAbandonGoal(goalId, reason);
}

/** Resume a paused goal back to active. */
async function resumeGoalImpl(goalId: string): Promise<ActionResult> {
  return transitionGoal(goalId, 'active');
}

const observedResumeGoal = withAdminObserved(
  'resumeGoal',
  { sport: 'golf', feature: 'coachhelm_v3_goals' },
  resumeGoalImpl,
);

export async function resumeGoal(goalId: string): Promise<ActionResult> {
  return observedResumeGoal(goalId);
}

/**
 * Apply a state transition to one goal.
 *
 * Two legitimate callers, authorised by different mechanisms:
 *
 *  - the goal's own player — `goals_player_own` (FOR ALL, player_id =
 *    current_player_id()) authorises the UPDATE directly, so the RLS-scoped
 *    write below is the whole story.
 *
 *  - a coach who staffs a team the goal's player is an active member of — and
 *    `golf_goals` has NO coach-scoped UPDATE policy. `goals_coach_view` grants
 *    SELECT only, so a coach's RLS-scoped UPDATE silently touches zero rows.
 *    That is what the removed DS-9 marker described: coaches could not
 *    transition a goal at all, and the buttons that call pauseGoal /
 *    abandonGoal render ONLY for role === 'coach' (FairwayGoalCard), so the
 *    whole surface was dead.
 *
 * The coach path is therefore authorised in the app layer with the same
 * predicate the missing policy would carry, then executed with the admin
 * client:
 *   1. the goal is read through the CALLER'S OWN client, so `goals_coach_view`
 *      (is_team_coach(team_id) AND (creator_role='coach' OR shared_with_coach))
 *      decides visibility — a coach can never act on a private player goal,
 *      nor on any goal of a team they do not staff;
 *   2. `verifyPlayerAccess` must then grant on its COACH branch — the
 *      `verify_coach_owns_player` RPC, a golf_team_coach_staff ↔ active
 *      golf_team_members join. Team-scoped, not org-scoped: a coach in the
 *      same organization but not staffing the player's team is refused.
 * Only with both satisfied does the write run with elevated rights, still
 * pinned to `.eq('id', goalId)`.
 *
 * The durable fix is a coach-scoped UPDATE policy on golf_goals; that is a
 * migration, reported separately, and it would let the elevated write drop
 * back to the user's own client with no other change here.
 *
 * Note on `reason`: the decline columns it writes are player-attributed
 * (`player_decline_reason` / `player_declined_at`). The coach UI calls
 * abandonGoal WITHOUT a reason, so the coach path never stamps them; keep it
 * that way until a coach-side reason column exists.
 */
async function transitionGoal(
  goalId: string,
  newState: 'paused' | 'abandoned' | 'active',
  reason?: string,
): Promise<ActionResult> {
  try {
    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return { ok: false, error: 'Unauthorized' };

    // RLS decides what this caller can even see (see the block comment above).
    const { data: goal, error: readError } = await supabase
      .from('golf_goals')
      .select('id, player_id')
      .eq('id', goalId)
      .maybeSingle();
    if (readError) {
      await logServerError(`transitionGoal read failed: ${readError.message}`, {
        action: 'v3.goals.transition',
      });
      return { ok: false, error: 'Goal not found or not permitted' };
    }
    if (!goal) return { ok: false, error: 'Goal not found or not permitted' };

    const update: Record<string, unknown> = {
      state: newState,
      updated_at: new Date().toISOString(),
    };
    if (newState === 'abandoned' && reason) {
      update.player_decline_reason = reason;
      update.player_declined_at = new Date().toISOString();
    }
    // Resuming to active clears any terminal outcome stamp so a previously
    // achieved/paused goal doesn't keep flashing a stale "Hit [date]" banner.
    if (newState === 'active') {
      update.outcome_evaluated_at = null;
    }

    // DS-B2: PostgREST does not error on a zero-row UPDATE, so an RLS-filtered
    // write reported `{ ok: true }` and the card showed a success toast for a
    // transition that never happened. Zero affected rows is now a failure.
    const { data: updated, error } = (await fromUntyped(supabase, 'golf_goals')
      .update(update)
      .eq('id', goalId)
      .select('id')) as {
        data: Array<{ id: string }> | null;
        error: { message: string } | null;
      };

    if (error) {
      return { ok: false, error: error.message };
    }

    if (!updated || updated.length === 0) {
      // Not the owning player (goals_player_own filtered the write out). The
      // only other legitimate caller is a coach who staffs this player's team.
      const access = await verifyPlayerAccess(goal.player_id, user.id, supabase);
      if (access.reason === 'unavailable') {
        // The probe failed rather than answering — never report that as a
        // permission denial; the coach can simply retry.
        return { ok: false, error: 'Temporarily unavailable. Please try again.' };
      }
      if (!access.allowed || access.reason !== 'coach') {
        return { ok: false, error: 'Goal not found or not permitted' };
      }

      const { data: coachUpdated, error: coachError } = (await fromUntyped(
        createAdminClient(),
        'golf_goals',
      )
        .update(update)
        .eq('id', goalId)
        .select('id')) as {
          data: Array<{ id: string }> | null;
          error: { message: string } | null;
        };

      if (coachError) {
        return { ok: false, error: coachError.message };
      }
      if (!coachUpdated || coachUpdated.length === 0) {
        return { ok: false, error: 'Goal not found or not permitted' };
      }
    }

    // Clubhouse addresses: the old Fairway ones only redirect now (GAP-R-14).
    revalidatePath('/golf/dashboard/stats');
    revalidatePath('/golf/dashboard/coachhelm');
    return { ok: true, goal_id: goalId };
  } catch (err) {
    // Reaches here for genuine faults only — e.g. createAdminClient() throwing
    // on a missing service-role key, which otherwise fails silently as a
    // toast the coach cannot act on.
    await logServerError(
      `transitionGoal exception: ${describeError(err)}`,
      { action: 'v3.goals.transition' },
    );
    return { ok: false, error: err instanceof Error ? err.message : String(err) };
  }
}

/**
 * Accept an engine-suggested goal — creates a real goal + marks the
 * suggestion accepted.
 */
async function acceptGoalSuggestionImpl(
  suggestionId: string,
): Promise<ActionResult> {
  try {
    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return { ok: false, error: 'Unauthorized' };

    const { data: sug, error: sugErr } = await supabase
      .from('golf_goal_suggestions')
      .select('*')
      .eq('id', suggestionId)
      .maybeSingle();
    if (sugErr || !sug) return { ok: false, error: 'Suggestion not found' };
    if (sug.state !== 'pending') return { ok: false, error: 'Suggestion already acted on' };

    if (!isMetricId(sug.metric_id)) {
      return { ok: false, error: 'Suggestion references unknown metric_id' };
    }

    const endsAt = new Date(Date.now() + sug.suggested_window_days * 86400_000).toISOString();
    const createResult = await createGoal({
      metric_id: sug.metric_id as MetricId,
      title: `Goal: ${sug.metric_id}`,
      category: 'engine_suggested',
      ends_at: endsAt,
      target_value: sug.suggested_target_value,
      target_source: 'midpoint',
      baseline_value: null,
      // Provenance (P1-07): mark the goal engine-suggested and carry the
      // suggestion's originating insight id so acceptance is auditable.
      origin: 'engine_suggested',
      origin_insight_id: sug.origin_insight_id ?? null,
    });
    // Transactional discipline (P1-07): only mark the suggestion accepted if
    // the goal row actually inserted. If createGoal failed, leave the suggestion
    // pending so the player can retry — never report a phantom acceptance.
    if (!createResult.ok) return createResult;

    await supabase
      .from('golf_goal_suggestions')
      .update({ state: 'accepted', acted_at: new Date().toISOString() })
      .eq('id', suggestionId);

    return createResult;
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err) };
  }
}

const observedAcceptGoalSuggestion = withAdminObserved(
  'acceptGoalSuggestion',
  { sport: 'golf', feature: 'coachhelm_v3_goals' },
  acceptGoalSuggestionImpl,
);

export async function acceptGoalSuggestion(suggestionId: string): Promise<ActionResult> {
  return observedAcceptGoalSuggestion(suggestionId);
}

/** Dismiss a suggestion (player not interested). */
async function dismissGoalSuggestionImpl(
  suggestionId: string,
): Promise<ActionResult> {
  try {
    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return { ok: false, error: 'Unauthorized' };

    const { error } = await supabase
      .from('golf_goal_suggestions')
      .update({ state: 'dismissed', acted_at: new Date().toISOString() })
      .eq('id', suggestionId);
    if (error) return { ok: false, error: error.message };

    revalidatePath('/golf/dashboard/coachhelm');
    return { ok: true };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err) };
  }
}

const observedDismissGoalSuggestion = withAdminObserved(
  'dismissGoalSuggestion',
  { sport: 'golf', feature: 'coachhelm_v3_goals' },
  dismissGoalSuggestionImpl,
);

export async function dismissGoalSuggestion(suggestionId: string): Promise<ActionResult> {
  return observedDismissGoalSuggestion(suggestionId);
}

/* ───────────────────────────────────────────────────────────────────────────
 * createTeamGoal — a TEAM goal for a skill area, modeled as a FAN-OUT of
 * per-player golf_goals rows (one per targeted player). There is no
 * golf_team_goals table and golf_goals.player_id is NOT NULL, so fan-out is the
 * cheapest correct model: createGoal already coach-creates per player (RLS
 * validates each row: coach staffs team + player active), and the goal-progress
 * cron tracks every fanned row for free. Partial failures are reported, never
 * fatal — one inactive player can't abort the batch.
 * ────────────────────────────────────────────────────────────────────────── */

export interface CreateTeamGoalInput {
  metric_id: MetricId;
  title: string;
  /** Convention tag (no migration); defaults to 'team' so these read as a set. */
  category?: string;
  ends_at: string;
  /** Shared team target (e.g. derived from team_avg), or null to leave open. */
  target_value: number | null;
  target_source: GoalTargetSource | null;
  /** 'suggested' (player accepts) | 'mandatory' (auto-accepted). Default suggested. */
  coach_assignment_mode?: GoalCoachAssignmentMode;
  team_id: string;
  /** Players to assign (contributing/active members). */
  player_ids: string[];
  origin?: GoalOrigin;
}

export interface CreateTeamGoalResult {
  ok: boolean;
  created: number;
  failed: Array<{ player_id: string; error: string }>;
  warning?: 'soft_cap_exceeded';
  error?: string;
}

async function createTeamGoalImpl(input: CreateTeamGoalInput): Promise<CreateTeamGoalResult> {
  if (!isMetricId(input.metric_id)) {
    return { ok: false, created: 0, failed: [], error: 'Invalid metric' };
  }
  if (!input.team_id) {
    return { ok: false, created: 0, failed: [], error: 'Missing team' };
  }
  const ids = [...new Set(input.player_ids.filter(Boolean))];
  if (ids.length === 0) {
    return { ok: false, created: 0, failed: [], error: 'No players to assign' };
  }

  // Coach-team guard up front. createGoal resolves the coach from the session
  // and leans on RLS per row, but without this a *player* calling createTeamGoal
  // would silently fall into createGoal's player branch and mint self-goals.
  // Resolve + validate once here so the whole fan-out is coach-gated, not row-gated.
  const sb = await createClient();
  const { data: { user } } = await sb.auth.getUser();
  if (!user) return { ok: false, created: 0, failed: [], error: 'Unauthorized' };
  const { data: coach } = await sb
    .from('golf_coaches')
    .select('id, organization_id')
    .eq('user_id', user.id)
    .maybeSingle();
  if (!coach) {
    return { ok: false, created: 0, failed: [], error: 'Only coaches can assign team goals' };
  }
  const allowed = await validateCoachTeamAccess(sb, coach.id, input.team_id, coach.organization_id);
  if (!allowed) {
    return { ok: false, created: 0, failed: [], error: 'Not authorized for this team' };
  }

  let created = 0;
  let warning: 'soft_cap_exceeded' | undefined;
  const failed: Array<{ player_id: string; error: string }> = [];

  // createGoal handles auth/RLS/soft-cap per call; loop it (team sizes are small).
  for (const pid of ids) {
    try {
      const res = await createGoal({
        metric_id: input.metric_id,
        title: input.title,
        category: input.category ?? 'team',
        ends_at: input.ends_at,
        target_value: input.target_value,
        target_source: input.target_source,
        baseline_value: null,
        team_id: input.team_id,
        player_id_if_coach_creating: pid,
        coach_assignment_mode: input.coach_assignment_mode ?? 'suggested',
        origin: input.origin ?? 'manual',
      });
      if (res.ok) {
        created += 1;
        if (res.warning === 'soft_cap_exceeded') warning = 'soft_cap_exceeded';
      } else {
        failed.push({ player_id: pid, error: res.error ?? 'Failed to create goal' });
      }
    } catch (err) {
      failed.push({ player_id: pid, error: err instanceof Error ? err.message : String(err) });
    }
  }

  if (created > 0) {
    // Clubhouse addresses: the old Fairway ones only redirect now (GAP-R-14).
    revalidatePath('/golf/dashboard/stats');
    revalidatePath('/golf/dashboard/coachhelm');
  }
  return { ok: created > 0, created, failed, warning };
}

const observedCreateTeamGoal = withAdminObserved(
  'createTeamGoal',
  { sport: 'golf', feature: 'coachhelm_v3_goals' },
  createTeamGoalImpl,
);

export async function createTeamGoal(input: CreateTeamGoalInput): Promise<CreateTeamGoalResult> {
  return observedCreateTeamGoal(input);
}
