/**
 * v3 PuttDistanceGenerator — first concrete BaseGenerator (W21).
 *
 * Emits a putts-made-by-distance insight for the bucket whose v3
 * metric_id this instance is configured for. One bucket = one
 * generator instance; orchestrator instantiates 3 (per the 3 buckets
 * that align cleanly with cache columns + standing data).
 *
 * Reads from golf_player_stats_cache (the same per-bucket make-%
 * columns W11's RPC reads). For the future generators that need raw
 * shot-level data, a shot-source helper lands alongside them.
 *
 * Master plan Part V.5 → v3 metric_ids covered:
 *   putts_made_3_5ft_pct
 *   putts_made_5_10ft_pct
 *   putts_made_10_15ft_pct
 *   putts_made_15_25ft_pct   (lag — maps to cache putt_make_pct_15_25ft)
 *   putts_made_25_plus_ft_pct (lag — maps to cache putt_make_pct_25_plus_ft)
 *
 * NOTE: the lag metrics now read the EXACT canonical cache bands
 * putt_make_pct_15_25ft / putt_make_pct_25_plus_ft (computed by
 * update_player_putt_make_pct from shot-level putt distances; the standing RPC
 * binds the same columns — migration 20260606180000). The earlier ~5ft-offset
 * 15_20/20_plus approximation is gone. Lag is the domain's #1 3-putt driver.
 */

import { createAdminClient } from '@/lib/supabase/admin';
import { fromUntyped } from '@/lib/supabase/untyped';
import { BaseGenerator } from '@/lib/coachhelm/v3/engine/generator-base';
import { inBothVoices, type Voice } from '@/lib/coachhelm/v3/engine/coach-voice';
import type {
  ComposedContent,
  GeneratorAggregate,
  InsightCategory,
  InsightPriority,
  MetricId,
} from '@/lib/coachhelm/v3/engine/types';
import { METRIC_RENDER_CONFIG } from '@/lib/coachhelm/v3/standing/metric-config';
import {
  cohortAnchorLabel,
  cohortAnchorSource,
  type CohortGender,
} from '@/lib/coachhelm/v3/counterfactual/cohort-baselines';
import { loadPlayerCohort } from '@/lib/coachhelm/v3/counterfactual/player-cohort-loader';
import { attemptGate, lifetimeSpanDays, dataThroughSuffix, ATTEMPT_FLOOR } from '@/lib/coachhelm/v3/engine/window-honesty';
import { loadStandingForMetric } from '@/lib/coachhelm/v3/standing/loader';
import { measuredStrokesImpact } from '@/lib/coachhelm/v3/counterfactual/measured-impact';
import { wilsonInterval } from '@/lib/coachhelm/v3/stats/interval';
import { TOUR_STANDARDS, tourFor, type TourPuttBand } from '@/lib/golf/benchmarks/tour';

type PuttBucketKey = '3_5ft' | '5_10ft' | '10_15ft' | '15_25ft' | '25_plus_ft';

const BUCKET_TO_METRIC_ID: Record<PuttBucketKey, MetricId> = {
  '3_5ft':    'putts_made_3_5ft_pct',
  '5_10ft':   'putts_made_5_10ft_pct',
  '10_15ft':  'putts_made_10_15ft_pct',
  '15_25ft':  'putts_made_15_25ft_pct',
  '25_plus_ft':'putts_made_25_plus_ft_pct',
};

// Buckets map to the true-band cache columns. The standing RPC uses the SAME
// mapping so generator + standing agree, and both align with the
// golf_pga_standards bands (15-25, 25+). The 15_25ft / 25_plus_ft columns are
// populated by update_player_putt_make_pct() (migration 20260606160000); the
// legacy 15_20 / 20_plus columns remain for the v2/fingerprint literal-band UI.
const BUCKET_TO_CACHE_COLUMN: Record<PuttBucketKey, string> = {
  '3_5ft':    'putt_make_pct_3_5ft',
  '5_10ft':   'putt_make_pct_5_10ft',
  '10_15ft':  'putt_make_pct_10_15ft',
  '15_25ft':  'putt_make_pct_15_25ft',
  '25_plus_ft':'putt_make_pct_25_plus_ft',
};

