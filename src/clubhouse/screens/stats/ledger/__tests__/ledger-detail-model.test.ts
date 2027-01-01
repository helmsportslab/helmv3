import { describe, expect, it } from 'vitest';
import { PREVIEW_TEAM_LEDGER as L, PREVIEW_TEAM_LEDGER_NO_SHOTS as NONE } from '../../../../preview/fixtures-stats';
import { heatBest, noParts, pillarBest, shotsProgress, startHere, trendFacts } from '../ledger-model';
import { LEDGER_PILLARS } from '../ledger-pillars';

/* Team statistics' richer parts (packages/more-detail): what each says, and when it says nothing. */

const row = (id: string, legs: Array<number | null>, over = {}) => ({ id, name: id, rounds: 6, legs, total: 0, change: null, avg: 74, ...over });

describe('where to start', () => {
  it('names the biggest gap, what it costs and the players losing most in it, worst first, never one who gains', () => {
    const s = startHere({ biggestGap: 1, gapShare: 55, legTotals: [0, -1.4, 0, 0], grid: [row('a', [0, -0.5, 0, 0]), row('b', [0, 0.9, 0, 0]), row('c', [0, -3, 0, 0]), row('d', [0, -1, 0, 0]), row('e', [0, -2, 0, 0])] })!;
    expect(s.pillar.name).toBe('Approach');
    expect([s.cost, s.share]).toEqual([1.4, 55]);
    expect(s.players.map((p) => p.id)).toEqual(['c', 'e', 'd']);
  });
  it('says nothing without a gap, or when it prints as zero', () => {
    expect(startHere({ biggestGap: undefined, gapShare: undefined, legTotals: [1, 1, 1, 1], grid: [] })).toBeNull();
    expect(startHere({ biggestGap: 0, gapShare: 100, legTotals: [-0.04, 0, 0, 0], grid: [] })).toBeNull();
  });
});

describe('the best in a part', () => {
  const grid = [row('a', [0.2, null, 0, 0], { avg: 75 }), row('b', [-1, 1, 0, 0], { avg: 71 }), row('c', [0, null, 0, 0], { avg: 69, rounds: 2 })];
  it('is the most gained in a leg, and the lowest average from three rounds in scoring', () => {
    expect(pillarBest(LEDGER_PILLARS[0]!, grid)?.id).toBe('a');
    expect(pillarBest(LEDGER_PILLARS.find((p) => p.kind.type === 'score')!, grid)?.id).toBe('b');
  });
  it('needs two players to compare, in the pillar and in the table', () => {
    expect(pillarBest(LEDGER_PILLARS[1]!, grid)).toBeNull();
    // Everyone level in a part: nobody is the best at it.
    expect(heatBest(grid)).toEqual([0.2, null, null, null]);
  });
  it('compares what prints: players level at one decimal share it', () => {
    const level = [row('a', [-0.52, 0, 0, 0]), row('b', [-0.48, 0, 0, 0]), row('c', [-2, 0, 0, 0])];
    expect(pillarBest(LEDGER_PILLARS[0]!, level)).toMatchObject({ tied: 2 });
    expect(heatBest(level)[0]).toBe(-0.5);
  });
  it('three nine-hole rounds are not three rounds', () => {
    const nines = { avg: 68, rounds: 3, spread: { sg: { n: 0, se: null }, legs: [], score: { n: 1.5, se: null } } };
    const score = LEDGER_PILLARS.find((p) => p.kind.type === 'score')!;
    expect(pillarBest(score, [grid[0]!, row('d', [0, 0, 0, 0], nines)])).toBeNull();
    expect(pillarBest(score, [...grid, row('e', [0, 0, 0, 0], { avg: 72 }), row('d', [0, 0, 0, 0], nines)])?.id).toBe('b');
  });
});

describe('no strokes gained yet', () => {
  it('is only when no part and no team figure has one; nearest to three rounds with shots comes first', () => {
    expect(noParts(L)).toBe(false);
    expect(noParts(NONE)).toBe(true);
    const p = shotsProgress([row('a', [], { sgRounds: 0 }), row('b', [], { sgRounds: 2 }), row('c', [], { sgRounds: 5 })]);
    expect(p.map((x) => [x.id, x.have])).toEqual([['c', 3], ['b', 2], ['a', 0]]);
    // Nines count as half toward the three, as strokes gained counts them.
    expect(shotsProgress([row('a', [], { sgRounds: 3, spread: { sg: { n: 1.5, se: null }, legs: [], score: { n: 1.5, se: null } } })])[0]!.have).toBe(1.5);
  });
});

describe('the trend’s facts', () => {
  const d = (sg: Array<number | null>, n: number[]) => ({ team: { ...L.team, sg }, weeks: sg.map((_, i) => `W${i}`), weekStarts: undefined, sgWeekRounds: n, sgUsual: undefined });
  it('a week on too few rounds is never the best', () => {
    expect(trendFacts(d([3, -2, null, -1, -4], [1, 9, 0, 9, 9])).map((f) => [f.label, f.when])).toEqual([['Latest week', 'W4'], ['Best full week', 'W3']]);
    expect(trendFacts(d([-3, -2, null, -1, -4], [1, 9, 0, 9, 9])).map((f) => f.label)).toEqual(['Latest week', 'Best week']);
  });
  it('one week is no trend', () => expect(trendFacts(d([-2, null], [9, 0]))).toEqual([]));
});
