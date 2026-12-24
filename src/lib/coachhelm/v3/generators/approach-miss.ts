/**
 * v3 ApproachMissGenerator (P1b — reach-vs-dial-in redesign).
 *
 * 3-BUCKET CLUB MODEL (master plan Part V.1.5):
 *   Bucketed by APPROACH DISTANCE (50-125 / 125-175 / 175+ yards),
 *   NOT by club. The shot-tracking module captures `non_driver` as
 *   the only "iron" category — per-iron granularity does not exist.
 *
 * One instance per bucket. v3 metric IDs:
 *   approach_proximity_50_125ft
 *   approach_proximity_125_175ft
 *   approach_proximity_175_plus_ft
 *
 * WHAT THIS INSIGHT ANSWERS: how far from the hole do approaches from this band finish, beside the Tour's own figure
 * from the same distance, and is it reach or dial-in?
 *   1. DISTANCE LEFT (primary, feet): the average over every approach that counts, misses included. This is what the
 *      Tour's proximity figure measures, so the two are like for like (CH-C52).
 *   2. GREENS HIT (percent, secondary): a low rate is a REACH problem. No Tour figure is printed beside it: none is
 *      published by distance band, and the round 80 / 65 / 50 this read used to print had no source.
 *   3. DISTANCE LEFT WHEN THE GREEN IS HIT (feet, secondary): poor here with a healthy rate is a DIAL-IN problem.
 *
 * WHICH SHOTS COUNT: `readApproach` (src/lib/golf/leak-map-buckets.ts), the rule the Stats page and Ask use. It leaves out
 * lay-ups on par 5s and entries that cannot be right, and it reads each finish in its own unit (a miss is logged in yards,
 * a ball on the green in feet). The cost is worked out over the same shots. Tee shots on par 3s are their own family
 * (`insight-angles/approach-sg.ts`) and are not in here, though the standing's own average includes them.
 */

import { staleDataSuffix, ATTEMPT_FLOOR } from '@/lib/coachhelm/v3/engine/window-honesty';
import { wilsonInterval, rateIntervalText, type RateInterval } from '@/lib/coachhelm/v3/stats/interval';
import { approachStrokesLost, type PricedApproach } from '@/lib/coachhelm/v3/counterfactual/measured-impact';
import { loadLastRoundDate } from '@/lib/coachhelm/v3/engine/hole-diagnosis';
import { BaseGenerator } from '@/lib/coachhelm/v3/engine/generator-base';
import { inBothVoices, PLAYER_VOICE, type Voice } from '@/lib/coachhelm/v3/engine/coach-voice';
import { round } from '@/lib/golf/stat-formulas';
import { readApproach } from '@/lib/golf/leak-map-buckets';
import { tourValuesByMetric } from '@/lib/golf/benchmarks/tour';
import {
  cohortAnchorSource,
  type CohortGender,
} from '@/lib/coachhelm/v3/counterfactual/cohort-baselines';
import { loadPlayerCohort } from '@/lib/coachhelm/v3/counterfactual/player-cohort-loader';
import {
  loadApproachShots,
  approachFoundGreen,
  bucketApproachDistance,
  type ApproachBucket,
  type ApproachShot,
} from '@/lib/coachhelm/v3/engine/shot-source';
import type {
  ComposedContent,
  GeneratorAggregate,
  InsightCategory,
  MetricId,
} from '@/lib/coachhelm/v3/engine/types';
import {
  dominantAxis,
  approachAxisReading,
  axisReadingToText,
  classifyMiss,
  type ApproachAxis,
  type AxisReading,
  type AxisTally,
} from '@/lib/coachhelm/v3/engine/diagnosis';
import type { Diagnosis } from '@/lib/coachhelm/core/insights/types';

const BUCKET_TO_METRIC_ID: Record<ApproachBucket, MetricId> = {
  '50_125ft':      'approach_proximity_50_125ft',
  '125_175ft':     'approach_proximity_125_175ft',
  '175_plus_ft':   'approach_proximity_175_plus_ft',
};

