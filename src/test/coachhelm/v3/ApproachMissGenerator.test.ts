import { describe, it, expect, vi, beforeEach } from 'vitest';
import { ApproachMissGenerator, countedApproaches, impactFor, type ParSplit } from '@/lib/coachhelm/v3/generators/approach-miss';
import {
  bucketApproachDistance,
  loadApproachShots,
  type ApproachShot,
} from '@/lib/coachhelm/v3/engine/shot-source';
import type { AxisTally } from '@/lib/coachhelm/v3/engine/diagnosis';
import { loadPlayerCohort } from '@/lib/coachhelm/v3/counterfactual/player-cohort-loader';
import { tourValuesByMetric } from '@/lib/golf/benchmarks/tour';
import { getExpectedStrokes } from '@/lib/golf/strokes-gained';

// Mock ONLY the DB loader; keep bucketApproachDistance (pure) real so the
// generator's distance-bucketing stays under test.
vi.mock('@/lib/coachhelm/v3/engine/shot-source', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/coachhelm/v3/engine/shot-source')>();
  return { ...actual, loadApproachShots: vi.fn() };
});

vi.mock('@/lib/coachhelm/v3/engine/hole-diagnosis', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/coachhelm/v3/engine/hole-diagnosis')>();
  return { ...actual, loadLastRoundDate: vi.fn().mockResolvedValue('2026-05-25') };
});
vi.mock('@/lib/coachhelm/v3/counterfactual/player-cohort-loader', () => ({
  loadPlayerCohort: vi.fn().mockResolvedValue({ gender: 'mens', level: null }),
}));

const mockLoadApproachShots = vi.mocked(loadApproachShots);

/** Build an ApproachShot fixture. distBefore is yards (drives the bucket); proxAfter +
 *  unitAfter drive the on-green proximity normalization; result drives the green-hit
 *  signal ('green'|'hole'|'gir' = found the green; anything else = missed). */
function shot(
  distBeforeYards: number,
  proxAfter: number,
  unitAfter: 'feet' | 'yards',
  result: string = 'green',
  over: Partial<ApproachShot> = {},
): ApproachShot {
  const onGreen = result === 'green' || result === 'hole' || result === 'gir';
  return {
    round_id: 'r-1',
    hole_number: 1,
    shot_number: 2,
    distance_to_hole_before: distBeforeYards,
    // Yards unless a case overrides it — 6,800 of 6,801 production approach
    // shots record yards, so that is the fixture's honest default.
    distance_unit_before: 'yards',
    distance_to_hole_after: proxAfter,
    distance_unit_after: unitAfter,
    lie_before: 'fairway',
    lie_after: onGreen ? 'green' : 'rough',
    result,
    is_penalty: false,
    miss_direction: null,
    // Par is LEFT-joined in production and genuinely absent on some rows;

    // null is the honest default so the par split stays silent unless a case

    // opts in.

    par: null,

    ...over,
  };
}

const PLAYER_ID = 'p-1';

function makeAgg(over: Partial<{
  bucket: '50_125ft' | '125_175ft' | '175_plus_ft';
  attempts: number;
  green_hit_n: number;
  green_hit_pct: number;
  layups_left_out: number;
  distance_left_feet: number;
  proximity_when_hit_feet: number | null;
  penalty_rate_pct: number;
  miss_short_long: AxisTally;
  miss_left_right: AxisTally;
  cohort_gender: 'mens' | 'womens';
  par_split: ParSplit;
}> = {}) {
  const attempts = over.attempts ?? 20;
  const greenHitPct = over.green_hit_pct ?? 60;
  const distanceLeft = over.distance_left_feet ?? 34;
  return {
    last_round_date: '2026-05-25',
    sampleN: attempts,
    playerValue: distanceLeft,
    bucket: (over.bucket ?? '50_125ft') as '50_125ft' | '125_175ft' | '175_plus_ft',
    attempts,
    layups_left_out: over.layups_left_out ?? 0,
    distance_left_feet: distanceLeft,
    distance_left_se: 4.2,
    green_hit_n: over.green_hit_n ?? Math.round((greenHitPct / 100) * attempts),
    green_hit_pct: greenHitPct,
    // Respect an explicitly-passed null (?? would coerce null back to 22).
    proximity_when_hit_feet: 'proximity_when_hit_feet' in over ? over.proximity_when_hit_feet! : 22,
    penalty_rate_pct: over.penalty_rate_pct ?? 0,
    miss_short_long: ('miss_short_long' in over
      ? over.miss_short_long!
      : { negative: 0, positive: 0, neutral: 0 }),
    miss_left_right: ('miss_left_right' in over
      ? over.miss_left_right!
      : { negative: 0, positive: 0, neutral: 0 }),
    cohort_gender: over.cohort_gender ?? 'mens',
    attempts_per_round: (over.attempts ?? 20) / 15,
    // Default is a NEUTRAL split: no par known, so parMixSentence stays silent
    // and these existing assertions keep testing exactly what they tested
    // before the 175+ band learned about par.
    par_split: over.par_split ?? {
      par4: { attempts: 0, greenHitPct: null },
      par5: { attempts: 0, greenHitPct: null },
      unknown: attempts,
    },
    green_hit_ci: { low: greenHitPct - 20, high: greenHitPct + 18 },
    strokes_impact: 0.42,
    impact: {
      rounds_in_window: 15,
      attempts_counted: attempts,
      attempts_per_round: attempts / 15,
      strokes_lost_per_approach: 0.25,
      distance_left_feet: distanceLeft,
      tour_distance_left_feet: 19,
    },
  };
}

