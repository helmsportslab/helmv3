import { describe, expect, it } from 'vitest';
import { bestCard, courseCosts, courseParts, courseScores, scoreMix, type ChCourseScoreRow } from '../data/course-insights';
import { holeStats, type ChHolePlay } from '../data/course-history-shape';

type Play = ChHolePlay & { roundId: string; date: string };
const play = (score: number, par: number, over: Partial<Play> = {}): Play => ({ score, par, putts: 2, gir: true, fairway: par > 3 ? true : null, roundId: 'r', date: '2026-10-01', ...over }) as Play;
const hole = (n: number, par: number, plays: Play[], yards: number | null = 400) => ({ n, par, yards, plays, stats: holeStats(plays) });
const level = (n: number, par = 4) => hole(n, par, Array.from({ length: 6 }, () => play(par, par)));

describe('where the shots go', () => {
  it('names the three costliest holes worst first, and what the others play together', () => {
    const costly = (n: number, over: number[]) => hole(n, 4, over.map((d) => play(4 + d, 4)));
    const c = courseCosts([level(1), costly(2, [1, 1, 0, 0, 1]), costly(3, [2, 1, 1, 1, 1]), costly(4, [1, 1, 1, 1, 0]), costly(5, [1, 1, 0, 0, 0])])!;
    expect(c.holes.map((h) => h.n)).toEqual([3, 4, 2]);
    expect(c.total).toBeCloseTo(1.2 + 0.8 + 0.6);
    expect(c.rest.holes).toBe(2);
    expect(c.rest.total).toBeCloseTo(0.4);
    expect(c.early).toBeNull();
  });
  it('says what goes differently there only when it does, as counted', () => {
    const bad = hole(2, 4, [1, 1, 1, 1, 1, 1].map((d, i) => play(4 + d, 4, { gir: i === 0 })));
    expect(courseCosts([bad, level(1), level(3)])!.holes[0]!.why).toBe('Green hit 1 of 6, against 100% on the other par 4s.');
    const putts = hole(2, 4, Array.from({ length: 6 }, () => play(5, 4, { putts: 3 })));
    expect(courseCosts([putts, level(1), level(3), level(4)])!.holes[0]!.why).toBe('3.0 putts, against 2.0 on the other greens.');
    const same = hole(2, 4, Array.from({ length: 6 }, () => play(5, 4)));
    expect(courseCosts([same, level(1), level(3)])!.holes[0]!.why).toBe('Green hit 6 of 6, and 100% on the other par 4s.');
  });
  it('sets a hole against the others from five plays, and only counts before that', () => {
    const few = hole(2, 4, [1, 1, 1].map((d) => play(4 + d, 4, { gir: false })));
    expect(courseCosts([few, level(1), level(3)])!.holes[0]!.why).toBe('Green hit 0 of 3, 2.0 putts.');
  });
  it('is an early read under five plays, and nothing when no hole costs a quarter of a shot', () => {
    expect(courseCosts([hole(2, 4, [play(5, 4), play(5, 4)]), level(1)])!.early).toBe(2);
    expect(courseCosts([hole(2, 4, [play(9, 4)]), level(1)])).toBeNull();
    expect(courseCosts([level(1)])).toBeNull();
    expect(courseCosts([])).toBeNull();
  });
  it('counts how the scores fell', () => {
    expect(scoreMix([play(2, 4), play(3, 4), play(4, 4), play(5, 4), play(7, 4)])).toEqual({ under: 2, par: 1, bogey: 1, double: 1 });
  });
});

const round = (i: number, score: number, over: Partial<ChCourseScoreRow> = {}): ChCourseScoreRow => ({ id: `r${i}`, date: `2026-10-${String(i).padStart(2, '0')}`, score, toPar: score - 72, practice: false, fairways: [7, 14], greens: [9, 18], putts: 32, ...over });

