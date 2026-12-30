import { describe, it, expect } from 'vitest';
import {
  cohortAnchor,
  cohortAnchorLabel,
  cohortAnchorSource,
  cohortAnchorProvenance,
  cohortAnchorMetricIds,
  type CohortGender,
} from '@/lib/coachhelm/v3/counterfactual/cohort-baselines';
import * as baselines from '@/lib/coachhelm/v3/counterfactual/cohort-baselines';
import { TOUR_STANDARDS } from '@/lib/golf/benchmarks/tour';

describe('cohortAnchor', () => {
  it('returns the men\'s Tour value unchanged for mens (no behavior change)', () => {
    // Men's 3-5ft Tour make % is the existing PGA_MAKE_PCT_BY_BUCKET value.
    expect(cohortAnchor('putts_made_3_5ft_pct', 'mens')).toBe(88.03);
    expect(cohortAnchor('scrambling_pct_sand', 'mens')).toBe(54.84);
  });

  it("a women's team gets the LPGA Tour value, never a college estimate (Q-88)", () => {
    expect(cohortAnchor('scrambling_pct_sand', 'womens')).toBe(TOUR_STANDARDS.lpga.scramblingPct.sand);
    expect(cohortAnchor('scrambling_pct_rough', 'womens')).toBe(TOUR_STANDARDS.lpga.scramblingPct.rough);
    expect(cohortAnchor('scrambling_pct_fairway', 'womens')).toBe(TOUR_STANDARDS.lpga.scramblingPct.fairway);
    expect(cohortAnchor('gir_pct', 'womens')).toBe(TOUR_STANDARDS.lpga.girPct);
    expect(cohortAnchor('putts_made_3_5ft_pct', 'womens')).toBe(TOUR_STANDARDS.lpga.putts['3_5']);
  });

  it("men's scrambling and GIR match golf_pga_standards (65 / 56.9 / 54.84, GIR 66.75)", () => {
    expect(cohortAnchor('scrambling_pct_fairway', 'mens')).toBe(65);
    expect(cohortAnchor('scrambling_pct_rough', 'mens')).toBe(56.9);
    expect(cohortAnchor('gir_pct', 'mens')).toBe(66.75);
  });

  it('returns null for an unknown metric (caller falls back to pga_value)', () => {
    expect(cohortAnchor('not_a_metric' as never, 'womens' as CohortGender)).toBeNull();
  });
});

describe('approach distances carry no anchor here (CH-C52)', () => {
  it('cohortAnchor(approach_proximity_*) is null: the read takes the Tour feet from benchmarks/tour', () => {
    for (const id of ['approach_proximity_50_125ft', 'approach_proximity_125_175ft', 'approach_proximity_175_plus_ft']) {
      expect(cohortAnchor(id, 'mens')).toBeNull();
      expect(cohortAnchor(id, 'womens')).toBeNull();
    }
  });

  it('holds no greens-hit figure by distance for either tour: none is published', () => {
    expect(Object.keys(baselines).filter((k) => /green.?hit/i.test(k))).toEqual([]);
  });
});

describe('anchor labels and sources say what the number is (repair plan N16)', () => {
  it('labels name the tour, and the source is always the Tour baseline', () => {
    expect(cohortAnchorLabel('womens', 'sand save')).toBe('LPGA Tour sand save avg');
    expect(cohortAnchorLabel('mens', 'sand save')).toBe('PGA Tour sand save avg');
    expect(cohortAnchorSource('womens')).toBe('pga_baseline');
    expect(cohortAnchorSource('mens')).toBe('pga_baseline');
  });
});

/**
 * N16 typed-provenance guard: every COHORT_ANCHORS entry
 * now carries a `provenance`/`sourceNote` pair next to the number, so this
 * check is a real data assertion, not a read of prose.
 */
describe('typed provenance metadata (repair plan N16)', () => {
  it("every women's anchor is a measured LPGA row", () => {
    for (const id of cohortAnchorMetricIds()) {
      const p = cohortAnchorProvenance(id, 'womens');
      expect(p, `no provenance for ${id}/womens`).not.toBeNull();
      expect(p!.provenance).toBe('measured');
      expect(p!.sourceNote).toMatch(/tour=lpga/);
    }
  });

  it('men\'s putt-make / scrambling / GIR anchors are provenance "measured" (golf_pga_standards, verified 2026-06-06)', () => {
    for (const id of cohortAnchorMetricIds()) {
      const p = cohortAnchorProvenance(id, 'mens');
      expect(p, `no provenance for ${id}/mens`).not.toBeNull();
      expect(p!.provenance).toBe('measured');
      expect(p!.sourceNote).toMatch(/golf_pga_standards/);
    }
  });

  it('cohortAnchorMetricIds() enumerates every metric a test/audit needs to check (stays in sync with COHORT_ANCHORS)', () => {
    const ids = cohortAnchorMetricIds();
    expect(ids).toContain('putts_made_3_5ft_pct');
    expect(ids).toContain('scrambling_pct_sand');
    expect(ids).toContain('gir_pct');
    // approach_proximity_* ids are deliberately absent: see "approach
    // distances carry no anchor here" above.
    expect(ids).not.toContain('approach_proximity_50_125ft');
  });
});