const BUCKET_TO_ATTEMPTS_COLUMN: Record<PuttBucketKey, string> = {
  '3_5ft':    'putt_attempts_3_5ft',
  '5_10ft':   'putt_attempts_5_10ft',
  '10_15ft':  'putt_attempts_10_15ft',
  '15_25ft':  'putt_attempts_15_25ft',
  '25_plus_ft':'putt_attempts_25_plus_ft',
};

const BUCKET_LABEL: Record<PuttBucketKey, string> = {
  '3_5ft':    '3-5 ft',
  '5_10ft':   '5-10 ft',
  '10_15ft':  '10-15 ft',
  '15_25ft':  '15-25 ft',
  '25_plus_ft':'25+ ft',
};

const BUCKET_TO_TOUR_BAND: Record<PuttBucketKey, TourPuttBand> = {
  '3_5ft': '3_5',
  '5_10ft': '5_10',
  '10_15ft': '10_15',
  '15_25ft': '15_25',
  '25_plus_ft': '25_plus',
};

/**
 * The Tour's make % for a band, from the player's own tour. The sentence, the
 * cost and the card's bar all use this one value (CH-C31).
 */
function tourMakePct(bucket: PuttBucketKey, gender: CohortGender): number {
  return TOUR_STANDARDS[tourFor(gender)].putts[BUCKET_TO_TOUR_BAND[bucket]];
}

/** Which putting band each bucket belongs to — drives the synthesized action.
 *  'makeable' = a putt you should hole (3-15 ft); 'lag' = speed/approach-driven. */
const BUCKET_BAND_CLASS: Record<PuttBucketKey, 'makeable' | 'lag'> = {
  '3_5ft': 'makeable',
  '5_10ft': 'makeable',
  '10_15ft': 'makeable',
  '15_25ft': 'lag',
  '25_plus_ft': 'lag',
};

/** A makeable band is "well below" Tour when this many points short, and is ranked above a smaller gap. */
const MAKEABLE_BIG_GAP_PP = 15;

interface PuttDistanceAggregate extends GeneratorAggregate {
  bucket: PuttBucketKey;
  /** Cache value the generator read. May be 0..1 fraction or 0..100 pct. */
  rawValue: number;
  rounds_played: number;
  /** Team gender used to select the per-gender comparison anchor. */
  cohort_gender: CohortGender;
  /** Putts attempted in THIS band (cache putt_attempts_*). Drives sample_n + gate. */
  attempts: number;
  /** True lifetime span in days (first→last round); null when unknown. */
  spanDays: number | null;
  last_round_date: string | null;
  /**
   * The player's OWN putts per round in this band: band attempts over the
   * cache's rounds_played (the same completed, scored rounds the band
   * attempts are counted from). The base reads this name to size the
   * counterfactual (DC-ATTEMPT-1); without it every putt projection fell back
   * to a fixed "typical attempts" constant that overstated 3-5 ft about 2×
   * (audit defect 7). Optional only for hand-built aggregates in tests.
   */
  attempts_per_round?: number;
  /** Measured strokes/round to the counterfactual target (see aggregate()). */
  strokes_impact?: number;
}

export class PuttDistanceGenerator extends BaseGenerator<PuttDistanceAggregate> {
  readonly name = 'PuttDistanceGenerator';
  readonly insightType = 'putt_distance';
  readonly category: InsightCategory = 'putting';
  readonly minSampleN = 5; // putts attempted in the band (sampleN = band attempts)

  readonly metricId: MetricId;
  readonly bucket: PuttBucketKey;

  constructor(playerId: string, bucket: PuttBucketKey) {
    super(playerId);
    this.bucket = bucket;
    this.metricId = BUCKET_TO_METRIC_ID[bucket];
  }

  protected override signatureScope(): string {
    return `putt_distance:${this.bucket}`;
  }

