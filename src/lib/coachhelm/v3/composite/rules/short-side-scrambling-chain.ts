/**
 * Composite rule: short_side_scrambling_chain (W30.5).
 *
 * Master plan Part IX.2 rule #1. Fires when the player attempts a lot
 * of pitch/chip shots from rough or bunker AND the average post-shot
 * proximity is poor.
 *
 * WHAT IT MEASURES (repair plan Package 2, "replace short-side assertions
 * where geometry/annotation is absent"): the recovery LEAVE from rough and
 * sand. It does NOT measure whether the player was short-sided — that needs
 * pin position and miss side, neither of which the shot record carries. The
 * rule id and signature are kept (dedup continuity with existing rows), but
 * the title, prose, and metric label describe the leave, and the short-side
 * question is handed to the coach as a check, not asserted.
 *
 * A LEAVE IS A PUTT (CH-C53): only a shot that finished on the green leaves
 * one. A shot that missed the green is counted and said apart, never averaged
 * in: a chunk that stops 32 ft away is a missed green, not a 32 ft leave. A
 * shot with no recorded finish is left out of both.
 *
 * Threshold: ≥10 shots that found the green AND their average leave > 15 ft.
 * The 15 ft is our own practice target. No sourced Tour figure exists for this
 * leave, so the read compares with the target and names no Tour number.
 * Uses ctx.short_game_shots (raw shot data).
 */

import type { CompositeRule, CompositeMatch, CompositeContent, ShortGameShot } from '../types';
import { approachFoundGreen } from '@/lib/coachhelm/v3/engine/shot-source';
import { inBothVoices } from '@/lib/coachhelm/v3/engine/coach-voice';

/** Shots that found the green, needed before their average leave is said. */
const MIN_ON_GREEN = 10;
const TARGET_LEAVE_FT = 15;

/**
 * distance_to_hole_after is stored in mixed units (golf_shots.distance_unit_after
 * is 'feet' for most greenside leaves, 'yards' for longer ones). The proximity
 * gate and the "{n} ft" prose are both in FEET, so yards rows must be converted
 * (×3) before averaging — never blend feet and yards (CANON: UNITS). Without the
 * conversion the average is systematically understated and the 15 ft gate
 * under-fires.
 */
function leaveFeet(s: { distance_to_hole_after: number; distance_unit_after?: string | null }): number {
  return s.distance_unit_after === 'yards' ? s.distance_to_hole_after * 3 : s.distance_to_hole_after;
}

export interface RecoveryLeaves {
  onGreen: ShortGameShot[];
  missed: ShortGameShot[];
  /** Average leave of the shots on the green, in feet. Null when there are none. */
  averageLeaveFt: number | null;
}

/** Split the recoveries into the ones that left a putt and the ones that missed the green. */
export function summarizeRecoveryLeaves(shots: readonly ShortGameShot[]): RecoveryLeaves {
  const onGreen: ShortGameShot[] = [];
  const missed: ShortGameShot[] = [];
  for (const s of shots) {
    if (!s.result && !s.lie_after) continue;
    const found = approachFoundGreen({ result: s.result ?? null, lie_after: s.lie_after ?? null });
    (found ? onGreen : missed).push(s);
  }
  const averageLeaveFt =
    onGreen.length === 0 ? null : onGreen.reduce((sum, s) => sum + leaveFeet(s), 0) / onGreen.length;
  return { onGreen, missed, averageLeaveFt };
}

