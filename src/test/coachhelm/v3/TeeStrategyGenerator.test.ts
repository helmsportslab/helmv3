import { describe, it, expect } from 'vitest';
import {
  MIN_TEE_SHOTS_PER_SIDE,
  TeeStrategyGenerator,
  compareTeeShots,
} from '@/lib/coachhelm/v3/generators/tee-strategy';
import type { TeeStrategyShot } from '@/lib/coachhelm/v3/engine/opening-tee-shots';
import { resolveInsightFraming } from '@/lib/coachhelm/v3/engine/root-cause';
import { sameNumbers } from '@/lib/coachhelm/v3/engine/coach-voice';

const PLAYER_ID = 'p-1';

/** `n` tee shots around `average`, spread `spread` either side, four to a round. */
function shots(
  club: TeeStrategyShot['club_type'],
  n: number,
  average: number,
  over: { par?: 4 | 5; yards?: number; spread?: number; round?: string } = {},
): TeeStrategyShot[] {
  const { par = 4, yards = 410, spread = 0.2, round = 'r' } = over;
  return Array.from({ length: n }, (_, i) => ({
    round_id: `${round}${Math.floor(i / 4)}`,
    hole_number: (i % 18) + 1,
    club_type: club,
    par,
    yards,
    strokes_gained: average + (n % 2 === 1 && i === n - 1 ? 0 : i % 2 === 0 ? spread : -spread),
  }));
}

function compose(list: TeeStrategyShot[]) {
  const comparison = compareTeeShots(list);
  if (!comparison) throw new Error('expected a read');
  return new TeeStrategyGenerator(PLAYER_ID).composeContent({
    ...comparison,
    sampleN: comparison.driverN,
    playerValue: comparison.driverMean,
    windowRoundIds: comparison.roundIds,
    last_round_date: '2026-05-25',
    roundsInWindow: new Set(list.map((s) => s.round_id)).size,
  });
}

const COSTS = [...shots('driver', 40, -0.25), ...shots('non_driver', 24, -0.05)];
const GAINS = [...shots('driver', 40, 0.1), ...shots('non_driver', 24, -0.1)];

describe('TeeStrategyGenerator', () => {
  it('identity matches the BaseGenerator contract', () => {
    const g = new TeeStrategyGenerator(PLAYER_ID);
    expect(g.name).toBe('TeeStrategyGenerator');
    expect(g.insightType).toBe('tee_strategy');
    // Files under 'tee' so it feeds the "Off the Tee" theme.
    expect(g.category).toBe('tee');
    expect(g.metricId).toBe('sg_ott');
    expect(g.minSampleN).toBe(20);
    expect(MIN_TEE_SHOTS_PER_SIDE).toBe(20);
  });

  it('driver that costs strokes is a high priority leak, priced at what it cost', () => {
    const c = compose(COSTS);
    expect(c.title).toBe('Driver may be costing you more than it gains');
    expect(c.signature).toBe('tee_strategy:laggy');
    expect(c.priority).toBe('high');
    expect(resolveInsightFraming(c.framing, c.evidence)).toBe('leak');
    expect(c.content).toContain('On par 4s of similar length, your driver tee shots cost 0.20 strokes a shot more');
    expect(c.content).toContain('40 driver and 24 non-driver tee shots over 10 rounds, penalties included');
    // 0.20 a shot, 40 driver tee shots over 10 rounds.
    expect(c.evidence.strokes_impact).toBeCloseTo(0.8, 4);
    expect(c.evidence.strokes_impact_method).toBe('peer_delta');
  });

  it('driver that gains strokes is a strength with no cost', () => {
    const c = compose(GAINS);
    expect(c.title).toBe('Driver is performing: keep it in play');
    expect(c.signature).toBe('tee_strategy:sharp');
    expect(c.priority).toBe('low');
    expect(resolveInsightFraming(c.framing, c.evidence)).toBe('strength');
    expect(c.content).toContain('gain 0.20 strokes a shot over your non-driver tee shots');
    expect(c.evidence.strokes_impact).toBe(0);
    expect(c.evidence.detail).toMatchObject({ driver_strokes_gained_per_round: 0.8, penalties_included: true });
  });

  it('names no club, and says the same numbers to the coach', () => {
    for (const c of [compose(COSTS), compose(GAINS)]) {
      expect(`${c.content} ${c.coach!.content}`).not.toMatch(/iron|hybrid|wood|layback/i);
      expect(sameNumbers(c.content, c.coach!.content)).toBe(true);
      expect(c.coach!.content).not.toMatch(/\byou/i);
    }
  });

  it('the evidence is strokes a tee shot under its own id, never the per-round Off the Tee figure', () => {
    const c = compose(COSTS);
    expect(c.evidence).toMatchObject({
      metric: 'driver_sg_per_shot',
      unit: 'strokes',
      polarity: 'higher_better',
      your_value: -0.25,
      your_value_display: '-0.25 per shot',
      comparison_value: -0.05,
      comparison_label: 'Non-driver tee shots on similar holes (n=24)',
      comparison_source: 'your_baseline',
      sample_n: 40,
      window_days: 90,
      window_start: '',
      window_end: '2026-05-25',
    });
    const detail = c.evidence.detail as { gap_se: number; gap_df: number; gap_ci_95: { low: number; high: number } };
    expect(detail).toMatchObject({ driver_n: 40, non_driver_n: 24, gap_strokes_per_shot: -0.2, rounds_compared: 10, rounds_in_window: 10 });
    expect(detail.gap_se).toBeGreaterThan(0);
    expect(detail.gap_ci_95.high).toBeLessThan(0);
  });

  it('the signature stays the same while the verdict does', () => {
    expect(compose(COSTS).signature).toBe(compose([...COSTS, ...shots('driver', 4, -0.3, { round: 'new' })]).signature);
  });
});