  async aggregate(): Promise<PuttDistanceAggregate | null> {
    const supabase = createAdminClient();
    const col = BUCKET_TO_CACHE_COLUMN[this.bucket];
    const attCol = BUCKET_TO_ATTEMPTS_COLUMN[this.bucket];
    const { data, error } = await fromUntyped(supabase, 'golf_player_stats_cache')
      .select(`player_id, rounds_played, first_round_date, last_round_date, ${col}, ${attCol}`)
      .eq('player_id', this.playerId)
      .maybeSingle() as {
        data: Record<string, number | string | null> | null;
        error: { message: string } | null;
      };

    if (error) throw new Error(`putt-distance aggregate query failed: ${error.message}`);
    if (!data) return null;

    const raw = data[col];
    if (raw === null || raw === undefined) return null;

    const playerValue = Number(raw);
    const normalized = playerValue <= 1 ? playerValue * 100 : playerValue;
    const roundsPlayed = (data.rounds_played as number | null) ?? 0;
    const attempts = Number(data[attCol] ?? 0);
    const spanDays = lifetimeSpanDays(
      data.first_round_date as string | null,
      data.last_round_date as string | null,
    );

    // Sample-size gate is on band ATTEMPTS — a make-% over <8 putts in the band
    // is noise (a 0%/100% artifact), so suppress rather than ship it.
    if (attempts < ATTEMPT_FLOOR) return null;

    const cohort = await loadPlayerCohort(this.playerId);
    const attemptsPerRound = roundsPlayed > 0 ? attempts / roundsPlayed : 0;

    // Measured impact on the SAME target the counterfactual gaps to (the
    // team's Tour make %, Q-88) and the SAME attempt rate, so
    // the ranked strokes_impact and the card's projection agree. It is written
    // even when the projection is below the 0.3-stroke display floor: the
    // "Closing this gap" line stays suppressed, but the row ranks on strokes
    // instead of on the priority floor (audit defect 1).
    const standing = await loadStandingForMetric(this.playerId, this.metricId).catch(() => null);
    const cfgDirection = METRIC_RENDER_CONFIG[this.metricId]?.direction ?? 'higher_better';
    const strokesImpact = measuredStrokesImpact({
      metric_id: this.metricId,
      direction: cfgDirection,
      player_value: normalized,
      pga_value: standing?.pga_value ?? tourMakePct(this.bucket, cohort.gender),
      cohort_gender: cohort.gender,
      player_30d_scoring_avg: null,
      player_attempts_per_round: attemptsPerRound,
    });

    return {
      sampleN: attempts,
      playerValue: normalized,
      bucket: this.bucket,
      rawValue: playerValue,
      rounds_played: roundsPlayed,
      cohort_gender: cohort.gender,
      attempts,
      spanDays,
      last_round_date: (data.last_round_date as string | null) ?? null,
      attempts_per_round: attemptsPerRound,
      strokes_impact: strokesImpact,
    };
  }

