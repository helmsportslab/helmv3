/**
 * v3 CourseMgmtGenerator (W23).
 *
 * Two variants, each one instance:
 *   - 'penalty'    — penalty_rate_per_round from cache.penalty_strokes_per_round
 *   - 'big_number' — double-bogey-or-worse rate, computed from cache hole counts
 *                    (matches the formula in W11's refresh_player_standing RPC).
 *
 * Both variants have v3 standing data populated by W11, and lower-better
 * counterfactual factors in W17's lookup (penalty: 1.5 strokes/penalty;
 * big_number: 0.18 strokes/pp).
 *
 * C3: the cache scalars (penalty_rate / big_number_rate) only RESTATE a number.
 * To make the cards actionable we join golf_holes via the Phase C0 diagnosis
 * helper and decompose the double-or-worse holes by PROXIMATE CAUSE (penalty vs
 * 3-putt vs missed-GIR-no-scramble) and surface the per-hole-number average-to-
 * par leaders ("worst holes"). The cache scalar stays the headline value; these
 * aggregations only fuel the cause-naming + worst-holes prose.
 */

import { createAdminClient } from '@/lib/supabase/admin';
import { BaseGenerator } from '@/lib/coachhelm/v3/engine/generator-base';
import { printedGap } from '@/lib/coachhelm/v3/engine/weakness-gate';
import { inBothVoices, type Voice } from '@/lib/coachhelm/v3/engine/coach-voice';
import { loadPlayerCohort } from '@/lib/coachhelm/v3/counterfactual/player-cohort-loader';
import { TOUR_STANDARDS, tourFor } from '@/lib/golf/benchmarks/tour';
import { loadCompletedHoles, LIFETIME_WINDOW_DAYS, proximateCause } from '@/lib/coachhelm/v3/engine/hole-diagnosis';
import { lifetimeSpanDays, staleDataSuffix } from '@/lib/coachhelm/v3/engine/window-honesty';
import type {
  ComposedContent,
  GeneratorAggregate,
  InsightCategory,
  InsightPriority,
  MetricId,
} from '@/lib/coachhelm/v3/engine/types';

export type CourseMgmtVariant = 'penalty' | 'big_number';

const VARIANT_TO_METRIC_ID: Record<CourseMgmtVariant, MetricId> = {
  penalty: 'penalty_rate_per_round',
  big_number: 'big_number_rate',
};

interface CourseMgmtAggregate extends GeneratorAggregate {
  variant: CourseMgmtVariant;
  /** Convenience: same as playerValue, named for downstream clarity. */
  metric_value: number;
  rounds_played: number;
  /**
   * The baseline the priority, the prose and the comparison tick all use: the
   * team's Tour value for this metric (Q-88, "change it all to PGA"): the PGA
   * Tour for a men's or unknown team, the LPGA Tour for a women's team, from
   * `TOUR_STANDARDS` (golf_pga_standards). Never a college or cohort average.
   * One anchor for all three keeps a card from being HIGH against one baseline
   * while its sentence cites another (cm-1).
   */
  anchor_value: number;
  /** "PGA Tour" or "LPGA Tour". */
  anchor_label: string;
  /** Of this player's double-plus holes, the % whose proximate cause was a penalty. */
  cause_penalty_pct: number;
  /** % whose proximate cause was a missed GIR with no scramble. */
  cause_missed_gir_pct: number;
  /** % whose proximate cause was a 3-putt (or worse). */
  cause_three_putt_pct: number;
  /** Top per-hole-number average-to-par offenders (n>=3 plays), worst first. */
  /**
   * Highest avg-to-par SPECIFIC holes, identified by (course_id, hole_number)
   * — never by hole number alone, which is only an ordinal position and used
   * to merge hole 7 at every course the player has seen into one "hole 7"
   * (addendum §6.3). `course_name` is display metadata.
   */
  worst_holes: Array<{
    course_id: string;
    course_name: string | null;
    hole_number: number;
    avg_to_par: number;
    n: number;
  }>;
  /** Rounds logged without a course_id — their holes cannot join a
   *  specific-hole ranking, so they are left out and the ROUND count is
   *  stated (a coach thinks in rounds; the hole count for a lifetime window
   *  runs into the thousands and reads as noise). */
  worst_holes_excluded_rounds: number;
  /** Honest lifetime span of the cache data (regrade VAL-P2). */
  spanDays: number | null;
  first_round_date: string | null;
  last_round_date: string | null;
}