describe('bucketApproachDistance', () => {
  it('buckets 50-125 yards correctly', () => {
    expect(bucketApproachDistance(50)).toBe('50_125ft');
    expect(bucketApproachDistance(100)).toBe('50_125ft');
    expect(bucketApproachDistance(124)).toBe('50_125ft');
  });
  it('buckets 125-175 yards correctly', () => {
    expect(bucketApproachDistance(125)).toBe('125_175ft');
    expect(bucketApproachDistance(150)).toBe('125_175ft');
    expect(bucketApproachDistance(174)).toBe('125_175ft');
  });
  it('buckets 175+ yards correctly', () => {
    expect(bucketApproachDistance(175)).toBe('175_plus_ft');
    expect(bucketApproachDistance(220)).toBe('175_plus_ft');
  });
  it('returns null for sub-50-yard shots', () => {
    expect(bucketApproachDistance(20)).toBeNull();
    expect(bucketApproachDistance(49)).toBeNull();
  });

  /**
   * `golf_shots.distance_to_hole_before` is raw, in the unit named by
   * `distance_unit_before` — and this file's own `ApproachShot` comment says
   * the units are "mixed in prod". `loadApproachShots` selects
   * `distance_unit_after` but NOT `distance_unit_before`, so the bucketer was
   * handed a number and told nothing about what it measured. The sand loader
   * three functions down selects both.
   *
   * Live, and small: measured 2026-08-17, 6,800 of 6,801 approach shots record
   * yards and exactly one records feet — 128 ft, which is 43 yd. That shot is
   * below the 50-yd approach floor and should not be bucketed at all; instead
   * it counts as a 128-YARD approach in someone's 125-175 band, where the
   * roster average green-hit rate is 57%.
   *
   * One shot is not a crisis. A loader that silently assumes a unit it declines
   * to read is, because nothing stops the writer emitting feet again.
   */
  it('reads the unit instead of assuming yards', () => {
    // The exact production row: 128 ft = 42.7 yd, under the 50-yd floor.
    expect(bucketApproachDistance(128, 'feet')).toBeNull();
  });

  it('buckets a feet-recorded approach by its real yardage', () => {
    expect(bucketApproachDistance(450, 'feet')).toBe('125_175ft'); // 150 yd
    expect(bucketApproachDistance(600, 'feet')).toBe('175_plus_ft'); // 200 yd
    expect(bucketApproachDistance(300, 'feet')).toBe('50_125ft'); // 100 yd
  });

  it('treats an absent or unknown unit as yards — what 6,800 of 6,801 rows are', () => {
    expect(bucketApproachDistance(150, null)).toBe('125_175ft');
    expect(bucketApproachDistance(150, undefined)).toBe('125_175ft');
    expect(bucketApproachDistance(150, 'yards')).toBe('125_175ft');
  });
});

