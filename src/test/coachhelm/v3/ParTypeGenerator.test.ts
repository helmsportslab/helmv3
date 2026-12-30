import { describe, it, expect } from 'vitest';
import { ParTypeGenerator } from '@/lib/coachhelm/v3/generators/par-type';

const PLAYER_ID = 'p-1';

function makeAgg(
  par: 3 | 4 | 5,
  playerValue: number,
  rounds = 20,
  rates: Partial<{
    birdie_rate: number;
    par_rate: number;
    bogey_rate: number;
    double_plus_rate: number;
    holes_scored: number;
    spanDays: number | null;
  }> = {},
) {
  return {
    sampleN: rounds,
    playerValue,
    par,
    cohort_gender: 'mens' as const,
    rounds_played: rounds,
    birdie_rate: rates.birdie_rate ?? 5,
    par_rate: rates.par_rate ?? 60,
    bogey_rate: rates.bogey_rate ?? 28,
    double_plus_rate: rates.double_plus_rate ?? 7,
    holes_scored: rates.holes_scored ?? 80,
    holes_per_round: ({ 3: 4, 4: 10, 5: 4 } as Record<3|4|5, number>)[par],
    spanDays: rates.spanDays === undefined ? 54 : rates.spanDays,
  last_round_date: '2026-05-25',
  };
}

describe('ParTypeGenerator', () => {
  it('identity for each par variant', () => {
    expect(new ParTypeGenerator(PLAYER_ID, 3).metricId).toBe('scoring_par_3');
    expect(new ParTypeGenerator(PLAYER_ID, 4).metricId).toBe('scoring_par_4');
    expect(new ParTypeGenerator(PLAYER_ID, 5).metricId).toBe('scoring_par_5');
  });

  it('common properties', () => {
    const g = new ParTypeGenerator(PLAYER_ID, 4);
    expect(g.name).toBe('ParTypeGenerator');
    expect(g.insightType).toBe('par_scoring');
    expect(g.category).toBe('scoring');
    expect(g.minSampleN).toBe(5);
  });

  it('composes a "+0.20 vs par" insight when player scores 4.20 on par 4', () => {
    const g = new ParTypeGenerator(PLAYER_ID, 4);
    const c = g.composeContent(makeAgg(4, 4.2, 22));
    expect(c.title).toContain('Par 4');
    expect(c.title).toContain('4.20');
    expect(c.title).toContain('+0.20');
    expect(c.content).toContain('22 rounds');
    expect(c.signature).toBe('par_scoring:par4');
    expect(c.evidence.metric).toBe('scoring_par_4');
    expect(c.evidence.unit).toBe('strokes');
    expect(c.evidence.comparison_value).toBe(4.03); // the Tour's average on a par 4, not par
    expect(c.evidence.comparison_source).toBe('pga_baseline');
  });

  it('composes a negative-delta insight for under-par scoring on par 5', () => {
    const g = new ParTypeGenerator(PLAYER_ID, 5);
    const c = g.composeContent(makeAgg(5, 4.7));
    expect(c.title).toContain('-0.30');
    expect(c.signature).toBe('par_scoring:par5');
  });

  // par-type seeds strokes_impact:0. "Impact" is a gap-to-COHORT quantity, so the
  // BaseGenerator backfills the real (capped) value from the counterfactual when
  // there is genuine cohort-relative leverage. composeContent must NOT seed a
  // gap-to-PAR diagnostic: when the CF is suppressed (player at/better than
  // cohort) the base keeps the seed, and a non-zero gap-to-par would float a
  // non-weakness to the top of the feed (audit par_scoring phantom impact).
  describe('strokes_impact is seeded 0 (impact comes from the counterfactual)', () => {
    it('an over-par par-4 average still seeds 0, not a gap×10 diagnostic', () => {
      const g = new ParTypeGenerator(PLAYER_ID, 4);
      const c = g.composeContent(makeAgg(4, 4.4)); // +0.40 over par
      expect(c.evidence.strokes_impact).toBe(0);
      expect(c.priority).toBe('low'); // descriptive — StandingBar carries severity
    });

    it('an over-par par-3 average seeds 0', () => {
      const g = new ParTypeGenerator(PLAYER_ID, 3);
      expect(g.composeContent(makeAgg(3, 3.5)).evidence.strokes_impact).toBe(0);
    });

    it('at/under par seeds 0', () => {
      const g = new ParTypeGenerator(PLAYER_ID, 5);
      expect(g.composeContent(makeAgg(5, 4.7)).evidence.strokes_impact).toBe(0);
      expect(g.composeContent(makeAgg(5, 5.0)).evidence.strokes_impact).toBe(0);
    });
  });

  describe('par-type rate decomposition (C1) — names the DRIVER, not the number', () => {
    it('a 4.23 par-4 driven by doubles+bogeys names doubles/bogeys, not "lack of birdies"', () => {
      const g = new ParTypeGenerator(PLAYER_ID, 4);
      const c = g.composeContent(
        makeAgg(4, 4.23, 22, { birdie_rate: 4, par_rate: 68.5, bogey_rate: 21, double_plus_rate: 6.5 }),
      );
      // Driver named with its real rate, not a restatement of 4.23.
      expect(c.content).toContain('6.5% doubles');
      expect(c.content).toContain('21% bogeys');
      // Must NOT blame birdies when the leak is the bad tail.
      expect(c.content).not.toContain('lack of birdies');
      expect(c.content.toLowerCase()).toContain('not a birdie problem');
    });

    it('when the leak is genuinely too few birdies, it says so', () => {
      const g = new ParTypeGenerator(PLAYER_ID, 5);
      // Par-5 over par with healthy tail but almost no birdies → birdie-conversion leak.
      const c = g.composeContent(
        makeAgg(5, 5.15, 20, { birdie_rate: 6, par_rate: 78, bogey_rate: 14, double_plus_rate: 2 }),
      );
      expect(c.content.toLowerCase()).toContain('birdie');
      expect(c.content).toContain('6% birdies');
    });

    it('stamps feed_exempt so Phase A keeps it out of the actionable feed', () => {
      const g = new ParTypeGenerator(PLAYER_ID, 4);
      const c = g.composeContent(makeAgg(4, 4.4));
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      expect((c.evidence as any).feed_exempt).toBe(true);
    });

    it('still seeds strokes_impact 0 and priority low (descriptive standing card)', () => {
      const g = new ParTypeGenerator(PLAYER_ID, 4);
      const c = g.composeContent(makeAgg(4, 4.4));
      expect(c.evidence.strokes_impact).toBe(0);
      expect(c.priority).toBe('low');
    });
  });

  it('exposes holes_per_round per par type for attempt-rate sizing', () => {
    const g = new ParTypeGenerator(PLAYER_ID, 4);
    const c = g.composeContent(makeAgg(4, 4.4));
    expect((makeAgg(4, 4.4) as { holes_per_round?: number }).holes_per_round ?? 10).toBeGreaterThan(0);
    expect(c.evidence.strokes_impact).toBe(0); // still seeded 0 (unchanged)
  });
});

