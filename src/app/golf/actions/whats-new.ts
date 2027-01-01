'use server';

// ============================================================================
// WHAT'S NEW — COACH LIFECYCLE CHANGE FEED
// ============================================================================
//
// Aggregates lifecycle activity across the coach's team for the past 7 days:
//   - Insights resolved / matured (lifecycle_state transitions)
//   - Insights detected (newly created)
//   - Patterns validated by the coach
//   - Focus areas created / completed
//
// Returned in a single chronological feed (occurredAt desc). The window is
// already bounded to 7 days, so the full feed is returned — counts the UI shows
// are the true total, never a silently-capped number (B4: no data lies). Each
// per-category query is bounded to PER_QUERY_LIMIT rows; if any branch returns
// at that ceiling more events may exist beyond the window's loaded set, which we
// disclose honestly via the `truncated` flag rather than presenting the capped
// count as definitive.
// ============================================================================

import type { InsightEvidence } from '@/lib/coachhelm/core/insights/types';
import { createClient } from '@/lib/supabase/server';
import { isMeasuredZeroRead, readKind } from './insight-delivery-reads';
import { getGolfSessionProfile } from '@/lib/auth/session';
import { logServerError } from '@/lib/server-error-logger';
import { applyInsightVisibility } from '@/lib/coachhelm/v3/insight-visibility';
import { resolveCoachActiveTeamForRequest } from '@/lib/golf/dashboard-request-cache';
import { withAdminObserved } from '@/lib/admin/observed-action';
import { describeError } from '@/lib/utils/describe-error';

// ============================================================================
// TYPES
// ============================================================================

export type WhatsNewType =
  | 'insight_resolved'
  | 'insight_matured'
  | 'insight_detected'
  | 'pattern_validated'
  | 'focus_area_created'
  | 'focus_area_completed';

export interface WhatsNewItem {
  type: WhatsNewType;
  occurredAt: string;
  playerId: string;
  playerName: string;
  title: string;
  description?: string;
  insightId?: string;
  patternId?: string;
  focusAreaId?: string;
  /** What a coach recorded for a finished focus area: improved, no_change or worsened. */
  outcome?: string;
  /** An insight's part of the game, its priority and its stored stroke estimate (the page prints it only when it is a real one). */
  category?: string;
  priority?: string;
  /** An insight still waiting on someone: a finding, not resolved or acknowledged since. A strength or a note never is. */
  open?: true;
  impact?: { strokes_impact: number; strokes_impact_method: InsightEvidence['strokes_impact_method'] };
}

/** The stored estimate alone: the rest of the evidence stays on the server. */
function aboutInsight(row: { category: string | null; priority: string | null; signature: string | null; lifecycle_state: string; status: string | null; evidence: unknown }): Pick<WhatsNewItem, 'category' | 'priority' | 'impact' | 'open'> {
  const ev = row.evidence as InsightEvidence | null;
  const open = ev != null && row.status === 'active' && (row.lifecycle_state === 'detected' || row.lifecycle_state === 'matured') && readKind({ ...row, evidence: ev } as Parameters<typeof readKind>[0]) === 'finding' && !isMeasuredZeroRead(ev);
  return {
    ...(open ? { open: true as const } : {}),
    category: row.category ?? undefined,
    priority: row.priority ?? undefined,
    ...(ev && typeof ev.strokes_impact === 'number' && ev.strokes_impact_method ? { impact: { strokes_impact: ev.strokes_impact, strokes_impact_method: ev.strokes_impact_method } } : {}),
  };
}

interface PlayerNameRow {
  id: string;
  first_name: string | null;
  last_name: string | null;
}

// Per-category row ceiling. Generous relative to a realistic 7-day window so the
// common case is never truncated; when a single category does hit this ceiling
// we surface `truncated` rather than under-reporting the count (B4).
const PER_QUERY_LIMIT = 200;

// ============================================================================
// HELPERS
// ============================================================================

function sevenDaysAgoISO(): string {
  const d = new Date();
  d.setDate(d.getDate() - 7);
  return d.toISOString();
}

/** A player whose name isn't there to read: never the start of an id. */
const NO_NAME = 'A player';

function buildPlayerNameLookup(rows: PlayerNameRow[]): Map<string, string> {
  const map = new Map<string, string>();
  for (const row of rows) {
    const name = `${row.first_name ?? ''} ${row.last_name ?? ''}`.trim();
    map.set(row.id, name.length > 0 ? name : NO_NAME);
  }
  return map;
}