  composeContent(agg: PuttDistanceAggregate): ComposedContent {
    const cfg = METRIC_RENDER_CONFIG[this.metricId];
    const valueDisp = `${Math.round(agg.playerValue)}%`;
    const label = BUCKET_LABEL[agg.bucket];
    // The team's Tour make % (Q-88): LPGA for a women's team, PGA otherwise.
    const pgaValue = tourMakePct(agg.bucket, agg.cohort_gender);
    const anchorLabel = cohortAnchorLabel(agg.cohort_gender, 'make %');

    const signature = `putt_distance:${agg.bucket}`;
    const bandClass = BUCKET_BAND_CLASS[agg.bucket];
    // Positive = below the Tour. Worked out from the two whole numbers the sentence prints, so a reader who subtracts them
    // gets the same answer (CH-C60).
    const gapPp = Math.round(pgaValue) - Math.round(agg.playerValue);
    const gate = attemptGate(agg.attempts);
    // 95% interval on the band rate (audit row 24): an 8-12 putt band moves
    // 8-12 points on a single putt, so the number never ships bare.
    const makeCi = wilsonInterval(Math.round((agg.playerValue / 100) * agg.attempts), agg.attempts);
    // F-0070: the rate once, its likely range once and the Tour figure once, as a whole number (the card's gauge says the
    // same "Tour 62%"). The window, the attempts and the range share one bracket.
    const aside = [
      agg.spanDays && agg.spanDays > 0 ? `${agg.spanDays} days` : null,
      gate.report ? gate.disclosure.trim().slice(1, -1) : null,
      gate.report ? `likely ${Math.round(makeCi.low)}–${Math.round(makeCi.high)}%` : null,
    ].filter(Boolean);
    const base = (v: Voice) =>
      `${v.Player} ${v.pick('make', 'makes')} ${valueDisp} of putts from ${label} over ${v.your} last ${agg.rounds_played} rounds` +
      `${aside.length ? ` (${aside.join(', ')})` : ''}; ` +
      `${agg.cohort_gender === 'womens' ? 'LPGA' : 'PGA'} Tour players make ${pgaValue.toFixed(0)}%.`;

    let verdict: (v: Voice) => string;
    let composedPriority: InsightPriority;
    if (gapPp <= 0) {
      verdict = (v) => ` ${v.Youre} at or above the Tour rate here, a strength, leave it alone.`;
      composedPriority = 'low';
    } else if (bandClass === 'makeable') {
      // Each range is written on its own, so none may call itself the player's biggest: that let one player hold two
      // "highest-leverage" ranges (CH-C60). The order of the reads says which one comes first.
      const lead = gapPp >= MAKEABLE_BIG_GAP_PP ? 'Worth regular practice:' : 'Worth tightening:';
      verdict = (v) =>
        ` ${lead} ${label} is makeable distance and ${v.youre} ${gapPp} ${gapPp === 1 ? 'point' : 'points'} below Tour. ` +
        `The fix is a gate drill (two tees a ball-width apart) plus a daily short-putt ladder: ` +
        `pure-strike reps, not green-reading.`;
      composedPriority = gapPp >= MAKEABLE_BIG_GAP_PP ? 'medium' : 'low';
    } else {
      // Lag band: a low make% here is speed + how far the approach/chip left you,
      // not stroke mechanics (matches the shot-drivers lag attribution).
      verdict = (v) =>
        ` From ${label} make% is mostly lag: the driver is speed control and how far ${v.your} ` +
        `approach/chip leaves ${v.them}, not ${v.your} stroke. ${v.pick('Work', 'Have them work')} distance-control lags to a 3-ft ` +
        `circle and tighter approach proximity. ${v.pick("Don't drill the stroke.", "Don't have them drill the stroke.")}`;
      composedPriority = 'low';
    }

    // NUM-12: always date the window, since this text is frozen at generation.
    const copy = inBothVoices((v) => ({
      title: `${label} putting: ${valueDisp}`,
      content: base(v) + verdict(v) + dataThroughSuffix(agg.last_round_date),
    }));

    return {
      ...copy,
      // Composed from the band's anchor-relative gap; Phase A's
      // leveragePriorityFloor can still upgrade from the counterfactual leverage.
      priority: composedPriority,
      signature,
      evidence: {
        metric: this.metricId,
        metric_label: cfg?.display_label ?? `Putts Made ${label}`,
        unit: 'percent',
        your_value: agg.playerValue,
        your_value_display: valueDisp,
        // Real anchor make % (gen-putt-distance-1) — was hard-coded 0.
        comparison_value: pgaValue,
        comparison_label: anchorLabel,
        comparison_source: cohortAnchorSource(agg.cohort_gender),
        sample_n: agg.attempts,
        window_days: agg.spanDays ?? 0,
        window_start: '',
        // The newest contributing round. This was hardcoded '' while the same
        // `agg.last_round_date` was being rendered into the prose by
        // `staleDataSuffix` — the date was on the aggregate and in the
        // sentence, but never in the field a consumer can read. Measured
        // 2026-08-18: of 287 active insights from the five generators that
        // disclose staleness, only course_management's 47 carried a
        // window_end; the other 240 were blank, 195 of them WITH a "Data
        // through <date>" sentence built from this very value.
        //
        // `window_start` stays '' deliberately: this aggregate does not carry
        // a first_round_date, and inventing one would be worse than an honest
        // blank. `window_days` above is already the true span via
        // lifetimeSpanDays().
        window_end: agg.last_round_date ?? '',
        // Measured per-round impact (aggregate()); the base overwrites it with
        // the identical counterfactual value when that projection renders.
        // `?? 0`: hand-built aggregates in older callers carry no impact.
        strokes_impact: agg.strokes_impact ?? 0,
        strokes_impact_method: 'peer_delta',
        confidence: 0,
        confidence_factors: {
          sample_adequacy: Math.min(agg.attempts / 30, 1),
          recency: 1.0,
          variance: 0.5,
        },
        detail: {
          band_attempts: agg.attempts,
          rounds_played: agg.rounds_played,
          attempts_per_round: agg.attempts_per_round != null ? Math.round(agg.attempts_per_round * 100) / 100 : null,
          make_ci_low: Math.round(makeCi.low * 10) / 10,
          make_ci_high: Math.round(makeCi.high * 10) / 10,
          lifetime_span_days: agg.spanDays,
        },
      },
    };
  }
}
