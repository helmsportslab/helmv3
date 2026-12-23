import { describe, it, expect } from 'vitest';
import { PuttSlopeBiasGenerator, selectDownhillPenaltyCut, bandForSlopePenalty, longerPuttsLevelOut } from '../putt-slope-bias';
import type { PuttSlopeBiasAggregate, PuttSlopeRow } from '../putt-slope-bias';

const gen = new PuttSlopeBiasGenerator('49ffe06d-9b22-4f2f-8c69-f56badbbde6b');

function agg(overrides: Partial<PuttSlopeBiasAggregate>): PuttSlopeBiasAggregate {
  return {
    sampleN: 12, playerValue: 0, rounds_played: 12,
    band: '0-3 ft', downhill_pct: 55, level_pct: 96, gap_pp: 41, downhill_n: 13, level_n: 13,
    longer: null,
    ...overrides,
  };
}

function row(slope: string, distFt: number, made: boolean): PuttSlopeRow {
  return { putt_slope: slope, dist_ft: distFt, made };
}

// composeContent is only ever called by BaseGenerator.run() with a real,
// significant cut — aggregate() returns null (no row written) for every
// non-qualifying case (see the aggregate()-level tests below and the "no
// insight" design-choice comment in putt-slope-bias.ts). These tests cover
// the one shape composeContent ever receives in production.
describe('PuttSlopeBiasGenerator.composeContent — quality contracts', () => {
  it('emits a band-scoped downhill claim citing the sample and the gap', () => {
    const c = gen.composeContent(agg({}));
    expect(c.content).toContain('0-3 ft');
    expect(c.content).toContain('55%');
    expect(c.content).toContain('96%');
    expect(c.content).toContain('41');
    // The sample is the evidence's (sample_n, and each side in detail), never a "(n=…)" aside in the prose.
    expect(c.content).not.toContain('n=');
    expect(c.evidence.sample_n).toBe(26);
    expect(c.title).toBe('Downhill putts from 0-3 ft: a real penalty');
    expect(c.content.startsWith('From 0-3 ft, you')).toBe(true);
    expect(c.evidence.metric_label).toBe('Make rate, downhill vs level, same distance');
    expect(c.content.toLowerCase()).toMatch(/ladder drill|dying the ball/);
    expect(c.priority).toBe('medium');
    expect(c.signature).toBe('putt_slope_bias:0-3 ft');
  });

  it('frames the pace-control mechanism as a hypothesis, not a stated fact', () => {
    const c = gen.composeContent(agg({}));
    expect(c.content.toLowerCase()).toMatch(/consistent with/);
    // Never asserts the mechanism as settled ("this is X"), and title stays
    // scoped to the measured claim (the penalty), not the inferred cause.
    expect(c.title.toLowerCase()).not.toContain('pace-control');
  });

  it('costs the gap: downhill putts a round × the gap to level putts × one stroke a miss (CH-C32)', () => {
    // 20 downhill putts over 12 rounds = 1.67 a round × 25 points = 0.42 strokes.
    const c = gen.composeContent(agg({ band: '4-6 ft', downhill_pct: 40, level_pct: 65, gap_pp: 25, downhill_n: 20, level_n: 18 }));
    expect(c.evidence.strokes_impact).toBeCloseTo(0.42, 2);
  });

  it('always compares against LEVEL putts, never uphill or severe', () => {
    const c = gen.composeContent(agg({ downhill_pct: 50, level_pct: 90, gap_pp: 40, downhill_n: 10, level_n: 10 }));
    expect(c.content.toLowerCase()).not.toContain('uphill');
    expect(c.content.toLowerCase()).not.toContain('severe');
    expect(c.evidence.comparison_label?.toLowerCase()).toContain('level');
  });

  it('does not use filler coaching language', () => {
    const c = gen.composeContent(agg({ band: '4-6 ft', downhill_pct: 45, level_pct: 68, gap_pp: 23, downhill_n: 15, level_n: 14 }));
    expect(c.content.toLowerCase()).not.toContain('monitor this');
    expect(c.content.toLowerCase()).not.toContain('discuss with your coach');
  });
});