const rule: CompositeRule = {
  id: 'short_side_scrambling_chain',
  name: 'Rough/sand recovery leave',
  priority: 'high',
  category: 'short_game',

  detect(_insights, ctx) {
    if (!ctx || ctx.short_game_shots.length === 0) return null;
    const { onGreen, missed, averageLeaveFt } = summarizeRecoveryLeaves(ctx.short_game_shots);
    if (onGreen.length < MIN_ON_GREEN || averageLeaveFt === null) return null;
    if (averageLeaveFt <= TARGET_LEAVE_FT) return null;
    const shots = [...onGreen, ...missed];

    // Distinguish rough vs bunker for the prose. The golf_shots CHECK
    // constraint stores bunker lies as the canonical value 'sand' (not
    // 'bunker') — matching the wrong literal left bunkerPct permanently 0
    // while the prose promised "bunker splash" coaching (sscc-1).
    const roughShots = shots.filter((s) => s.lie_before.includes('rough'));
    const bunkerShots = shots.filter((s) => s.lie_before === 'sand');
    const roughPct = (roughShots.length / shots.length) * 100;
    const bunkerPct = (bunkerShots.length / shots.length) * 100;

    return {
      source_insight_ids: [],
      signals: {
        attempts: shots.length,
        on_green: onGreen.length,
        missed_green: missed.length,
        avg_proximity: averageLeaveFt,
        rough_pct: roughPct,
        bunker_pct: bunkerPct,
      },
    };
  },

  compose(match: CompositeMatch): CompositeContent {
    const attempts = Number(match.signals.attempts ?? 0);
    const onGreen = Number(match.signals.on_green ?? 0);
    const missed = Number(match.signals.missed_green ?? 0);
    const avgProximity = Number(match.signals.avg_proximity ?? 0);
    // 15.2 must not print as the 15 ft it is said to be longer than.
    const leaveDisplay = avgProximity.toFixed(avgProximity < TARGET_LEAVE_FT + 1 ? 1 : 0);
    const roughPct = Math.round(Number(match.signals.rough_pct ?? 0));
    const bunkerPct = Math.round(Number(match.signals.bunker_pct ?? 0));
    const dominant =
      roughPct > bunkerPct ? `${roughPct}% from rough` : `${bunkerPct}% from bunker`;
    const missedClause = missed === 0 ? 'None missed the green.' : `The other ${missed} missed the green.`;
    // Own magnitude (sscc-2): (avg leave − our 15 ft target) / 10 ft, bounded to 1.5 so
    // a single bad day can't mint a wild cascade number. This is a ROUGH
    // ESTIMATE — a leave-distance coefficient, not a measured stroke loss —
    // and ships tagged as one so no surface presents it as strokes gained.
    const FT_PER_STROKE = 10;
    const ownStrokesImpact = Math.min(
      Math.max(0, (avgProximity - TARGET_LEAVE_FT) / FT_PER_STROKE),
      1.5,
    );
    return {
      ...inBothVoices((v) => ({
        title: 'Rough and sand recoveries are leaving long putts',
        content:
          `${v.Player} hit ${attempts} short-game shots from rough or bunker (${dominant}), ` +
          `and the ${onGreen} that finished on the green left ${leaveDisplay} ft on average, ` +
          `longer than the ${TARGET_LEAVE_FT} ft practice target. ${missedClause} ` +
          `Whether these were short-sided misses is not recorded: check pin position and ` +
          `miss side on the next few rounds before treating this as a short-side pattern. ` +
          `Recommended: recovery reps from rough and sand to a 10-ft circle. The ` +
          `measurable target is leave distance.`,
      })),
      signature: 'short_side_scrambling_chain',
      evidence: {
        metric: 'recovery_proximity_rough_sand',
        metric_label: 'Rough/sand recovery leave',
        unit: 'feet',
        your_value: avgProximity,
        your_value_display: `${leaveDisplay} ft avg`,
        comparison_value: TARGET_LEAVE_FT,
        comparison_label: `Practice target: ${TARGET_LEAVE_FT} ft or closer`,
        comparison_source: 'absolute_target',
        sample_n: onGreen,
        window_days: 90,
        window_start: '',
        window_end: '',
        strokes_impact: ownStrokesImpact,
        strokes_impact_method: 'rough_estimate',
        confidence: onGreen >= 20 ? 0.75 : 0.6,
        confidence_factors: {
          sample_adequacy: Math.min(onGreen / 20, 1),
          recency: 1.0,
          variance: 0.5,
        },
      },
    };
  },
};

export default rule;