describe('ApproachMissGenerator', () => {
  it('identity for each bucket', () => {
    expect(new ApproachMissGenerator(PLAYER_ID, '50_125ft').metricId).toBe('approach_proximity_50_125ft');
    expect(new ApproachMissGenerator(PLAYER_ID, '125_175ft').metricId).toBe('approach_proximity_125_175ft');
    expect(new ApproachMissGenerator(PLAYER_ID, '175_plus_ft').metricId).toBe('approach_proximity_175_plus_ft');
  });

  it('common properties', () => {
    const g = new ApproachMissGenerator(PLAYER_ID, '50_125ft');
    expect(g.name).toBe('ApproachMissGenerator');
    expect(g.insightType).toBe('approach_miss');
    expect(g.category).toBe('approach');
    // Raised 5 → 8 (ATTEMPT_FLOOR, audit row 25): a green-hit % over 5-7
    // approaches swings 12-20 points on one shot and is no longer printed.
    expect(g.minSampleN).toBe(8);
  });

  it("leads with the distance left beside the Tour's own feet, with greens hit and dial-in after it", () => {
    const g = new ApproachMissGenerator(PLAYER_ID, '50_125ft');
    const c = g.composeContent(makeAgg({ bucket: '50_125ft', green_hit_pct: 70, green_hit_n: 21, distance_left_feet: 34.2, proximity_when_hit_feet: 22, attempts: 30 }));
    expect(c.title).toBe('50-125 yd approaches finish 34 ft from the hole on average');
    expect(c.content).toContain('30 approaches');
    expect(c.content).toContain('34 ft from the hole on average (PGA Tour 19 ft)');
    expect(c.content).toContain('found the green 70% of the time');
    expect(c.content).toContain('finish 22 ft from the hole (over 21 greens)');
    expect(c.signature).toBe('approach_miss:50_125ft');
    // The registered metric in its own unit and direction, against the Tour's value of the same thing.
    expect(c.evidence.metric).toBe('approach_proximity_50_125ft');
    expect(c.evidence.metric_label).toBe('Distance left from 50-125 yd');
    expect(c.evidence.unit).toBe('feet');
    expect(c.evidence.polarity).toBe('lower_better');
    expect(c.evidence.your_value).toBe(34.2);
    expect(c.evidence.comparison_value).toBe(19);
    expect(c.evidence.comparison_label).toBe('PGA Tour');
    expect(c.evidence.comparison_source).toBe('pga_baseline');
  });

  it("each band sits beside the Tour's feet from the one copy of the Tour's numbers", () => {
    const tour = tourValuesByMetric('pga');
    for (const bucket of ['50_125ft', '125_175ft', '175_plus_ft'] as const) {
      const g = new ApproachMissGenerator(PLAYER_ID, bucket);
      const c = g.composeContent(makeAgg({ bucket }));
      expect(c.evidence.comparison_value).toBe(tour[g.metricId]);
      expect(c.content).toContain(`(PGA Tour ${tour[g.metricId]} ft)`);
    }
  });

  it("puts no Tour figure beside greens hit: none is published by distance", () => {
    const c = new ApproachMissGenerator(PLAYER_ID, '50_125ft').composeContent(makeAgg({ green_hit_pct: 50 }));
    expect(c.content).toContain('found the green 50%');
    expect(c.content).not.toMatch(/Tour[^.]*%/);
  });

  it('says there are too few greens to read a finish from, with the count', () => {
    const g = new ApproachMissGenerator(PLAYER_ID, '175_plus_ft');
    const c = g.composeContent(makeAgg({ bucket: '175_plus_ft', green_hit_pct: 13, green_hit_n: 2, proximity_when_hit_feet: null, attempts: 15 }));
    expect(c.content).toContain('Too few greens hit from here (2) to say how close you finish once on it.');
    expect(c.content).not.toContain('When you do reach it');
  });

  it('surfaces penalty flag when penalty rate > 5%', () => {
    const g = new ApproachMissGenerator(PLAYER_ID, '175_plus_ft');
    const c = g.composeContent(makeAgg({ penalty_rate_pct: 8.5 }));
    expect(c.content).toContain('9% of these approaches incurred a penalty');
  });

  it('omits penalty note when rate is below threshold', () => {
    const g = new ApproachMissGenerator(PLAYER_ID, '50_125ft');
    const c = g.composeContent(makeAgg({ penalty_rate_pct: 2 }));
    expect(c.content).not.toContain('incurred a penalty');
  });

  it('names no college and no estimate', () => {
    const c = new ApproachMissGenerator(PLAYER_ID, '50_125ft').composeContent(makeAgg({ green_hit_pct: 50, attempts: 20 }));
    expect(`${c.title} ${c.content}`.toLowerCase()).not.toMatch(/college|estimated target/);
  });
});

// ============================================================================
// aggregate() — distance left over every approach that counts, green-hit % (reach), on-green-only proximity (dial-in)
// ----------------------------------------------------------------------------
// Proximity is a green-surface distance (feet) and is computed ONLY over shots
// that found the green. A MISSED approach finishes off-green (yards); the old
// generator ×3'd that into "feet" and inflated proximity ~2×. These cases pin
// that misses are counted by green-hit rate and NEVER blended into proximity.
// ============================================================================