describe('bandForSlopePenalty', () => {
  it('buckets 0-3 ft and 4-6 ft, excludes 7 ft+', () => {
    expect(bandForSlopePenalty(0)).toBe('0-3 ft');
    expect(bandForSlopePenalty(3.9)).toBe('0-3 ft');
    expect(bandForSlopePenalty(4)).toBe('4-6 ft');
    expect(bandForSlopePenalty(6.9)).toBe('4-6 ft');
    expect(bandForSlopePenalty(7)).toBeNull();
    expect(bandForSlopePenalty(10)).toBeNull();
  });
});

describe('selectDownhillPenaltyCut — distance-band-controlled downhill vs level', () => {
  it('emits when a player has a real downhill penalty in 0-3 ft (30 downhill putts, 16 misses)', () => {
    // 0-3 ft: level 14/15 made (93.3%), downhill 14/30 made (46.7%) — a real,
    // matched-distance gap with enough downhill putts and misses behind it.
    const rows = [
      ...Array(14).fill(0).map(() => row('level', 2, true)),
      ...Array(1).fill(0).map(() => row('level', 2, false)),
      ...Array(14).fill(0).map(() => row('downhill', 2, true)),
      ...Array(16).fill(0).map(() => row('downhill', 2, false)),
    ];
    const cut = selectDownhillPenaltyCut(rows);
    expect(cut).not.toBeNull();
    expect(cut!.band).toBe('0-3 ft');
    expect(cut!.gap_pp).toBeGreaterThan(12);
    expect(cut!.downhill_pct).toBeLessThan(cut!.level_pct);
  });

  it('REGRESSION (the confound): pooling across bands fakes a big gap, but within-band there is none', () => {
    // Mirrors the real bug: level putts skew to the easy 0-3 ft band (n=40,
    // high make%), downhill putts skew to the harder 4-6 ft band (n=40,
    // lower make%) — a mix-shift artifact, not a slope effect. WITHIN each
    // band the make% is IDENTICAL for level vs downhill (no real gap).
    const rows: PuttSlopeRow[] = [
      // 0-3 ft: level heavily represented (40, 90% make), downhill sparse but
      // still >=8 (10, 90% make) — SAME rate, no real gap.
      ...Array(36).fill(0).map(() => row('level', 2, true)),
      ...Array(4).fill(0).map(() => row('level', 2, false)),
      ...Array(9).fill(0).map(() => row('downhill', 2, true)),
      ...Array(1).fill(0).map(() => row('downhill', 2, false)),
      // 4-6 ft: downhill heavily represented (40, 30% make), level sparse but
      // still >=8 (10, 30% make) — SAME rate, no real gap.
      ...Array(3).fill(0).map(() => row('level', 5, true)),
      ...Array(7).fill(0).map(() => row('level', 5, false)),
      ...Array(12).fill(0).map(() => row('downhill', 5, true)),
      ...Array(28).fill(0).map(() => row('downhill', 5, false)),
    ];

    // Sanity: pooling WITHOUT band control would fake a huge gap (78% vs 42%,
    // a 36-point "penalty" that is pure mix-shift). This is exactly the bug
    // this generator must not reproduce.
    const pooledLevel = rows.filter((r) => r.putt_slope === 'level');
    const pooledDownhill = rows.filter((r) => r.putt_slope === 'downhill');
    const pooledLevelPct =
      (pooledLevel.filter((r) => r.made).length / pooledLevel.length) * 100;
    const pooledDownhillPct =
      (pooledDownhill.filter((r) => r.made).length / pooledDownhill.length) * 100;
    expect(pooledLevelPct - pooledDownhillPct).toBeGreaterThan(30); // the fake gap exists

    // The real, distance-band-controlled selector must reject it.
    expect(selectDownhillPenaltyCut(rows)).toBeNull();
  });

  it('returns null below the n>=8/side minimum', () => {
    const rows = [
      ...Array(5).fill(0).map(() => row('level', 2, true)),
      ...Array(5).fill(0).map(() => row('downhill', 2, false)),
    ];
    expect(selectDownhillPenaltyCut(rows)).toBeNull();
  });

  it('never emits for 7-10 ft — no signal there by design', () => {
    // Even a huge, lopsided gap at 7-10 ft must not surface: the band is
    // outside bandForSlopePenalty's range, so these rows are excluded
    // entirely rather than banded.
    const rows = [
      ...Array(30).fill(0).map(() => row('level', 8, true)),
      ...Array(30).fill(0).map(() => row('downhill', 8, false)),
    ];
    expect(selectDownhillPenaltyCut(rows)).toBeNull();
  });

  it('the z-test gate rejects a small-but-noisy gap even above the n minimum', () => {
    // 0-3 ft: level 5/9 (55.6%) vs downhill 14/30 (46.7%) — an 8.9pp gap,
    // below the 12pp effect floor, with both sides over their minimums.
    const rows = [
      ...Array(5).fill(0).map(() => row('level', 2, true)),
      ...Array(4).fill(0).map(() => row('level', 2, false)),
      ...Array(14).fill(0).map(() => row('downhill', 2, true)),
      ...Array(16).fill(0).map(() => row('downhill', 2, false)),
    ];
    expect(selectDownhillPenaltyCut(rows)).toBeNull();
  });

  it('never emits when downhill is actually the STRONGER side (backwards gap)', () => {
    // A clearly significant gap in the wrong direction (downhill 52/60 vs
    // level 7/15) must not be reframed as a "downhill penalty".
    const rows = [
      ...Array(52).fill(0).map(() => row('downhill', 2, true)),
      ...Array(8).fill(0).map(() => row('downhill', 2, false)),
      ...Array(7).fill(0).map(() => row('level', 2, true)),
      ...Array(8).fill(0).map(() => row('level', 2, false)),
    ];
    expect(selectDownhillPenaltyCut(rows)).toBeNull();
  });

  it('picks the single strongest qualifying band when both qualify', () => {
    // 0-3 ft: level 14/15 (93.3%) vs downhill 14/30 (46.7%) — ~47pp gap, qualifies.
    // 4-6 ft: level 20/25 (80%) vs downhill 15/31 (48%) — ~32pp gap, qualifies too.
    // The stronger cut (0-3 ft, ~47pp > ~32pp) must be the one returned.
    const rows = [
      ...Array(14).fill(0).map(() => row('level', 2, true)),
      ...Array(1).fill(0).map(() => row('level', 2, false)),
      ...Array(14).fill(0).map(() => row('downhill', 2, true)),
      ...Array(16).fill(0).map(() => row('downhill', 2, false)),
      ...Array(20).fill(0).map(() => row('level', 5, true)),
      ...Array(5).fill(0).map(() => row('level', 5, false)),
      ...Array(15).fill(0).map(() => row('downhill', 5, true)),
      ...Array(16).fill(0).map(() => row('downhill', 5, false)),
    ];
    const cut = selectDownhillPenaltyCut(rows);
    expect(cut).not.toBeNull();
    expect(cut!.band).toBe('0-3 ft');
  });
});

