import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

import { distanceInfluenceOf, MIN_SHOTS_PER_CELL, priorCellsOf } from '../distance-influence';
import { experimentFor, experimentLine, stationSplit, WAITING } from '../practice-experiment';
import { getDistanceReport } from '../readers';
import { publishFlow } from '../practice-draft';
import { draftPracticePlan } from '../readers-direct';
import type { DistanceStats } from '../screen-loaders';

/** Practice as an experiment: synthetic cells only. The brief describes; it writes nothing and adds no tool. */

const cell = (v: readonly number[]) => (v.length ? { n: v.length, sum: v.reduce((a, x) => a + x, 0), ss: v.reduce((a, x) => a + x * x, 0), min: Math.min(...v), max: Math.max(...v) } : { n: 0, sum: 0 });
const stats = (f: readonly number[], r: readonly number[]): DistanceStats => ({ approachCells: { '125_150': { fairway: cell(f), rough: cell(r), sand: cell([]), greenHit: cell([]) } } });
const F = [3, 3.1, 2.9, 3, 3, 3.1, 2.9, 3];
const R = [4, 4.1, 3.9, 4, 4, 4.1, 3.9, 4];
const first = (s: DistanceStats, prior?: Parameters<typeof distanceInfluenceOf>[1]) => distanceInfluenceOf(s, prior)!.contrasts[0]!;

describe('the brief', () => {
  it('a steady finding is a basis for practice, with its baseline, three measures read separately, and the review rule', () => {
    const b = experimentFor(first(stats(F, R)), 'last 10 rounds', 20);
    expect(b.eligible).toBe(true);
    expect(b.baseline).toMatchObject({ strokes_gap: 1, lie_mean: 4, fairway_mean: 3, n_lie: 8, n_fairway: 8, window: 'last 10 rounds' });
    expect(b.measures.map((m) => m.id)).toEqual(['green_hits', 'strokes_to_finish', 'all_finishes']);
    expect(b.review).toMatchObject({ min_comparable_shots: MIN_SHOTS_PER_CELL, waiting: WAITING });
    expect(b.cautions.join(' ')).toMatch(/range session cannot measure strokes to hole out/);
    expect(b.cautions.join(' ')).toMatch(/not why/);
  });

  it('a tentative, thin or unsupported finding is never a basis for practice and says what would settle it', () => {
    const tentative = first(stats(F, [3, 3, 3, 3, 3, 3, 3, 3, 3, 9]));
    expect(tentative.verdict).toBe('tentative');
    const t = experimentFor(tentative, 'last 10 rounds');
    expect(t).toMatchObject({ eligible: false, station: null });
    expect(t.why_not).toMatch(/Not yet a basis for practice \(tentative/);
    expect(t.why_not).toMatch(/What would settle it/);
    const thin = experimentFor(first(stats(F, [4, 4, 4])), 'last 10 rounds');
    expect(thin.eligible).toBe(false);
    expect(thin.why_not).toMatch(/at least 5 recorded shots in each cell/);
    expect(experimentFor(first(stats(F, [3, 3, 3, 3, 3, 3])), 'last 10 rounds').eligible).toBe(false);
  });

  it('the station is split in the 5-minute steps a practice block uses, and always adds up', () => {
    for (const m of [15, 20, 25, 30, 45, 60, 7, 200]) {
      const s = stationSplit(m);
      expect(s.setup_and_log + s.paired_shots + s.finish_holes).toBe(s.total);
      expect([s.setup_and_log, s.paired_shots, s.finish_holes].every((x) => x >= 5 && x % 5 === 0)).toBe(true);
    }
    expect(stationSplit(20)).toEqual({ total: 20, setup_and_log: 5, paired_shots: 10, finish_holes: 5 });
    expect(stationSplit(200).total).toBe(60);
  });

  it('writes one line for a steady finding that names the draft tool and the Because, and none for a thin one', () => {
    const c = first(stats(F, R));
    const line = experimentLine(c, experimentFor(c, 'last 10 rounds'))!;
    expect(line).toMatch(/draft_practice_plan/);
    expect(line).toMatch(/Because/);
    expect(line).toMatch(/green hits, strokes to finish and all finishes separately/);
    const thin = first(stats(F, [4, 4, 4]));
    expect(experimentLine(thin, experimentFor(thin, 'x'))).toBeNull();
  });
});

describe('measuring it afterwards', () => {
  const now = stats(F, [3.4, 3.5, 3.3, 3.4, 3.5, 3.3]);
  const wide = stats([...F, ...F], [...R, 3.4, 3.5, 3.3, 3.4, 3.5, 3.3]);

  it('reads the cell now against the rounds before it, each with its shots', () => {
    const c = first(now, { cells: priorCellsOf(wide, now), rounds: 10 });
    expect(c.lie_change).toMatchObject({ before: 4, after: 3.4, n_before: 8, n_after: 6, comparable: true });
    expect(c.lie_change!.range95!.high).toBeLessThan(0);
  });

  it('says it is waiting when either window is thin, and gives no range', () => {
    const thinNow = stats(F, [3.4, 3.5, 3.3]);
    const wideThin = stats([...F, ...F], [...R, 3.4, 3.5, 3.3]);
    const c = first(thinNow, { cells: priorCellsOf(wideThin, thinNow), rounds: 10 });
    expect(c.lie_change).toMatchObject({ comparable: false, range95: null });
  });

  it('has no change at all when the earlier rounds were not read or held no shot in the cell', () => {
    expect(first(now).lie_change).toBeNull();
    expect(first(now, { cells: priorCellsOf(now, now), rounds: 1 }).lie_change).toBeNull();
  });
});

describe('the action loop adds no write path', () => {
  it('get_distance_report is a read; drafting is a read that saves nothing; publishing stays the one flow and it has a stale check', () => {
    expect(getDistanceReport.kind).toBe('read');
    expect(draftPracticePlan.kind).toBe('read');
    expect(draftPracticePlan.description).toMatch(/Saves nothing/);
    expect(publishFlow.name).toBe('publish_practice_plan');
    expect(typeof publishFlow.stale).toBe('function');
  });

  it('the finding and experiment modules import and call nothing that writes', () => {
    for (const f of ['distance-influence.ts', 'practice-experiment.ts']) {
      const src = readFileSync(join(__dirname, '..', f), 'utf8');
      expect(src, f).not.toMatch(/\.(insert|update|upsert|delete|rpc)\(|publishPracticePlan|sendMessage|createClient|server-only|supabase/i);
    }
  });
});
