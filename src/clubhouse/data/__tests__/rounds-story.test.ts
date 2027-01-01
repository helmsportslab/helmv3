import { describe, expect, it } from 'vitest';
import type { ChLibraryRound } from '../rounds-shape';
import { byKind, countedRounds, marksOf, recentForm, roundHoles, seasonLow, topCourses, usualRound, type ChRoundHoles } from '../rounds-story';

/** What the player's Rounds page says around its list: nothing claimed that the rounds can't carry, nothing made up. */

const round = (i: number, score: number, over: Partial<ChLibraryRound> = {}): ChLibraryRound => ({
  id: `r${i}`,
  date: `2026-10-${String(28 - i).padStart(2, '0')}`,
  course: 'Finley GC',
  tee: null,
  teeColor: null,
  type: 'qualifier',
  holes: 18,
  score,
  toPar: score - 72,
  out: Math.floor(score / 2),
  inn: Math.ceil(score / 2),
  fairways: { hit: 7, of: 14 },
  greens: { hit: 10, of: 18 },
  putts: 31,
  countable: true,
  ...over,
});
const many = (scores: number[]) => scores.map((s, i) => round(i, s));
const season = (list: ChLibraryRound[]) => ({ listed: list.length, rounds: list.length });
const holes = (h: Partial<ChRoundHoles> = {}): ChRoundHoles => ({ birdies: 2, pars: 12, bogeys: 4, doubles: 0, ...h });

describe('roundHoles', () => {
  const row = { eagles: 1, birdies: 2, pars: 10, bogeys: 3, double_bogeys: 1, triple_plus: 1 };
  it('puts eagles with birdies and triples with doubles', () => {
    expect(roundHoles(row)).toEqual({ birdies: 3, pars: 10, bogeys: 3, doubles: 2 });
  });
  it('is nothing for a total posted without its holes, a nine or a count that is missing', () => {
    expect(roundHoles({ eagles: 0, birdies: 0, pars: 0, bogeys: 0, double_bogeys: 0, triple_plus: 0 })).toBeNull();
    expect(roundHoles({ ...row, pars: 1 })).toBeNull();
    expect(roundHoles({ ...row, pars: null })).toBeNull();
  });
});

describe('countedRounds', () => {
  it('leaves out practice, nines, rounds that do not count and last season', () => {
    const list = [round(0, 74), round(1, 70, { type: 'practice' }), round(2, 36, { holes: 9 }), round(3, 71, { countable: false }), round(4, 73), round(5, 60)];
    expect(countedRounds(list, { listed: 5, rounds: 2 }).map((r) => r.id)).toEqual(['r0', 'r4']);
  });
});

describe('recentForm', () => {
  it('says nothing of a single round', () => {
    expect(recentForm(many([72]), {})).toBeNull();
  });
  it('compares nothing under eight rounds: the low round beside the others, and no change claimed', () => {
    const list = [round(0, 74), round(1, 70, { putts: 27 }), round(2, 76, { putts: 33 })];
    const r = recentForm(list, null)!;
    expect(r.against).toBe('others');
    expect(r.before).toEqual({ rounds: 0, avg: null, delta: null, se: null });
    expect(r.moves.find((m) => m.key === 'putts')).toMatchObject({ now: 27, before: 32, delta: null, se: null });
    // The holes didn't load: no birdies row, never a zero.
    expect(r.moves.map((m) => m.key)).toEqual(['fairways', 'greens', 'putts']);
  });
  it('describes the season’s best round even when it is older than the last five', () => {
    const list = [75, 74, 76, 77, 78, 68].map((s, i) => round(i, s, { putts: s === 68 ? 26 : 33 }));
    expect(seasonLow(list, {})!.round.id).toBe('r5');
    expect(recentForm(list, {})!.moves.find((m) => m.key === 'putts')).toMatchObject({ now: 26, before: 33 });
  });
  it('gives a part no spread to be judged by when too few rounds stand before', () => {
    const list = many([70, 71, 72, 70, 72, 78, 79, 77]).map((r, i) => ({ ...r, putts: i < 5 ? 28 + (i % 3) : 34 + i }));
    expect(recentForm(list, {})!.moves.find((m) => m.key === 'putts')).toMatchObject({ se: null });
  });
  it('sets the last five against the season before them from the eighth round on', () => {
    expect(recentForm(many([70, 71, 72, 70, 72, 78, 79]), {})!.against).toBe('others');
    const r = recentForm(many([70, 71, 72, 70, 72, 78, 79, 77]), {})!;
    expect(r.against).toBe('before');
    expect(r.rounds).toHaveLength(5);
    expect(r.avg).toBe(71);
    expect(r.before).toMatchObject({ rounds: 3, avg: 78, delta: -7 });
    expect(r.before.se).toBeGreaterThan(0);
  });
  it('leaves out a part most of the last rounds did not record', () => {
    const list = many([70, 71, 72, 70, 72, 78, 79, 77]).map((r, i) => (i < 3 ? { ...r, putts: null } : r));
    expect(recentForm(list, {})!.moves.map((m) => m.key)).toEqual(['fairways', 'greens']);
  });
  it('shows a part with nothing before it without a change', () => {
    const list = many([70, 71, 72, 70, 72, 78, 79, 77]).map((r, i) => (i > 4 ? { ...r, fairways: null } : r));
    expect(recentForm(list, {})!.moves.find((m) => m.key === 'fairways')).toMatchObject({ now: 50, before: null, delta: null });
  });
});

