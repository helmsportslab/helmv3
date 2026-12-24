/**
 * v3 PuttDistanceGenerator (W21) — content composition + signature tests.
 *
 * Doesn't exercise the full BaseGenerator.run() lifecycle (that would
 * need Supabase mocks for cache + standing + counterfactual). Instead
 * we instantiate the generator, hand it a synthetic aggregate, and
 * verify the title / content / signature / evidence shape are correct.
 *
 * The end-to-end orchestrator integration test belongs to W25 (cutover).
 *
 * E7 addition: a focused aggregate() suppression test that mocks the DB
 * boundary so aggregate() sees putt_attempts_25_plus_ft < ATTEMPT_FLOOR
 * and asserts null is returned (sub-floor bands must be suppressed
 * end-to-end, not just in composeContent). The lifecycle harness in
 * generator-base-run-lifecycle.test.ts was NOT extended for this because
 * PuttDistanceGenerator.aggregate() goes through fromUntyped() which calls
 * .from() on the admin client — the lifecycle harness only stubs
 * createAdminClient() to return { __fake: true } without chaining .from(),
 * so wiring the full fluent mock there would duplicate a large amount of
 * mock infrastructure for no additional lifecycle coverage. The focused
 * aggregate mock here is cleaner and exercises the same gate.
 */

import { describe, it, expect, vi } from 'vitest';
import { ATTEMPT_FLOOR } from '@/lib/coachhelm/v3/engine/window-honesty';
import { PuttDistanceGenerator } from '@/lib/coachhelm/v3/generators/putt-distance';

const PLAYER_ID = 'player-test-1';

function makeAgg(overrides: Partial<{
  bucket: '3_5ft' | '5_10ft' | '10_15ft' | '15_25ft' | '25_plus_ft';
  playerValue: number;
  rounds_played: number;
  cohort_gender: 'mens' | 'womens';
  attempts?: number;
  spanDays?: number | null;
}> = {}) {
  return {
    sampleN: overrides.attempts ?? 40,
    playerValue: overrides.playerValue ?? 35,
    bucket: overrides.bucket ?? '10_15ft',
    rawValue: (overrides.playerValue ?? 35) / 100,
    rounds_played: overrides.rounds_played ?? 20,
    cohort_gender: overrides.cohort_gender ?? 'mens',
    attempts: overrides.attempts ?? 40,
    spanDays: overrides.spanDays === undefined ? 54 : overrides.spanDays,
  last_round_date: '2026-05-25',
    attempts_per_round: (overrides.attempts ?? 40) / (overrides.rounds_played ?? 20),
    strokes_impact: 0,
  };
}