/** Exported so any other surface reading an `ApproachBucket` (e.g. the A7
 *  distance-profile view model) shows the same YARD label this generator
 *  does — the bucket keys carry a legacy `ft` suffix, but the distance
 *  they bucket is always yards (see the module doc comment above). */
export const BUCKET_LABEL: Record<ApproachBucket, string> = {
  '50_125ft':    '50-125 yd',
  '125_175ft':   '125-175 yd',
  '175_plus_ft': '175+ yd',
};

/*
 * The Tour's proximity figure covers EVERY approach from the range, misses included. It belongs beside this read's
 * all-shot distance left, and never beside `proximity_when_hit_feet`, which is averaged over balls on the green only:
 * that pairing once told coaches their players out-dial the Tour from 175+ yd (26 ft against "Tour 45 ft", 2026-08-16).
 */

/** Need at least this many GREENS HIT in the band before reporting a proximity —
 *  an average over one or two greens is noise. */
const MIN_GREENS_FOR_PROXIMITY = 3;

/**
 * Slice 5b (`01` row 3): approach bands leave out every approach from the tee
 * (par-3 tee shots, recorded as `shot_type='approach'` with
 * `lie_before='tee'`); par-3 tee shots are their own family
 * (`insight-angles/approach-sg.ts`). Pure.
 */
export function bandApproachShots(shots: readonly ApproachShot[]): ApproachShot[] {
  return shots.filter((s) => (s.lie_before ?? '').toLowerCase() !== 'tee');
}

/** Did the approach find the green? Result is the canonical signal; lie_after is a
 *  corroborating fallback for older rows where only the lie was recorded.
 *  Exported (additive — same behavior, just visible) so
 *  `context/adapters/shot-source-adapter.test.ts` can reuse the exact
 *  predicate instead of forking a copy that could drift from this one. */
export function reachedGreen(s: ApproachShot): boolean {
  return approachFoundGreen(s);
}

/** One approach that counts, with its finish in feet. */
export interface CountedApproach {
  shot: ApproachShot;
  fromYards: number;
  leftFeet: number;
  onGreen: boolean;
}

/** The approaches of a band that count (lay-ups and impossible entries out), and how many lay-ups were left out. */
export function countedApproaches(shots: readonly ApproachShot[]): { counted: CountedApproach[]; layups: number } {
  const counted: CountedApproach[] = [];
  let layups = 0;
  for (const shot of shots) {
    const reading = readApproach({
      distance_to_hole_before: Number(shot.distance_to_hole_before),
      distance_unit_before: shot.distance_unit_before,
      distance_to_hole_after: Number(shot.distance_to_hole_after),
      distance_unit_after: shot.distance_unit_after,
      result: shot.result,
      lie_after: shot.lie_after,
      par: shot.par,
    });
    if (reading.kind === 'layup') layups += 1;
    if (reading.kind !== 'counts') continue;
    counted.push({ shot, fromYards: reading.fromYards, leftFeet: reading.leftFeet, onGreen: reading.onGreen });
  }
  return { counted, layups };
}

/* ───────────────────────────────────────────────────────────────────────────
 * Par split — the 175+ band pools two different shots
 * ────────────────────────────────────────────────────────────────────────── */

export interface ParSplitSide {
  attempts: number;
  /** Green-hit % over this side's attempts; null when there are none. */
  greenHitPct: number | null;
}

export interface ParSplit {
  par4: ParSplitSide;
  par5: ParSplitSide;
  /** Attempts whose hole par is missing or is a par 3 — never folded into either side. */
  unknown: number;
}

/**
 * Split a bucket's attempts by the par of the hole they were played on.
 *
 * Measured 2026-08-18 over every 175+ yd approach from fairway or rough:
 * par 4 → 341 shots at 27.9% greens; par 5 → 1,094 shots at 15.8%. Par 5s are
 * 76% of the band and convert twelve points worse. The read hands this only the
 * shots that count, so clear lay-ups are already out; what is left on par 5s is
 * still a longer shot than a par 4's, which is why the split is worth saying.
 *
 * Par 3 counts as UNKNOWN, not as a side: an "approach" from 175+ on a par 3
 * is the tee shot, a different shot again.
 */