describe('seasonLow', () => {
  it('is the lowest to par, not the lowest score, and how far ahead it is', () => {
    const list = [round(0, 70, { toPar: 0 }), round(1, 71, { toPar: -1 }), round(2, 75)];
    expect(seasonLow(list, { r1: holes() })).toMatchObject({ round: { id: 'r1' }, ahead: 1, holes: holes() });
  });
  it('has nothing beside it with one round, and is a tie at nought', () => {
    expect(seasonLow(many([72]), {})!.ahead).toBeNull();
    expect(seasonLow(many([72, 72]), {})!.ahead).toBe(0);
    expect(seasonLow([], {})).toBeNull();
  });
});

describe('the usual eighteen', () => {
  it('is always eighteen marks, whatever the averages', () => {
    const list = many([72, 73, 75]);
    const u = usualRound(list, { r0: holes(), r1: holes({ birdies: 1, pars: 12, bogeys: 5 }), r2: holes({ birdies: 1, pars: 11, bogeys: 5, doubles: 1 }) })!;
    expect(u.marks).toHaveLength(18);
    expect(u.each.birdies).toBeCloseTo(4 / 3);
    expect(u).toMatchObject({ rounds: 3, of: 3 });
    expect(marksOf(holes())).toEqual([...Array(2).fill('birdie'), ...Array(12).fill('par'), ...Array(4).fill('bogey')]);
  });
  it('is nothing when no round has its holes or they did not load', () => {
    expect(usualRound(many([72]), {})).toBeNull();
    expect(usualRound(many([72]), null)).toBeNull();
  });
});

describe('by event and by course', () => {
  it('splits the season by what it was played for, practice included', () => {
    const list = [round(0, 74), round(1, 70, { type: 'practice' }), round(2, 76, { type: 'tournament' }), round(3, 72), round(4, 80, { type: 'tournament' })];
    expect(byKind(list, season(list.slice(0, 4)))).toEqual([
      { type: 'tournament', rounds: 1, toPar: 4, best: 4 },
      { type: 'qualifier', rounds: 2, toPar: 1, best: 0 },
      { type: 'practice', rounds: 1, toPar: -2, best: -2 },
    ]);
  });
  it('lists the courses played most, by their 18-hole rounds, and no course that was not recorded', () => {
    const g = (key: string, n: number, href?: string | null) => ({ key, href, rounds: Array.from({ length: n }, (_, i) => round(i, 72 + i)) });
    const nine = { key: 'Nine only', href: '/n', rounds: [round(0, 36, { holes: 9 })] };
    expect(topCourses([g('A', 1, '/a'), g('B', 3, '/b'), g('Course not recorded', 9), nine, g('C', 2, '/c'), g('D', 4, '/d')])).toEqual([
      { name: 'D', href: '/d', rounds: 4, toPar: 1.5, best: 72 },
      { name: 'B', href: '/b', rounds: 3, toPar: 1, best: 72 },
      { name: 'C', href: '/c', rounds: 2, toPar: 0.5, best: 72 },
    ]);
  });
});

describe('the season’s best, when it stands alone', () => {
  it('knows the only counted round from the only one with a score to par', () => {
    expect(seasonLow([round(0, 72)], {})).toMatchObject({ ahead: null, only: true, by: 'par' });
    expect(seasonLow([round(0, 72), round(1, 68, { toPar: null })], {})).toMatchObject({ round: { id: 'r0' }, ahead: null, only: false });
    expect(seasonLow([round(0, 72, { toPar: null }), round(1, 68, { toPar: null })], {})).toMatchObject({ round: { id: 'r1' }, ahead: 4, by: 'strokes' });
  });
});