describe('PuttDistanceGenerator', () => {
  it('has the right name, insightType, category, minSampleN', () => {
    const g = new PuttDistanceGenerator(PLAYER_ID, '10_15ft');
    expect(g.name).toBe('PuttDistanceGenerator');
    expect(g.insightType).toBe('putt_distance');
    expect(g.category).toBe('putting');
    expect(g.minSampleN).toBe(5);
  });

  it('maps bucket → metricId correctly (incl. lag buckets)', () => {
    expect(new PuttDistanceGenerator(PLAYER_ID, '3_5ft').metricId).toBe('putts_made_3_5ft_pct');
    expect(new PuttDistanceGenerator(PLAYER_ID, '5_10ft').metricId).toBe('putts_made_5_10ft_pct');
    expect(new PuttDistanceGenerator(PLAYER_ID, '10_15ft').metricId).toBe('putts_made_10_15ft_pct');
    expect(new PuttDistanceGenerator(PLAYER_ID, '15_25ft').metricId).toBe('putts_made_15_25ft_pct');
    expect(new PuttDistanceGenerator(PLAYER_ID, '25_plus_ft').metricId).toBe('putts_made_25_plus_ft_pct');
  });

  it('composeContent renders the lag buckets (15-25 / 25+ ft)', () => {
    const lag = new PuttDistanceGenerator(PLAYER_ID, '15_25ft')
      .composeContent(makeAgg({ bucket: '15_25ft', playerValue: 18, rounds_played: 20 }));
    expect(lag.title).toContain('15-25 ft');
    expect(lag.signature).toBe('putt_distance:15_25ft');
    expect(lag.evidence.metric).toBe('putts_made_15_25ft_pct');

    const long = new PuttDistanceGenerator(PLAYER_ID, '25_plus_ft')
      .composeContent(makeAgg({ bucket: '25_plus_ft', playerValue: 6, rounds_played: 20 }));
    expect(long.title).toContain('25+ ft');
    expect(long.signature).toBe('putt_distance:25_plus_ft');
    expect(long.evidence.metric).toBe('putts_made_25_plus_ft_pct');
    // no authoring artifact in content
    expect(long.content).not.toContain('standing card below');
  });

  it('composeContent renders a sensible title + content + signature for 10-15 ft', () => {
    const g = new PuttDistanceGenerator(PLAYER_ID, '10_15ft');
    const composed = g.composeContent(makeAgg({ bucket: '10_15ft', playerValue: 32, rounds_played: 18 }));
    expect(composed.title).toContain('10-15 ft');
    expect(composed.title).toContain('32%');
    expect(composed.content).toContain('18 rounds');
    expect(composed.content).toContain('32%');
    expect(composed.signature).toBe('putt_distance:10_15ft');
  });

  it('composeContent produces evidence with the canonical metric_id + display label', () => {
    const g = new PuttDistanceGenerator(PLAYER_ID, '5_10ft');
    const composed = g.composeContent(makeAgg({ bucket: '5_10ft', playerValue: 55 }));
    expect(composed.evidence.metric).toBe('putts_made_5_10ft_pct');
    expect(composed.evidence.metric_label).toBe('Putts Made 5-10 ft');
    expect(composed.evidence.unit).toBe('percent');
    expect(composed.evidence.your_value).toBe(55);
    expect(composed.evidence.your_value_display).toBe('55%');
    expect(composed.evidence.comparison_source).toBe('pga_baseline');
  });

  it('composeContent confidence_factors.sample_adequacy scales with band attempts and caps at 1', () => {
    const g = new PuttDistanceGenerator(PLAYER_ID, '10_15ft');
    const small = g.composeContent(makeAgg({ attempts: 6 }));
    expect(small.evidence.confidence_factors.sample_adequacy).toBeCloseTo(0.2, 1);
    const large = g.composeContent(makeAgg({ attempts: 60 }));
    expect(large.evidence.confidence_factors.sample_adequacy).toBe(1);
  });

describe('PuttDistanceGenerator — synthesized priority + action (PLAY: driver+action)', () => {
  it('short-makeable band well below PGA → regular-practice verdict + gate drill (Nick 3-5ft 46.5%)', () => {
    const c = new PuttDistanceGenerator(PLAYER_ID, '3_5ft')
      .composeContent(makeAgg({ bucket: '3_5ft', playerValue: 46.5, rounds_played: 15 }));
    // Quality contract: names the gap, the WHY (makeable distance), a SPECIFIC drill.
    expect(c.content.toLowerCase()).toContain('worth regular practice');
    expect(c.content.toLowerCase()).toMatch(/gate drill|short-putt/);
    expect(c.content).toContain('88%'); // the PGA Tour's 88.03%, as a whole number
  });

  it('lag band below PGA → lag-speed / approach-proximity verdict, NOT a stroke fix', () => {
    const c = new PuttDistanceGenerator(PLAYER_ID, '25_plus_ft')
      .composeContent(makeAgg({ bucket: '25_plus_ft', playerValue: 0, rounds_played: 15 }));
    expect(c.content.toLowerCase()).toContain('lag');
    expect(c.content.toLowerCase()).toContain('speed');
    expect(c.content.toLowerCase()).not.toContain('gate drill');
  });

  it('at/above the PGA anchor → strength verdict, no drill prescribed', () => {
    const c = new PuttDistanceGenerator(PLAYER_ID, '5_10ft')
      .composeContent(makeAgg({ bucket: '5_10ft', playerValue: 70, rounds_played: 15 }));
    expect(c.content.toLowerCase()).toContain('above the tour');
    expect(c.content.toLowerCase()).not.toContain('drill');
  });
});

  // gen-putt-distance-1: comparison_value was hard-coded 0 → "95% vs 0% PGA"
  // inverted anchor in the WhyPopover. It now carries the real PGA Tour make %
  // per bucket (golf_pga_standards), so the flat comparison agrees with the bar.
  describe('gen-putt-distance-1 real PGA comparison_value', () => {
    it('each bucket carries its real PGA Tour make % (never 0)', () => {
      const expectations: Array<[ '3_5ft' | '5_10ft' | '10_15ft' | '15_25ft' | '25_plus_ft', number ]> = [
        ['3_5ft', 88.03],
        ['5_10ft', 56.64],
        ['10_15ft', 30.82],
        ['15_25ft', 16.35],
        ['25_plus_ft', 5.47],
      ];
      for (const [bucket, pga] of expectations) {
        const c = new PuttDistanceGenerator(PLAYER_ID, bucket)
          .composeContent(makeAgg({ bucket, playerValue: 50 }));
        expect(c.evidence.comparison_value).toBe(pga);
        expect(c.evidence.comparison_value).not.toBe(0);
        expect(c.evidence.comparison_source).toBe('pga_baseline');
      }
    });

    it('content cites the PGA Tour anchor (not a bare make %)', () => {
      // 88.03 → "88" (PGA 3-5 ft Tour make %).
      const c = new PuttDistanceGenerator(PLAYER_ID, '3_5ft')
        .composeContent(makeAgg({ bucket: '3_5ft', playerValue: 95 }));
      expect(c.content).toContain('PGA Tour players make 88%.');
    });
  });

  describe('PuttDistanceGenerator — per-gender anchor', () => {
    function aggG(overrides: Partial<{ playerValue: number; rounds: number; bucket: '3_5ft'; gender: 'mens'|'womens' }> = {}) {
      return {
        sampleN: 40,
        playerValue: overrides.playerValue ?? 78,
        bucket: (overrides.bucket ?? '3_5ft') as '3_5ft',
        rawValue: (overrides.playerValue ?? 78) / 100,
        rounds_played: overrides.rounds ?? 12,
        cohort_gender: overrides.gender ?? 'mens',
        attempts: 40,
        spanDays: 54,
  last_round_date: '2026-05-25',
      };
    }

    it("women's 3-5ft anchor is the LPGA 86%, not the men's 88%", () => {
      const c = new PuttDistanceGenerator(PLAYER_ID, '3_5ft').composeContent(aggG({ gender: 'womens' }));
      expect(c.evidence.comparison_value).toBe(86);
      expect(c.content).toContain('86%');
    });
    it("men's 3-5ft anchor is the live PGA Tour 88.03% (CH-C31)", () => {
      const c = new PuttDistanceGenerator(PLAYER_ID, '3_5ft').composeContent(aggG({ gender: 'mens' }));
      expect(c.evidence.comparison_value).toBe(88.03);
    });
  });
});

