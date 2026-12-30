/**
 * v3 TeeStrategyGenerator: does driver cost or gain strokes for this player?
 *
 * Compares their own driver and non-driver tee shots in strokes gained, on
 * holes of the same par and similar length (CH-C51). Each hole counts once, by
 * its opening tee shot, with the penalties that shot earned charged to it
 * (`openingTeeShots`). Two reads are possible:
 *
 *   - `laggy`: driver costs strokes against their non-driver tee shots;
 *   - `sharp`: driver gains strokes against them.
 *
 * Anything closer than the numbers can tell apart writes nothing, and the
 * engine then closes the player's earlier driver read.
 *
 * It used to compare fairway percentages over every tee shot. Players hit
 * driver on the long, open holes and something else on the tight ones, so that
 * compared two sets of holes, counted a re-hit as a second drive, and called
 * driver "costing" by accuracy alone, with the distance it gains left out.
 *
 * Player against themselves, so `requiresStanding = false`: no Tour figure
 * says what a player's own two tee shots should differ by. The read files
 * under `sg_ott` (its closest tee metric) while its number carries its own id,
 * `driver_sg_per_shot`, because a value per tee shot must never be set beside
 * the Tour's per-round Off the Tee figure.
 *
 * Per-team toggle: golf_team_coachhelm_settings.preferences
 *   .tee_strategy_enabled.
 */

import { staleDataSuffix } from '@/lib/coachhelm/v3/engine/window-honesty';
import { loadLastRoundDate } from '@/lib/coachhelm/v3/engine/hole-diagnosis';
import { BaseGenerator } from '@/lib/coachhelm/v3/engine/generator-base';
import { inBothVoices } from '@/lib/coachhelm/v3/engine/coach-voice';
import { loadTeeShotsForStrategy } from '@/lib/coachhelm/v3/engine/shot-source';
import type { TeeStrategyShot } from '@/lib/coachhelm/v3/engine/opening-tee-shots';
import { isGeneratorEnabledForPlayer } from '@/lib/coachhelm/v3/foundation/generator-toggles';
import { tCritical95, type Interval } from '@/lib/coachhelm/v3/stats/intervals';
import type {
  ComposedContent,
  GeneratorAggregate,
  InsightCategory,
  MetricId,
} from '@/lib/coachhelm/v3/engine/types';

const WINDOW_DAYS = 90;
/** Tee shots needed on EACH side, counted over the holes that match. */
export const MIN_TEE_SHOTS_PER_SIDE = 20;
/** A par and length group counts only with this many of each, so one stray shot never sets a group's average. */
export const MIN_PER_SIDE_IN_GROUP = 5;
/** The smallest difference worth saying, in strokes a tee shot (about half a stroke a round). */
export const MIN_GAP_STROKES = 0.05;
/** Where each length group starts, in yards; the first group is everything shorter. */
const LENGTH_STARTS: Readonly<Record<4 | 5, readonly number[]>> = {
  4: [350, 390, 430],
  5: [490, 530, 570],
};

/** The evidence id of the headline number: strokes gained per driver tee shot, on matched holes. */
export const DRIVER_SG_METRIC = 'driver_sg_per_shot';

interface MatchedGroup {
  par: 4 | 5;
  /** Shortest and longest hole in the group, exclusive at the top; null when open-ended. */
  from_yards: number | null;
  to_yards: number | null;
  driver_n: number;
  non_driver_n: number;
  driver_mean: number;
  non_driver_mean: number;
}

export interface TeeComparison {
  /** `laggy` = driver costs strokes, `sharp` = driver gains them. */
  pattern: 'laggy' | 'sharp';
  driverN: number;
  nonDriverN: number;
  /** Average strokes gained per tee shot over the matched holes, each group weighted the same on both sides. */
  driverMean: number;
  nonDriverMean: number;
  /** driverMean − nonDriverMean; negative when driver costs strokes. */
  gap: number;
  se: number;
  df: number;
  ci: Interval;
  groups: MatchedGroup[];
  /** Rounds the compared tee shots came from. */
  roundIds: string[];
}

interface TeeStrategyAggregate extends GeneratorAggregate, TeeComparison {
  /** Newest cache round date: feeds the staleness disclosure. */
  last_round_date: string | null;
  /** Every round in the window with an opening tee shot, compared or not. */
  roundsInWindow: number;
}

