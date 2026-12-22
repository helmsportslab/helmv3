import { describe, expect, it } from 'vitest';
import type { Measurement, MeasurementSeries } from '@/lib/coachhelm/v3/chat/provenance';
import { bucketBlock, rankRows, teamTable, trendBlock } from '../../data/coachhelm-chat-thread';
import { trendTone } from '../../screens/coachhelm/chat/studio/drawings';
import { fewCount, fewKey, fewOf } from '../few-sample';

const WINDOW = { window_start: '2026-09-01', window_end: '2026-09-29', as_of: '2026-09-29T14:00:00.000Z' };
const m = (id: string, value: number, n: number, over: Partial<Measurement> = {}) =>
  ({ metric_id: 'scrambling', metric_label: 'Up and down', entity: { kind: 'player', id, label: id }, unit: 'percent', value, ...WINDOW, sample_size: n, sample_unit: 'attempts', denominator: n, direction: 'higher_better', coverage: 'complete', coverage_note: null, source: 's', method: 'm', benchmark: null, ...over }) as unknown as Measurement;
const line = (points: Array<[number, number]>, over: Partial<MeasurementSeries> = {}) =>
  ({ metric_id: 'make', metric_label: 'Make rate', entity: { kind: 'player', id: 'p', label: 'Eli' }, unit: 'percent', ...WINDOW, points: points.map(([value, sample_size], i) => ({ at: `2026-09-0${i + 1}`, value, sample_size, bucket: null })), coverage: 'complete', coverage_note: null, source: 's', method: 'm', benchmark: null, direction: 'higher_better', ...over }) as unknown as MeasurementSeries;

describe('a figure that rests on too few to read', () => {
  it('fewer than 5 chances or 3 rounds; a read that gave no sample claims nothing', () => {
    expect([fewOf(4, 'attempts'), fewOf(5, 'attempts'), fewOf(2, 'rounds'), fewOf(3, 'rounds'), fewOf(0, 'attempts'), fewOf(1, 'players')]).toEqual(['attempts', null, 'rounds', null, null, null]);
    expect(fewCount(50, 2, true)).toBe('1 of 2');
    expect(fewCount(22, 2, false)).toBe('from 2');
    expect(fewKey(['attempts', null, 'rounds'])).toBe('Hollow: fewer than 5 attempts or 3 rounds');
    expect(fewKey([null, undefined])).toBeNull();
  });

  it('a trend marks the round, keeps its figure, and never calls a thin last round good or bad news', () => {
    const t = trendBlock(line([[67, 9], [72, 8], [70, 9], [0, 2]]));
    expect(t.points.map((p) => p.few ?? null)).toEqual([null, null, null, 'attempts']);
    expect(t.points[3]!.value).toBe(0);
    expect(trendTone(t)).toBe('');
    // The same fall on nine putts is news.
    expect(trendTone(trendBlock(line([[67, 9], [72, 8], [70, 9], [0, 9]])))).toBe('is-loss');
  });

  it('a score by round is one round, whatever number came with it: never hollow', () => {
    expect(trendBlock(line([[74, 1], [71, 1], [72, 1]], { unit: 'score' })).points.some((p) => p.few)).toBe(false);
  });

  it('bars carry it by band; a ranking and a table never call a thin figure the best', () => {
    const bars = bucketBlock(line([[68, 41], [0, 3]]));
    expect(bars.rows.map((r) => r.few ?? null)).toEqual([null, 'attempts']);
    const { rows } = rankRows([m('a', 100, 2), m('b', 47, 17), m('c', 41, 22)]);
    expect(rows.map((r) => [r.id, r.tone, r.few ?? null])).toEqual([['a', 'plain', 'attempts'], ['b', 'best', null], ['c', 'plain', null]]);
    // Set after the ones that can be read, as the calculator and a best-first card set it, it has no place; at the head of a read's own order it keeps the read's.
    expect(rows.map((r) => r.rank)).toEqual([1, 2, 3]);
    expect(rankRows([m('b', 47, 17), m('c', 41, 22), m('a', 100, 2)]).rows.map((r) => [r.id, r.rank])).toEqual([['b', 1], ['c', 2], ['a', null]]);
    expect(rankRows([m('a', 100, 2), m('b', 47, 17), m('c', 41, 22)], 'best_first').rows.map((r) => [r.id, r.rank])).toEqual([['b', 1], ['c', 2], ['a', null]]);
    expect(rankRows([m('a', 100, 2), m('b', 50, 4)]).rows.map((r) => r.rank)).toEqual([1, 2]);
    const table = teamTable([m('a', 100, 2), m('b', 47, 17), m('c', 41, 22)]);
    expect(table.best).toEqual(['b']);
    expect(table.cells[0]![0]).toMatchObject({ display: '100%', few: 'attempts', count: 'of 2' });
  });
});