describe('compareTeeShots', () => {
  it('8 other-club shots give no read, however large the difference', () => {
    expect(compareTeeShots([...shots('driver', 60, -0.6), ...shots('non_driver', 8, 0.2)])).toBeNull();
  });

  it('needs 20 of each', () => {
    expect(compareTeeShots([...shots('driver', 60, -0.6), ...shots('non_driver', 19, 0.2)])).toBeNull();
    expect(compareTeeShots([...shots('driver', 19, -0.6), ...shots('non_driver', 60, 0.2)])).toBeNull();
    expect(compareTeeShots([...shots('driver', 20, -0.6), ...shots('non_driver', 20, 0.2)])).not.toBeNull();
  });

  it('writes nothing when it is close', () => {
    // Too noisy to tell apart.
    expect(compareTeeShots([...shots('driver', 24, -0.1, { spread: 0.6 }), ...shots('non_driver', 24, 0, { spread: 0.6 })])).toBeNull();
    // Clear, but too small to be worth a word.
    expect(compareTeeShots([...shots('driver', 80, -0.03, { spread: 0.02 }), ...shots('non_driver', 80, 0, { spread: 0.02 })])).toBeNull();
  });

  it('driver only on long holes and the other only on short ones is not a comparison', () => {
    const list = [...shots('driver', 60, -0.5, { yards: 440 }), ...shots('non_driver', 60, 0.1, { yards: 320 })];
    expect(compareTeeShots(list)).toBeNull();
    expect(compareTeeShots([...shots('driver', 60, -0.5, { par: 5, yards: 520 }), ...shots('non_driver', 60, 0.1)])).toBeNull();
  });

  it('hole length never passes for a difference between the clubs', () => {
    // Long holes play 0.4 harder for both, and driver is hit mostly on them: level on every hole.
    const list = [
      ...shots('driver', 40, -0.4, { yards: 440 }),
      ...shots('non_driver', 10, -0.4, { yards: 440 }),
      ...shots('driver', 10, 0, { yards: 360 }),
      ...shots('non_driver', 40, 0, { yards: 360 }),
    ];
    expect(compareTeeShots(list)).toBeNull();
    // The same mix with driver 0.3 better on both.
    const better = list.map((s) => (s.club_type === 'driver' ? { ...s, strokes_gained: s.strokes_gained + 0.3 } : s));
    expect(compareTeeShots(better)).toMatchObject({ pattern: 'sharp', driverN: 50, nonDriverN: 50 });
    expect(compareTeeShots(better)!.gap).toBeCloseTo(0.3, 6);
  });

  it('counts only the tee shots on holes that match', () => {
    const r = compareTeeShots([
      ...COSTS,
      ...shots('driver', 30, -1, { yards: 460, round: 'long' }),
      // Four of the other club is too few to set that group's average.
      ...shots('non_driver', 4, 1, { yards: 460, round: 'long' }),
    ])!;
    expect(r).toMatchObject({ driverN: 40, nonDriverN: 24 });
    expect(r.groups).toEqual([
      { par: 4, from_yards: 390, to_yards: 430, driver_n: 40, non_driver_n: 24, driver_mean: -0.25, non_driver_mean: -0.05 },
    ]);
    expect(r.roundIds.some((id) => id.startsWith('long'))).toBe(false);
  });
});