describe('PuttDistanceGenerator — Phase E band attempts, gate, and honest window', () => {
  const PID2 = 'player-test-1';
  function mk(overrides: Partial<{ bucket: '3_5ft'|'5_10ft'|'10_15ft'|'15_25ft'|'25_plus_ft'; playerValue: number; rounds_played: number; attempts: number; spanDays: number | null; }> = {}) {
    const attempts = overrides.attempts ?? 40;
    return {
      sampleN: attempts,
      playerValue: overrides.playerValue ?? 35,
      bucket: (overrides.bucket ?? '10_15ft') as '10_15ft',
      rawValue: (overrides.playerValue ?? 35) / 100,
      rounds_played: overrides.rounds_played ?? 20,
      cohort_gender: 'mens' as const,
      attempts,
      spanDays: overrides.spanDays === undefined ? 54 : overrides.spanDays,
  last_round_date: '2026-05-25',
    };
  }
  it('stamps sample_n as band ATTEMPTS, not lifetime rounds', () => {
    const c = new PuttDistanceGenerator(PID2, '25_plus_ft')
      .composeContent(mk({ bucket: '25_plus_ft', playerValue: 0, attempts: 31, rounds_played: 15 }));
    expect(c.evidence.sample_n).toBe(31);
  });
  it('a 0% band discloses its attempt count (no naked "0% from 25+ ft")', () => {
    const c = new PuttDistanceGenerator(PID2, '25_plus_ft')
      .composeContent(mk({ bucket: '25_plus_ft', playerValue: 0, attempts: 31 }));
    expect(c.content).toContain('0%');
    expect(c.content).toMatch(/31 attempts/);
  });
  it('window_days carries the true lifetime span, never a fixed 90', () => {
    const c = new PuttDistanceGenerator(PID2, '10_15ft').composeContent(mk({ spanDays: 54 }));
    expect(c.evidence.window_days).toBe(54);
    expect(c.content).not.toContain('90');
    expect(c.content).not.toContain('last 90');
  });
  it('falls back to a conservative window_days when span is unknown (still not 90)', () => {
    const c = new PuttDistanceGenerator(PID2, '10_15ft').composeContent(mk({ spanDays: null }));
    expect(c.evidence.window_days).toBe(0);
  });
  it('content frames the sample as rounds for context but the RATE as band attempts', () => {
    const c = new PuttDistanceGenerator(PID2, '5_10ft')
      .composeContent(mk({ bucket: '5_10ft', playerValue: 55, attempts: 82, rounds_played: 20 }));
    expect(c.content).toContain('82 attempts');
    expect(c.content).toContain('20 rounds');
  });
});