export class CourseMgmtGenerator extends BaseGenerator<CourseMgmtAggregate> {
  readonly name = 'CourseMgmtGenerator';
  readonly insightType = 'course_management';
  readonly category: InsightCategory = 'course_management';
  readonly minSampleN = 5;

  readonly metricId: MetricId;
  readonly variant: CourseMgmtVariant;

  constructor(playerId: string, variant: CourseMgmtVariant) {
    super(playerId);
    this.variant = variant;
    this.metricId = VARIANT_TO_METRIC_ID[variant];
  }

  protected override signatureScope(): string {
    return this.variant === 'penalty'
      ? 'course_management:penalty_rate'
      : 'course_management:big_number';
  }

  async aggregate(): Promise<CourseMgmtAggregate | null> {
    const supabase = createAdminClient();
    const { data, error } = await supabase
      .from('golf_player_stats_cache')
      .select(
        'rounds_played, penalty_strokes_per_round, eagles, birdies, pars, bogeys, double_bogeys, triple_plus, first_round_date, last_round_date',
      )
      .eq('player_id', this.playerId)
      .maybeSingle();
    if (error) throw new Error(`course-mgmt aggregate query failed: ${error.message}`);
    if (!data) return null;
    const roundsPlayed = data.rounds_played ?? 0;

    let value: number | null = null;
    if (this.variant === 'penalty') {
      value = data.penalty_strokes_per_round !== null
        ? Number(data.penalty_strokes_per_round)
        : null;
    } else {
      // big_number_rate = 100 * (doubles + triples) / total_scored_holes
      const eagles = Number(data.eagles ?? 0);
      const birdies = Number(data.birdies ?? 0);
      const pars = Number(data.pars ?? 0);
      const bogeys = Number(data.bogeys ?? 0);
      const doubles = Number(data.double_bogeys ?? 0);
      const triples = Number(data.triple_plus ?? 0);
      const total = eagles + birdies + pars + bogeys + doubles + triples;
      if (total > 0) {
        value = (100 * (doubles + triples)) / total;
      }
    }
    if (value === null || !Number.isFinite(value)) return null;

    // C3: decompose the big numbers by proximate cause + find worst holes. The
    // cache scalar stays playerValue; this only fuels the cause-naming prose.
    // LIFETIME holes — the headline value is the lifetime cache scalar, so the
    // cause split must share its denominator (regrade VAL-P1/P2).
    const holes = await loadCompletedHoles(this.playerId, LIFETIME_WINDOW_DAYS);
    let penaltyN = 0, missedGirN = 0, threePuttN = 0, doublePlusN = 0;
    // Specific-hole identity is (course_id, hole_number). A round without a
    // course_id contributes to the cause split (which is per hole, not per
    // course-hole) but not to the ranking — a course NAME is not an identity
    // and is never used to fabricate one.
    const byCourseHole = new Map<
      string,
      { course_id: string; course_name: string | null; hole_number: number; sum: number; n: number }
    >();
    const excludedRounds = new Set<string>();
    for (const h of holes) {
      if (h.score === null) continue;
      const over = h.score - h.par;
      // Per course-hole avg-to-par for worst-holes (all holes, not just doubles).
      if (h.course_id) {
        const key = `${h.course_id}:${h.hole_number}`;
        const slot = byCourseHole.get(key) ?? {
          course_id: h.course_id,
          course_name: h.course_name,
          hole_number: h.hole_number,
          sum: 0,
          n: 0,
        };
        slot.sum += over;
        slot.n += 1;
        if (slot.course_name === null && h.course_name) slot.course_name = h.course_name;
        byCourseHole.set(key, slot);
      } else {
        excludedRounds.add(h.round_id);
      }
      // Proximate-cause split over double-plus holes only.
      if (over >= 2) {
        doublePlusN += 1;
        switch (proximateCause(h)) {
          case 'penalty': penaltyN += 1; break;
          case 'three_putt': threePuttN += 1; break;
          case 'missed_gir_no_scramble': missedGirN += 1; break;
          default: break;
        }
      }
    }
    const cpct = (k: number) => (doublePlusN > 0 ? (100 * k) / doublePlusN : 0);
    const worstHoles = Array.from(byCourseHole.values())
      .filter((v) => v.n >= 3)
      .map((v) => ({
        course_id: v.course_id,
        course_name: v.course_name,
        hole_number: v.hole_number,
        avg_to_par: v.sum / v.n,
        n: v.n,
      }))
      .sort(
        (a, b) =>
          b.avg_to_par - a.avg_to_par ||
          a.hole_number - b.hole_number ||
          a.course_id.localeCompare(b.course_id),
      )
      .slice(0, 2);

    // One anchor for the priority, the prose and the tick: the team's Tour
    // (Q-88). LPGA for a women's team, PGA otherwise.
    const playerCohort = await loadPlayerCohort(this.playerId);
    const tour = TOUR_STANDARDS[tourFor(playerCohort.gender)];
    const anchorValue = this.variant === 'penalty' ? tour.penaltiesPerRound : tour.bigNumbersPer100Holes;

    return {
      sampleN: roundsPlayed,
      playerValue: value,
      metric_value: value,
      variant: this.variant,
      rounds_played: roundsPlayed,
      anchor_value: anchorValue,
      anchor_label: tour.label,
      cause_penalty_pct: cpct(penaltyN),
      cause_missed_gir_pct: cpct(missedGirN),
      cause_three_putt_pct: cpct(threePuttN),
      spanDays: lifetimeSpanDays(
        (data as { first_round_date?: string | null }).first_round_date ?? null,
        (data as { last_round_date?: string | null }).last_round_date ?? null,
      ),
      first_round_date: (data as { first_round_date?: string | null }).first_round_date ?? null,
      last_round_date: (data as { last_round_date?: string | null }).last_round_date ?? null,
      worst_holes: worstHoles,
      worst_holes_excluded_rounds: excludedRounds.size,
    };
  }

