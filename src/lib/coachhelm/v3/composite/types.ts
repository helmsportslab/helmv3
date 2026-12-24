/**
 * v3 composite-insight types (W28).
 *
 * Master plan Part IX: synthesis pass after Tier-1 generators detects
 * cross-insight patterns (12 rule library in Part IX.2; 10 implementable
 * after the 3-bucket club model correction).
 *
 * Each rule is a pure-function pair: detect() inspects the player's
 * recent Tier-1 insights and returns a match (or null); compose()
 * synthesizes the composite content from the match. The runner upserts
 * a new golf_coach_insights row keyed on a v3:composite: signature.
 */

import type { InsightCategory, InsightCoachCopy, InsightEvidence } from '@/lib/coachhelm/core/insights/types';

// P0-05: the structured-diagnosis types are defined alongside InsightEvidence
// (its canonical home) to avoid an import cycle, and re-exported here so v3
// composite + generator code keeps a single import surface for them.
export type {
  CausalityLevel,
  DiagnosisDriver,
  Diagnosis,
} from '@/lib/coachhelm/core/insights/types';

/**
 * Tier-1 insight as the composite layer sees it. Loaded from
 * golf_coach_insights and projected for rule consumption.
 */
export interface EvidenceInsight {
  id: string;
  insight_type: string;
  category: string;
  signature: string;
  player_id: string;
  evidence: InsightEvidence & {
    standing?: {
      metric_id: string;
      player_value: number;
      team_avg: number | null;
      team_n: number;
      team_pct: number | null;
      /** College/division cohort figures on rows stored before 11 Dec 2026. Never written now and never shown (owner rule: "No division comparison ever"). */
      level_avg?: number | null;
      level_n?: number;
      level_pct?: number | null;
      pga_value: number;
      pga_delta: number | null;
      computed_at: string;
    } | null;
  };
  engine_version: 'v2' | 'v3' | string;
  created_at: string;
}

/**
 * Output of `detect()`. Carries the source insight ids + arbitrary
 * rule-specific signals the compose step will format into prose.
 */
export interface CompositeMatch {
  source_insight_ids: string[];
  /** Rule-specific signals — title fields, magnitudes, helpful context. */
  signals: Record<string, unknown>;
}

/**
 * Output of `compose()`. Mirrors the Tier-1 ComposedContent shape so
 * the same upsert path can persist it.
 */
export interface CompositeContent {
  title: string;
  content: string;
  /**
   * The same title/content for a coach, in the third person
   * (`engine/coach-voice.ts`). Stored as `evidence.coach_copy` when it passes
   * `coachCopyIssues`; omitted → coaches see `title`/`content`.
   */
  coach?: InsightCoachCopy;
  /** Generator-specific signature stable part. Runner prefixes "v3:composite:<rule_id>:" */
  signature: string;
  evidence: InsightEvidence;
}

/**
 * Per-player context pre-loaded ONCE by the synthesis runner and
 * passed to every rule's detect(). Carries the raw-data sources that
 * not all rules need to read — hole-sequence rows (for closing-hole
 * fatigue, doubles-after-bogey, front-9 starter) and short-game shot
 * rows (short-side scrambling chain).
 *
 * Loaders return empty arrays on failure so rules can safely no-op.
 * Insights-only rules ignore ctx entirely.
 */
export interface CompositeContext {
  hole_scores: HoleScore[];
  short_game_shots: ShortGameShot[];
  /**
   * Slice 5b: the counted families exist, so the composites that estimated
   * them (C6 lag → 3-putt, C8 short approach + scrambling) read the counted
   * rows instead. `synthesis.ts` always sets it; absent or false (direct rule
   * calls in tests) every rule is the pre-slice estimate.
   */
  counted_families?: boolean;
}

/** One row per (round, hole) the player completed in the window. */
export interface HoleScore {
  round_id: string;
  hole_number: number;
  par: number;
  score: number;
}

/** Pitch/chip from rough or bunker close to the green. */
export interface ShortGameShot {
  round_id: string;
  hole_number: number | null;
  lie_before: string;
  distance_to_hole_before: number; // yards (see distance_unit_before)
  /** Unit of distance_to_hole_before ('feet'|'yards'); the loader normalizes to
   *  yards before the "within 40 yd" gate (CANON: UNITS). */
  distance_unit_before?: string | null;
  distance_to_hole_after: number;
  /** Unit of distance_to_hole_after ('feet'|'yards'); the short-side-scrambling
   *  composite converts yards→feet before the proximity gate (CANON: UNITS). */
  distance_unit_after?: string | null;
  /** Where the shot finished. A leave counts only when the ball is on the green
   *  (CH-C53); both absent means the finish was not recorded. */
  result?: string | null;
  lie_after?: string | null;
}

/**
 * Rule interface. Each rule file exports one of these as default.
 * Priority controls conflict resolution: 'urgent' wins over 'high'.
 *
 * detect() optionally receives a CompositeContext — rules that only
 * compose existing insights can ignore it (defaults to empty arrays).
 */
export interface CompositeRule {
  id: string;
  name: string;
  priority: 'high' | 'urgent';
  /** Maps to a valid InsightCategory persisted on the upserted row. */
  category: InsightCategory;
  detect: (insights: EvidenceInsight[], ctx?: CompositeContext) => CompositeMatch | null;
  compose: (match: CompositeMatch) => CompositeContent;
}