export function parSplit(shots: ApproachShot[]): ParSplit {
  const tally = (par: number) => {
    const side = shots.filter((s) => s.par === par);
    if (side.length === 0) return { attempts: 0, greenHitPct: null };
    const greens = side.filter(reachedGreen).length;
    return { attempts: side.length, greenHitPct: round((100 * greens) / side.length, 1) };
  };
  const par4 = tally(4);
  const par5 = tally(5);
  return { par4, par5, unknown: shots.length - par4.attempts - par5.attempts };
}

/** One side must hold this much of the band before the mix is worth reporting. */
const PAR_MIX_DOMINANT_SHARE = 0.6;
/** And the minority side needs at least this many attempts to state a rate. */
const PAR_MIX_MIN_MINORITY = 5;

/**
 * A sentence naming the split, or null when there is nothing to say.
 *
 * Deliberately does NOT infer intent. A par-5 second shot from 175 can be a
 * genuine go-for-it and nothing in the data says which it was, so this reports
 * the composition and the par-4 rate — the one taken while actually hunting a
 * green — and lets the coach read it.
 */
export function parMixSentence(split: ParSplit, v: Voice = PLAYER_VOICE): string | null {
  const known = split.par4.attempts + split.par5.attempts;
  if (known === 0) return null;
  if (split.par4.attempts < PAR_MIX_MIN_MINORITY || split.par5.attempts < PAR_MIX_MIN_MINORITY) {
    return null;
  }

  const par5Share = split.par5.attempts / known;
  const par4Share = split.par4.attempts / known;
  if (par5Share < PAR_MIX_DOMINANT_SHARE && par4Share < PAR_MIX_DOMINANT_SHARE) return null;

  if (par5Share >= PAR_MIX_DOMINANT_SHARE) {
    return (
      ` ${(par5Share * 100).toFixed(0)}% of these (${split.par5.attempts} of ${known}) were second shots on par 5s.` +
      ` On par 4s ${v.you} found the green ${split.par4.greenHitPct?.toFixed(0)}%` +
      ` of the time over ${split.par4.attempts} approaches.`
    );
  }

  return (
    ` ${(par4Share * 100).toFixed(0)}% of these (${split.par4.attempts} of ${known}) were par-4 approaches,` +
    ` where ${v.you} found the green ${split.par4.greenHitPct?.toFixed(0)}% of the time;` +
    ` the ${split.par5.attempts} par-5 second shots converted ${split.par5.greenHitPct?.toFixed(0)}%.`
  );
}

interface ApproachMissAggregate extends GeneratorAggregate {
  /** Newest cache round date — feeds the staleness disclosure. */
  last_round_date: string | null;
  bucket: ApproachBucket;
  /** Approaches that count (lay-ups and impossible entries out). */
  attempts: number;
  /** Par-5 lay-ups left out of every number here. */
  layups_left_out: number;
  /** Average distance left in feet over every counted approach, misses included. */
  distance_left_feet: number;
  /** Standard error of `distance_left_feet`; null under two approaches. */
  distance_left_se: number | null;
  green_hit_n: number;
  green_hit_pct: number;
  /** Avg proximity in FEET over green-finding shots only; null when too few greens hit. */
  proximity_when_hit_feet: number | null;
  penalty_rate_pct: number;
  /** Short(neg)/long(pos) tally over off-green misses in this bucket. */
  miss_short_long: AxisTally;
  /** Left(neg)/right(pos) tally over off-green misses in this bucket. */
  miss_left_right: AxisTally;
  /** Team gender used to select the per-gender comparison anchor. */
  cohort_gender: CohortGender;
  /** Attempts in this bucket per distinct round — used for CF attempt-rate sizing. */
  attempts_per_round: number;
  /** Par-4 vs par-5 composition of the band. See parSplit(). */
  par_split: ParSplit;
  /** 95% Wilson interval on green_hit_pct (percent points). */
  green_hit_ci: RateInterval;
  /** Measured strokes/round lost from this band (see impactFor()). */
  strokes_impact: number;
  /** Inputs behind strokes_impact, published in evidence.detail. */
  impact: ApproachImpact;
}