describe('ApproachMissGenerator.aggregate (green-hit + on-green proximity)', () => {
  beforeEach(() => {
    mockLoadApproachShots.mockReset();
  });

  it("writes no card for a women's team while Q-88 is open", async () => {
    vi.mocked(loadPlayerCohort).mockResolvedValueOnce({ gender: 'womens', level: null } as never);
    mockLoadApproachShots.mockResolvedValue([
      shot(100, 18, 'feet', 'green'), shot(100, 20, 'feet', 'green'), shot(100, 40, 'yards', 'rough'),
    ]);
    expect(await new ApproachMissGenerator(PLAYER_ID, '50_125ft').aggregate()).toBeNull();
  });

  it('computes green-hit % over all in-bucket attempts', async () => {
    // 10 in 50-125: 7 found the green, 3 missed → 70% green-hit.
    mockLoadApproachShots.mockResolvedValue([
      shot(100, 18, 'feet', 'green'), shot(100, 20, 'feet', 'green'), shot(100, 22, 'feet', 'green'),
      shot(100, 16, 'feet', 'green'), shot(100, 24, 'feet', 'green'), shot(100, 19, 'feet', 'green'),
      shot(100, 21, 'feet', 'green'),
      shot(100, 40, 'yards', 'rough'), shot(100, 35, 'yards', 'rough'), shot(100, 30, 'yards', 'sand'),
    ]);
    const agg = await new ApproachMissGenerator(PLAYER_ID, '50_125ft').aggregate();
    expect(agg).not.toBeNull();
    expect(agg!.attempts).toBe(10);
    expect(agg!.green_hit_n).toBe(7);
    expect(agg!.green_hit_pct).toBe(70);
  });

  it('excludes off-green misses from proximity — NO ×3 inflation', async () => {
    // 3 green (18/20/22 ft) + 2 rough misses finishing 50 YARDS off-green.
    // proximity-when-hit = (18+20+22)/3 = 20 ft. The 50-yd misses are NOT ×3'd to 150.
    mockLoadApproachShots.mockResolvedValue([
      shot(100, 18, 'feet', 'green'),
      shot(100, 20, 'feet', 'green'),
      shot(100, 22, 'feet', 'green'),
      shot(100, 50, 'yards', 'rough'),
      shot(100, 50, 'yards', 'rough'),
    ]);
    const agg = await new ApproachMissGenerator(PLAYER_ID, '50_125ft').aggregate();
    expect(agg).not.toBeNull();
    expect(agg!.green_hit_pct).toBe(60);
    expect(agg!.green_hit_n).toBe(3);
    expect(agg!.proximity_when_hit_feet).toBe(20); // NOT (20*3 + ...) — misses excluded
  });

  it('normalizes a legacy on-green-in-yards finish ×3 to feet', async () => {
    // All 5 found the green but were stored in yards (7 yd = 21 ft on-green). avg = 21 ft.
    mockLoadApproachShots.mockResolvedValue([
      shot(100, 7, 'yards', 'green'), shot(100, 7, 'yards', 'green'), shot(100, 7, 'yards', 'green'),
      shot(100, 7, 'yards', 'green'), shot(100, 7, 'yards', 'green'),
    ]);
    const agg = await new ApproachMissGenerator(PLAYER_ID, '50_125ft').aggregate();
    expect(agg!.green_hit_pct).toBe(100);
    expect(agg!.proximity_when_hit_feet).toBe(21);
  });

  it('reports NO proximity when fewer than 3 greens are hit (noise guard)', async () => {
    // 6 attempts, only 2 found the green → green-hit% reported, proximity null.
    mockLoadApproachShots.mockResolvedValue([
      shot(100, 18, 'feet', 'green'),
      shot(100, 22, 'feet', 'green'),
      shot(100, 40, 'yards', 'rough'), shot(100, 35, 'yards', 'rough'),
      shot(100, 30, 'yards', 'sand'), shot(100, 45, 'yards', 'rough'),
    ]);
    const agg = await new ApproachMissGenerator(PLAYER_ID, '50_125ft').aggregate();
    expect(agg!.green_hit_n).toBe(2);
    expect(Math.round(agg!.green_hit_pct)).toBe(33);
    expect(agg!.proximity_when_hit_feet).toBeNull();
  });

  it('uses lie_after as a fallback green signal when result is absent', async () => {
    mockLoadApproachShots.mockResolvedValue([
      shot(100, 18, 'feet', 'green', { result: null, lie_after: 'green' }),
      shot(100, 20, 'feet', 'green', { result: null, lie_after: 'green' }),
      shot(100, 22, 'feet', 'green', { result: null, lie_after: 'green' }),
      shot(100, 40, 'yards', 'rough', { result: null, lie_after: 'rough' }),
      shot(100, 35, 'yards', 'rough', { result: null, lie_after: 'rough' }),
    ]);
    const agg = await new ApproachMissGenerator(PLAYER_ID, '50_125ft').aggregate();
    expect(agg!.green_hit_n).toBe(3);
    expect(agg!.proximity_when_hit_feet).toBe(20);
  });

  it('only aggregates shots in this generator bucket (distance_to_hole_before, yards)', async () => {
    mockLoadApproachShots.mockResolvedValue([
      shot(200, 45, 'feet', 'green'),
      shot(60, 6, 'yards', 'green'),
    ]);
    const agg = await new ApproachMissGenerator(PLAYER_ID, '125_175ft').aggregate();
    expect(agg).toBeNull(); // no shots bucketed into 125-175 yd
  });

  // am-3 (armed-landmine guard): playerValue feeds the counterfactual and MUST be the metric's registered unit, FEET, and
  // the quantity the Tour value measures: every approach, misses included.
  it('sets playerValue to the feet left over every approach, never the greens-hit percent or the on-green feet', async () => {
    // Greens at 18/20/22 ft; misses 10 and 20 yd away (30 and 60 ft): (18+20+22+30+60)/5 = 30 ft.
    mockLoadApproachShots.mockResolvedValue([
      shot(100, 18, 'feet', 'green'), shot(100, 20, 'feet', 'green'), shot(100, 22, 'feet', 'green'),
      shot(100, 10, 'yards', 'rough'), shot(100, 20, 'yards', 'rough'),
    ]);
    const agg = await new ApproachMissGenerator(PLAYER_ID, '50_125ft').aggregate();
    expect(agg!.green_hit_pct).toBe(60);
    expect(agg!.proximity_when_hit_feet).toBe(20);
    expect(agg!.playerValue).toBe(30);
    expect(agg!.distance_left_feet).toBe(30);
  });

  it('still has a distance left when too few greens are hit for an on-green one', async () => {
    mockLoadApproachShots.mockResolvedValue([
      shot(100, 18, 'feet', 'green'), shot(100, 22, 'feet', 'green'),
      shot(100, 10, 'yards', 'rough'), shot(100, 10, 'yards', 'rough'),
    ]);
    const agg = await new ApproachMissGenerator(PLAYER_ID, '50_125ft').aggregate();
    expect(agg!.proximity_when_hit_feet).toBeNull();
    expect(agg!.playerValue).toBe(25);
  });

  it('carries the standard error the evidence check needs, and none from a single shot', async () => {
    mockLoadApproachShots.mockResolvedValue([shot(100, 10, 'feet'), shot(100, 20, 'feet'), shot(100, 30, 'feet')]);
    const three = await new ApproachMissGenerator(PLAYER_ID, '50_125ft').aggregate();
    expect(three!.distance_left_se).toBeCloseTo(10 / Math.sqrt(3), 5);
    mockLoadApproachShots.mockResolvedValue([shot(100, 10, 'feet')]);
    expect((await new ApproachMissGenerator(PLAYER_ID, '50_125ft').aggregate())!.distance_left_se).toBeNull();
  });
});