function nameFor(map: Map<string, string>, playerId: string | null | undefined): string {
  return (playerId && map.get(playerId)) || NO_NAME;
}

/** When an insight matured, as the engine recorded it; null on a row from before it kept the date. */
function maturedAt(metadata: unknown): string | null {
  const at = metadata && typeof metadata === 'object' && !Array.isArray(metadata) ? (metadata as Record<string, unknown>).matured_at : null;
  return typeof at === 'string' && Number.isFinite(Date.parse(at)) ? at : null;
}

/**
 * Turn a raw golf_patterns_v2.pattern_type enum (e.g. "putting_miss",
 * "recurring_weakness") into a human label for the change feed. Known types
 * map to curated labels; anything else falls back to Title-Cased snake_case so
 * the coach never sees a raw "putting_miss" string.
 */
const PATTERN_TYPE_LABELS: Record<string, string> = {
  putting: 'Putting',
  putting_miss: 'Putting',
  approach: 'Approach',
  driving: 'Driving',
  tee: 'Driving',
  short_game: 'Short game',
  scoring: 'Scoring',
  scoring_decline: 'Scoring',
  contextual: 'Contextual pattern',
  pattern_detected: 'Active pattern',
  recurring_weakness: 'Recurring weakness',
  tournament_pressure: 'Tournament play',
  stat_regression: 'Stat regression',
  plateau: 'Plateau',
  general: 'General',
};

function humanizePatternType(patternType: string | null | undefined): string {
  if (!patternType) return 'Pattern validated';
  const label =
    PATTERN_TYPE_LABELS[patternType] ??
    patternType
      .split('_')
      .map((w) => (w ? w[0]!.toUpperCase() + w.slice(1) : w))
      .join(' ');
  return `${label} pattern`;
}

// ============================================================================
// MAIN ACTION
// ============================================================================