describe('audit row 27 — the stored value is what the metric name says', () => {
  it('your_value is the downhill PENALTY (level − downhill, pp), not the downhill make %', () => {
    const c = gen.composeContent(agg({ downhill_pct: 55, level_pct: 96, gap_pp: 41 }));
    expect(c.evidence.metric).toBe('putt_slope_downhill_penalty_pct');
    expect(c.evidence.your_value).toBe(41);
    // The comparison is "no penalty", and lower is better for a penalty.
    expect(c.evidence.comparison_value).toBe(0);
    expect(c.evidence.polarity).toBe('lower_better');
    // Both make rates stay machine-readable next to the gap.
    expect(c.evidence.detail).toMatchObject({ downhill_pct: 55, level_pct: 96, downhill_n: 13, level_n: 13 });
  });
});

describe('audit row 27 — correction for the two-band search', () => {
  it('rejects a cut that is significant at 0.05 but not at the Bonferroni 0.025', () => {
    // 0-3 ft: level 14/20 (70%) vs downhill 12/30 (40%), p ≈ 0.04.
    const rows = [
      ...Array(14).fill(0).map(() => row('level', 2, true)),
      ...Array(6).fill(0).map(() => row('level', 2, false)),
      ...Array(12).fill(0).map(() => row('downhill', 2, true)),
      ...Array(18).fill(0).map(() => row('downhill', 2, false)),
    ];
    expect(selectDownhillPenaltyCut(rows)).toBeNull();
  });
});