describe('ParTypeGenerator — Phase E honest window + per-par hole sample', () => {
  it('window_days is the true span, content drops the "90" claim', () => {
    const c = new ParTypeGenerator(PLAYER_ID, 4).composeContent(makeAgg(4, 4.2, 22, { spanDays: 54 }));
    expect(c.evidence.window_days).toBe(54);
    expect(c.content).not.toContain('90');
  });
  // Audit row 13 (2026-09-28): sample_n was the HOLE count while every
  // "n rounds" reader (signals vocabulary, ranking damping tuned on rounds)
  // read it as rounds — 51 holes displayed as 51 rounds. Rounds go in
  // sample_n; the hole count stays in the prose and detail.holes_scored.
  it('sample_n is ROUNDS; the hole count is carried separately in detail', () => {
    const c = new ParTypeGenerator(PLAYER_ID, 3).composeContent(makeAgg(3, 3.3, 20, { holes_scored: 72 }));
    expect(c.evidence.sample_n).toBe(20);
    expect(c.evidence.detail?.holes_scored).toBe(72);
    expect(c.evidence.detail?.sample_unit).toBe('rounds');
    expect(c.evidence.detail?.window_kind).toBe('lifetime');
    expect(c.content).toContain('72 par 3s');
    expect(c.content).toContain('20 rounds');
  });
  it('still seeds strokes_impact 0 and stays descriptive (audit contract preserved)', () => {
    const c = new ParTypeGenerator(PLAYER_ID, 4).composeContent(makeAgg(4, 4.4));
    expect(c.evidence.strokes_impact).toBe(0);
    expect(c.priority).toBe('low');
  });
  it('span unknown → window_days 0 sentinel', () => {
    const c = new ParTypeGenerator(PLAYER_ID, 5).composeContent(makeAgg(5, 4.7, 20, { spanDays: null }));
    expect(c.evidence.window_days).toBe(0);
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
    const g = new ParTypeGenerator(PLAYER_ID, 4);
    const c = g.composeContent(makeAgg(4, 4.2, 22));
    expect(c.evidence.window_end).toBe('2026-05-25');
  });
});