  /**
   * Severity against the team's Tour value. `highMargin`/`medMargin` are the
   * over-anchor margins (in the metric's unit) at which the gap escalates; an
   * at/below-Tour player is `low`. The margins are the pre-cm-1 PGA thresholds
   * (penalties 0.6 high / 0.3 medium; big numbers 4% / 2%), not retuned.
   */
  private anchoredPriority(
    agg: CourseMgmtAggregate,
    medMargin: number,
    highMargin: number,
  ): InsightPriority {
    const over = agg.metric_value - agg.anchor_value; // lower_better: positive = worse than anchor
    if (over > highMargin) return 'high';
    if (over > medMargin) return 'medium';
    return 'low';
  }

  /**
   * Evidence comparison: the same Tour value the priority used, labelled with
   * the team's tour. No secondary tick: there is no college reference (Q-88).
   */
  private comparisonFields(
    agg: CourseMgmtAggregate,
  ): Pick<ComposedContent['evidence'], 'comparison_value' | 'comparison_label' | 'comparison_source'> {
    return { comparison_value: agg.anchor_value, comparison_label: `${agg.anchor_label} avg`, comparison_source: 'pga_baseline' };
  }

  composeContent(agg: CourseMgmtAggregate): ComposedContent {
    const r1 = (x: number) => (Math.round(x * 10) / 10).toString();
    // Specific holes are named with their course; hole number alone is an
    // ordinal, not an identity. Rounds without a course on file are left out
    // of the ranking and the coverage gap is stated.
    const excludedRounds = agg.worst_holes_excluded_rounds;
    const excludedNote =
      excludedRounds > 0
        ? ` (${excludedRounds} round${excludedRounds === 1 ? '' : 's'} without a course on file ` +
          `${excludedRounds === 1 ? 'is' : 'are'} not in this ranking)`
        : '';
    const worstClause = (v: Voice) =>
      agg.worst_holes.length > 0
        ? ` ${v.Your} highest-scoring holes: ` +
          agg.worst_holes
            .map(
              (w) =>
                `hole ${w.hole_number} at ${w.course_name ?? 'a course on file'} ` +
                `(+${w.avg_to_par.toFixed(1)}/play over ${w.n} plays)`,
            )
            .join(', ') +
          `${excludedNote}.`
        : '';
    // The course names worstClause quotes: proper nouns, so the coach-copy
    // gate does not read "Country Club" or "Pine Woods" as a club word.
    const names = agg.worst_holes.flatMap((w) => (w.course_name ? [w.course_name] : []));
    // Dominant proximate cause among the double-plus holes.
    type CauseKey = 'three_putt' | 'penalty' | 'missed_gir_no_scramble';
    const causes = ([
      { key: 'three_putt', pct: agg.cause_three_putt_pct, rank: 0 },
      { key: 'penalty', pct: agg.cause_penalty_pct, rank: 1 },
      { key: 'missed_gir_no_scramble', pct: agg.cause_missed_gir_pct, rank: 2 },
      // Deterministic tiebreak on a stable rank so equal shares don't flip the
      // named dominant cause across engines (mirrors the worst-holes tiebreak).
    ] satisfies Array<{ key: CauseKey; pct: number; rank: number }>).sort((a, b) => b.pct - a.pct || a.rank - b.rank);
    const top = causes[0];
    const CAUSE_LABEL: Record<CauseKey, (v: Voice) => string> = {
      three_putt: () => '3-putts',
      penalty: () => 'penalties',
      missed_gir_no_scramble: (v) => `missed greens ${v.you} couldn’t get up-and-down`,
    };
    const CAUSE_ACTION: Record<CauseKey, (v: Voice) => string> = {
      three_putt: () => 'lag-putt drills from 25+ ft are the fastest fix for these',
      penalty: (v) => `${v.pick('pick', 'have them pick')} a conservative line / bail-out target off the tee on these holes`,
      missed_gir_no_scramble: () => 'short-game reps from the typical miss-side will stop the bleed',
    };
    const causeClause = (v: Voice) =>
      top && top.pct > 0
        ? ` ${r1(top.pct)}% of ${v.your} double-or-worse holes trace to ${CAUSE_LABEL[top.key](v)}: ${CAUSE_ACTION[top.key](v)}.`
        : '';

    // Against the Tour value the card prints beside it: worse is a weakness,
    // better is a strength, level is neither and is not saved.
    const over = printedGap(agg.metric_value, agg.anchor_value, agg.variant === 'penalty' ? 'count' : 'percent');
    const framing = over > 0 ? 'leak' : over < 0 ? 'strength' : 'neutral';

    if (agg.variant === 'penalty') {
      const valueDisp = agg.metric_value.toFixed(1);
      const anchorClause = `The ${agg.anchor_label} averages ~${agg.anchor_value.toFixed(1)}`;
      return {
        ...inBothVoices((v) => framing === 'strength' ? {
          title: `Few penalty strokes: ${valueDisp} per round`,
          content:
            `Across all ${agg.rounds_played} rounds on file ${v.pick("you're", 'the player is')} averaging ` +
            `${valueDisp} penalty strokes per round, fewer than the ${agg.anchor_label}'s ~${agg.anchor_value.toFixed(1)}.` +
            staleDataSuffix(agg.last_round_date),
        } : {
          title: `Penalty strokes: ${valueDisp} per round`,
          content:
            `Across all ${agg.rounds_played} rounds on file ${v.pick("you're", 'the player is')} averaging ` +
            `${valueDisp} penalty strokes per round. ${anchorClause}.` +
            causeClause(v) + worstClause(v) +
            ` Every penalty avoided is worth ~1.5 strokes per round.` +
            staleDataSuffix(agg.last_round_date),
        }),
        framing,
        // >0.3 over the Tour is high, over it at all is medium, at/under low.
        priority: this.anchoredPriority(agg, 0, 0.3),
        signature: `course_management:penalty_rate`,
        names,
        evidence: {
          metric: this.metricId,
          metric_label: 'Penalties per Round',
          unit: 'count',
          your_value: agg.metric_value,
          your_value_display: valueDisp,
          ...this.comparisonFields(agg),
          sample_n: agg.rounds_played,
          // Honest lifetime span — this generator reads LIFETIME cache columns
          // (regrade VAL-P2: rows older than 90d sat inside the claimed window).
          // window_basis tells renderers the value is all-time: window_days is
          // only the first-to-last-round span, never the value's window.
          window_basis: 'lifetime',
          window_days: agg.spanDays ?? 0,
          window_start: agg.first_round_date ?? '',
          window_end: agg.last_round_date ?? '',
          strokes_impact: 0,
          strokes_impact_method: 'peer_delta',
          confidence: 0,
          confidence_factors: {
            sample_adequacy: Math.min(agg.rounds_played / 30, 1),
            recency: 1.0,
            variance: 0.5,
          },
        },
      };
    }

    // big_number variant
    const valueDisp = `${agg.metric_value.toFixed(1)}%`;
    const anchorClause = `The ${agg.anchor_label} is ~${agg.anchor_value.toFixed(1)}%`;
    return {
      ...inBothVoices((v) => framing === 'strength' ? {
        title: `Few double bogeys: ${valueDisp} of holes`,
        content:
          `Across all ${agg.rounds_played} rounds on file, ${valueDisp} of ${v.pick('holes', "the player's holes")} ` +
          `ended in double bogey or worse, fewer than the ${agg.anchor_label}'s ~${agg.anchor_value.toFixed(1)}%.` +
          staleDataSuffix(agg.last_round_date),
      } : {
        title: `Double bogey-or-worse rate: ${valueDisp}`,
        content:
          `Across all ${agg.rounds_played} rounds on file, ${valueDisp} of ${v.pick('holes', "the player's holes")} ` +
          `ended in double bogey or worse. ${anchorClause}.` +
          causeClause(v) + worstClause(v) + staleDataSuffix(agg.last_round_date),
      }),
      framing,
      // >2pp over the Tour is high, over it at all is medium, at/under low.
      priority: this.anchoredPriority(agg, 0, 2),
      signature: `course_management:big_number`,
      names,
      evidence: {
        metric: this.metricId,
        metric_label: 'Double Bogey-or-Worse Rate',
        unit: 'percent',
        your_value: agg.metric_value,
        your_value_display: valueDisp,
        ...this.comparisonFields(agg),
        sample_n: agg.rounds_played,
        window_basis: 'lifetime',
        window_days: agg.spanDays ?? 0,
        window_start: agg.first_round_date ?? '',
        window_end: agg.last_round_date ?? '',
        strokes_impact: 0,
        strokes_impact_method: 'peer_delta',
        confidence: 0,
        confidence_factors: {
          sample_adequacy: Math.min(agg.rounds_played / 30, 1),
          recency: 1.0,
          variance: 0.5,
        },
      },
    };
  }
}