describe('scores here', () => {
  it('needs three rounds, draws oldest first and marks the newest of two equal bests', () => {
    expect(courseScores([round(2, 74), round(1, 75)])).toBeNull();
    const s = courseScores([round(3, 72), round(2, 75), round(1, 72)])!;
    expect(s.rounds.map((r) => r.id)).toEqual(['r1', 'r2', 'r3']);
    expect(s.bestId).toBe('r3');
    expect(s.avg).toBe(73);
    expect(s.change).toBeNull();
    expect(s.had).toBeNull();
  });
  it('calls a change only past its noise', () => {
    const small = courseScores([74, 76, 77, 75, 78, 76].map((v, i) => round(9 - i, v)))!;
    expect(small.change!.tone).toBe('');
    const big = courseScores([70, 71, 70, 71, 70, 90, 91, 90, 91, 90].map((v, i) => round(20 - i, v)))!;
    expect(big.change).toMatchObject({ each: 5, newer: 70.4, older: 90.4, tone: 'is-gain' });
  });
  it('sets the best three against the others from six rounds, leaving out what wasn’t recorded', () => {
    const rows = [70, 71, 72, 78, 79, 80].map((v, i) => round(9 - i, v, { greens: i < 3 ? [12, 18] : [6, 18], putts: i < 3 ? 30 : 34, fairways: i === 4 ? null : [7, 14] }));
    expect(courseScores(rows)!.had).toEqual({
      others: 3,
      rows: [
        { key: 'greens', best: (36 / 54) * 100, rest: (18 / 54) * 100, of: 100 },
        { key: 'putts', best: 30, rest: 34, of: null },
      ],
    });
  });
});

describe('strokes gained here', () => {
  const legs = (tee: number | null, approach: number | null, around: number | null = null, putting: number | null = null) => ({ tee, approach, around, putting });
  it('holds each part to its floor on both sides, and shows nothing with fewer than two', () => {
    expect(courseParts([legs(1, 1), legs(1, 1)], Array(9).fill(legs(0, 0)))).toBeNull();
    const p = courseParts(Array(3).fill(legs(-1, 0.5, 0, 0)), Array(9).fill(legs(0, 0.5, 0, 0)))!;
    expect(p.legs.map((l) => l.key)).toEqual(['tee', 'approach']);
    expect(p.missing).toEqual([{ key: 'around', needs: 5 }, { key: 'putting', needs: 5 }]);
    expect([p.here, p.elsewhere]).toEqual([3, 9]);
  });
  it('names a part only when the gap is past two standard errors', () => {
    const here = [-3, -3.2, -2.8, -3.1, -2.9, -3, -3.1, -2.9].map((v) => legs(v, 0.1, 0.2, 0.1));
    const away = [0, 0.2, -0.2, 0.1, -0.1, 0, 0.1, -0.1].map((v) => legs(v, v, v, v));
    expect(courseParts(here, away)!.worst).toBe('tee');
    // The same gap from seven rounds is an early read: drawn, and nothing said of it.
    const early = courseParts(here.slice(1), away)!;
    expect(early.worst).toBeNull();
    expect(early.legs[0]).toMatchObject({ key: 'tee', early: true, tone: '' });
    expect(courseParts(Array(3).fill(legs(-0.5, 0)), Array(3).fill(legs(0, 0)))).toMatchObject({ worst: null, best: null });
  });
});

describe('the best of every hole', () => {
  const holes = (n: number) => Array.from({ length: n }, (_, i) => hole(i + 1, 4, [play(5, 4, { roundId: 'new' }), play(3, 4, { roundId: 'mid', date: '2026-09-01' }), play(3, 4, { roundId: 'old' })]));
  const rest = { rating: 72.1, slope: 130, bestRound: 70 };
  it('adds up the lowest score on each hole, and names the newest round that made it', () => {
    const c = bestCard({ holes: holes(18), rounds: 3, ...rest })!;
    expect([c.total, c.par, c.yards, c.bestRound]).toEqual([54, 72, 7200, 70]);
    expect(c.holes[0]).toMatchObject({ best: 3, roundId: 'mid', date: '2026-09-01' });
  });
  it('waits for three plays of every hole, and a nine-hole course is a card of nine with no 18-hole round to beat', () => {
    const gap = holes(18);
    gap[4] = hole(5, 4, [play(4, 4), play(4, 4)]);
    expect(bestCard({ holes: gap, rounds: 3, ...rest })).toBeNull();
    const nine = [...holes(9), ...Array.from({ length: 9 }, (_, i) => ({ ...hole(i + 10, 4, []), par: null, yards: null }))];
    expect(bestCard({ holes: nine, rounds: 3, ...rest })).toMatchObject({ total: 27, par: 36, bestRound: null });
  });
  it('gives no length when a hole has none', () => {
    const hs = holes(18);
    hs[0] = { ...hs[0]!, yards: null };
    expect(bestCard({ holes: hs, rounds: 3, ...rest })!.yards).toBeNull();
  });
});