const mean = (xs: readonly number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
const squares = (xs: readonly number[]) => {
  const m = mean(xs);
  return xs.reduce((a, x) => a + (x - m) ** 2, 0);
};

function lengthGroup(shot: TeeStrategyShot): number {
  return LENGTH_STARTS[shot.par].filter((start) => shot.yards >= start).length;
}

/**
 * Driver against non-driver on like holes, or null when there is nothing to
 * say: too few of either once matched, or a difference the shots can't tell
 * from chance.
 */
export function compareTeeShots(shots: readonly TeeStrategyShot[]): TeeComparison | null {
  const byGroup = new Map<string, { par: 4 | 5; index: number; driver: TeeStrategyShot[]; other: TeeStrategyShot[] }>();
  for (const shot of shots) {
    const index = lengthGroup(shot);
    const key = `${shot.par}:${index}`;
    const g = byGroup.get(key) ?? { par: shot.par, index, driver: [], other: [] };
    (shot.club_type === 'driver' ? g.driver : g.other).push(shot);
    byGroup.set(key, g);
  }
  const matched = [...byGroup.values()]
    .filter((g) => g.driver.length >= MIN_PER_SIDE_IN_GROUP && g.other.length >= MIN_PER_SIDE_IN_GROUP)
    .sort((a, b) => a.par - b.par || a.index - b.index)
    .map((g) => {
      const d = g.driver.map((s) => s.strokes_gained);
      const o = g.other.map((s) => s.strokes_gained);
      // The weight that pins down a difference best from two unequal counts.
      return { ...g, d, o, weight: (d.length * o.length) / (d.length + o.length) };
    });
  const driverN = matched.reduce((n, g) => n + g.d.length, 0);
  const nonDriverN = matched.reduce((n, g) => n + g.o.length, 0);
  if (driverN < MIN_TEE_SHOTS_PER_SIDE || nonDriverN < MIN_TEE_SHOTS_PER_SIDE) return null;

  const total = matched.reduce((w, g) => w + g.weight, 0);
  const driverMean = matched.reduce((s, g) => s + g.weight * mean(g.d), 0) / total;
  const nonDriverMean = matched.reduce((s, g) => s + g.weight * mean(g.o), 0) / total;
  const gap = driverMean - nonDriverMean;

  // Each side's spread is measured inside its groups, so hole length never passes for scatter.
  const side = (pick: (g: (typeof matched)[number]) => number[]) => {
    const df = matched.reduce((n, g) => n + pick(g).length - 1, 0);
    const spread = matched.reduce((s, g) => s + squares(pick(g)), 0) / df;
    return { df, variance: spread * matched.reduce((s, g) => s + (g.weight / total) ** 2 / pick(g).length, 0) };
  };
  const vd = side((g) => g.d);
  const vo = side((g) => g.o);
  const variance = vd.variance + vo.variance;
  if (!(variance > 0)) return null;
  const se = Math.sqrt(variance);
  const df = variance ** 2 / (vd.variance ** 2 / vd.df + vo.variance ** 2 / vo.df);
  const half = tCritical95(df) * se;
  const ci = { low: gap - half, high: gap + half };

  // The near end of the range must still print as a real difference at two decimals.
  const nearEnd = gap < 0 ? -ci.high : ci.low;
  if (Math.abs(gap) < MIN_GAP_STROKES || nearEnd < 0.005) return null;

  return {
    pattern: gap < 0 ? 'laggy' : 'sharp',
    driverN,
    nonDriverN,
    driverMean,
    nonDriverMean,
    gap,
    se,
    df,
    ci,
    groups: matched.map((g) => ({
      par: g.par,
      from_yards: LENGTH_STARTS[g.par][g.index - 1] ?? null,
      to_yards: LENGTH_STARTS[g.par][g.index] ?? null,
      driver_n: g.d.length,
      non_driver_n: g.o.length,
      driver_mean: round4(mean(g.d)),
      non_driver_mean: round4(mean(g.o)),
    })),
    roundIds: [...new Set(matched.flatMap((g) => [...g.driver, ...g.other].map((s) => s.round_id)))],
  };
}

function round4(n: number): number {
  return Math.round(n * 10000) / 10000;
}

export class TeeStrategyGenerator extends BaseGenerator<TeeStrategyAggregate> {
  readonly name = 'TeeStrategyGenerator';
  readonly insightType = 'tee_strategy';
  // Files under 'tee' to feed the "Off the Tee" theme. Rows written before that
  // keep their old 'course_management' category until they are regenerated.
  readonly category: InsightCategory = 'tee';
  readonly minSampleN = MIN_TEE_SHOTS_PER_SIDE;
  /** Reads the last WINDOW_DAYS ending today (root-cause scope, flag-on only). */
  protected override readonly rollingWindowDays = WINDOW_DAYS;
  // Player against themselves: no Tour figure exists for this difference.
  protected override readonly requiresStanding = false;
  readonly metricId: MetricId = 'sg_ott';

  /** Per-team toggle via golf_team_coachhelm_settings.preferences. */
  protected override async isEnabled(): Promise<boolean> {
    return isGeneratorEnabledForPlayer(this.playerId, 'tee_strategy_enabled');
  }

  protected override signatureScope(): string {
    return 'tee_strategy:';
  }

  async aggregate(): Promise<TeeStrategyAggregate | null> {
    const shots = await loadTeeShotsForStrategy(this.playerId, WINDOW_DAYS);
    const comparison = compareTeeShots(shots);
    if (!comparison) return null;

    return {
      ...comparison,
      sampleN: comparison.driverN,
      // Slice 0b: the rounds behind these tee shots stamp the window.
      windowRoundIds: comparison.roundIds,
      last_round_date: await loadLastRoundDate(this.playerId),
      playerValue: comparison.driverMean,
      roundsInWindow: new Set(shots.map((s) => s.round_id)).size,
    };
  }

  composeContent(agg: TeeStrategyAggregate): ComposedContent {
    const costs = agg.pattern === 'laggy';
    const gap = Math.abs(agg.gap).toFixed(2);
    const ends = [Math.abs(agg.ci.low), Math.abs(agg.ci.high)].sort((a, b) => a - b).map((n) => n.toFixed(2));
    const range = `likely between ${ends[0]} and ${ends[1]}`;
    const counts =
      `${agg.driverN} driver and ${agg.nonDriverN} non-driver tee shots over ` +
      `${agg.roundIds.length} rounds, penalties included`;
    const pars = [...new Set(agg.groups.map((g) => g.par))].map((par) => `par ${par}s`).join(' and ');
    // Only the matched driver tee shots are priced, spread over every round in the window.
    const driversPerRound = agg.driverN / agg.roundsInWindow;

    // Both voices say "non-driver tee shots": reads speak of driver vs
    // not-driver only, never a club.
    const copy = inBothVoices((v) =>
      costs
        ? {
            title: v.pick('Driver may be costing you more than it gains', 'Driver may be costing more than it gains'),
            content:
              `On ${pars} of similar length, ${v.players} driver tee shots cost ${gap} strokes a shot ` +
              `more than ${v.your} non-driver tee shots (${range}). That is ${counts}. ` +
              `${v.pick('Try', 'Have them try')} the non-driver tee shot more often on holes like these.`,
          }
        : {
            title: 'Driver is performing: keep it in play',
            content:
              `On ${pars} of similar length, ${v.players} driver tee shots gain ${gap} strokes a shot ` +
              `over ${v.your} non-driver tee shots (${range}). That is ${counts}. ` +
              `${v.pick('Keep', 'Have them keep')} hitting driver on holes like these.`,
          },
    );

    return {
      title: copy.title,
      content: copy.content + staleDataSuffix(agg.last_round_date),
      coach: { title: copy.coach.title, content: copy.coach.content + staleDataSuffix(agg.last_round_date) },
      framing: costs ? 'leak' : 'strength',
      priority: costs ? 'high' : 'low',
      signature: `tee_strategy:${agg.pattern}`,
      evidence: {
        metric: DRIVER_SG_METRIC,
        metric_label: 'Strokes gained per driver tee shot',
        unit: 'strokes',
        polarity: 'higher_better',
        your_value: round4(agg.driverMean),
        your_value_display: `${agg.driverMean >= 0 ? '+' : ''}${agg.driverMean.toFixed(2)} per shot`,
        comparison_value: round4(agg.nonDriverMean),
        comparison_label: `Non-driver tee shots on similar holes (n=${agg.nonDriverN})`,
        comparison_source: 'your_baseline',
        // The headline value is driver's, so n is the driver count. Both sides are in detail.
        sample_n: agg.driverN,
        window_days: WINDOW_DAYS,
        // No first round date is loaded, and an honest blank beats an invented one.
        window_start: '',
        window_end: agg.last_round_date ?? '',
        // Measured on the player's own shots, against their own other tee shots. A gain is no cost.
        strokes_impact: costs ? round4(Math.abs(agg.gap) * driversPerRound) : 0,
        strokes_impact_method: 'peer_delta',
        detail: {
          driver_n: agg.driverN,
          non_driver_n: agg.nonDriverN,
          gap_strokes_per_shot: round4(agg.gap),
          gap_se: round4(agg.se),
          gap_df: Math.floor(agg.df),
          gap_ci_95: { low: round4(agg.ci.low), high: round4(agg.ci.high) },
          driver_strokes_gained_per_round: round4(agg.gap * driversPerRound),
          // The shots already carry the penalties that followed them.
          penalties_included: true,
          rounds_compared: agg.roundIds.length,
          rounds_in_window: agg.roundsInWindow,
          groups: agg.groups,
        },
        confidence: 0,
        confidence_factors: {
          sample_adequacy: Math.min(Math.min(agg.driverN, agg.nonDriverN) / (2 * MIN_TEE_SHOTS_PER_SIDE), 1),
          recency: 1.0,
          variance: 0.5,
        },
      },
    };
  }
}