// ---------------------------------------------------------------------------
// E7 suppression test — focused aggregate() mock (path: PuttDistanceGenerator.test.ts)
//
// Why here, not in generator-base-run-lifecycle.test.ts:
//   PuttDistanceGenerator.aggregate() calls fromUntyped(adminClient, table),
//   which calls adminClient.from(table) on the result of createAdminClient().
//   The lifecycle harness stubs createAdminClient() to return { __fake: true }
//   without chaining .from() — so mounting the full fluent chain mock there
//   would require duplicating a large mock infrastructure for no extra lifecycle
//   coverage. This focused mock is the idiomatic path for testing the DB gate.
// ---------------------------------------------------------------------------

// Declare the mock controls at module scope so vi.mock() hoisting can see them.
const maybeSingleMock = vi.fn();

vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: () => ({}),
}));

vi.mock('@/lib/supabase/untyped', () => ({
  fromUntyped: (_client: unknown, _table: string) => ({
    select: () => ({
      eq: () => ({
        maybeSingle: maybeSingleMock,
      }),
    }),
  }),
}));

vi.mock('@/lib/coachhelm/v3/counterfactual/player-cohort-loader', () => ({
  loadPlayerCohort: vi.fn().mockResolvedValue({ gender: 'mens', level: null }),
}));

// No standing row → the measured impact gaps to the gender anchor (men: Tour).
vi.mock('@/lib/coachhelm/v3/standing/loader', () => ({
  loadStandingForMetric: vi.fn().mockResolvedValue(null),
}));

describe('PuttDistanceGenerator — player-own attempts per round (audit defect 7)', () => {
  it('sizes the 3-5 ft impact from the player\'s own attempts, not the fixed 0.10/pp constant', async () => {
    // 60 band putts over 20 rounds = 3 per round, making 80% vs Tour 88.03%.
    maybeSingleMock.mockResolvedValue({
      data: {
        player_id: 'p-d7',
        rounds_played: 20,
        first_round_date: '2026-06-01',
        last_round_date: '2026-09-01',
        putt_make_pct_3_5ft: 80,
        putt_attempts_3_5ft: 60,
      },
      error: null,
    });
    const g = new PuttDistanceGenerator('p-d7', '3_5ft');
    const agg = await g.aggregate();
    expect(agg?.attempts_per_round).toBe(3);
    // 8.03 pp × 3 putts/round × 1 stroke = 0.241. The old constant path gave
    // The per-point constant (8.0 × 0.10 = 0.8) — the audit's ~2× (here 3.3×) overstatement.
    expect(agg?.strokes_impact).toBeCloseTo(0.2409, 3);
    const c = g.composeContent(agg!);
    // Below the 0.3 display floor? No — but either way the row carries its
    // measured value, so it ranks on strokes rather than the priority floor.
    expect(c.evidence.strokes_impact).toBeCloseTo(0.2409, 3);
    expect(c.evidence.detail?.attempts_per_round).toBe(3);
  });

  it('publishes the make-% interval next to the number (audit row 24)', async () => {
    maybeSingleMock.mockResolvedValue({
      data: {
        player_id: 'p-ci',
        rounds_played: 10,
        first_round_date: '2026-06-01',
        last_round_date: '2026-09-01',
        putt_make_pct_10_15ft: 25,
        putt_attempts_10_15ft: 12,
      },
      error: null,
    });
    const g = new PuttDistanceGenerator('p-ci', '10_15ft');
    const c = g.composeContent((await g.aggregate())!);
    // F-0070: the interval rides in the same bracket as the attempts, once ("likely", not "95% range").
    expect(c.content).toMatch(/12 attempts, likely \d+–\d+%\)/);
    expect(c.evidence.detail?.make_ci_low).toBeLessThan(25);
    expect(c.evidence.detail?.make_ci_high).toBeGreaterThan(25);
  });

  it('writes 0 impact at or above the anchor (a strength is not a leak)', async () => {
    maybeSingleMock.mockResolvedValue({
      data: {
        player_id: 'p-s',
        rounds_played: 10,
        first_round_date: '2026-06-01',
        last_round_date: '2026-09-01',
        putt_make_pct_5_10ft: 70,
        putt_attempts_5_10ft: 30,
      },
      error: null,
    });
    const agg = await new PuttDistanceGenerator('p-s', '5_10ft').aggregate();
    expect(agg?.strokes_impact).toBe(0);
  });
});