/** How an approach band's strokes impact was sized: every input is published. */
export interface ApproachImpact {
  /** Rounds in the window with any recorded approach (the per-round denominator). */
  rounds_in_window: number;
  /** The approaches priced: the same ones the printed distance is averaged over. */
  attempts_counted: number;
  attempts_per_round: number;
  /** Mean strokes lost per approach against the Tour's expected strokes; negative means gained. */
  strokes_lost_per_approach: number;
  distance_left_feet: number;
  tour_distance_left_feet: number;
}

/**
 * Measured per-round strokes a band costs:
 *
 *   attempts per round × mean strokes lost per approach
 *
 * - attempts per round: counted approaches over EVERY round in the window with a recorded approach, not only the rounds
 *   that happened to include this band.
 * - strokes lost: expected strokes from where the ball was, against where it finished (`approachStrokesLost`), over the
 *   same approaches the printed distance covers.
 * - nothing is claimed under the attempt floor, or when the printed distance is no longer than the Tour's: a player who
 *   finishes as close as the Tour has no gap here to price.
 */
export function impactFor(args: {
  counted: readonly CountedApproach[];
  roundsInWindow: number;
  distanceLeftFeet: number;
  tourFeet: number;
  metricId: MetricId;
}): ApproachImpact & { strokes_impact: number } {
  const { counted, roundsInWindow, distanceLeftFeet, tourFeet, metricId } = args;
  const perRound = roundsInWindow > 0 ? counted.length / roundsInWindow : 0;
  const priced: PricedApproach[] = counted.map((c) => ({
    lieBefore: c.shot.lie_before,
    fromYards: c.fromYards,
    lieAfter: c.shot.lie_after,
    leftFeet: c.leftFeet,
    onGreen: c.onGreen,
    isPenalty: !!c.shot.is_penalty,
  }));
  const cost = approachStrokesLost({ metricId, approaches: priced, attemptsPerRound: perRound });
  const behindTour = counted.length >= ATTEMPT_FLOOR && Math.round(distanceLeftFeet) > tourFeet;
  return {
    strokes_impact: behindTour ? round(cost.perRound, 3) : 0,
    rounds_in_window: roundsInWindow,
    attempts_counted: counted.length,
    attempts_per_round: round(perRound, 2),
    strokes_lost_per_approach: round(cost.perApproach, 3),
    distance_left_feet: round(distanceLeftFeet, 1),
    tour_distance_left_feet: tourFeet,
  };
}

/** The Tour's own average distance left for the band, every approach counted. */
function tourFeetFor(metricId: MetricId, gender: CohortGender): number {
  const feet = tourValuesByMetric(gender === 'womens' ? 'lpga' : 'pga')[metricId];
  if (feet == null) throw new Error(`no Tour distance for ${metricId}`);
  return feet;
}

export class ApproachMissGenerator extends BaseGenerator<ApproachMissAggregate> {
  readonly name = 'ApproachMissGenerator';
  readonly insightType = 'approach_miss';
  readonly category: InsightCategory = 'approach';
  /**
   * Attempts in the bucket. Same floor as the putt bands (ATTEMPT_FLOOR = 8):
   * a green-hit % over 5-7 approaches moves 12-20 points on one shot, so it is
   * not printed (audit row 25). Below the floor the run retracts the row.
   */
  readonly minSampleN = ATTEMPT_FLOOR;
  /** Reads the last 90 days ending today (root-cause scope, flag-on only). */
  protected override readonly rollingWindowDays = 90;
  protected override readonly requiresStanding = false;
  /**
   * ...but DO attach standing when the table has it.
   *
   * `requiresStanding: false` is right: the read prints the Tour's distance from the one copy of the Tour's numbers and
   * needs no standing row for it. It used to also mean "never load", which threw away a cohort position that already
   * existed (2026-08-18: 0 of 123 active reads carried one while 106 rows were on file).
   *
   * Attaching it also lights up the `if (standing)` branch in run(), which is
   * where the counterfactual and its `strokes_impact` are computed — the value
   * the signals feed now ranks on.
   */
  protected override readonly attachStandingWhenAvailable = true;

