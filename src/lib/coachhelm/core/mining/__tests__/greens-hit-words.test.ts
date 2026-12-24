import { describe, expect, it } from 'vitest';
import { StatsInsightGenerator, type StatsInsight } from '@/lib/coachhelm/core/mining/stats-insight-generator';
import type { GolfStats } from '@/lib/utils/golf-stats-calculator-shots';

/**
 * STAT-C5: the figures by distance and by lie count where the approach finished, which is not a green in regulation. An insight
 * built on them says "Greens hit from …"; only the overall, par 3 and par 5 figures are GIR.
 */
const emptyBreak = { totalPutts: 0, makePct: null, avgPuttsPerHole: null, threePuttPct: null, byDistance: {} };
const stats = (over: Partial<GolfStats>) =>
  ({
    roundsPlayed: 12,
    puttingByBreak: { left_to_right: emptyBreak, straight: emptyBreak, right_to_left: emptyBreak, multiple: emptyBreak },
    girPct100_125: null,
    girPct125_150: null,
    girPct150_175: null,
    girPct175_200: null,
    girPctFromFairway: null,
    girPctFromRough: null,
    fairwayPercentage: null,
    scramblingPercentage: null,
    approachMissShortPct: null,
    ...over,
  }) as unknown as GolfStats;

const read = async (over: Partial<GolfStats>) => new StatsInsightGenerator('player-1').generateInsights(stats(over));
const words = (i: StatsInsight) => [i.headline, i.body, ...i.evidenceMetrics.flatMap((m) => [m.label, String(m.value)])].join(' | ');
const one = (list: StatsInsight[], id: string) => {
  const found = list.find((i) => i.id.startsWith(id));
  if (!found) throw new Error(`no ${id} insight; got ${list.map((i) => i.id).join(', ')}`);
  return words(found);
};

describe('greens hit by distance or lie are not called GIR (STAT-C5)', () => {
  it('fairway against rough', async () => {
    const said = one(await read({ girPctFromFairway: 70, girPctFromRough: 30, girCountFromFairway: 40, girCountFromRough: 40 }), 'approach-fairway-vs-rough');
    expect(said).toContain('Greens hit from the fairway');
    expect(said).not.toMatch(/\bGIR\b/);
  });

  it('a weak distance band, and the worst band', async () => {
    const list = await read({ girPct150_175: 10 });
    for (const id of ['approach-gir-150', 'approach-worst-zone']) {
      const said = one(list, id);
      expect(said).toMatch(/Greens hit from 150/);
      expect(said).not.toMatch(/\bGIR\b/);
    }
  });

  it('the driving chain and the short-miss chain', async () => {
    const list = await read({
      fairwayPercentage: 35,
      girPctFromFairway: 75,
      girPctFromRough: 25,
      girCountFromFairway: 40,
      girCountFromRough: 40,
      scramblingPercentage: 30,
      approachMissShortPct: 60,
      approachMissTotal: 60,
      girPct150_175: 10,
    });
    for (const id of ['root-cause-driving-cascade', 'root-cause-club-selection']) {
      const said = one(list, id);
      expect(said).toMatch(/greens hit/i);
      expect(said).not.toMatch(/\bGIR\b/);
    }
  });

  it('the overall figure is still GIR', async () => {
    const list = await read({ girPercentage: 30, girPerRound: 5.4 });
    expect(list.some((i) => /\bGIR/.test(words(i)))).toBe(true);
  });
});