async function getWhatsNewForCoachImpl(): Promise<{
  success: boolean;
  items?: WhatsNewItem[];
  /**
   * True when at least one per-category query returned at its row ceiling, so
   * the feed may not include every event in the window. Lets the UI disclose
   * "showing latest N" instead of presenting the count as the definitive total.
   */
  truncated?: boolean;
  /**
   * The team's IANA timezone, so the feed can format its timestamps
   * DETERMINISTICALLY.
   *
   * `FairwayWhatsNew` is a client component, which Next also server-renders,
   * and it formatted every time with `toLocale*(undefined)` — "whatever the
   * runtime default is". That is Node's locale and zone on the server and the
   * browser's on the client, so the two renders disagreed and React threw
   * #418 (text content mismatch) on this route in production. Formatting
   * against one explicit zone on both sides removes the disagreement at its
   * source rather than silencing the warning.
   *
   * Null when the team has not set one — the UI then falls back to the
   * viewer's own zone, applied identically on both sides.
   */
  timeZone?: string | null;
  /**
   * The feed kinds whose read failed (GAP-S-02). A failed category is not an empty one: the page says which part of the
   * week didn't load instead of drawing it as "nothing new". When every category fails the action fails.
   */
  failed?: Array<'insights' | 'patterns' | 'focus' | 'names'>;
  /** The coach has no organisation or no active team: the page draws NoTeam, not an empty week (GAP-S-36). */
  noTeam?: boolean;
  error?: string;
}> {
  const session = await getGolfSessionProfile();
  if (!session) {
    return { success: false, error: 'Not authenticated' };
  }

  const { coach } = session;
  if (!coach) {
    return { success: false, error: 'Coach profile required' };
  }

  if (!coach.organization_id) {
    return { success: true, items: [], truncated: false, noTeam: true };
  }

  const supabase = await createClient();
  const sinceIso = sevenDaysAgoISO();

  try {
    // Resolve coach's active team (cookie-aware, multi-team safe), three ways: a lookup that failed is a failed read
    // (the page says What's new didn't load, CH-13231), never "you aren't on a team" (CH-13385).
    const team = await resolveCoachActiveTeamForRequest(coach.organization_id, coach.id);
    if (team.status === 'failed') {
      await logServerError('getWhatsNewForCoach: the coach’s team could not be resolved', {
        action: 'getWhatsNewForCoach.team',
        featureArea: 'whats-new',
        extra: { coachId: coach.id },
      });
      return { success: false, error: 'Could not resolve the coach’s team' };
    }
    if (team.status === 'none') {
      return { success: true, items: [], truncated: false, noTeam: true };
    }
    const teamId = team.teamId;

    // The team's zone, read alongside everything else this action already
    // fetches for `teamId`. A miss here is not a finding — the feed falls back
    // to the viewer's own zone, which both renders then apply identically, so
    // hydration still agrees.
    const { data: teamRow } = await supabase
      .from('golf_teams')
      .select('timezone')
      .eq('id', teamId)
      .maybeSingle();
    const timeZone: string | null = teamRow?.timezone ?? null;

    // Roster — used to scope pattern_validated to team players
    const { data: rosterRows, error: rosterError } = await supabase
      .from('golf_team_members')
      .select('player_id')
      .eq('team_id', teamId)
      .eq('status', 'active');

    const teamPlayerIds = (rosterRows ?? [])
      .map((r) => r.player_id)
      .filter((id): id is string => typeof id === 'string');

    // Run the five lifecycle queries in parallel.
    // matured_at is not a column on golf_coach_insights: the engine records it in `metadata` when the state changes.
    // `updated_at` can't stand in for it, because the nightly job stamps every row it touches. A matured row without
    // the date stays off the feed.
    const [
      lifecycleResult,
      detectedResult,
      patternsResult,
      focusCreatedResult,
      focusCompletedResult,
    ] = await Promise.all([
      // 1) Insights matured or resolved (lifecycle transitions). Apply the
      //    SAME product-visibility contract (P2): the change feed must not
      //    announce stale v2 / dismissed rows. The explicit ['matured','resolved']
      //    narrows the visible-lifecycle superset to just these two transitions.
      applyInsightVisibility(
        supabase
          .from('golf_coach_insights')
          .select('id, player_id, title, content, lifecycle_state, resolved_at, metadata, updated_at, signature, evidence, priority, category, status')
          .eq('team_id', teamId)
          .in('lifecycle_state', ['matured', 'resolved'])
          .or(`resolved_at.gte.${sinceIso},metadata->>matured_at.gte.${sinceIso}`),
      )
        .order('updated_at', { ascending: false })
        .limit(PER_QUERY_LIMIT),

      // 2) Insights detected (newly created). Without a visibility filter this
      //    branch had NO lifecycle/engine guard at all, so newly-written
      //    tentative / archived / v2 rows surfaced as "detected" events. The
      //    shared helper restricts it to product-visible v3 rows.
      applyInsightVisibility(
        supabase
          .from('golf_coach_insights')
          .select('id, player_id, title, content, created_at, signature, evidence, lifecycle_state, priority, category, status')
          .eq('team_id', teamId)
          .gte('created_at', sinceIso),
      )
        .order('created_at', { ascending: false })
        .limit(PER_QUERY_LIMIT),

      // 3) Patterns validated within window (scope to team roster)
      teamPlayerIds.length > 0
        ? supabase
            .from('golf_patterns_v2')
            .select('id, player_id, pattern_type, validation_date, conditions')
            .in('player_id', teamPlayerIds)
            .gte('validation_date', sinceIso)
            .eq('validated_by_coach', true)
            .order('validation_date', { ascending: false })
            .limit(PER_QUERY_LIMIT)
        : Promise.resolve({ data: [] as never[], error: null }),

      // 4) Focus areas created
      supabase
        .from('golf_player_focus_areas')
        .select('id, player_id, title, description, created_at, status')
        .eq('team_id', teamId)
        .gte('created_at', sinceIso)
        .order('created_at', { ascending: false })
        .limit(PER_QUERY_LIMIT),

      // 5) Focus areas completed
      supabase
        .from('golf_player_focus_areas')
        .select('id, player_id, title, description, completed_at, outcome_status')
        .eq('team_id', teamId)
        .gte('completed_at', sinceIso)
        .order('completed_at', { ascending: false })
        .limit(PER_QUERY_LIMIT),
    ]);

    // Soft-fail individual branches: log but keep going.
    if (lifecycleResult.error) {
      await logServerError(
        `getWhatsNewForCoach lifecycle query failed: ${lifecycleResult.error.message}`,
        {
          action: 'getWhatsNewForCoach.lifecycle',
          featureArea: 'whats-new',
          extra: { teamId, errorCode: lifecycleResult.error.code },
        },
      );
    }
    if (detectedResult.error) {
      await logServerError(
        `getWhatsNewForCoach detected query failed: ${detectedResult.error.message}`,
        {
          action: 'getWhatsNewForCoach.detected',
          featureArea: 'whats-new',
          extra: { teamId, errorCode: detectedResult.error.code },
        },
      );
    }
    if (patternsResult.error) {
      await logServerError(
        `getWhatsNewForCoach patterns query failed: ${patternsResult.error.message}`,
        {
          action: 'getWhatsNewForCoach.patterns',
          featureArea: 'whats-new',
          extra: { teamId, errorCode: patternsResult.error.code },
        },
      );
    }
    if (focusCreatedResult.error) {
      await logServerError(
        `getWhatsNewForCoach focus-created query failed: ${focusCreatedResult.error.message}`,
        {
          action: 'getWhatsNewForCoach.focusCreated',
          featureArea: 'whats-new',
          extra: { teamId, errorCode: focusCreatedResult.error.code },
        },
      );
    }
    if (focusCompletedResult.error) {
      await logServerError(
        `getWhatsNewForCoach focus-completed query failed: ${focusCompletedResult.error.message}`,
        {
          action: 'getWhatsNewForCoach.focusCompleted',
          featureArea: 'whats-new',
          extra: { teamId, errorCode: focusCompletedResult.error.code },
        },
      );
    }

    // A failed category is said, never drawn as an empty one (GAP-S-02). The roster read scopes patterns, so its failure
    // is a patterns failure: with no roster the patterns branch never runs and would read as "no patterns this week".
    if (rosterError) {
      await logServerError(`getWhatsNewForCoach roster query failed: ${rosterError.message}`, {
        action: 'getWhatsNewForCoach.roster',
        featureArea: 'whats-new',
        extra: { teamId, errorCode: rosterError.code },
      });
    }
    const failed: Array<'insights' | 'patterns' | 'focus' | 'names'> = [];
    if (lifecycleResult.error || detectedResult.error) failed.push('insights');
    if (rosterError || patternsResult.error) failed.push('patterns');
    if (focusCreatedResult.error || focusCompletedResult.error) failed.push('focus');
    const everyReadFailed =
      !!lifecycleResult.error &&
      !!detectedResult.error &&
      !!(rosterError || patternsResult.error) &&
      !!focusCreatedResult.error &&
      !!focusCompletedResult.error;
    if (everyReadFailed) {
      return { success: false, error: 'Every What’s new category failed to load', failed, timeZone };
    }

    const lifecycleRows = lifecycleResult.data ?? [];
    const detectedRows = detectedResult.data ?? [];
    const patternRows = patternsResult.data ?? [];
    const focusCreatedRows = focusCreatedResult.data ?? [];
    const focusCompletedRows = focusCompletedResult.data ?? [];

    // Honesty (B4): if any single category came back at its row ceiling, older
    // events in the 7-day window may have been dropped — disclose that rather
    // than letting the UI report the loaded count as the definitive total.
    const truncated =
      lifecycleRows.length >= PER_QUERY_LIMIT ||
      detectedRows.length >= PER_QUERY_LIMIT ||
      patternRows.length >= PER_QUERY_LIMIT ||
      focusCreatedRows.length >= PER_QUERY_LIMIT ||
      focusCompletedRows.length >= PER_QUERY_LIMIT;

    // Collect all referenced player ids → one batched name lookup
    const referencedPlayerIds = new Set<string>();
    for (const r of lifecycleRows) if (r.player_id) referencedPlayerIds.add(r.player_id);
    for (const r of detectedRows) if (r.player_id) referencedPlayerIds.add(r.player_id);
    for (const r of patternRows) if (r.player_id) referencedPlayerIds.add(r.player_id);
    for (const r of focusCreatedRows) if (r.player_id) referencedPlayerIds.add(r.player_id);
    for (const r of focusCompletedRows) if (r.player_id) referencedPlayerIds.add(r.player_id);

    let nameLookup = new Map<string, string>();
    if (referencedPlayerIds.size > 0) {
      const { data: playerRows, error: namesError } = await supabase
        .from('golf_players')
        .select('id, first_name, last_name')
        .in('id', Array.from(referencedPlayerIds));
      if (namesError) {
        failed.push('names');
        await logServerError(`getWhatsNewForCoach names query failed: ${namesError.message}`, {
          action: 'getWhatsNewForCoach.names',
          featureArea: 'whats-new',
          extra: { teamId, errorCode: namesError.code },
        });
      }
      nameLookup = buildPlayerNameLookup((playerRows ?? []) as PlayerNameRow[]);
    }

    const items: WhatsNewItem[] = [];

    // 1) Lifecycle (matured / resolved)
    for (const row of lifecycleRows) {
      if (!row.player_id) continue;
      const isResolved = row.lifecycle_state === 'resolved';
      const occurredAt = isResolved ? row.resolved_at ?? null : maturedAt(row.metadata);
      if (!occurredAt) continue;
      // Re-check the 7-day window since the .or() lets through rows where
      // either column qualifies — we only want the qualifying timestamp.
      if (occurredAt < sinceIso) continue;

      items.push({
        type: isResolved ? 'insight_resolved' : 'insight_matured',
        occurredAt,
        playerId: row.player_id,
        playerName: nameFor(nameLookup, row.player_id),
        title: row.title,
        description: row.content ?? undefined,
        insightId: row.id,
        ...aboutInsight(row),
      });
    }

    // 2) Detected
    for (const row of detectedRows) {
      if (!row.player_id || !row.created_at) continue;
      items.push({
        type: 'insight_detected',
        occurredAt: row.created_at,
        playerId: row.player_id,
        playerName: nameFor(nameLookup, row.player_id),
        title: row.title,
        description: row.content ?? undefined,
        insightId: row.id,
        ...aboutInsight(row),
      });
    }

    // 3) Pattern validated
    for (const row of patternRows) {
      if (!row.player_id || !row.validation_date) continue;
      items.push({
        type: 'pattern_validated',
        occurredAt: row.validation_date,
        playerId: row.player_id,
        playerName: nameFor(nameLookup, row.player_id),
        title: humanizePatternType(row.pattern_type),
        patternId: row.id,
      });
    }

    // 4) Focus area created
    for (const row of focusCreatedRows) {
      // One the player declined never became work.
      if (!row.player_id || !row.created_at || row.status === 'declined') continue;
      items.push({
        type: 'focus_area_created',
        occurredAt: row.created_at,
        playerId: row.player_id,
        playerName: nameFor(nameLookup, row.player_id),
        title: row.title,
        description: row.description ?? undefined,
        focusAreaId: row.id,
      });
    }

    // 5) Focus area completed
    for (const row of focusCompletedRows) {
      if (!row.player_id || !row.completed_at) continue;
      items.push({
        type: 'focus_area_completed',
        occurredAt: row.completed_at,
        playerId: row.player_id,
        playerName: nameFor(nameLookup, row.player_id),
        title: row.title,
        description: row.description ?? undefined,
        focusAreaId: row.id,
        outcome: row.outcome_status ?? undefined,
      });
    }

    items.sort((a, b) => (a.occurredAt < b.occurredAt ? 1 : a.occurredAt > b.occurredAt ? -1 : 0));

    // No global cap: the 7-day window already bounds the feed, so returning every
    // assembled item keeps the UI's counts honest (B4). `truncated` carries the
    // one remaining honesty caveat (a single category hitting PER_QUERY_LIMIT).
    return { success: true, items, truncated, timeZone, failed };
  } catch (error) {
    await logServerError(
      `getWhatsNewForCoach failed: ${describeError(error)}`,
      {
        action: 'getWhatsNewForCoach',
        featureArea: 'whats-new',
        extra: { coachId: coach.id },
      },
    );
    return { success: false, error: 'An unexpected error occurred' };
  }
}

const observedGetWhatsNewForCoach = withAdminObserved(
  'getWhatsNewForCoach',
  { sport: 'golf', feature: 'whats_new' },
  getWhatsNewForCoachImpl,
);

export async function getWhatsNewForCoach(): Promise<{
  success: boolean;
  items?: WhatsNewItem[];
  truncated?: boolean;
  /** Team IANA zone — pins server and client formatting to one zone so the
   *  feed does not throw React #418 on hydration. See the impl's doc. */
  timeZone?: string | null;
  /** Kinds whose read failed; see the impl's doc (GAP-S-02). */
  failed?: Array<'insights' | 'patterns' | 'focus' | 'names'>;
  /** No organisation or no active team (GAP-S-36). */
  noTeam?: boolean;
  error?: string;
}> {
  return observedGetWhatsNewForCoach();
}