  /**
   * No counterfactual projection. The strokes on this read are measured over the player's own shots (`impactFor`), and a
   * per-foot projection on top would be a second, looser number for the same thing. `standing.player_value` and
   * `standing.pga_value` are both all-shot feet; they differ from this read's own feet only by season window and by the
   * par-3 tee shots the standing includes, so the standing block keeps its own Tour tick
   * (`standingTourComparable` stays at the base default).
   */
  protected override readonly counterfactualComparable = false;

  readonly metricId: MetricId;
  readonly bucket: ApproachBucket;

  constructor(playerId: string, bucket: ApproachBucket) {
    super(playerId);
    this.bucket = bucket;
    this.metricId = BUCKET_TO_METRIC_ID[bucket];
  }

  protected override signatureScope(): string {
    return `approach_miss:${this.bucket}`;
  }

  async aggregate(): Promise<ApproachMissAggregate | null> {
    const shots = bandApproachShots(await loadApproachShots(this.playerId));
    const inBand = shots.filter(
      (s) => bucketApproachDistance(s.distance_to_hole_before, s.distance_unit_before) === this.bucket,
    );
    // Every number below, the printed distance and the cost alike, is over these.
    const { counted, layups } = countedApproaches(inBand);
    if (counted.length === 0) return null;
    const inBucket = counted.map((c) => c.shot);

    const cohort = await loadPlayerCohort(this.playerId);
    // Women's teams get no approach read yet: whether to open one on the LPGA's distances is an owner question
    // (docs/clubhouse/PROGRESS.md, Q-88). Until it is answered, today's behavior stands.
    if (cohort.gender === 'womens') return null;
    const distinctRounds = new Set(inBucket.map((s) => s.round_id)).size;

    const n = counted.length;
    const distanceLeft = counted.reduce((a, c) => a + c.leftFeet, 0) / n;
    const distanceLeftSe =
      n > 1
        ? Math.sqrt(counted.reduce((a, c) => a + (c.leftFeet - distanceLeft) ** 2, 0) / (n - 1) / n)
        : null;

    const greens = counted.filter((c) => c.onGreen);
    const greenHitN = greens.length;
    // 1 dp to match the canonical pct() display contract (n > 0 by the early return above).
    const greenHitPct = round((100 * greenHitN) / n, 1);
    const proximityWhenHit =
      greenHitN >= MIN_GREENS_FOR_PROXIMITY ? greens.reduce((a, c) => a + c.leftFeet, 0) / greenHitN : null;

    const penaltyCount = inBucket.filter((s) => s.is_penalty).length;

    const sl: AxisTally = { negative: 0, positive: 0, neutral: 0 };
    const lr: AxisTally = { negative: 0, positive: 0, neutral: 0 };
    for (const s of inBucket) {
      if (reachedGreen(s)) continue; // only misses carry a meaningful miss_direction
      const c = classifyMiss(s.miss_direction);
      sl[c.sl] += 1;
      lr[c.lr] += 1;
    }

    const lastRoundDate = await loadLastRoundDate(this.playerId);
    const { strokes_impact, ...impact } = impactFor({
      counted,
      roundsInWindow: new Set(shots.map((s) => s.round_id)).size,
      distanceLeftFeet: distanceLeft,
      tourFeet: tourFeetFor(this.metricId, cohort.gender),
      metricId: this.metricId,
    });

    return {
      sampleN: inBucket.length,
      // Slice 0b: the rounds behind this band's attempts stamp its window.
      windowRoundIds: [...new Set(inBucket.map((s) => s.round_id))],
      last_round_date: lastRoundDate,
      // `playerValue` is in the unit of the registered metric: `approach_proximity_*ft` is feet, lower better. The
      // green-hit percent never goes here (am-3): it would be read as feet by the counterfactual and the standing.
      playerValue: distanceLeft,
      bucket: this.bucket,
      attempts: n,
      layups_left_out: layups,
      distance_left_feet: distanceLeft,
      distance_left_se: distanceLeftSe,
      green_hit_n: greenHitN,
      green_hit_pct: greenHitPct,
      proximity_when_hit_feet: proximityWhenHit,
      // inBucket.length > 0 is guaranteed by the early return; 1 dp per canonical pct().
      penalty_rate_pct: round((100 * penaltyCount) / inBucket.length, 1),
      miss_short_long: sl,
      miss_left_right: lr,
      cohort_gender: cohort.gender,
      attempts_per_round: inBucket.length / Math.max(1, distinctRounds),
      par_split: parSplit(inBucket),
      green_hit_ci: wilsonInterval(greenHitN, inBucket.length),
      strokes_impact,
      impact,
    };
  }

