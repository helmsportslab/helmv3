'use server';

import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@/lib/types/database';
import { ACTIVE_FOCUS_DUPLICATE_ERROR } from '@/lib/coachhelm/focus-areas/duplicate-guard';
import { computeInsightEvidenceRevision } from '@/lib/coachhelm/focus-areas/evidence-revision-source';
import { createClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { fromUntyped } from '@/lib/supabase/untyped';
import { notifyDevPlanAssigned } from '@/lib/notifications';
import { revalidatePath } from 'next/cache';
import { logServerError } from '@/lib/server-error-logger';
import { verifyPlayerAccess } from '@/lib/auth/verify-player-access';
import { cookies } from 'next/headers';
import { resolveCoachTeamIdWithCookie } from '@/lib/golf/resolve-team-server';
import { ACTIVE_TEAM_COOKIE } from './team-switcher.constants';
import { recordInsightAction } from '@/lib/coachhelm/v3/effectiveness/event-ledger';
import { withAdminObserved } from '@/lib/admin/observed-action';
import { describeError } from '@/lib/utils/describe-error';
import { resolveFocusTargetMetric } from '@/lib/coachhelm/focus-areas/target-metric';
import { describeWrongWayTarget } from '@/lib/coachhelm/focus-areas/direction';
import { stampPrescriptionFromRead } from '@/lib/coachhelm/v3/verdicts/stamp-prescription';

// ============================================================================
// TYPES
// ============================================================================

export interface DevelopmentActionResult<T = void> {
  success: boolean;
  data?: T;
  error?: string;
  /** Set only when `error` is specifically the duplicate-active-work guard
   *  (Pkg 9 slice 1a, {@link ACTIVE_FOCUS_DUPLICATE_ERROR}) — the id of the
   *  existing active focus area on this metric, so the UI can offer "View
   *  existing" instead of a dead-end error toast. */
  duplicateFocusAreaId?: string;
}

/**
 * The TIMEFRAME bound on a focus area's measurable target (Feature F).
 * `date` → hit the target by `target_date`; `rounds` → within `target_rounds`.
 * All three live in not-yet-propagated DB columns (migration
 * 20260621230000_focus_areas_timeframe.sql) so writes route through
 * `fromUntyped` until the generated Database types catch up.
 */
export type FocusAreaTargetKind = 'date' | 'rounds';

interface FocusAreaTimeframeFields {
  /** 'date' | 'rounds' | null (no timeframe). */
  target_kind?: FocusAreaTargetKind | null;
  /** ISO date (YYYY-MM-DD) when target_kind === 'date', else null. */
  target_date?: string | null;
  /** Round count when target_kind === 'rounds', else null. */
  target_rounds?: number | null;
}

interface CreateFocusAreaData extends FocusAreaTimeframeFields {
  player_id: string;
  /** Ignored: the coach is always the authenticated caller. Accepted so existing callers keep compiling. */
  coach_id?: string;
  area_type: string;
  title: string;
  description: string | null;
  target_metric: string | null;
  current_value: number | null;
  target_value: number | null;
  /** Canonical live-schema column name. The old `source_insight_id` does not exist. */
  from_insight_id?: string | null;
  /**
   * Lifecycle on create. A coach creating an area is PRESCRIBING it, so the
   * default is `'proposed'` — the player must accept (→ `'active'`) before the
   * improvement window starts. Pass `'active'` explicitly only when the coach
   * and player are setting it up together and it should start immediately.
   * `started_at` is deferred (null) until acceptance for proposed areas.
   */
  status?: 'active' | 'proposed';
}

interface UpdateFocusAreaData extends FocusAreaTimeframeFields {
  area_type?: string;
  title?: string;
  description?: string | null;
  status?: string;
  target_metric?: string | null;
  current_value?: number | null;
  target_value?: number | null;
  completed_at?: string | null;
}

/**
 * Normalize the three timeframe fields into a coherent insert/update fragment:
 *  - target_kind === 'date'   → keep target_date, force target_rounds = null
 *  - target_kind === 'rounds' → keep target_rounds, force target_date = null
 *  - anything else            → clear all three (no timeframe)
 * Returns an object suitable for spreading into an untyped insert/update payload.
 */
function normalizeTimeframe(
  data: FocusAreaTimeframeFields,
): { target_kind: FocusAreaTargetKind | null; target_date: string | null; target_rounds: number | null } {
  if (data.target_kind === 'date') {
    return { target_kind: 'date', target_date: data.target_date ?? null, target_rounds: null };
  }
  if (data.target_kind === 'rounds') {
    return {
      target_kind: 'rounds',
      target_date: null,
      target_rounds:
        typeof data.target_rounds === 'number' && Number.isFinite(data.target_rounds)
          ? data.target_rounds
          : null,
    };
  }
  return { target_kind: null, target_date: null, target_rounds: null };
}

/**
 * Lifecycle states a focus area's mutating actions (complete / log progress /
 * record outcome) may act on. 'active' and 'in_progress' are the two the
 * coach/player create-flow ever puts a row into for live work; 'paused' is
 * included too since it's already treated as "still being worked" by the
 * my-development loader's own active-bucket query (`status === 'active' ||
 * 'in_progress' || 'paused'`) even though no control currently sets it.
 * Excluded: 'proposed' (coach-prescribed, not yet accepted by the player —
 * the improvement window hasn't started) and 'declined' (player explicitly
 * rejected it). Acting on either would silently fabricate progress/outcomes
 * on work the player never actually did.
 */
const ACTIONABLE_FOCUS_AREA_STATUSES = ['active', 'in_progress', 'paused'] as const;

/**
 * The statuses an OUTCOME may be recorded against — the actionable set plus
 * 'completed'.
 *
 * Recording a verdict is not the same operation as logging progress, and it
 * needed a different gate. There are two completion paths and only one of them
 * records an outcome: `completeFocusArea` is player-facing (my-development's
 * LogProgressButton, FairwayMyDevelopment, DevelopmentDrill) and touches
 * neither outcome column, while `recordFocusAreaOutcome` is coach-facing
 * (FocusAreaCard role="coach"). Gating the coach path on the actionable set
 * meant a player's Mark Complete was a ONE-WAY DOOR: the coach was then told
 * "This focus area is already completed." and the effectiveness loop could
 * never be closed for that item. The player has no way to know their tap did
 * that.
 *
 * Measured in production 2026-08-17: of 25 focus areas, 10 are completed and
 * NINE of those carry no outcome and can no longer be given one; 4 more are
 * active AND insight-derived, so the door was armed on each of them.
 * `golf_coach_insights.outcome_status` is NULL on 606 of 608 rows, which is
 * why CoachHelm Effectiveness reads empty.
 *
 * 'proposed' and 'declined' stay refused. Those have no work behind them and a
 * verdict would fabricate progress the player never made — the reason the
 * guard exists. "It's finished" is not a reason you cannot say how it went.
 */
const OUTCOME_RECORDABLE_FOCUS_AREA_STATUSES = [
  ...ACTIONABLE_FOCUS_AREA_STATUSES,
  'completed',
] as const;

/**
 * Returns a human error when `status` is NOT one of the actionable lifecycle
 * states above, or null when the write may proceed.
 */
function focusAreaLifecycleError(status: string | null | undefined): string | null {
  if (status && (ACTIONABLE_FOCUS_AREA_STATUSES as readonly string[]).includes(status)) {
    return null;
  }
  if (status === 'proposed') return "This focus area hasn't been accepted by the player yet.";
  if (status === 'declined') return 'This focus area was declined by the player.';
  if (status === 'completed') return 'This focus area is already completed.';
  return 'This focus area cannot be updated in its current state.';
}

/** `focusAreaLifecycleError`'s sibling for outcome recording — 'completed' passes. */
function outcomeLifecycleError(status: string | null | undefined): string | null {
  if (status && (OUTCOME_RECORDABLE_FOCUS_AREA_STATUSES as readonly string[]).includes(status)) {
    return null;
  }
  return focusAreaLifecycleError(status);
}

/**
 * Statuses that count as "already active work" for the duplicate-focus-area
 * guard below (Pkg 9 slice 1a) — a DIFFERENT set from
 * `ACTIONABLE_FOCUS_AREA_STATUSES`. That set governs what a progress/complete
 * WRITE may act on and deliberately excludes 'proposed' (nothing has been
 * accepted yet, so there is no work to log progress against). This set is
 * about whether a SECOND create on the same metric would be confusing, and a
 * 'proposed' area is still a live, unanswered prescription — creating a
 * second one before the player has even responded to the first is exactly
 * the duplicate this guard exists to prevent.
 */
const ACTIVE_FOCUS_AREA_STATUSES_FOR_DEDUP = ['proposed', 'active', 'in_progress', 'paused'] as const;

/**
 * Look up an existing focus area for `(player_id, target_metric)` whose
 * status counts as active work (see {@link ACTIVE_FOCUS_AREA_STATUSES_FOR_DEDUP}).
 * Shared by all 5 create paths (Pkg 9 slice 1a) so a coach or player can
 * never end up with two live focus areas silently targeting the exact same
 * metric. `target_metric` must already be CANONICALIZED (the same
 * `resolveFocusTargetMetric(...) ?? raw` value the caller is about to
 * persist) — comparing a raw, unresolved alias against the stored canonical
 * id would silently miss a real duplicate.
 *
 * `null`/empty `target_metric` never matches anything — there is no value to
 * compare. A free-text metric that does NOT resolve to a catalog id still
 * gets compared, but only as an EXACT string match against this SAME
 * player's other rows (every caller passes `resolveFocusTargetMetric(raw) ??
 * raw`, so an unresolved value is the raw string verbatim). That is
 * deliberately narrower than the canonical case: two different players'
 * coaches typing "tempo" for different things never collide (this is a
 * same-player check), and two spellings of the same free-text idea on the
 * SAME player ("tempo" vs "Tempo") do not either — only a literal repeat
 * does. A real cross-alias catch for free text would need normalization
 * this function does not attempt.
 *
 * Reads through whichever client the caller is about to WRITE through (the
 * scoped RLS client for a coach path, the service-role admin client for a
 * player-self-insert path) — matching the client to the eventual write
 * avoids a false negative from a read the caller's own RLS policy can't see.
 * A genuine read failure fails OPEN (logs and returns null) rather than
 * blocking a legitimate create over an infrastructure hiccup — this is a
 * best-effort, app-level guard, not a hard gate (the same posture
 * `recordInsightExposure`'s dedup takes; a real unique index is a separate,
 * owner-decided migration — see PR body).
 */
async function findActiveFocusAreaForMetric(
  client: SupabaseClient<Database>,
  player_id: string,
  target_metric: string | null | undefined,
): Promise<{ id: string } | null> {
  if (!target_metric) return null;

  const { data, error } = await client
    .from('golf_player_focus_areas')
    .select('id')
    .eq('player_id', player_id)
    .eq('target_metric', target_metric)
    .in('status', ACTIVE_FOCUS_AREA_STATUSES_FOR_DEDUP)
    .limit(1)
    .maybeSingle();

  if (error) {
    await logServerError(
      `[development] duplicate-focus-area check failed — proceeding without the guard: ${describeError(error)}`,
      { action: 'development.findActiveFocusAreaForMetric', featureArea: 'development' },
      'warning',
    );
    return null;
  }

  return data ?? null;
}

/**
 * A8 slice 1 — resolves the fingerprint of a source insight's evidence at
 * the moment a focus area is approved from it, so a later read can tell
 * whether the live insight still matches what was approved (slice 3). The
 * column comes with migration `20260923090000_golf_focus_area_evidence_
 * revision`.
 *
 * A missing/unreadable insight row, or a row whose `evidence`
 * isn't a well-formed `InsightEvidence` shape (a legacy/malformed row) all
 * degrade to `null`, never a thrown error or a blocked create — "don't
 * stamp a revision" is always safe; a focus area with `evidence_revision:
 * null` behaves exactly as it did before this slice existed.
 *
 * DB-review follow-up (#2004): `playerId` scopes the read to the insight
 * that actually belongs to the player the focus area is being created for.
 * The V2 self-promote path resolves this through the admin client (RLS
 * bypassed by design — see the writeClient comment at its call site), so
 * without this filter nothing stopped a player from causing a *different*
 * player's insight to be read and fingerprinted just by supplying that
 * insight's id. A cross-player id now reads no row and degrades to `null`,
 * same as any other unreadable insight.
 */
async function resolveEvidenceRevisionForInsight(
  client: SupabaseClient<Database>,
  insightId: string,
  playerId: string,
): Promise<string | null> {
  const { data, error } = await client
    .from('golf_coach_insights')
    .select('lifecycle_state, evidence, engine_version')
    .eq('id', insightId)
    .eq('player_id', playerId)
    .maybeSingle();

  if (error) {
    await logServerError(
      `[development] evidence-revision insight read failed for ${insightId} — creating the focus area without a stamped revision: ${describeError(error)}`,
      { action: 'development.resolveEvidenceRevisionForInsight', featureArea: 'development' },
      'warning',
    );
    return null;
  }
  if (!data) return null;

  return computeInsightEvidenceRevision(data);
}

// ============================================================================
// FOCUS AREA OPERATIONS
// ============================================================================

/** The Clubhouse screen a player's focus areas are on: their own Stats, Development tab (Accept and Decline included). */
const CLUBHOUSE_DEV_PLAN_PATH = '/golf/dashboard/stats?tab=dev';

/**
 * #1266 — refuse a target that asks the player to move the WRONG way.
 *
 * This has to happen on the write, not on the card. `getProgressPercent`
 * returns 100 the moment the target is met, deliberately and before its span
 * guards, because a baseline stamped after the player had already passed the
 * target (the driver's self-heal) is a satisfied objective rather than bad
 * data. That makes a mistyped target and a legitimate self-heal numerically
 * identical after the fact — both are `baseline > target` on a higher-is-
 * better metric — so a fairways-hit target of 66 against a baseline of 82
 * rendered a confident "100% there" while the goal pointed downhill.
 *
 * At create time `current == baseline`, so the question is answerable exactly
 * once, before the ambiguity exists. Returns the human-readable reason (which
 * the modal surfaces inline) or null when the target is acceptable — callers
 * build their own result shape because they do not all return the same one.
 */
function wrongWayTargetReason(args: {
  targetMetric: string | null | undefined;
  baselineValue: number | null | undefined;
  targetValue: number | null | undefined;
}): string | null {
  return describeWrongWayTarget(args);
}

/**
 * Create a new focus area for a player
 * Only coaches who manage the player can create focus areas
 */
async function createFocusAreaImpl(
  data: CreateFocusAreaData
): Promise<DevelopmentActionResult> {
  const supabase = await createClient();

  const { data: { user }, error: userError } = await supabase.auth.getUser();
  if (userError || !user) {
    return { success: false, error: 'Not authenticated' };
  }

  // Verify user is a coach and has access to this player
  const { data: coach, error: coachError } = await supabase
    .from('golf_coaches')
    .select('id, organization_id, full_name')
    .eq('user_id', user.id)
    .single();

  if (coachError || !coach) {
    return { success: false, error: 'Not authorized to create focus areas' };
  }

  // Verify coach manages this player via team membership. Resolve the coach's
  // ACTIVE team (cookie-aware; toggle-safe for a two-team program) rather than
  // assuming the org has a single team — the old org-filtered .maybeSingle()
  // throws/nulls when an org runs both a men's and a women's team.
  // The resolver also finds a staffed team for a coach with no organisation.
  // No team, or a team that could not be read, refuses: this check used to be
  // skipped then, leaving row-level security as the only lock.
  if (!data.player_id) {
    return { success: false, error: 'Not authorized to create a focus area for this player' };
  }
  const verifiedTeamId = await resolveCoachTeamIdWithCookie(supabase, coach.organization_id, coach.id);
  if (!verifiedTeamId) {
    return { success: false, error: "Couldn't confirm this player is on your team. Please try again." };
  }

  const { data: membership, error: membershipError } = await supabase
    .from('golf_team_members')
    .select('id')
    .eq('team_id', verifiedTeamId)
    .eq('player_id', data.player_id)
    .eq('status', 'active')
    .maybeSingle();

  // Same shape: deny, but do not blame the roster for an outage. A
  // discarded error told the coach this player is not on their team.
  if (membershipError) {
    await logServerError(
      `[development] roster check failed — denying, but this is an outage not a roster fact: ${describeError(membershipError)}`,
      { action: 'development.rosterCheck', featureArea: 'development', playerId: data.player_id },
    );
    return { success: false, error: "Couldn't confirm this player is on your team. Please try again." };
  }

  if (!membership) {
    return { success: false, error: 'Player is not an active member on your team' };
  }

  // A linked insight must be this player's, on this team (or teamless): the
  // id comes from the browser, and readers trust the link.
  if (data.from_insight_id) {
    const { data: insight, error: insightError } = await supabase
      .from('golf_coach_insights')
      .select('player_id, team_id')
      .eq('id', data.from_insight_id)
      .maybeSingle();
    if (insightError) {
      return { success: false, error: 'Failed to fetch insight details' };
    }
    if (!insight || insight.player_id !== data.player_id || (insight.team_id && insight.team_id !== verifiedTeamId)) {
      return { success: false, error: 'Not authorized to link this insight' };
    }
  }

  // Coach create == prescription. Default to 'proposed' (player must accept),
  // and defer started_at until acceptance so the improvement window begins when
  // the player commits — not when the coach drafts it. Pass status:'active'
  // explicitly to start immediately (e.g. coach + player setting it up together).
  const status = data.status ?? 'proposed';
  const startedAt = status === 'active' ? new Date().toISOString() : null;

  // Timeframe columns (target_kind/target_date/target_rounds) are not yet in the
  // generated Database types (migration 20260621230000), so route the insert
  // through fromUntyped to persist them without an as-any cast scattered inline.
  const wrongWay = wrongWayTargetReason({
    targetMetric: data.target_metric,
    baselineValue: data.current_value,
    targetValue: data.target_value,
  });
  if (wrongWay) return { success: false, error: wrongWay };

  // #1239: store the canonical id when the metric resolves, so the progress
  // driver recognizes it. Free-text custom metrics are preserved verbatim —
  // they are a supported choice, they just track manually (the card says so).
  const canonicalMetric = resolveFocusTargetMetric(data.target_metric) ?? data.target_metric;

  // Pkg 9 slice 1a — duplicate-active-work guard, shared across all 5 create
  // paths (see `findActiveFocusAreaForMetric`'s doc comment).
  const existingActive = await findActiveFocusAreaForMetric(supabase, data.player_id, canonicalMetric);
  if (existingActive) {
    return { success: false, error: ACTIVE_FOCUS_DUPLICATE_ERROR, duplicateFocusAreaId: existingActive.id };
  }

  // The team the focus area belongs to is the coach's own team the player was just confirmed on: the player's CoachHelm
  // reads their proposals by team. The coach is the authenticated caller, never the id the browser sent.
  // Slice 4: a create linked to a read gets its prescription stamped after the
  // insert, which needs the new id.
  const stampFromRead = !!data.from_insight_id;
  const insertQuery = fromUntyped(supabase, 'golf_player_focus_areas').insert({
    player_id: data.player_id,
    team_id: verifiedTeamId,
    coach_id: coach.id,
    area_type: data.area_type,
    title: data.title,
    description: data.description,
    status,
    target_metric: canonicalMetric,
    current_value: data.current_value,
    // #1240: the value at creation IS the starting point. Capture it in its own
    // immutable column — the driver overwrites current_value in place, so
    // without this the baseline is destroyed on the first tracked update and
    // the bar can only ever be a meaningless current/target ratio. When the
    // area starts as 'proposed', acceptFocusArea re-stamps this at the moment
    // the window actually opens.
    baseline_value: data.current_value ?? null,
    target_value: data.target_value,
    started_at: startedAt,
    from_insight_id: data.from_insight_id ?? null,
    ...normalizeTimeframe(data),
  });
  const { data: inserted, error } = stampFromRead ? await insertQuery.select('id').single() : await insertQuery;

  if (error) {
    await logServerError(`Failed to create focus area: ${describeError(error)}`, { action: 'development.createFocusArea' });
    return { success: false, error: 'Failed to create focus area. Please try again.' };
  }

  if (stampFromRead && data.from_insight_id && inserted?.id) {
    await stampPrescriptionFromRead(supabase, {
      focusAreaId: inserted.id,
      insightId: data.from_insight_id,
      playerId: data.player_id,
      targetMetric: canonicalMetric ?? null,
      targetValue: data.target_value ?? null,
      assignedBy: 'coach',
    });
  }

  // Notify the player (fire-and-forget)
  await notifyPlayerOfProposedFocus(supabase, data.player_id, data.title, data.area_type, coach.full_name, 'development.createFocusArea');

  // Clubhouse shows focus areas on Stats (the Development tab, both roles) and CoachHelm; the Fairway addresses only redirect (GAP-R-14).
  revalidatePath('/golf/dashboard/stats');
  revalidatePath('/golf/dashboard/coachhelm');

  return { success: true };
}

const observedCreateFocusArea = withAdminObserved(
  'createFocusArea',
  { demoSafe: true, sport: 'golf', feature: 'development_plans_coach' },
  createFocusAreaImpl,
);

export async function createFocusArea(data: CreateFocusAreaData): Promise<DevelopmentActionResult> {
  return observedCreateFocusArea(data);
}

/**
 * Player self-create: a player sets their OWN focus area (status='active',
 * no coach attribution). The improvement window starts immediately.
 *
 * RLS has a coach-only INSERT policy and NO player self-insert policy, so this
 * runs through the service-role admin client and enforces ownership in code:
 * the caller's authenticated user must own the target `golf_players` row. The
 * admin client bypasses RLS, so this manual check is the ONLY thing gating the
 * write — keep it strict.
 */
async function createPlayerFocusAreaImpl(
  data: Omit<CreateFocusAreaData, 'coach_id' | 'status'>,
): Promise<DevelopmentActionResult> {
  const supabase = await createClient();

  const { data: { user }, error: userError } = await supabase.auth.getUser();
  if (userError || !user) {
    return { success: false, error: 'Not authenticated' };
  }

  // Ownership: the authenticated user must own this player profile. Resolve the
  // player from the user (don't trust the caller-supplied player_id blindly),
  // then require it to match.
  const { data: player, error: playerError } = await supabase
    .from('golf_players')
    .select('id')
    .eq('user_id', user.id)
    .maybeSingle();

  if (playerError || !player) {
    return { success: false, error: 'Only players can create their own focus areas' };
  }
  if (player.id !== data.player_id) {
    return { success: false, error: 'You can only create focus areas for yourself' };
  }

  // Service-role client: RLS has no player self-insert policy. The ownership
  // check above is the gate — the player_id is forced to the resolved profile.
  const admin = createAdminClient();
  const wrongWay = wrongWayTargetReason({
    targetMetric: data.target_metric,
    baselineValue: data.current_value,
    targetValue: data.target_value,
  });
  if (wrongWay) return { success: false, error: wrongWay };

  // #1239 / #1240 — same contract as the coach create path above.
  const canonicalMetric = resolveFocusTargetMetric(data.target_metric) ?? data.target_metric;

  // Pkg 9 slice 1a — duplicate-active-work guard. Reads through the SAME
  // admin client this path writes through (RLS has no player self-select
  // policy on this table either).
  const existingActive = await findActiveFocusAreaForMetric(admin, player.id, canonicalMetric);
  if (existingActive) {
    return { success: false, error: ACTIVE_FOCUS_DUPLICATE_ERROR, duplicateFocusAreaId: existingActive.id };
  }

  const { error } = await fromUntyped(admin, 'golf_player_focus_areas').insert({
    player_id: player.id,
    // The team they are on, as every other creator writes it (their own focus area is active, so no proposal waits on it).
    team_id: await resolvePlayerTeamId(supabase, player.id),
    coach_id: null,
    area_type: data.area_type,
    title: data.title,
    description: data.description,
    status: 'active',
    target_metric: canonicalMetric,
    current_value: data.current_value,
    baseline_value: data.current_value ?? null,
    target_value: data.target_value,
    started_at: new Date().toISOString(),
    from_insight_id: data.from_insight_id ?? null,
    ...normalizeTimeframe(data),
  });

  if (error) {
    await logServerError(
      `Failed to create player focus area: ${describeError(error)}`,
      { action: 'development.createPlayerFocusArea' },
    );
    return { success: false, error: 'Failed to create focus area. Please try again.' };
  }

  // Clubhouse shows focus areas on Stats (the Development tab, both roles) and CoachHelm; the Fairway addresses only redirect (GAP-R-14).
  revalidatePath('/golf/dashboard/stats');
  revalidatePath('/golf/dashboard/coachhelm');

  return { success: true };
}

const observedCreatePlayerFocusArea = withAdminObserved(
  'createPlayerFocusArea',
  { sport: 'golf', feature: 'development_plans_coach' },
  createPlayerFocusAreaImpl,
);

export async function createPlayerFocusArea(data: Omit<CreateFocusAreaData, 'coach_id' | 'status'>): Promise<DevelopmentActionResult> {
  return observedCreatePlayerFocusArea(data);
}

type OwnPlayerResult = { ok: true; playerId: string } | { ok: false; error: string };

/**
 * Accept / decline are the PLAYER's answer to a prescription, so the caller must
 * be the player the focus area belongs to. They used to filter on the row id and
 * status alone and lean on RLS, but RLS also lets a coach (and, depending on the
 * policy set, a teammate) UPDATE these rows — so any signed-in user who held a
 * focus-area id could answer for the player. Resolve the caller's own
 * golf_players row and require `player_id` to match it.
 */
async function resolveOwnPlayerId(
  supabase: Awaited<ReturnType<typeof createClient>>,
  userId: string,
  verb: 'accept' | 'decline',
): Promise<OwnPlayerResult> {
  const { data: player, error } = await supabase
    .from('golf_players')
    .select('id')
    .eq('user_id', userId)
    .maybeSingle();
  if (error) {
    await logServerError(
      `Failed to resolve player for ${verb} focus area: ${describeError(error)}`,
      { action: `development.${verb}FocusArea` },
    );
    return { ok: false, error: `Failed to ${verb}. Please try again.` };
  }
  if (!player) {
    return { ok: false, error: `Only the player can ${verb} a focus area` };
  }
  return { ok: true, playerId: player.id };
}

/**
 * Player accepts a coach-prescribed focus area: 'proposed' → 'active', and the
 * improvement window starts now (started_at = now). Idempotent-safe: only a row
 * the CALLER (as the player) owns AND that is currently 'proposed' is flipped;
 * anything else (already active, not yours, missing) is a no-op failure via the
 * select-back guard. Ownership is enforced here (`player_id` = the caller's own
 * golf_players row), not left to RLS alone.
 */
async function acceptFocusAreaImpl(
  id: string,
): Promise<DevelopmentActionResult> {
  const supabase = await createClient();

  const { data: { user }, error: userError } = await supabase.auth.getUser();
  if (userError || !user) {
    return { success: false, error: 'Not authenticated' };
  }

  const own = await resolveOwnPlayerId(supabase, user.id, 'accept');
  if (!own.ok) return { success: false, error: own.error };

  const nowIso = new Date().toISOString();
  // #1240: acceptance is when the improvement window actually opens, so re-anchor
  // the baseline to the value as of NOW. A prescription can sit in 'proposed' for
  // days; measuring travel from the value the coach saw when drafting it would
  // silently credit (or penalize) the player for rounds played before they ever
  // agreed to the area. `current_value` is the reading at this instant, so it is
  // both the honest baseline and the honest starting point.
  //
  // Read under the same RLS client that performs the update, so a row the player
  // does not own yields nothing here AND is rejected by the update's own guards.
  const { data: existing } = await fromUntyped(supabase, 'golf_player_focus_areas')
    .select('current_value')
    .eq('id', id)
    .eq('player_id', own.playerId)
    .eq('status', 'proposed')
    .maybeSingle();
  const currentAtAccept = (existing as { current_value: number | null } | null)?.current_value ?? null;

  const { data: updated, error } = await fromUntyped(supabase, 'golf_player_focus_areas')
    .update({
      status: 'active',
      started_at: nowIso,
      updated_at: nowIso,
      baseline_value: currentAtAccept,
    })
    .eq('id', id)
    .eq('player_id', own.playerId)
    .eq('status', 'proposed')
    .select('id');

  if (error) {
    await logServerError(
      `Failed to accept focus area: ${describeError(error)}`,
      { action: 'development.acceptFocusArea' },
    );
    return { success: false, error: 'Failed to accept. Please try again.' };
  }

  if (!Array.isArray(updated) || updated.length === 0) {
    return { success: false, error: 'Focus area not found or no longer pending' };
  }

  // Clubhouse shows focus areas on Stats (the Development tab, both roles) and CoachHelm; the Fairway addresses only redirect (GAP-R-14).
  revalidatePath('/golf/dashboard/stats');
  revalidatePath('/golf/dashboard/coachhelm');

  return { success: true };
}

const observedAcceptFocusArea = withAdminObserved(
  'acceptFocusArea',
  { sport: 'golf', feature: 'my_development' },
  acceptFocusAreaImpl,
);

export async function acceptFocusArea(id: string): Promise<DevelopmentActionResult> {
  return observedAcceptFocusArea(id);
}

/**
 * Player declines a coach-prescribed focus area: 'proposed' → 'declined'.
 * Mirror of {@link acceptFocusArea} — RLS-gated to the player's own rows, only
 * acts on a currently-'proposed' row, select-back guard surfaces a 0-row update.
 */
async function declineFocusAreaImpl(
  id: string,
): Promise<DevelopmentActionResult> {
  const supabase = await createClient();

  const { data: { user }, error: userError } = await supabase.auth.getUser();
  if (userError || !user) {
    return { success: false, error: 'Not authenticated' };
  }

  const own = await resolveOwnPlayerId(supabase, user.id, 'decline');
  if (!own.ok) return { success: false, error: own.error };

  const nowIso = new Date().toISOString();
  const { data: updated, error } = await fromUntyped(supabase, 'golf_player_focus_areas')
    .update({ status: 'declined', updated_at: nowIso })
    .eq('id', id)
    .eq('player_id', own.playerId)
    .eq('status', 'proposed')
    .select('id');

  if (error) {
    await logServerError(
      `Failed to decline focus area: ${describeError(error)}`,
      { action: 'development.declineFocusArea' },
    );
    return { success: false, error: 'Failed to decline. Please try again.' };
  }

  if (!Array.isArray(updated) || updated.length === 0) {
    return { success: false, error: 'Focus area not found or no longer pending' };
  }

  // Clubhouse shows focus areas on Stats (the Development tab, both roles) and CoachHelm; the Fairway addresses only redirect (GAP-R-14).
  revalidatePath('/golf/dashboard/stats');
  revalidatePath('/golf/dashboard/coachhelm');

  return { success: true };
}

const observedDeclineFocusArea = withAdminObserved(
  'declineFocusArea',
  { sport: 'golf', feature: 'my_development' },
  declineFocusAreaImpl,
);

export async function declineFocusArea(id: string): Promise<DevelopmentActionResult> {
  return observedDeclineFocusArea(id);
}

/**
 * Update an existing focus area
 * Only the coach who created it can update focus areas
 */
async function updateFocusAreaImpl(
  id: string,
  data: UpdateFocusAreaData
): Promise<DevelopmentActionResult> {
  const supabase = await createClient();

  const { data: { user }, error: userError } = await supabase.auth.getUser();
  if (userError || !user) {
    return { success: false, error: 'Not authenticated' };
  }

  // Verify user is a coach
  const { data: coach, error: coachError } = await supabase
    .from('golf_coaches')
    .select('id')
    .eq('user_id', user.id)
    .single();

  if (coachError || !coach) {
    return { success: false, error: 'Not authorized to update focus areas' };
  }

  // #1266 — an EDIT can point the target the wrong way just as easily as a
  // create can, and the edit form does not resend the baseline, so read the
  // stored one. Only worth a round-trip when the caller is actually changing
  // the target; otherwise leave existing rows alone (including legitimate
  // self-heal rows, which must stay editable).
  if ('target_value' in data && data.target_value !== null && data.target_value !== undefined) {
    const { data: existing } = await fromUntyped(supabase, 'golf_player_focus_areas')
      .select('baseline_value, current_value, target_metric')
      .eq('id', id)
      .maybeSingle();
    const row = existing as {
      baseline_value: number | null;
      current_value: number | null;
      target_metric: string | null;
    } | null;
    if (row) {
      const wrongWay = wrongWayTargetReason({
        targetMetric: data.target_metric ?? row.target_metric,
        baselineValue: row.baseline_value ?? row.current_value,
        targetValue: data.target_value,
      });
      if (wrongWay) return { success: false, error: wrongWay };
    }
  }

  // Split the timeframe fields out so a partial update only touches them when the
  // caller actually sent one (an absent target_kind means "leave timeframe as-is",
  // not "clear it"). The remaining fields update as before.
  const { target_kind, target_date, target_rounds, ...rest } = data;
  const sentTimeframe =
    'target_kind' in data || 'target_date' in data || 'target_rounds' in data;
  const updatePayload: Record<string, unknown> = {
    ...rest,
    updated_at: new Date().toISOString(),
  };
  if (sentTimeframe) {
    Object.assign(updatePayload, normalizeTimeframe({ target_kind, target_date, target_rounds }));
  }

  // Verify the focus area belongs to this coach. Select the updated row back so
  // a scope mismatch (0 rows matched by .eq('coach_id', ...)) surfaces as a
  // failure instead of a false {success:true} — a PostgREST UPDATE matching no
  // rows returns error:null. Routed through fromUntyped because the timeframe
  // columns are not yet in the generated Database types (migration 20260621230000).
  const { data: updated, error } = await fromUntyped(supabase, 'golf_player_focus_areas')
    .update(updatePayload)
    .eq('id', id)
    .eq('coach_id', coach.id)
    .select('id');

  if (error) {
    await logServerError(`Failed to update focus area: ${describeError(error)}`, { action: 'development.updateFocusArea' });
    return { success: false, error: 'Failed to update focus area. Please try again.' };
  }

  if (!updated || updated.length === 0) {
    return { success: false, error: 'Focus area not found or not permitted' };
  }

  // Clubhouse shows focus areas on Stats (the Development tab, both roles) and CoachHelm; the Fairway addresses only redirect (GAP-R-14).
  revalidatePath('/golf/dashboard/stats');
  revalidatePath('/golf/dashboard/coachhelm');

  return { success: true };
}

const observedUpdateFocusArea = withAdminObserved(
  'updateFocusArea',
  { sport: 'golf', feature: 'development_plans_coach' },
  updateFocusAreaImpl,
);

export async function updateFocusArea(id: string, data: UpdateFocusAreaData): Promise<DevelopmentActionResult> {
  return observedUpdateFocusArea(id, data);
}

/**
 * Delete a focus area
 * Any coach staffed on a team the player is on can delete it (Q-86), as
 * `golf_player_focus_areas_delete_coach` allows. It used to delete with
 * `.eq('coach_id', own)`: a co-staff coach matched no row, PostgREST returned
 * error:null, and the coach was told "Focus area deleted" while it stayed.
 */
async function deleteFocusAreaImpl(id: string): Promise<DevelopmentActionResult> {
  const supabase = await createClient();

  const { data: { user }, error: userError } = await supabase.auth.getUser();
  if (userError || !user) {
    return { success: false, error: 'Not authenticated' };
  }

  // Whose focus area is it? Authorisation is by the player it belongs to, not
  // by who created it.
  const { data: focusArea, error: focusAreaError } = await supabase
    .from('golf_player_focus_areas')
    .select('player_id')
    .eq('id', id)
    .maybeSingle();

  if (focusAreaError) {
    await logServerError(
      `Failed to read focus area before delete: ${describeError(focusAreaError)}`,
      { action: 'development.deleteFocusArea' },
    );
    return { success: false, error: "Couldn't load this focus area. Please try again." };
  }

  if (!focusArea?.player_id) {
    return { success: false, error: 'Focus area not found' };
  }

  // Coach-only: a coach staffed on a team this player is on. A player reaches
  // `reason: 'self'` for their own area and is refused: they can decline a
  // proposal, not delete the coach's plan.
  const access = await verifyPlayerAccess(focusArea.player_id, user.id, supabase);
  if (access.reason === 'unavailable') {
    return { success: false, error: "Couldn't check your access right now. Please try again." };
  }
  if (!access.allowed || access.reason !== 'coach') {
    return { success: false, error: 'Not authorized to delete this focus area' };
  }

  // Select the deleted row back: a DELETE matching no row (changed under us, or
  // filtered by row-level security) returns error:null and must not read as success.
  const { data: deleted, error } = await supabase
    .from('golf_player_focus_areas')
    .delete()
    .eq('id', id)
    .select('id');

  if (error) {
    await logServerError(`Failed to delete focus area: ${describeError(error)}`, { action: 'development.deleteFocusArea' });
    return { success: false, error: 'Failed to delete focus area. Please try again.' };
  }

  if (!deleted || deleted.length === 0) {
    return { success: false, error: 'Focus area not found or not permitted' };
  }

  // Clubhouse shows focus areas on Stats (the Development tab, both roles) and CoachHelm; the Fairway addresses only redirect (GAP-R-14).
  revalidatePath('/golf/dashboard/stats');
  revalidatePath('/golf/dashboard/coachhelm');

  return { success: true };
}

const observedDeleteFocusArea = withAdminObserved(
  'deleteFocusArea',
  { sport: 'golf', feature: 'development_plans_coach' },
  deleteFocusAreaImpl,
);

export async function deleteFocusArea(id: string): Promise<DevelopmentActionResult> {
  return observedDeleteFocusArea(id);
}

/**
 * Shape of the per-row `progress_notes` jsonb column.
 * Locked schema: `{ entries: [{ at: ISO ts, value: number, note: string|null }] }`.
 *
 * Kept non-exported because this module has the `'use server'` directive,
 * which requires every export to be an async function.
 */
interface ProgressNoteEntry {
  at: string;
  value: number;
  note: string | null;
}
interface ProgressNotes {
  entries: ProgressNoteEntry[];
}

/**
 * Update progress on a focus area
 * Players or coaches can update progress
 *
 * When `options.note` is a non-empty trimmed string, an entry is appended to
 * the row's `progress_notes` jsonb column via read-modify-write:
 *   { at: <ISO now>, value: <newValue>, note: <trimmed note> }
 */
async function updateFocusAreaProgressImpl(
  id: string,
  currentValue: number,
  options?: { note?: string }
): Promise<{ success: boolean; error?: string }> {
  const supabase = await createClient();

  const { data: { user }, error: userError } = await supabase.auth.getUser();
  if (userError || !user) {
    return { success: false, error: 'Not authenticated' };
  }

  // Ownership guard: look up the focus area's player and verify either the
  // player-self or a staff coach is making the update.
  const { data: focusArea, error: focusAreaError } = await supabase
    .from('golf_player_focus_areas')
    .select('player_id, progress_notes, status')
    .eq('id', id)
    .maybeSingle();

  // Failing closed here is right — an ownership check that could not run must
  // never grant access. What was wrong is the REASON given: a discarded error
  // fell into "Focus area not found", so an outage told a coach the focus area
  // they are looking at does not exist. Absent and unreadable are different
  // answers, and only one of them is "not found".
  if (focusAreaError) {
    await logServerError(
      `[development] focus-area ownership read failed — denying, but this is an outage not a missing record: ${describeError(focusAreaError)}`,
      { action: 'development.focusAreaOwnership', featureArea: 'development' },
    );
    return { success: false, error: "Couldn't load this focus area. Please try again." };
  }

  if (!focusArea?.player_id) {
    return { success: false, error: 'Focus area not found' };
  }

  const access = await verifyPlayerAccess(focusArea.player_id, user.id, supabase);
  if (!access.allowed) {
    return { success: false, error: 'Forbidden' };
  }

  // Lifecycle guard: a 'proposed' (not yet accepted) or 'declined' area can't
  // take progress — see ACTIONABLE_FOCUS_AREA_STATUSES.
  const lifecycleError = focusAreaLifecycleError(focusArea.status);
  if (lifecycleError) {
    return { success: false, error: lifecycleError };
  }

  // Build the update payload. Always bump current_value + updated_at.
  // `progress_notes` is typed as Json | null in the generated DB types.
  const updatePayload: Record<string, unknown> = {
    current_value: currentValue,
    updated_at: new Date().toISOString(),
  };

  // Append a progress_notes entry only when a non-empty note is supplied.
  const trimmedNote = options?.note?.trim();
  if (trimmedNote) {
    const existingRaw = focusArea.progress_notes as ProgressNotes | null | undefined;
    const existingEntries: ProgressNoteEntry[] = Array.isArray(existingRaw?.entries)
      ? existingRaw!.entries
      : [];
    const newEntry: ProgressNoteEntry = {
      at: new Date().toISOString(),
      value: currentValue,
      note: trimmedNote,
    };
    const next: ProgressNotes = { entries: [...existingEntries, newEntry] };
    updatePayload.progress_notes = next;
  }

  // Select the updated row back so a scope/id mismatch (0 rows matched) surfaces
  // as a failure rather than a false {success:true} — a PostgREST UPDATE
  // matching no rows returns error:null. The status filter is a defense-in-depth
  // mirror of the lifecycle guard above (closes a select-then-update race).
  const { data: updated, error } = await fromUntyped(supabase, 'golf_player_focus_areas')
    .update(updatePayload)
    .eq('id', id)
    .in('status', ACTIONABLE_FOCUS_AREA_STATUSES)
    .select('id');

  if (error) {
    await logServerError(`Failed to update focus area progress: ${describeError(error)}`, { action: 'development.updateFocusAreaProgress' });
    return { success: false, error: 'Failed to update progress. Please try again.' };
  }

  if (!Array.isArray(updated) || updated.length === 0) {
    return { success: false, error: 'Focus area not found or not permitted' };
  }

  // Clubhouse shows focus areas on Stats (the Development tab, both roles) and CoachHelm; the Fairway addresses only redirect (GAP-R-14).
  revalidatePath('/golf/dashboard/stats');
  revalidatePath('/golf/dashboard/coachhelm');

  return { success: true };
}

const observedUpdateFocusAreaProgress = withAdminObserved(
  'updateFocusAreaProgress',
  { sport: 'golf', feature: 'my_development' },
  updateFocusAreaProgressImpl,
);

export async function updateFocusAreaProgress(id: string, currentValue: number, options?: { note?: string }): Promise<{ success: boolean; error?: string }> {
  return observedUpdateFocusAreaProgress(id, currentValue, options);
}

/**
 * Mark a focus area as completed.
 * Caller must be the player whose focus area it is, or a coach staffing
 * any team that player is on.
 */
async function completeFocusAreaImpl(
  focusAreaId: string
): Promise<{ success: boolean; error?: string }> {
  const supabase = await createClient();

  const { data: { user }, error: userError } = await supabase.auth.getUser();
  if (userError || !user) {
    return { success: false, error: 'Not authenticated' };
  }

  const { data: focusArea, error: focusAreaError } = await supabase
    .from('golf_player_focus_areas')
    .select('player_id, status')
    .eq('id', focusAreaId)
    .maybeSingle();

  // Same ownership guard, same reasoning as above: deny on a failed read, but
  // do not call an outage "not found".
  if (focusAreaError) {
    await logServerError(
      `[development] focus-area ownership read failed — denying, but this is an outage not a missing record: ${describeError(focusAreaError)}`,
      { action: 'development.focusAreaOwnership', featureArea: 'development' },
    );
    return { success: false, error: "Couldn't load this focus area. Please try again." };
  }

  if (!focusArea?.player_id) {
    return { success: false, error: 'Focus area not found' };
  }

  const access = await verifyPlayerAccess(focusArea.player_id, user.id, supabase);
  if (!access.allowed) {
    return { success: false, error: 'Forbidden' };
  }

  // Lifecycle guard: a 'proposed' (not yet accepted) or 'declined' area can't
  // be marked complete — see ACTIONABLE_FOCUS_AREA_STATUSES.
  const lifecycleError = focusAreaLifecycleError(focusArea.status);
  if (lifecycleError) {
    return { success: false, error: lifecycleError };
  }

  const nowIso = new Date().toISOString();
  // Select the updated row back so a 0-row update (id mismatch) surfaces as a
  // failure rather than a false {success:true} — a PostgREST UPDATE matching no
  // rows returns error:null. The status filter is a defense-in-depth mirror of
  // the lifecycle guard above (closes a select-then-update race).
  const { data: updated, error } = await supabase
    .from('golf_player_focus_areas')
    .update({
      status: 'completed',
      completed_at: nowIso,
      updated_at: nowIso,
    })
    .eq('id', focusAreaId)
    .in('status', ACTIONABLE_FOCUS_AREA_STATUSES)
    .select('id');

  if (error) {
    await logServerError(`Failed to complete focus area: ${describeError(error)}`, { action: 'development.completeFocusArea' });
    return { success: false, error: 'Failed to mark complete. Please try again.' };
  }

  if (!updated || updated.length === 0) {
    return { success: false, error: 'Focus area not found or not permitted' };
  }

  // Clubhouse shows focus areas on Stats (the Development tab, both roles) and CoachHelm; the Fairway addresses only redirect (GAP-R-14).
  revalidatePath('/golf/dashboard/stats');
  revalidatePath('/golf/dashboard/coachhelm');

  return { success: true };
}

const observedCompleteFocusArea = withAdminObserved(
  'completeFocusArea',
  { sport: 'golf', feature: 'development_plans_coach' },
  completeFocusAreaImpl,
);

export async function completeFocusArea(focusAreaId: string): Promise<{ success: boolean; error?: string }> {
  return observedCompleteFocusArea(focusAreaId);
}

/**
 * Reactivate (re-open) a completed focus area.
 *
 * The inverse of `completeFocusArea` — used to recover from an accidental
 * "Mark complete" tap (toast Undo) and to re-open a finished area from the
 * completed list. Sets `status='active'` and clears `completed_at`. Mirrors the
 * same auth + access checks and the select-back guard so a 0-row update (id
 * mismatch / not permitted) surfaces as a failure rather than a false success.
 */
async function reactivateFocusAreaImpl(
  focusAreaId: string
): Promise<{ success: boolean; error?: string }> {
  const supabase = await createClient();

  const { data: { user }, error: userError } = await supabase.auth.getUser();
  if (userError || !user) {
    return { success: false, error: 'Not authenticated' };
  }

  const { data: focusArea, error: focusAreaError } = await supabase
    .from('golf_player_focus_areas')
    .select('player_id, status')
    .eq('id', focusAreaId)
    .maybeSingle();

  // Same ownership guard, same reasoning as above: deny on a failed read, but
  // do not call an outage "not found".
  if (focusAreaError) {
    await logServerError(
      `[development] focus-area ownership read failed — denying, but this is an outage not a missing record: ${describeError(focusAreaError)}`,
      { action: 'development.focusAreaOwnership', featureArea: 'development' },
    );
    return { success: false, error: "Couldn't load this focus area. Please try again." };
  }

  if (!focusArea?.player_id) {
    return { success: false, error: 'Focus area not found' };
  }

  const access = await verifyPlayerAccess(focusArea.player_id, user.id, supabase);
  if (!access.allowed) {
    return { success: false, error: 'Forbidden' };
  }

  const nowIso = new Date().toISOString();
  const { data: updated, error } = await supabase
    .from('golf_player_focus_areas')
    .update({
      status: 'active',
      completed_at: null,
      updated_at: nowIso,
    })
    .eq('id', focusAreaId)
    .select('id');

  if (error) {
    await logServerError(`Failed to reactivate focus area: ${describeError(error)}`, { action: 'development.reactivateFocusArea' });
    return { success: false, error: 'Failed to reopen. Please try again.' };
  }

  if (!updated || updated.length === 0) {
    return { success: false, error: 'Focus area not found or not permitted' };
  }

  // Clubhouse shows focus areas on Stats (the Development tab, both roles) and CoachHelm; the Fairway addresses only redirect (GAP-R-14).
  revalidatePath('/golf/dashboard/stats');
  revalidatePath('/golf/dashboard/coachhelm');

  return { success: true };
}

const observedReactivateFocusArea = withAdminObserved(
  'reactivateFocusArea',
  { sport: 'golf', feature: 'development_plans_coach' },
  reactivateFocusAreaImpl,
);

export async function reactivateFocusArea(focusAreaId: string): Promise<{ success: boolean; error?: string }> {
  return observedReactivateFocusArea(focusAreaId);
}

/**
 * Resolve a player's current team + a coach to attribute a new focus area to.
 * Returns the first active team membership for the player.
 * `coach_id` falls back to whichever coach staffs that team (any one), or null.
 */
/**
 * The team this player is active on, or null. The creators that do not resolve a team for another reason write it with this, so a
 * focus area is never made with `team_id` null where the player has a team (the player's CoachHelm reads the proposals made to
 * them by team). A read that fails is logged and writes no team, as before: it never fails the create.
 */
async function resolvePlayerTeamId(supabase: Awaited<ReturnType<typeof createClient>>, playerId: string): Promise<string | null> {
  try {
    const { data, error } = await supabase
      .from('golf_team_members')
      .select('team_id')
      .eq('player_id', playerId)
      .eq('status', 'active')
      .limit(1)
      .maybeSingle();
    if (error) {
      await logServerError(`[development] team read failed for player ${playerId}; the focus area is written without a team: ${describeError(error)}`, {
        action: 'development.resolvePlayerTeamId',
        featureArea: 'development',
        playerId,
      });
      return null;
    }
    return data?.team_id ?? null;
  } catch (err) {
    await logServerError(`[development] team read threw for player ${playerId}; the focus area is written without a team: ${describeError(err)}`, {
      action: 'development.resolvePlayerTeamId',
      featureArea: 'development',
      playerId,
    });
    return null;
  }
}

/**
 * Tells a player their coach proposed a focus area: the in-app notice and the
 * "your coach assigned you a development plan" email. Fire-and-forget: a
 * failure is logged and never fails the create. Shared by every coach create
 * path (swap audit CH13-24: the CoachHelm Assign paths told nobody).
 */
async function notifyPlayerOfProposedFocus(
  supabase: Awaited<ReturnType<typeof createClient>>,
  playerId: string,
  title: string,
  areaType: string,
  coachName: string | null | undefined,
  action: string,
): Promise<void> {
  try {
    // Both reads gate the "your coach assigned you a development plan" email.
    // A failure in either skips the notification and the block returns
    // normally, so the coach is told the plan was created and the player is
    // never told anything — the plan sits there unread, and the coach reads
    // that as the player ignoring it.
    const { data: playerRow, error: playerRowError } = await supabase
      .from('golf_players')
      .select('user_id')
      .eq('id', playerId)
      .single();

    if (playerRowError) {
      await logServerError(
        `development: player read failed for ${playerId}; the assignment email will not be sent: ${describeError(playerRowError)}`,
        { action: 'development.notifyAssigned', featureArea: 'coachhelm' },
        'warning',
      );
    }

    if (playerRow?.user_id) {
      // SERVICE-ROLE, not the caller's client. `public.users` only allows
      // `users_select_own` and `admin_read_all`, so a coach reading a player's row
      // gets nothing and the player is never told. Same fix as announcements.ts.
      // Not a privilege widening: every caller has already checked the coach may
      // reach this player, and the email is only handed to the notifier.
      const { data: userRow, error: userRowError } = await createAdminClient()
        .from('users')
        .select('email')
        .eq('id', playerRow.user_id)
        .single();

      if (userRowError) {
        await logServerError(
          `development: email read failed for user ${playerRow.user_id}; the assignment email will not be sent: ${describeError(userRowError)}`,
          { action: 'development.notifyAssigned', featureArea: 'coachhelm' },
          'warning',
        );
      }

      if (userRow?.email) {
        await notifyDevPlanAssigned(
          playerRow.user_id,
          userRow.email,
          title,
          areaType,
          coachName?.trim() || 'Your Coach',
          // The default link redirects to a Development drill Clubhouse does not draw: send the player to the screen
          // where the focus area and its Accept and Decline are.
          CLUBHOUSE_DEV_PLAN_PATH
        );
      }
    }
  } catch (notifErr) {
    await logServerError(`[${action}] Notification error (non-fatal): ${describeError(notifErr)}`, { action });
  }
}

/** A player's own focus: their team and a coach of it. A coach's is `resolveAssigningCoach`. */
async function resolvePlayerTeamAndCoach(
  supabase: Awaited<ReturnType<typeof createClient>>,
  playerId: string,
): Promise<{ teamId: string | null; coachId: string | null }> {
  const { data: membership } = await supabase
    .from('golf_team_members')
    .select('team_id')
    .eq('player_id', playerId)
    .eq('status', 'active')
    .limit(1)
    .maybeSingle();

  const teamId = membership?.team_id ?? null;
  if (!teamId) return { teamId: null, coachId: null };

  const { data: staff } = await supabase
    .from('golf_team_coach_staff')
    .select('coach_id')
    .eq('team_id', teamId)
    .limit(1)
    .maybeSingle();

  return { teamId, coachId: staff?.coach_id ?? null };
}

/** The team chosen in the team switcher, or null outside a request. Not proof of access: match it to the coach's staff rows. */
async function selectedTeamId(): Promise<string | null> {
  try {
    return (await cookies()).get(ACTIVE_TEAM_COOKIE)?.value ?? null;
  } catch {
    return null;
  }
}

/**
 * Who a coach's focus is from: the signed-in coach, on a team they staff and the player is active on. Their selected
 * team when the player is on it, else the first of theirs they share (primary first, then oldest, as the team resolver
 * orders them). Null when there is no such team or a read failed: the caller refuses rather than name someone else.
 */
async function resolveAssigningCoach(
  supabase: Awaited<ReturnType<typeof createClient>>,
  playerId: string,
  userId: string,
): Promise<{ teamId: string; coachId: string } | null> {
  const [coach, memberships] = await Promise.all([
    supabase.from('golf_coaches').select('id').eq('user_id', userId).maybeSingle(),
    supabase.from('golf_team_members').select('team_id').eq('player_id', playerId).eq('status', 'active'),
  ]);
  const staff = coach.data
    ? await supabase
        .from('golf_team_coach_staff')
        .select('team_id')
        .eq('coach_id', coach.data.id)
        .order('is_primary', { ascending: false })
        .order('created_at', { ascending: true })
    : null;
  const failed = coach.error ?? memberships.error ?? staff?.error;
  if (failed) {
    await logServerError(`Assigning coach read failed; the focus area was not saved: ${describeError(failed)}`, {
      action: 'development.resolveAssigningCoach',
      featureArea: 'development',
      playerId,
    });
    return null;
  }
  if (!coach.data) return null;

  const playerTeams = new Set((memberships.data ?? []).map((m) => m.team_id));
  const shared = (staff?.data ?? []).map((s) => s.team_id).filter((id) => playerTeams.has(id));
  if (shared.length === 0) return null;

  // The staff rows above already prove access, so the cookie only picks among them: a value that is not one of them is ignored.
  const selected = shared.length > 1 ? await selectedTeamId() : null;
  return { teamId: shared.find((id) => id === selected) ?? shared[0]!, coachId: coach.data.id };
}

const ASSIGNING_COACH_UNCONFIRMED = "Couldn't confirm this player is on your team. Please try again.";

interface CreateFocusAreaFromReviewArgs {
  playerId: string;
  reviewId: string;
  title: string;
  description: string;
  areaType: string;
  targetMetric?: string;
  targetValue?: number;
  reviewContext?: string;
}

/**
 * Insert a new focus area whose source is a round review.
 * Sets `from_review_id`. `status`/`started_at` follow the same consent model
 * as `createFocusAreaImpl`: a COACH promoting a review into a focus area is
 * PRESCRIBING it (status='proposed', started_at=null — the player must accept
 * before the improvement window starts); a PLAYER promoting their own review
 * needs no consent step (status='active', started_at=now()).
 * A coach's is saved under that coach on a team they share with the player; a player's own takes their active team.
 *
 * NOTE: This is the new (camelCase-args) variant added per the My Development
 * spec. An older `createFocusAreaFromReview(reviewId, focusAreaData)` used to
 * live in `round-reviews.ts` with a different signature; it had zero
 * importers (every real caller — FilmstripReview.tsx, its tests — already
 * used this one) and was deleted 2026-09-05 rather than kept "coexisting".
 */
async function createFocusAreaFromReviewImpl(
  args: CreateFocusAreaFromReviewArgs
): Promise<{ success: boolean; focusAreaId?: string; error?: string; duplicateFocusAreaId?: string }> {
  const supabase = await createClient();

  const { data: { user }, error: userError } = await supabase.auth.getUser();
  if (userError || !user) {
    return { success: false, error: 'Not authenticated' };
  }

  // Authz: caller must be the player or a coach who staffs one of their teams.
  const access = await verifyPlayerAccess(args.playerId, user.id, supabase);
  if (!access.allowed) {
    return { success: false, error: 'Forbidden' };
  }

  const from =
    access.reason === 'coach'
      ? await resolveAssigningCoach(supabase, args.playerId, user.id)
      : await resolvePlayerTeamAndCoach(supabase, args.playerId);
  if (!from) return { success: false, error: ASSIGNING_COACH_UNCONFIRMED };
  const { teamId, coachId } = from;

  // A coach promoting is a PRESCRIPTION (proposed, pending accept); a player
  // promoting their own review needs no consent step (active immediately).
  const isCoachPromoting = access.reason === 'coach';
  const nowIso = new Date().toISOString();
  // #1239: canonicalize so the progress driver recognizes it (this is the
  // path that wrote the orphaned ids). Unrecognized free text is preserved.
  const canonicalMetric = resolveFocusTargetMetric(args.targetMetric) ?? args.targetMetric ?? null;
  const insertPayload = {
    player_id: args.playerId,
    team_id: teamId,
    coach_id: coachId,
    area_type: args.areaType,
    title: args.title,
    description: args.description,
    status: (isCoachPromoting ? 'proposed' : 'active') as 'proposed' | 'active',
    target_metric: canonicalMetric,
    target_value: args.targetValue ?? null,
    from_review_id: args.reviewId,
    review_context: args.reviewContext ?? null,
    started_at: isCoachPromoting ? null : nowIso,
  };
  // RLS on golf_player_focus_areas has a COACH-ONLY insert policy and NO player
  // self-insert policy. A coach's write satisfies that policy via the scoped
  // client. A PLAYER self-promoting (verifyPlayerAccess reason==='self', which
  // already proved the authed user owns args.playerId) has no policy to satisfy,
  // so route that write through the service-role admin client — the verified
  // self-ownership above is the sole gate (mirrors createPlayerFocusAreaImpl).
  // Without this, every player self-promote from Round Review was silently
  // rejected by RLS (the "Add focus area" button did nothing).
  const writeClient = isCoachPromoting ? supabase : createAdminClient();

  // Pkg 9 slice 1a — duplicate-active-work guard. Reads through the same
  // client the write below will use.
  const existingActive = await findActiveFocusAreaForMetric(writeClient, args.playerId, canonicalMetric);
  if (existingActive) {
    return { success: false, error: ACTIVE_FOCUS_DUPLICATE_ERROR, duplicateFocusAreaId: existingActive.id };
  }

  const { data: row, error } = isCoachPromoting
    ? await writeClient.from('golf_player_focus_areas').insert(insertPayload).select('id').single()
    : await fromUntyped(writeClient, 'golf_player_focus_areas').insert(insertPayload).select('id').single();

  if (error || !row) {
    await logServerError(
      `Failed to create focus area from review: ${describeError(error)}`,
      { action: 'development.createFocusAreaFromReview' }
    );
    return { success: false, error: 'Failed to create focus area. Please try again.' };
  }

  // Clubhouse shows focus areas on Stats (the Development tab, both roles) and CoachHelm; the Fairway addresses only redirect (GAP-R-14).
  revalidatePath('/golf/dashboard/stats');
  revalidatePath('/golf/dashboard/coachhelm');

  return { success: true, focusAreaId: row.id };
}

const observedCreateFocusAreaFromReview = withAdminObserved(
  'createFocusAreaFromReview',
  { sport: 'golf', feature: 'development_plans_coach' },
  createFocusAreaFromReviewImpl,
);

export async function createFocusAreaFromReview(args: CreateFocusAreaFromReviewArgs): Promise<{ success: boolean; focusAreaId?: string; error?: string; duplicateFocusAreaId?: string }> {
  return observedCreateFocusAreaFromReview(args);
}

interface CreateFocusAreaFromInsightArgsV2 extends FocusAreaTimeframeFields {
  playerId: string;
  insightId: string;
  title: string;
  description: string;
  areaType: string;
  targetMetric?: string;
  targetValue?: number;
  /** The player's value for the metric now (the insight's evidence): the starting point progress is measured from (CH13-22). */
  currentValue?: number | null;
}

/**
 * Insert a new focus area whose source is a CoachHelm insight.
 * Sets `from_insight_id`. `status`/`started_at` follow the same consent model
 * as `createFocusAreaImpl`: a COACH promoting an insight into a focus area
 * (e.g. via `PromoteToFocusAreaButton` on the Players tab) is PRESCRIBING it
 * (status='proposed', started_at=null — the player must accept before the
 * improvement window starts); a PLAYER promoting their own insight needs no
 * consent step (status='active', started_at=now()).
 * A coach's is saved under that coach on a team they share with the player; a player's own takes their active team.
 *
 * NOTE: This is the new (camelCase-args) variant added per the My Development
 * spec. The legacy `createFocusAreaFromInsight` (snake_case args) below is
 * preserved unchanged because many existing consumers depend on it.
 */
async function createFocusAreaFromInsightV2Impl(
  args: CreateFocusAreaFromInsightArgsV2
): Promise<{ success: boolean; focusAreaId?: string; error?: string; duplicateFocusAreaId?: string }> {
  const supabase = await createClient();

  const { data: { user }, error: userError } = await supabase.auth.getUser();
  if (userError || !user) {
    return { success: false, error: 'Not authenticated' };
  }

  const access = await verifyPlayerAccess(args.playerId, user.id, supabase);
  if (!access.allowed) {
    return { success: false, error: 'Forbidden' };
  }

  const from =
    access.reason === 'coach'
      ? await resolveAssigningCoach(supabase, args.playerId, user.id)
      : await resolvePlayerTeamAndCoach(supabase, args.playerId);
  if (!from) return { success: false, error: ASSIGNING_COACH_UNCONFIRMED };
  const { teamId, coachId } = from;

  // A coach promoting is a PRESCRIPTION (proposed, pending accept); a player
  // promoting their own insight needs no consent step (active immediately).
  const isCoachPromoting = access.reason === 'coach';
  const nowIso = new Date().toISOString();
  // #1239: canonicalize so the progress driver recognizes it (this is the
  // path that wrote the orphaned ids). Unrecognized free text is preserved.
  const canonicalMetric = resolveFocusTargetMetric(args.targetMetric) ?? args.targetMetric ?? null;
  // Same RLS gap as createFocusAreaFromReviewImpl: coach-only insert policy, no
  // player self-insert policy. Player self-promote (verifyPlayerAccess
  // reason==='self', ownership proven) routes through the admin client; coach
  // stays on the scoped client. Without this, promoting your own CoachHelm/Hub
  // insight to a focus area was silently rejected by RLS.
  const writeClient = isCoachPromoting ? supabase : createAdminClient();

  // A8 slice 1: resolved BEFORE building insertPayload so the read-failed
  // (or malformed-evidence) case never puts an
  // `evidence_revision` key in the object at all — absent, not `null`, so a
  // typed insert never even sees the column name. Reads through the same
  // client the write below uses, matching findActiveFocusAreaForMetric's
  // convention just below.
  const evidenceRevision = await resolveEvidenceRevisionForInsight(writeClient, args.insightId, args.playerId);

  const insertPayload = {
    player_id: args.playerId,
    team_id: teamId,
    coach_id: coachId,
    area_type: args.areaType,
    title: args.title,
    description: args.description,
    status: (isCoachPromoting ? 'proposed' : 'active') as 'proposed' | 'active',
    target_metric: canonicalMetric,
    target_value: args.targetValue ?? null,
    // CH13-22: the starting point, as createFocusArea writes it; accept re-anchors the baseline to the value then.
    current_value: args.currentValue ?? null,
    baseline_value: args.currentValue ?? null,
    from_insight_id: args.insightId,
    started_at: isCoachPromoting ? null : nowIso,
    ...(evidenceRevision ? { evidence_revision: evidenceRevision } : {}),
    // A9: a focus area created from an insight carries whatever timeframe the
    // coach set in FocusAreaModal (target_kind/target_date/target_rounds).
    // Without this, the field was silently dropped and the area could never
    // reach the due-for-review queue (computeDueFocusAreas requires
    // target_kind==='date' + target_date). An absent timeframe normalizes to
    // all-null, same as createFocusAreaImpl's default (no timeframe set).
    ...normalizeTimeframe(args),
  };

  // Pkg 9 slice 1a — duplicate-active-work guard. Reads through the same
  // client the write below will use.
  const existingActive = await findActiveFocusAreaForMetric(writeClient, args.playerId, canonicalMetric);
  if (existingActive) {
    return { success: false, error: ACTIVE_FOCUS_DUPLICATE_ERROR, duplicateFocusAreaId: existingActive.id };
  }

  // Always routed through fromUntyped: insertPayload may carry
  // `evidence_revision` (A8 slice 1), a column not yet in generated types
  // until migration 20260923090000 applies — see resolveEvidenceRevisionForInsight.
  // Functionally identical to the prior `writeClient.from(...)` typed call
  // for the coach branch; fromUntyped is just `client.from(table) as any`.
  const { data: row, error } = await fromUntyped(writeClient, 'golf_player_focus_areas')
    .insert(insertPayload)
    .select('id')
    .single();

  if (error || !row) {
    await logServerError(
      `Failed to create focus area from insight (v2): ${describeError(error)}`,
      { action: 'development.createFocusAreaFromInsightV2' }
    );
    return { success: false, error: 'Failed to create focus area. Please try again.' };
  }

  // Slice 4: stamp the prescription fields from the read in a second,
  // best-effort write.
  await stampPrescriptionFromRead(writeClient, {
    focusAreaId: row.id,
    insightId: args.insightId,
    playerId: args.playerId,
    targetMetric: canonicalMetric,
    targetValue: args.targetValue ?? null,
    assignedBy: isCoachPromoting ? 'coach' : 'player',
  });

  // CH13-24: a coach's prescription tells the player, as createFocusArea does.
  if (isCoachPromoting) {
    // The coach's name only signs the notice; a failed read sends it as "Your Coach".
    let coachName: string | null;
    try {
      const { data: actingCoach, error: actingCoachError } = await supabase.from('golf_coaches').select('full_name').eq('user_id', user.id).maybeSingle();
      if (actingCoachError) {
        await logServerError(`createFocusAreaFromInsightV2: coach name read failed; the notice is signed "Your Coach": ${describeError(actingCoachError)}`, { action: 'development.createFocusAreaFromInsightV2' }, 'warning');
      }
      coachName = actingCoach?.full_name ?? null;
    } catch {
      coachName = null;
    }
    await notifyPlayerOfProposedFocus(supabase, args.playerId, args.title, args.areaType, coachName, 'development.createFocusAreaFromInsightV2');
  }

  // P1-12: creating a focus area FROM an insight is a real coach action on that
  // insight — record it (failure-silent) so the effectiveness rollup counts it.
  await recordInsightAction({
    insight_id: args.insightId,
    player_id: args.playerId,
    actor_id: user.id,
    // DS: this path is reachable by a player self-promoting their own insight
    // (access.reason === 'self'), which was hardcoded to 'coach' — derive from
    // the same isCoachPromoting branch used above for status/started_at.
    actor_role: isCoachPromoting ? 'coach' : 'player',
    action_type: 'create_focus',
    metadata: { focus_area_id: row.id },
  });

  // Clubhouse shows focus areas on Stats (the Development tab, both roles) and CoachHelm; the Fairway addresses only redirect (GAP-R-14).
  revalidatePath('/golf/dashboard/stats');
  revalidatePath('/golf/dashboard/coachhelm');

  return { success: true, focusAreaId: row.id };
}

const observedCreateFocusAreaFromInsightV2 = withAdminObserved(
  'createFocusAreaFromInsightV2',
  { demoSafe: true, sport: 'golf', feature: 'development_plans_coach' },
  createFocusAreaFromInsightV2Impl,
);

export async function createFocusAreaFromInsightV2(args: CreateFocusAreaFromInsightArgsV2): Promise<{ success: boolean; focusAreaId?: string; error?: string; duplicateFocusAreaId?: string }> {
  return observedCreateFocusAreaFromInsightV2(args);
}

// ============================================================================
// INSIGHT TYPE TO FOCUS AREA TYPE MAPPING
// ============================================================================

/**
 * Maps CoachHelm insight types to focus area types
 * This allows automatic categorization when creating focus areas from insights
 */
function mapInsightTypeToAreaType(insightType: string): string {
  const mapping: Record<string, string> = {
    // Scoring & performance insights
    scoring_decline: 'course_management',
    stat_regression: 'other',
    tournament_pressure: 'mental_game',
    plateau: 'other',
    bubble_player: 'mental_game',
    surge_player: 'other',
    streak: 'mental_game',

    // Specific weakness insights
    recurring_weakness: 'other', // Will be refined based on metadata
    closing_holes: 'mental_game',
    par_3_issues: 'iron_play',

    // Team-level insights
    team_trend: 'other',
    roster_recommendation: 'other',
  };

  return mapping[insightType] || 'other';
}

/**
 * Refines area type based on insight metadata
 * For recurring_weakness and stat_regression, we can get more specific
 */
function refineAreaTypeFromMetadata(
  baseType: string,
  insightType: string,
  metadata: Record<string, unknown> | null
): string {
  if (!metadata) return baseType;

  // For stat_regression, check which stat is declining
  if (insightType === 'stat_regression') {
    const statName = metadata.stat_name as string | undefined;
    if (statName) {
      if (statName.includes('putt') || statName.includes('putting')) return 'putting';
      if (statName.includes('gir') || statName.includes('approach')) return 'iron_play';
      if (statName.includes('fairway') || statName.includes('driving')) return 'driving';
      if (statName.includes('scrambl') || statName.includes('sand') || statName.includes('chip')) return 'short_game';
    }
  }

  // For recurring_weakness, check the weakness category
  if (insightType === 'recurring_weakness') {
    const weaknessArea = metadata.weakness_area as string | undefined;
    if (weaknessArea) {
      if (weaknessArea.includes('putt')) return 'putting';
      if (weaknessArea.includes('approach') || weaknessArea.includes('iron')) return 'iron_play';
      if (weaknessArea.includes('drive') || weaknessArea.includes('tee')) return 'driving';
      if (weaknessArea.includes('chip') || weaknessArea.includes('short')) return 'short_game';
      if (weaknessArea.includes('mental') || weaknessArea.includes('pressure')) return 'mental_game';
    }
  }

  return baseType;
}

// ============================================================================
// CREATE FOCUS AREA FROM INSIGHT
// ============================================================================

interface CreateFocusAreaFromInsightData {
  insight_id: string;
  player_id: string;
  coach_id: string;
  title: string;
  description: string | null;
  insight_type: string;
  /**
   * Optional explicit area_type override. When the caller has already
   * resolved a category — e.g. the coach edited FocusAreaModal's Category
   * picker before confirming a "Prescribe focus area" click (see
   * triage/PromoteToFocusAreaButton.tsx) — trust it verbatim instead of the
   * insight_type/metadata-derived guess below. An explicit coach choice must
   * win outright: silently overriding it with a server guess would break
   * "what you see in the modal is what saves." Omitted (every pre-existing
   * caller) keeps the original derived behavior unchanged.
   */
  area_type?: string;
  target_metric?: string | null;
  current_value?: number | null;
  target_value?: number | null;
}

/**
 * Creates a focus area directly from a CoachHelm insight
 * Pre-populates fields based on insight data and links them together
 */
async function createFocusAreaFromInsightImpl(
  data: CreateFocusAreaFromInsightData
): Promise<DevelopmentActionResult<{ focusAreaId: string }>> {
  const supabase = await createClient();

  const { data: { user }, error: userError } = await supabase.auth.getUser();
  if (userError || !user) {
    return { success: false, error: 'Not authenticated' };
  }

  // Verify user is a coach
  const { data: coach, error: coachError } = await supabase
    .from('golf_coaches')
    .select('id, full_name')
    .eq('user_id', user.id)
    .single();

  if (coachError || !coach) {
    return { success: false, error: 'Not authorized to create focus areas' };
  }

  // Verify coach has access to the target player (closes 2026-05-23 audit
  // finding: function previously trusted caller-supplied player_id/coach_id,
  // letting a coach forge focus areas against any player on any team).
  const access = await verifyPlayerAccess(data.player_id, user.id, supabase);
  if (!access.allowed) {
    return { success: false, error: 'Not authorized to create a focus area for this player' };
  }

  // Always derive coach_id from auth — never trust the caller-supplied value.
  const coachId = coach.id;

  // Fetch the insight to get its metadata (live columns: metadata, content).
  // Also fetch team_id so we can scope the acknowledge update below.
  const { data: insight, error: insightError } = await supabase
    .from('golf_coach_insights')
    .select('metadata, content, team_id')
    .eq('id', data.insight_id)
    .single();

  if (insightError) {
    return { success: false, error: 'Failed to fetch insight details' };
  }

  // Determine the area type based on insight type and metadata — unless the
  // caller already resolved one explicitly (see `area_type` doc above). An
  // explicit choice wins outright: overriding it with a metadata-derived
  // guess would silently discard what the coach just confirmed in the modal.
  const areaType = data.area_type
    ? data.area_type
    : refineAreaTypeFromMetadata(
        mapInsightTypeToAreaType(data.insight_type),
        data.insight_type,
        insight?.metadata as Record<string, unknown> | null
      );

  // Build description - combine provided description with recommendation if available
  let finalDescription = data.description || '';
  if (insight?.content && !finalDescription.includes(insight.content)) {
    finalDescription = finalDescription
      ? `${finalDescription}\n\nFrom insight: ${insight.content}`
      : insight.content;
  }

  // Create the focus area with link to source insight.
  // Live schema column is `from_insight_id`, not `source_insight_id`.
  const wrongWay = wrongWayTargetReason({
    targetMetric: data.target_metric,
    baselineValue: data.current_value,
    targetValue: data.target_value,
  });
  if (wrongWay) return { success: false, error: wrongWay };

  // #1239 / #1240 — canonicalize, and capture the starting point.
  const canonicalMetric = resolveFocusTargetMetric(data.target_metric) ?? data.target_metric ?? null;

  // Pkg 9 slice 1a — duplicate-active-work guard.
  const existingActive = await findActiveFocusAreaForMetric(supabase, data.player_id, canonicalMetric);
  if (existingActive) {
    return { success: false, error: ACTIVE_FOCUS_DUPLICATE_ERROR, duplicateFocusAreaId: existingActive.id };
  }

  // A8 slice 1: resolved before the insert so a read-failed (or
  // malformed-evidence) case never puts an `evidence_revision` key in the
  // payload at all. See resolveEvidenceRevisionForInsight's doc comment.
  const evidenceRevision = await resolveEvidenceRevisionForInsight(supabase, data.insight_id, data.player_id);

  // Always routed through fromUntyped: the payload may carry
  // `evidence_revision` (A8 slice 1), a column not yet in generated types
  // until migration 20260923090000 applies.
  const { data: focusArea, error: insertError } = await fromUntyped(supabase, 'golf_player_focus_areas')
    .insert({
      player_id: data.player_id,
      // The player's team now, as the other coach creators write it: the player's CoachHelm reads their proposals by it. The
      // insight's own team is only a fallback (an old insight can carry the team the player has since left).
      team_id: (await resolvePlayerTeamId(supabase, data.player_id)) ?? insight?.team_id ?? null,
      coach_id: coachId,
      area_type: areaType,
      title: data.title,
      description: finalDescription || null,
      // A coach prescription must enter the same consent lifecycle as every
      // other coach-created focus area (createFocusArea, ...FromReview,
      // ...FromInsightV2): it stays proposed until the player accepts it.
      // This legacy path is coach-only (golf_coaches row required above), so
      // it must never silently create active work on the player's behalf.
      status: 'proposed',
      target_metric: canonicalMetric,
      current_value: data.current_value ?? null,
      baseline_value: data.current_value ?? null,
      target_value: data.target_value ?? null,
      from_insight_id: data.insight_id,
      started_at: null,
      ...(evidenceRevision ? { evidence_revision: evidenceRevision } : {}),
    })
    .select('id')
    .single();

  if (insertError) {
    await logServerError(`Failed to create focus area from insight: ${describeError(insertError)}`, { action: 'development.createFocusAreaFromInsight' });
    return { success: false, error: 'Failed to create focus area. Please try again.' };
  }

  // Slice 4: stamp the prescription fields (best-effort).
  await stampPrescriptionFromRead(supabase, {
    focusAreaId: focusArea.id,
    insightId: data.insight_id,
    playerId: data.player_id,
    targetMetric: canonicalMetric,
    targetValue: data.target_value ?? null,
    assignedBy: 'coach',
  });

  // Acknowledge the insight (mark as "acknowledged" since action was taken).
  // Scope by team_id from the fetched insight so a malformed insight_id
  // can't be used to acknowledge an unrelated row.
  const ackQuery = supabase
    .from('golf_coach_insights')
    .update({
      status: 'acknowledged',
      acknowledged_at: new Date().toISOString(),
    })
    .eq('id', data.insight_id);
  await (insight?.team_id ? ackQuery.eq('team_id', insight.team_id) : ackQuery);

  // CH13-24: the player hears about the proposal, as from createFocusArea.
  await notifyPlayerOfProposedFocus(supabase, data.player_id, data.title, areaType, coach.full_name, 'development.createFocusAreaFromInsight');

  // P1-12: record the focus-area creation as a real action on the source
  // insight (failure-silent). Only a confirmed insert of an authorized row
  // reaches here, so a non-action can never be counted as one.
  await recordInsightAction({
    insight_id: data.insight_id,
    player_id: data.player_id,
    actor_id: user.id,
    // DS: unlike createFocusAreaFromInsightV2, this legacy path requires a
    // resolved golf_coaches row above (no player self-promotion branch
    // exists here), so 'coach' is always correct.
    actor_role: 'coach',
    action_type: 'create_focus',
    metadata: { focus_area_id: focusArea.id },
  });

  // Clubhouse shows focus areas on Stats (the Development tab, both roles) and CoachHelm; the Fairway addresses only redirect (GAP-R-14).
  revalidatePath('/golf/dashboard');
  revalidatePath('/golf/dashboard/stats');
  revalidatePath('/golf/dashboard/coachhelm');

  return { success: true, data: { focusAreaId: focusArea.id } };
}

const observedCreateFocusAreaFromInsight = withAdminObserved(
  'createFocusAreaFromInsight',
  { demoSafe: true, sport: 'golf', feature: 'development_plans_coach' },
  createFocusAreaFromInsightImpl,
);

export async function createFocusAreaFromInsight(data: CreateFocusAreaFromInsightData): Promise<DevelopmentActionResult<{ focusAreaId: string }>> {
  return observedCreateFocusAreaFromInsight(data);
}

// ============================================================================
// RECORD FOCUS-AREA OUTCOME (closes the effectiveness write loop)
// ============================================================================

/**
 * Allowed outcome verdicts a coach can record against a focus area.
 * These map 1:1 onto the values the CoachHelm effectiveness reader expects in
 * `golf_coach_insights.outcome_status`.
 */
export type FocusAreaOutcome = 'improved' | 'no_change' | 'worsened';

/**
 * Record the measured outcome of a focus area and credit its source insight.
 *
 * Closes the effectiveness write loop that the CoachHelm Effectiveness reader
 * depends on. Behavior:
 *   1. Look up the focus area by id to get `from_insight_id` (and `player_id`
 *      for the same ownership guard the other writers use).
 *   2. If `from_insight_id` is present, UPDATE the originating insight:
 *        outcome_status = <outcome>, outcome_measured_at = now(),
 *        action_taken = true  (these are the exact live columns the reader uses).
 *   3. ALSO mark the focus area `status='completed'` (the work is resolved).
 *   4. If `from_insight_id` is null, just complete the focus area and return a
 *      soft notice (there is no insight to credit).
 *
 * Authz mirrors `completeFocusArea`: caller must be the player whose focus area
 * it is, or a coach staffing any team that player is on. Return shape matches
 * the other simple writers in this file: { success, error? } (+ optional notice).
 */
async function recordFocusAreaOutcomeImpl(
  focusAreaId: string,
  outcome: FocusAreaOutcome
): Promise<{ success: boolean; error?: string; notice?: string }> {
  const supabase = await createClient();

  const { data: { user }, error: userError } = await supabase.auth.getUser();
  if (userError || !user) {
    return { success: false, error: 'Not authenticated' };
  }

  // Look up the focus area: we need its player (for the ownership guard), its
  // status (for the lifecycle guard), its originating insight (the row whose
  // outcome we credit), and `completed_at` — which must survive a verdict
  // recorded after the player already closed the area out.
  const { data: focusArea, error: focusAreaError } = await supabase
    .from('golf_player_focus_areas')
    .select('player_id, from_insight_id, status, completed_at')
    .eq('id', focusAreaId)
    .maybeSingle();

  // Same ownership guard, same reasoning as above: deny on a failed read, but
  // do not call an outage "not found".
  if (focusAreaError) {
    await logServerError(
      `[development] focus-area ownership read failed — denying, but this is an outage not a missing record: ${describeError(focusAreaError)}`,
      { action: 'development.focusAreaOwnership', featureArea: 'development' },
    );
    return { success: false, error: "Couldn't load this focus area. Please try again." };
  }

  if (!focusArea?.player_id) {
    return { success: false, error: 'Focus area not found' };
  }

  const access = await verifyPlayerAccess(focusArea.player_id, user.id, supabase);
  if (!access.allowed) {
    return { success: false, error: 'Forbidden' };
  }

  // Lifecycle guard: a 'proposed' (not yet accepted) or 'declined' area has no
  // real outcome to record — see OUTCOME_RECORDABLE_FOCUS_AREA_STATUSES, which
  // unlike ACTIONABLE_FOCUS_AREA_STATUSES also admits 'completed'.
  const lifecycleError = outcomeLifecycleError(focusArea.status);
  if (lifecycleError) {
    return { success: false, error: lifecycleError };
  }

  const nowIso = new Date().toISOString();
  // The player's own Mark Complete stamps `completed_at`; a coach grading it
  // weeks later must not re-date the work to the day they got round to it.
  const completedAt = focusArea.completed_at ?? nowIso;

  // Always mark the focus area completed (the outcome resolves the work).
  // Select the updated row back so a 0-row update (status changed out from
  // under us since the select above) surfaces as a failure rather than a false
  // {success:true} — a PostgREST UPDATE matching no rows returns error:null.
  const { data: faUpdated, error: faError } = await supabase
    .from('golf_player_focus_areas')
    .update({
      status: 'completed',
      completed_at: completedAt,
      updated_at: nowIso,
      // Persist the verdict on the focus area ITSELF (column added by migration
      // 20260621140000 for exactly this) — previously it was written only to the
      // source insight, so a focus area with no from_insight_id silently lost its
      // Improved/No-change/Worsened outcome. Now the Dev-Plans outcome tally can
      // read it directly, insight-join only as a legacy fallback.
      outcome_status: outcome,
    })
    .eq('id', focusAreaId)
    .in('status', OUTCOME_RECORDABLE_FOCUS_AREA_STATUSES)
    .select('id');

  if (faError) {
    await logServerError(`Failed to complete focus area on outcome: ${describeError(faError)}`, { action: 'development.recordFocusAreaOutcome' });
    return { success: false, error: 'Failed to record outcome. Please try again.' };
  }

  if (!faUpdated || faUpdated.length === 0) {
    return { success: false, error: 'Focus area not found or not permitted' };
  }

  // No source insight → nothing to credit. Soft-notice, still a success.
  if (!focusArea.from_insight_id) {
    // Clubhouse shows focus areas on Stats (the Development tab, both roles) and CoachHelm; the Fairway addresses only redirect (GAP-R-14).
    revalidatePath('/golf/dashboard/stats');
    revalidatePath('/golf/dashboard/coachhelm');
    return {
      success: true,
      notice: 'Outcome recorded on this focus area. (No source insight to also credit.)',
    };
  }

  // Credit the originating insight — the exact columns the effectiveness reader
  // consumes (outcome_status / outcome_measured_at / action_taken).
  const { error: insightError } = await supabase
    .from('golf_coach_insights')
    .update({
      outcome_status: outcome,
      outcome_measured_at: nowIso,
      action_taken: true,
    })
    .eq('id', focusArea.from_insight_id);

  if (insightError) {
    await logServerError(`Failed to credit insight outcome: ${describeError(insightError)}`, { action: 'development.recordFocusAreaOutcome' });
    // The focus area is already completed; surface the partial failure honestly.
    return { success: false, error: 'Outcome saved on the focus area, but crediting the source insight failed. Please try again.' };
  }

  // Clubhouse shows focus areas on Stats (the Development tab, both roles) and CoachHelm; the Fairway addresses only redirect (GAP-R-14).
  revalidatePath('/golf/dashboard/stats');
  revalidatePath('/golf/dashboard/coachhelm');

  return { success: true };
}

const observedRecordFocusAreaOutcome = withAdminObserved(
  'recordFocusAreaOutcome',
  { sport: 'golf', feature: 'development_plans_coach' },
  recordFocusAreaOutcomeImpl,
);

export async function recordFocusAreaOutcome(focusAreaId: string, outcome: FocusAreaOutcome): Promise<{ success: boolean; error?: string; notice?: string }> {
  return observedRecordFocusAreaOutcome(focusAreaId, outcome);
}

// ============================================================================
// RESOLVE INSIGHT WITH FOCUS AREA COMPLETION
// ============================================================================
// `resolveFocusAreaAndInsight` removed 2026-04-27 — orphaned export with no
// callers in src/. Use `completeFocusArea` (above) for player-driven completion.