describe('CH-C55 — a downhill read needs downhill misses, and "smaller beyond 6 ft" needs longer putts', () => {
  const putts = (slope: string, dist: number, made: number, missed: number): PuttSlopeRow[] => [
    ...Array.from({ length: made }, () => row(slope, dist, true)),
    ...Array.from({ length: missed }, () => row(slope, dist, false)),
  ];

  it('three misses give no read, however many level putts went in', () => {
    // 5 of 8 downhill against 40 of 40 level passes the z-test; it is still three putts.
    expect(selectDownhillPenaltyCut([...putts('level', 2, 40, 0), ...putts('downhill', 2, 5, 3)])).toBeNull();
  });

  it('needs fifteen level putts to compare with', () => {
    const downhill = putts('downhill', 2, 15, 15);
    expect(selectDownhillPenaltyCut([...putts('level', 2, 14, 0), ...downhill])).toBeNull();
    expect(selectDownhillPenaltyCut([...putts('level', 2, 15, 0), ...downhill])).not.toBeNull();
  });

  it('thirty downhill putts with seven misses give no read; eight do', () => {
    const level = putts('level', 2, 60, 0);
    expect(selectDownhillPenaltyCut([...level, ...putts('downhill', 2, 23, 7)])).toBeNull();
    expect(selectDownhillPenaltyCut([...level, ...putts('downhill', 2, 22, 8)])).not.toBeNull();
  });

  it('says "smaller beyond 6 ft" only when longer putts are on file and show it, and prints both rates', () => {
    const longer = longerPuttsLevelOut([...putts('level', 8, 20, 20), ...putts('downhill', 9, 20, 20)], 41);
    expect(longer).toEqual({ downhill_pct: 50, level_pct: 50, downhill_n: 40, level_n: 40 });

    const shown = gen.composeContent(agg({ longer: { ...longer!, downhill_pct: 47, level_pct: 51 } }));
    expect(shown.content).toContain('smaller beyond 6 ft');
    expect(shown.content).not.toContain('line matters more');
    expect(shown.content).toContain('From 7-10 ft the rates are 47% downhill and 51% level.');

    const notShown = gen.composeContent(agg({ longer: null }));
    expect(notShown.content).not.toContain('smaller beyond 6 ft');
    expect(notShown.content).toContain("the putts on file don't show whether it holds from longer range");
  });

  it('too few longer putts, or longer putts that show a gap too, do not support it', () => {
    expect(longerPuttsLevelOut([...putts('level', 8, 15, 14), ...putts('downhill', 8, 20, 20)], 41)).toBeNull();
    expect(longerPuttsLevelOut([...putts('level', 8, 28, 12), ...putts('downhill', 8, 16, 24)], 41)).toBeNull();
    // Level rates on 30 a side still allow a gap of about 25 points, so they can't rule out one of 20.
    expect(longerPuttsLevelOut([...putts('level', 8, 15, 15), ...putts('downhill', 8, 15, 15)], 20)).toBeNull();
  });
});