describe('which shots count (CH-C52)', () => {
  /** Twelve long approaches on par 4s, and `n` par-5 lay-ups finishing 90 yd out. */
  function longBand(n: number): ApproachShot[] {
    return [
      ...Array.from({ length: 12 }, (_, i) => shot(200, i < 4 ? 40 : 25, i < 4 ? 'feet' : 'yards', i < 4 ? 'green' : 'rough', { par: 4, round_id: `r-${i % 4}` })),
      ...Array.from({ length: n }, (_, i) => shot(240, 90, 'yards', 'fairway', { par: 5, round_id: `r-${i % 4}` })),
    ];
  }

  it("No approach read prints 'approximate', and par 5 lay-ups are not in its count", async () => {
    for (const bucket of ['50_125ft', '125_175ft', '175_plus_ft'] as const) {
      const from = { '50_125ft': 100, '125_175ft': 150, '175_plus_ft': 200 }[bucket];
      mockLoadApproachShots.mockResolvedValue([
        ...Array.from({ length: 12 }, (_, i) => shot(from, 20 + i, 'feet', 'green', { par: 4 })),
        ...longBand(9),
      ]);
      const g = new ApproachMissGenerator(PLAYER_ID, bucket);
      const c = g.composeContent((await g.aggregate())!);
      expect(JSON.stringify(c)).not.toMatch(/approximat|\(approx|~\d/i);
    }

    mockLoadApproachShots.mockResolvedValue(longBand(9));
    const g = new ApproachMissGenerator(PLAYER_ID, '175_plus_ft');
    const agg = (await g.aggregate())!;
    expect(agg.attempts).toBe(12);
    expect(agg.sampleN).toBe(12);
    expect(agg.layups_left_out).toBe(9);
    // (4 × 40 + 8 × 75) / 12 = 63.3 ft; nine lay-ups 270 ft away would have made it 152.
    expect(agg.distance_left_feet).toBeCloseTo(63.33, 1);
    const c = g.composeContent(agg);
    expect(c.content).toContain('last 12 approaches from 175+ yd (lay-ups on par 5s left out)');
    expect(c.evidence.sample_n).toBe(12);
    expect(c.evidence.detail).toMatchObject({ attempts: 12, layups_left_out: 9 });
  });

  it('says nothing about lay-ups when there were none', async () => {
    mockLoadApproachShots.mockResolvedValue(longBand(0));
    const g = new ApproachMissGenerator(PLAYER_ID, '175_plus_ft');
    expect(g.composeContent((await g.aggregate())!).content).not.toMatch(/lay-up/);
  });

  it('keeps a par-5 shot that went for the green and just missed', () => {
    const { counted, layups } = countedApproaches([shot(230, 20, 'yards', 'rough', { par: 5 }), shot(230, 30, 'feet', 'green', { par: 5 })]);
    expect(counted).toHaveLength(2);
    expect(layups).toBe(0);
  });

  it('leaves out an entry that cannot be right: a ball on the green 60 yards from the hole', () => {
    expect(countedApproaches([shot(150, 60, 'yards', 'green'), shot(150, 20, 'feet', 'green')]).counted).toHaveLength(1);
  });

  it("writes nothing when a band holds only lay-ups", async () => {
    mockLoadApproachShots.mockResolvedValue(Array.from({ length: 9 }, () => shot(240, 90, 'yards', 'fairway', { par: 5 })));
    expect(await new ApproachMissGenerator(PLAYER_ID, '175_plus_ft').aggregate()).toBeNull();
  });
});

describe('ApproachMissGenerator — dominant miss-axis driver (PLAY: driver+action)', () => {
  it('appends a SHORT reading (observation / check / action) when misses skew short — no mechanical cause', () => {
    const g = new ApproachMissGenerator(PLAYER_ID, '50_125ft');
    // 7 short, 3 long → 70% short, the live prod shape for Nick's short approaches.
    const c = g.composeContent(makeAgg({
      bucket: '50_125ft', green_hit_pct: 55, distance_left_feet: 41, attempts: 20,
      miss_short_long: { negative: 7, positive: 3, neutral: 0 },
      miss_left_right: { negative: 1, positive: 1, neutral: 8 },
    }));
    expect(c.content).toContain('70% of the 10 misses with a distance read finished SHORT.');
    expect(c.content).toContain('The record does not say why');
    expect(c.content).toContain('Recommended:');
    // No asserted cause: the old sentence read "the driver is under-clubbing or
    // decelerating, not aim. Club up and commit …".
    expect(c.content).not.toMatch(/the driver is|decelerating|not aim|club up and commit/i);
    // The typed diagnosis carries the same reading, framed as a hypothesis,
    // led by the distance left, in feet.
    const d = c.evidence.diagnosis!;
    expect(d.causality_level).toBe('inferred_hypothesis');
    expect(d.symptom).toContain('Distance left from 50-125 yd: 41 ft over 20 approaches.');
    expect(d.symptom).toContain('70% of the 10 misses');
    expect(d.root_cause).toContain('does not say why');
    expect(d.recommended_action).toMatch(/^Recommended:/);
    expect(d.drivers[0]).toMatchObject({
      metric: 'approach_proximity_50_125ft',
      label: 'Distance left from 50-125 yd',
      unit: 'feet',
      value: 41,
      sample_n: 20,
    });
    expect(d.drivers[1]).toMatchObject({ label: 'Misses finishing short', value: 70, sample_n: 10 });
  });

  it('omits the axis reading (and the typed diagnosis) when the miss pattern is balanced (no false tendency)', () => {
    const g = new ApproachMissGenerator(PLAYER_ID, '125_175ft');
    const c = g.composeContent(makeAgg({
      miss_short_long: { negative: 5, positive: 5, neutral: 0 },
      miss_left_right: { negative: 5, positive: 5, neutral: 0 },
    }));
    expect(c.content).not.toContain('does not say why');
    expect(c.content).not.toContain('start line');
    expect(c.evidence.diagnosis).toBeUndefined();
    // A balanced tally must not leak ANY axis-share claim. Every axis driver
    // sentence is uniquely fingerprinted by "<pct>% of those <n> misses ..."
    // (the reach/dial-in prose talks about "approaches", never "misses"), so a
    // spurious axis claim would smuggle a percentage in via that phrasing.
    expect(c.content).not.toMatch(/% of those \d+ misses/);
  });

  it('aggregate tallies miss_direction over OFF-GREEN misses only', async () => {
    mockLoadApproachShots.mockReset();
    // 5 greens (excluded from miss tally) + 5 off-green: 4 short, 1 long.
    mockLoadApproachShots.mockResolvedValue([
      shot(100, 18, 'feet', 'green'), shot(100, 20, 'feet', 'green'), shot(100, 22, 'feet', 'green'),
      shot(100, 19, 'feet', 'green'), shot(100, 21, 'feet', 'green'),
      shot(100, 40, 'yards', 'rough', { miss_direction: 'short' }),
      shot(100, 40, 'yards', 'rough', { miss_direction: 'short_right' }),
      shot(100, 40, 'yards', 'rough', { miss_direction: 'short_left' }),
      shot(100, 40, 'yards', 'rough', { miss_direction: 'short' }),
      shot(100, 40, 'yards', 'rough', { miss_direction: 'long' }),
    ]);
    const agg = await new ApproachMissGenerator(PLAYER_ID, '50_125ft').aggregate();
    expect(agg!.miss_short_long.negative).toBe(4); // short*2 + short_right + short_left
    expect(agg!.miss_short_long.positive).toBe(1); // long
    // short_right contributes RIGHT; short_left contributes LEFT.
    expect(agg!.miss_left_right.negative).toBe(1); // *_left
    expect(agg!.miss_left_right.positive).toBe(1); // *_right
  });

  it('aggregate tallies the LONG diagonals (long_left / long_right) onto BOTH axes', async () => {
    mockLoadApproachShots.mockReset();
    // 5 greens (excluded) + 5 off-green LONG misses: long, long_left*2, long_right*2.
    // The compound directions must each contribute to BOTH the short/long axis
    // (positive = long) AND the left/right axis (left=neg, right=pos) — the LONG
    // counterpart of the SHORT-diagonal case above.
    mockLoadApproachShots.mockResolvedValue([
      shot(100, 18, 'feet', 'green'), shot(100, 20, 'feet', 'green'), shot(100, 22, 'feet', 'green'),
      shot(100, 19, 'feet', 'green'), shot(100, 21, 'feet', 'green'),
      shot(100, 40, 'yards', 'rough', { miss_direction: 'long' }),
      shot(100, 40, 'yards', 'rough', { miss_direction: 'long_left' }),
      shot(100, 40, 'yards', 'rough', { miss_direction: 'long_right' }),
      shot(100, 40, 'yards', 'rough', { miss_direction: 'long_left' }),
      shot(100, 40, 'yards', 'rough', { miss_direction: 'long_right' }),
    ]);
    const agg = await new ApproachMissGenerator(PLAYER_ID, '50_125ft').aggregate();
    // All 5 misses are LONG → positive on short/long; none short.
    expect(agg!.miss_short_long.negative).toBe(0);
    expect(agg!.miss_short_long.positive).toBe(5); // long + long_left*2 + long_right*2
    // long_left*2 → LEFT (neg); long_right*2 → RIGHT (pos); the pure 'long' is L/R-neutral.
    expect(agg!.miss_left_right.negative).toBe(2); // long_left*2
    expect(agg!.miss_left_right.positive).toBe(2); // long_right*2
    expect(agg!.miss_left_right.neutral).toBe(1);  // the pure 'long'
  });

  it('a single long_right miss contributes positive to BOTH axes', async () => {
    mockLoadApproachShots.mockReset();
    mockLoadApproachShots.mockResolvedValue([
      shot(100, 18, 'feet', 'green'), shot(100, 20, 'feet', 'green'), shot(100, 22, 'feet', 'green'),
      shot(100, 40, 'yards', 'rough', { miss_direction: 'long_right' }),
    ]);
    const agg = await new ApproachMissGenerator(PLAYER_ID, '50_125ft').aggregate();
    expect(agg!.miss_short_long.positive).toBe(1); // long → positive
    expect(agg!.miss_left_right.positive).toBe(1); // right → positive
  });
});

// Phase E (E6): approach-miss is a SHOT-SOURCE engine — loadApproachShots genuinely
// windows the last 90 days — so window_days:90 is HONEST and STAYS 90 (unlike the
// cache-backed putt/par generators). The remaining honesty fix is consistent
// per-rate denominator disclosure: the reach % discloses approach attempts and the
// proximity discloses the greens-hit count it was averaged over.
describe('ApproachMissGenerator — Phase E window stays 90d, attempts disclosed', () => {
  it('window_days remains 90 (shot-source genuinely windows — verified)', () => {
    const g = new ApproachMissGenerator(PLAYER_ID, '125_175ft');
    const c = g.composeContent(makeAgg({
      bucket: '125_175ft', attempts: 22, green_hit_n: 14,
      green_hit_pct: 63.6, proximity_when_hit_feet: 31,
    }));
    expect(c.evidence.window_days).toBe(90);
  });

  it('reach sentence discloses the approach attempt count', () => {
    const g = new ApproachMissGenerator(PLAYER_ID, '175_plus_ft');
    const c = g.composeContent(makeAgg({
      bucket: '175_plus_ft', attempts: 18, green_hit_n: 7,
      green_hit_pct: 38.9, proximity_when_hit_feet: null,
    }));
    expect(c.content).toMatch(/18 approaches/);
  });

  it('proximity sentence discloses the greens-hit count it was averaged over', () => {
    const g = new ApproachMissGenerator(PLAYER_ID, '50_125ft');
    const c = g.composeContent(makeAgg({
      bucket: '50_125ft', attempts: 30, green_hit_n: 24,
      green_hit_pct: 80, proximity_when_hit_feet: 17,
    }));
    expect(c.content).toMatch(/over 24 greens/);
  });
});

/**
 * The 175+ band pools a green-hunting shot with a par-5 lay-up. Measured
 * 2026-08-18 over every 175+ yd approach from fairway or rough: par 4 → 341
 * shots at 27.9% greens, par 5 → 1,094 at 15.8%. Par 5s are 76% of the band,
 * so the headline number is mostly a par-5 second-shot statistic and reads as
 * a long-approach weakness the player may not have.
 */
describe('ApproachMissGenerator — par composition of the 175+ band', () => {
  it('names the par-5 share and the par-4 rate on the 175+ card', () => {
    const g = new ApproachMissGenerator(PLAYER_ID, '175_plus_ft');
    const c = g.composeContent(makeAgg({
      bucket: '175_plus_ft', green_hit_pct: 16, attempts: 1435,
      par_split: {
        par4: { attempts: 341, greenHitPct: 27.9 },
        par5: { attempts: 1094, greenHitPct: 15.8 },
        unknown: 0,
      },
    }));

    expect(c.content).toMatch(/76% of these/);
    expect(c.content).toMatch(/par 5s/);
    expect(c.content).toMatch(/28%/);
  });

  it('stays silent on the shorter bands — they are green-hunting either way', () => {
    const g = new ApproachMissGenerator(PLAYER_ID, '125_175ft');
    const c = g.composeContent(makeAgg({
      bucket: '125_175ft', green_hit_pct: 40, attempts: 100,
      par_split: {
        par4: { attempts: 80, greenHitPct: 42 },
        par5: { attempts: 20, greenHitPct: 32 },
        unknown: 0,
      },
    }));

    expect(c.content).not.toMatch(/of these/);
  });

  it('stays silent on 175+ when par was never resolved', () => {
    const g = new ApproachMissGenerator(PLAYER_ID, '175_plus_ft');
    const c = g.composeContent(makeAgg({ bucket: '175_plus_ft', attempts: 40 }));
    expect(c.content).not.toMatch(/of these/);
  });
});


describe("ApproachMissGenerator — measured strokes impact, over the shots it prints, and interval (row 25)", () => {
  const METRIC = 'approach_proximity_125_175ft';
  // 20 approaches from 150 yd over 10 rounds; 8 greens 30 ft away, 12 misses 20 yd away in the rough: 48 ft on average.
  function band(over: Partial<ApproachShot> = {}): ApproachShot[] {
    return Array.from({ length: 20 }, (_, i) => {
      const hit = i < 8;
      return shot(150, hit ? 30 : 20, hit ? 'feet' : 'yards', hit ? 'green' : 'rough', { round_id: `r-${i % 10}`, par: 4, ...over });
    });
  }
  const price = (shots: ApproachShot[], over: Partial<Parameters<typeof impactFor>[0]> = {}) =>
    impactFor({ counted: countedApproaches(shots).counted, roundsInWindow: 10, distanceLeftFeet: 48, tourFeet: 30, metricId: METRIC, ...over });

  it("is approaches a round times the strokes each one lost against the Tour's expected strokes", () => {
    const imp = price(band());
    const from = getExpectedStrokes('fairway', 150);
    const hit = getExpectedStrokes('green', 10, true) + 1 - from;
    const miss = getExpectedStrokes('rough', 20) + 1 - from;
    const each = (8 * hit + 12 * miss) / 20;
    expect(imp.attempts_per_round).toBe(2);
    expect(imp.strokes_lost_per_approach).toBeCloseTo(each, 3);
    expect(imp.strokes_impact).toBeCloseTo(2 * each, 2);
    expect(imp.strokes_impact).toBeGreaterThan(0.2);
  });

  it('is 0 when the player finishes as close as the Tour (no fabricated leak)', () => {
    expect(price(band(), { distanceLeftFeet: 30.3 }).strokes_impact).toBe(0);
    expect(price(band(), { distanceLeftFeet: 24 }).strokes_impact).toBe(0);
    expect(price(band(), { distanceLeftFeet: 31 }).strokes_impact).toBeGreaterThan(0);
  });

  it('is 0 under the attempt floor', () => {
    expect(price(band().slice(0, 7)).strokes_impact).toBe(0);
  });

  it('prices the same shots the read prints: a lay-up costs nothing', () => {
    const layups = Array.from({ length: 6 }, () => shot(240, 90, 'yards', 'fairway', { par: 5 }));
    const long = band().map((s) => ({ ...s, distance_to_hole_before: 200 }));
    const metricId = 'approach_proximity_175_plus_ft';
    const withThem = price([...long, ...layups], { metricId });
    expect(withThem.attempts_counted).toBe(20);
    expect(withThem).toEqual(price(long, { metricId }));
  });

  it('counts a penalty as one stroke lost', () => {
    const clean = price(band());
    const shots = band();
    shots[19] = { ...shots[19]!, is_penalty: true };
    expect(price(shots).strokes_lost_per_approach).toBeGreaterThan(clean.strokes_lost_per_approach);
  });

  it('divides by every round in the window, not only rounds that used the band', () => {
    expect(price(band(), { roundsInWindow: 20 }).attempts_per_round).toBe(1);
  });

  it('writes the measured impact onto evidence and the interval into prose + detail', async () => {
    mockLoadApproachShots.mockResolvedValue(band());
    const g = new ApproachMissGenerator(PLAYER_ID, '125_175ft');
    const agg = await g.aggregate();
    expect(agg).not.toBeNull();
    const c = g.composeContent(agg!);
    expect(c.evidence.your_value).toBe(48);
    expect(c.evidence.strokes_impact).toBeGreaterThan(0.2);
    expect(c.evidence.strokes_impact_method).toBe('sg_baseline');
    expect(c.content).toMatch(/95% range \d+-\d+%/);
    expect(c.evidence.detail?.green_hit_ci_low).toBeLessThan(40);
    expect(c.evidence.detail?.green_hit_ci_high).toBeGreaterThan(40);
    expect(c.evidence.detail?.distance_left_se).toBeGreaterThan(0);
  });
});