describe('PuttDistanceGenerator — E7 aggregate() ATTEMPT_FLOOR suppression (end-to-end gate)', () => {
  it('returns null when putt_attempts_25_plus_ft is ATTEMPT_FLOOR-1 (sub-floor band is suppressed)', async () => {
    // ATTEMPT_FLOOR is 8; this band has 7 attempts — exactly one below floor.
    maybeSingleMock.mockResolvedValue({
      data: {
        player_id: 'p-e7',
        rounds_played: 10,
        first_round_date: '2026-01-01',
        last_round_date: '2026-06-01',
        putt_make_pct_25_plus_ft: 0.10, // non-null so raw value passes the null check
        putt_attempts_25_plus_ft: ATTEMPT_FLOOR - 1, // 7 — below the gate
      },
      error: null,
    });

    const result = await new PuttDistanceGenerator('p-e7', '25_plus_ft').aggregate();
    expect(result).toBeNull();
  });
});

/**
 * `evidence.window_end` is blank on every row this generator writes.
 *
 * Measured against production 2026-08-18 across the five generators that call
 * `staleDataSuffix`:
 *
 *     insight_type        rows   window_end set   "Data through" in content
 *     putt_distance        109         0                    95
 *     par_scoring           69         0                    54
 *     course_management     47        47                    36
 *     tee_strategy          40         0                    26
 *     scrambling            22         0                    20
 *
 * Only `course_management` populates it. The other four hardcode
 * `window_end: ''` — while 195 of those same rows successfully rendered
 * "Data through <date>" into their prose from `agg.last_round_date`. The date
 * is on the aggregate and in the sentence; it just never reached the field a
 * consumer can read.
 *
 * That blank is what makes #1505 unfixable at the read path: the staleness
 * disclosure is computed once at write time and goes wrong as the row ages,
 * and the obvious repair — derive it when rendering — needs `window_end`,
 * which is empty on 240 of 287 rows.
 */
describe('evidence.window_end carries the newest contributing round', () => {
  it('is the aggregate last_round_date, not an empty string', () => {
    const g = new PuttDistanceGenerator(PLAYER_ID, '10_15ft');
    const c = g.composeContent(makeAgg({ bucket: '10_15ft', playerValue: 32, rounds_played: 18 }));
    expect(c.evidence.window_end).toBe('2026-05-25');
  });
});

describe('NUM-12: the frozen window text is always dated', () => {
  it('stamps "Data through <newest round>" even when the data is fresh', () => {
    const g = new PuttDistanceGenerator(PLAYER_ID, '10_15ft');
    const c = g.composeContent(makeAgg({ bucket: '10_15ft', playerValue: 32, rounds_played: 18 }));
    expect(c.content).toContain('Data through 2026-05-25.');
  });
});