  composeContent(agg: ApproachMissAggregate): ComposedContent {
    const label = BUCKET_LABEL[agg.bucket];
    const tourFeet = tourFeetFor(this.metricId, agg.cohort_gender);
    const tourName = agg.cohort_gender === 'womens' ? 'LPGA Tour' : 'PGA Tour';
    const leftDisp = `${agg.distance_left_feet.toFixed(0)} ft`;
    const ghDisp = `${agg.green_hit_pct.toFixed(0)}%`;
    const prox = agg.proximity_when_hit_feet;

    // One plain sentence whose subject is the approaches, so it reads the same in either voice and after the board's
    // "Dylan: " prefix (W12, 12 Nov).
    const title = (_v: Voice) => `${label} approaches finish ${leftDisp} from the hole on average`;

    const layupNote = agg.layups_left_out > 0 ? ' (lay-ups on par 5s left out)' : '';
    const leftSentence = (v: Voice) =>
      `Across ${v.players} last ${agg.attempts} approaches from ${label}${layupNote} ${v.you} left the ball ${leftDisp} ` +
      `from the hole on average (${tourName} ${tourFeet} ft).`;
    // Reach, then dial-in: whether the leak is finding greens or controlling distance once there. No Tour figure sits
    // beside either: the Tour publishes no greens-hit rate by band, and its proximity is over all shots, not greens hit.
    const reachSentence = (v: Voice) =>
      ` ${v.You} found the green ${ghDisp} of the time${rateIntervalText(agg.green_hit_ci)}.`;
    const dialInSentence = (v: Voice) =>
      prox != null
        ? ` When ${v.you} do reach it ${v.you} finish ${prox.toFixed(0)} ft from the hole (over ${agg.green_hit_n} greens).`
        : ` Too few greens hit from here (${agg.green_hit_n}) to say how close ${v.you} finish once on it.`;
    const penaltySentence =
      agg.penalty_rate_pct > 5
        ? ` Note: ${agg.penalty_rate_pct.toFixed(0)}% of these approaches incurred a penalty, worth flagging in practice.`
        : '';

    // Dominant miss axis → observation / check / action. Short/long leads (the
    // dial-in lever); left/right is the fallback when the vertical miss is
    // balanced. Omitted entirely when neither axis dominates — no fabricated
    // tendency. The reading states the measured share and names what the shot
    // record does NOT contain (intent, wind, target); it never asserts a
    // mechanical cause. The same reading is stamped as the typed diagnosis so
    // the structured root cause and the prose cannot disagree.
    const slDom = dominantAxis(agg.miss_short_long);
    const lrDom = dominantAxis(agg.miss_left_right);
    let axisSentence = (_v: Voice) => '';
    let reading: AxisReading | null = null;
    let axisMeta: { axis: ApproachAxis; share: number; n: number } | null = null;
    if (slDom) {
      axisMeta = { axis: slDom.axis === 'negative' ? 'short' : 'long', share: slDom.share, n: slDom.n };
    } else if (lrDom) {
      axisMeta = { axis: lrDom.axis === 'negative' ? 'left' : 'right', share: lrDom.share, n: lrDom.n };
    }
    if (axisMeta) {
      reading = approachAxisReading(axisMeta.axis, axisMeta.share, axisMeta.n);
      const text = ` ${axisReadingToText(reading)}`;
      axisSentence = () => text;
    }
    const metricLabel = `Distance left from ${label}`;
    const diagnosis: Diagnosis | undefined =
      reading && axisMeta
        ? {
            symptom: `${metricLabel}: ${leftDisp} over ${agg.attempts} approaches. ${reading.observation}`,
            root_cause: reading.check,
            causality_level: 'inferred_hypothesis',
            drivers: [
              {
                metric: this.metricId,
                label: metricLabel,
                value: round(agg.distance_left_feet, 1),
                unit: 'feet',
                sample_n: agg.attempts,
                source: 'golf_shots · approach finishes in band',
              },
              {
                metric: `approach_miss_${axisMeta.axis}_share`,
                label: `Misses finishing ${axisMeta.axis}`,
                value: Math.round(axisMeta.share * 100),
                unit: 'percent',
                sample_n: axisMeta.n,
                source: 'golf_shots · approach_miss_details.miss_direction',
              },
            ],
            recommended_action: reading.action,
            // Recomputed from the final confidence factors by the base.
            confidence_reason: '',
          }
        : undefined;

    // The 175+ band pools par-4 approaches with much longer second shots on
    // par 5s; the shorter bands don't, so the split is only worth the words here.
    const parMix = (v: Voice) => (agg.bucket === '175_plus_ft' ? (parMixSentence(agg.par_split, v) ?? '') : '');

    return {
      ...inBothVoices((v) => ({
        title: title(v),
        content:
          leftSentence(v) + reachSentence(v) + dialInSentence(v) + parMix(v) + penaltySentence + axisSentence(v) +
          staleDataSuffix(agg.last_round_date),
      })),
      // Descriptive diagnostic — severity is read off the StandingBar, not the verdict.
      priority: 'low',
      signature: `approach_miss:${agg.bucket}`,
      evidence: {
        // The registered metric, in its registered unit and direction.
        metric: this.metricId,
        metric_label: metricLabel,
        unit: 'feet',
        polarity: 'lower_better',
        your_value: round(agg.distance_left_feet, 1),
        your_value_display: leftDisp,
        comparison_value: tourFeet,
        comparison_label: tourName,
        comparison_source: cohortAnchorSource(agg.cohort_gender),
        sample_n: agg.attempts,
        window_days: 90,
        window_start: '',
        window_end: '',
        // Measured, not a counterfactual projection (counterfactualComparable stays false, so the base keeps this value):
        // strokes lost per approach × the player's own approaches per round.
        strokes_impact: agg.strokes_impact,
        strokes_impact_method: 'sg_baseline',
        confidence: 0,
        confidence_factors: {
          sample_adequacy: Math.min(agg.attempts / 25, 1),
          recency: 1.0,
          variance: 0.5,
        },
        // On-green-only feet for downstream composites, apart from `your_value`, which is over all shots. Null when too few
        // greens were hit to read one.
        detail: {
          proximity_when_hit_feet: agg.proximity_when_hit_feet,
          green_hit_pct: agg.green_hit_pct,
          green_hit_n: agg.green_hit_n,
          attempts: agg.attempts,
          layups_left_out: agg.layups_left_out,
          distance_left_se: agg.distance_left_se == null ? null : round(agg.distance_left_se, 3),
          green_hit_ci_low: round(agg.green_hit_ci.low, 1),
          green_hit_ci_high: round(agg.green_hit_ci.high, 1),
          strokes_impact_inputs: agg.impact,
        },
        ...(diagnosis ? { diagnosis } : {}),
      },
    };
  }
}
