import { describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

import { distanceReportOf } from '../distance-report';
import { distanceInfluenceOf, influenceLines, influenceMeasurements, MIN_SHOTS_PER_CELL, priorCellsOf } from '../distance-influence';
import type { DistanceStats } from '../screen-loaders';

/**
 * The influence read for the strokes-to-hole-out table: synthetic shot values only, no real records. A cell is built from
 * its values exactly as the calculator builds it (count, sum, sum of squares, smallest, largest).
 */

type Vals = readonly number[];
const cell = (v: Vals) => (v.length ? { n: v.length, sum: v.reduce((a, x) => a + x, 0), ss: v.reduce((a, x) => a + x * x, 0), min: Math.min(...v), max: Math.max(...v) } : { n: 0, sum: 0 });
const band = (fairway: Vals, rough: Vals, sand: Vals = []) => ({ fairway: cell(fairway), rough: cell(rough), sand: cell(sand), greenHit: cell([]) });
const repeat = (v: number, n: number): number[] => Array.from({ length: n }, () => v);
const stats = (cells: Record<string, ReturnType<typeof band>>): DistanceStats => ({ approachCells: cells });

// 125–150: fairway steady at 3.0, rough clearly dearer at about 3.9 across ten shots.
const FAIR = [3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3];
const ROUGH_STEADY = [4, 4, 4, 4, 4, 4, 4, 4, 4, 4];
const lines = (s: DistanceStats, prior?: Parameters<typeof distanceInfluenceOf>[1]) => influenceLines(distanceInfluenceOf(s, prior)!).join('\n');

describe('a comparison that holds', () => {
  it('is steady when the gap is clear, survives the loss of its worst shot, and the range excludes zero', () => {
    const inf = distanceInfluenceOf(stats({ '125_150': band([3, 3, 3.2, 2.8, 3, 3.1, 2.9, 3, 3, 3, 3.1, 2.9], [4, 3.9, 4.1, 4, 3.8, 4.2, 4, 4, 3.9, 4.1]) }))!;
    const c = inf.contrasts.find((x) => x.lie === 'rough')!;
    expect(c.verdict).toBe('steady');
    expect(c.reasons).toEqual([]);
    expect(c.diff).toBeCloseTo(1, 1);
    expect(c.range95!.low).toBeGreaterThan(0.5);
    expect(c.without_worst!.diff).toBeGreaterThan(0.8);
    expect(inf.counts).toEqual({ steady: 1, tentative: 0, thin: 0, not_supported: 0 });
  });
});

describe('downgrading a finding that is not stable', () => {
  it('one blow-up shot carries the gap: tentative, with the gap that is left without it', () => {
    // Nine rough shots at the fairway rate, one 9: the average looks 0.6 dearer, the rest is no dearer at all.
    const inf = distanceInfluenceOf(stats({ '125_150': band(FAIR, [3, 3, 3, 3, 3, 3, 3, 3, 3, 9]) }))!;
    const c = inf.contrasts[0]!;
    expect(c.diff).toBeCloseTo(0.6, 5);
    expect(c.without_worst!.diff).toBeCloseTo(0, 5);
    expect(c.verdict).toBe('tentative');
    expect(c.reasons).toContain('without its single worst shot the gap is gone');
    expect(inf.outliers).toEqual([expect.objectContaining({ band: '>125–150', lie: 'rough', worst: 9, mean_without_worst: 3 })]);
  });

  it('a range that includes zero is tentative even when the average gap is positive', () => {
    const inf = distanceInfluenceOf(stats({ '125_150': band([2, 4, 3, 5, 2, 4, 3, 3], [3, 5, 2, 6, 3, 5, 4, 3]) }))!;
    const c = inf.contrasts[0]!;
    expect(c.diff).toBeGreaterThan(0);
    expect(c.range95!.low).toBeLessThan(0);
    expect(c.verdict).toBe('tentative');
    expect(c.reasons).toContain('the range includes zero');
  });

  it('fewer than five shots in either cell is thin, not a finding', () => {
    const inf = distanceInfluenceOf(stats({ '125_150': band(FAIR, [4, 4, 4, 5]) }))!;
    expect(inf.contrasts[0]!.verdict).toBe('thin');
    expect(inf.contrasts[0]!.reasons[0]).toMatch(new RegExp(`fewer than ${MIN_SHOTS_PER_CELL}`));
    expect(lines(stats({ '125_150': band(FAIR, [4, 4, 4, 5]) }))).toMatch(/1 comparison had fewer than 5 shots/);
    expect(influenceMeasurements(inf, { entity: { kind: 'player', id: 'p', label: 'Synthetic' }, window_start: null, window_end: null })).toEqual([]);
  });

  it('a harder lie that did not cost more is not supported, not merely tentative', () => {
    const inf = distanceInfluenceOf(stats({ '125_150': band(FAIR, [3, 3, 3, 3, 3, 3]) }))!;
    expect(inf.contrasts[0]!.verdict).toBe('not_supported');
  });

  it('the rounds before the window pointing the other way make it tentative; pointing the same way leaves it steady', () => {
    const now = stats({ '125_150': band([3, 3.1, 2.9, 3, 3, 3.1, 2.9, 3], [4, 4.1, 3.9, 4, 4, 4.1, 3.9, 4]) });
    const wideOpposite = stats({ '125_150': band([3, 3.1, 2.9, 3, 3, 3.1, 2.9, 3, 4, 4.1, 3.9, 4, 4, 4.1, 3.9, 4], [4, 4.1, 3.9, 4, 4, 4.1, 3.9, 4, 3, 3.1, 2.9, 3, 3, 3.1, 2.9, 3]) });
    const wideSame = stats({ '125_150': band([3, 3.1, 2.9, 3, 3, 3.1, 2.9, 3, 3, 3.1, 2.9, 3, 3, 3.1, 2.9, 3], [4, 4.1, 3.9, 4, 4, 4.1, 3.9, 4, 4, 4.1, 3.9, 4, 4, 4.1, 3.9, 4]) });
    const opposite = distanceInfluenceOf(now, { cells: priorCellsOf(wideOpposite, now), rounds: 10 })!;
    expect(opposite.contrasts[0]!.prior!.diff).toBeCloseTo(-1, 1);
    expect(opposite.contrasts[0]!.verdict).toBe('tentative');
    expect(opposite.contrasts[0]!.reasons).toContain('the rounds before show the opposite');
    const same = distanceInfluenceOf(now, { cells: priorCellsOf(wideSame, now), rounds: 10 })!;
    expect(same.contrasts[0]!.verdict).toBe('steady');
    expect(same.prior).toEqual({ compared: true, rounds: 10, why_not: null });
  });

  it('a distance mix that reverses the overall gap makes a steady finding tentative', () => {
    // Rough is dearer at each distance, but most of its shots come from the short band and most fairway shots from the long one.
    const inf = distanceInfluenceOf(stats({
      '75_100': band(repeat(2.4, 2), repeat(2.6, 14)),
      '125_150': band(repeat(3.4, 14), repeat(3.6, 2)),
    }))!;
    const rough = inf.mix.find((m) => m.lie === 'rough')!;
    expect(rough.adjusted_diff).toBeGreaterThan(0);
    expect(rough.pooled_diff).toBeLessThan(0);
    expect(rough.changes_sign).toBe(true);
    expect(inf.contrasts.filter((c) => c.verdict === 'steady')).toEqual([]);
    expect(lines(stats({ '75_100': band(repeat(2.4, 2), repeat(2.6, 14)), '125_150': band(repeat(3.4, 14), repeat(3.6, 2)) }))).toMatch(/the mix of distances changes the answer/);
  });
});

describe('the rounds before the window', () => {
  it('are the wider window minus the narrow one, exactly, and null when the windows are not nested', () => {
    const narrow = stats({ '125_150': band([3, 3], [4, 4]) });
    const wide = stats({ '125_150': band([3, 3, 3, 3], [4, 4, 5]) });
    const prior = priorCellsOf(wide, narrow)!['125_150']!;
    expect(prior.fairway).toMatchObject({ n: 2, sum: 6 });
    expect(prior.rough).toMatchObject({ n: 1, sum: 5 });
    expect(priorCellsOf(narrow, wide)).toBeNull();
    expect(priorCellsOf(undefined, narrow)).toBeNull();
  });

  it('say why when they were not compared', () => {
    const inf = distanceInfluenceOf(stats({ '125_150': band(FAIR, ROUGH_STEADY) }), { cells: null, rounds: null, whyNot: 'No wider window.' })!;
    expect(inf.prior).toEqual({ compared: false, rounds: null, why_not: 'No wider window.' });
  });
});

describe('what it does not touch', () => {
  it('leaves the report exactly as it was and returns nothing for a read with no counts', () => {
    const s = stats({ '125_150': band(FAIR, ROUGH_STEADY) });
    const before = JSON.stringify(distanceReportOf(s));
    distanceInfluenceOf(s);
    expect(JSON.stringify(distanceReportOf(s))).toBe(before);
    expect(distanceInfluenceOf({})).toBeNull();
  });

  it('reads cells without a recorded spread (an older read) as counts only: no range, no verdict beyond the sample and the sign', () => {
    const noSpread = { n: 10, sum: 40 };
    const inf = distanceInfluenceOf({ approachCells: { '125_150': { fairway: { n: 12, sum: 36 }, rough: noSpread, sand: { n: 0, sum: 0 }, greenHit: { n: 0, sum: 0 } } } })!;
    const c = inf.contrasts[0]!;
    expect(c.range95).toBeNull();
    expect(c.without_worst).toBeNull();
    expect(c.diff).toBeCloseTo(1, 5);
  });

  it('states every limit the numbers cannot lift', () => {
    expect(lines(stats({ '125_150': band(FAIR, ROUGH_STEADY) }))).toMatch(/Shots from different courses are not matched/);
  });
});

describe('what it costs the model to read', () => {
  it('a full report (four bands, both lies, every check) stays under 8,000 characters, about 2,000 tokens', () => {
    const f = [3, 3.1, 2.9, 3, 3, 3.1, 2.9, 3, 3, 3.1];
    const r = [4, 4.1, 3.9, 4, 4, 4.1, 3.9, 4, 4, 9];
    const b = () => ({ fairway: cell(f), rough: cell(r), sand: cell(r), greenHit: cell([]) });
    const s = stats({ '30_75': b(), '75_100': b(), '100_125': b(), '125_150': b() });
    const wide = stats({ '30_75': b(), '75_100': b(), '100_125': b(), '125_150': b() });
    const doubled = Object.fromEntries(Object.entries(wide.approachCells!).map(([k, v]) => [k, { fairway: cell([...f, ...f]), rough: cell([...r, ...r]), sand: cell([...r, ...r]), greenHit: v.greenHit }]));
    const inf = distanceInfluenceOf(s, { cells: priorCellsOf({ approachCells: doubled }, s), rounds: 10 })!;
    expect(inf.contrasts).toHaveLength(8);
    expect(influenceLines(inf).join('\n').length).toBeLessThan(8000);
  });
});

describe('the same comparison on the same courses', () => {
  const withHoles = (rough: Array<[string, number]>, fair: Array<[string, number]>): DistanceStats => {
    const rounds: Record<string, { date: string; course: string | null }> = {};
    const mk = (xs: Array<[string, number]>, tag: string) => xs.map(([course, s], i) => { const r = `${tag}-${course}-${i}`; rounds[r] = { date: '2026-10-01', course }; return { r, h: 1, s }; });
    const rh = mk(rough, 'r');
    const fh = mk(fair, 'f');
    return {
      approachCells: { '125_150': { fairway: cell(fh.map((h) => h.s)), rough: cell(rh.map((h) => h.s)), sand: cell([]), greenHit: cell([]) } },
      approachCellHoles: { '125_150': { fairway: fh, rough: rh, sand: [] } },
      approachCellRounds: rounds,
    };
  };

  it('a gap that is a hard course is not a hard lie: the pooled gap is real, the same-course gap is gone', () => {
    // Rough was played on Hard GC (4.0) and fairway on Easy GC (3.0); where both were played, they are the same.
    const s = withHoles(
      [...repeat(4, 7).map((v): [string, number] => ['Hard GC', v]), ...repeat(3, 1).map((v): [string, number] => ['Easy GC', v])],
      [...repeat(3, 7).map((v): [string, number] => ['Easy GC', v]), ...repeat(4, 1).map((v): [string, number] => ['Hard GC', v])],
    );
    const c = distanceInfluenceOf(s)!.contrasts[0]!;
    expect(c.diff).toBeCloseTo(0.75, 5);
    expect(c.matched_courses).toMatchObject({ diff: 0, courses: 2 });
    expect(c.verdict).toBe('tentative');
    expect(c.reasons).toContain('on the courses where both lies were played the gap is gone');
  });

  it('a gap that holds on the same courses stays steady, and is listed in the read', () => {
    const s = withHoles(
      [...[4, 4.1, 3.9, 4, 4].map((v): [string, number] => ['A GC', v]), ...[4, 4.1, 3.9, 4, 4].map((v): [string, number] => ['B GC', v])],
      [...[3, 3.1, 2.9, 3, 3].map((v): [string, number] => ['A GC', v]), ...[3, 3.1, 2.9, 3, 3].map((v): [string, number] => ['B GC', v])],
    );
    const inf = distanceInfluenceOf(s)!;
    expect(inf.contrasts[0]!.verdict).toBe('steady');
    expect(inf.contrasts[0]!.matched_courses).toMatchObject({ diff: 1, courses: 2 });
    expect(influenceLines(inf).join('\n')).toMatch(/same courses \+1\.00 \(2\)/);
    expect(inf.limitations.join(' ')).toMatch(/same-course check/);
  });

  it('no shared course, no course name or no holes: no same-course figure, and no claim about it', () => {
    expect(distanceInfluenceOf(withHoles([['A GC', 4], ['A GC', 4], ['A GC', 4], ['A GC', 4], ['A GC', 4]], [['B GC', 3], ['B GC', 3], ['B GC', 3], ['B GC', 3], ['B GC', 3]]))!.contrasts[0]!.matched_courses).toBeNull();
    expect(distanceInfluenceOf(stats({ '125_150': band(FAIR, ROUGH_STEADY) }))!.contrasts[0]!.matched_courses).toBeNull();
  });
});
