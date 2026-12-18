import { describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

import type { ToolEnvelope } from '@/lib/coachhelm/v3/chat/provenance';
import { fromRead, type StudioData } from '..';

const empty = { value: null, n: 0 };
const report = {
  short_game: [
    { band: '0–10', strokes: { fairway: { value: 2.1, n: 8 }, rough: empty, sand: empty } },
    { band: '10–20', strokes: { fairway: empty, rough: empty, sand: empty } },
  ],
  rows: [
    { band: '50–75', strokes: { fairway: { value: 3.5, n: 2 }, rough: { value: 3.5, n: 4 }, sand: { value: 3, n: 1 } }, proximity_green_hit: { value: 24.6, n: 5 } },
    { band: '>100–125', strokes: { fairway: { value: 3.09, n: 22 }, rough: empty, sand: { value: 3, n: 1 } }, proximity_green_hit: { value: 20.9, n: 20 } },
  ],
  limitations: ['Proximity is on green hits only.'],
};
const envelope = (over: Partial<ToolEnvelope> = {}): ToolEnvelope => ({ summary: '', measurements: [], series: [], detail: { kind: 'distance_report', report }, coverage: 'complete', coverage_note: null, as_of: '2026-12-18T00:00:00Z', window_label: 'last 10 rounds', ...over });
const matrixOf = (e: ToolEnvelope) => {
  const part = fromRead(e);
  expect(part?.kind).toBe('distance_profile');
  const data = part!.data as StudioData['distance_profile'];
  if (data.form !== 'matrix') throw new Error('not a matrix');
  return data.matrix;
};

describe('get_distance_report is drawn as the Stats table', () => {
  it('a row per start, a column per lie, each cell the average with its shots in words, empty where nothing was logged', () => {
    const m = matrixOf(envelope());
    expect(m.aside).toBe('Fewer is better, last 10 rounds');
    expect(m.rows.map((r) => r.label)).toEqual(['50–75', '>100–125']);
    expect(m.rows[0]!.lies).toEqual([{ value: '3.50', sample: '2 shots', few: true }, { value: '3.50', sample: '4 shots', few: true }, { value: '3.00', sample: '1 shot', few: true }]);
    // The bar is a length on the column's own axis (the longest is whole), never a verdict.
    expect(m.rows[0]!.finish).toEqual({ value: '24.6 ft', sample: '5 finishes', bar: 1 });
    expect(m.rows[1]!.finish!.bar).toBeCloseTo(20.9 / 24.6, 5);
    // A cell with nothing logged has no figure and says so, never a zero.
    expect(m.rows[1]!.lies[1]).toEqual({ value: null, sample: 'No shots' });
    expect(m.notes).toEqual(['Proximity is on green hits only.']);
  });

  it('carries only the short-game rows that have a logged shot', () => {
    const m = matrixOf(envelope());
    expect(m.short.map((r) => r.label)).toEqual(['0–10']);
    expect(m.short[0]!.lies[0]).toEqual({ value: '2.10', sample: '8 shots' });
    // Enough shots to read: no `few`. Fewer than five: set quieter, and the count is beside it.
    expect(m.rows[1]!.lies[0]).toEqual({ value: '3.09', sample: '22 shots' });
  });

  it('a read with no counts shows the average and no sample it cannot stand behind', () => {
    const none = { value: null, n: null };
    const noCounts = { ...report, short_game: [], rows: [{ ...report.rows[0]!, strokes: { fairway: { value: 3.5, n: null }, rough: none, sand: none }, proximity_green_hit: { value: 24.6, n: null } }] };
    const m = matrixOf(envelope({ detail: { kind: 'distance_report', report: noCounts } }));
    expect(m.rows[0]!.lies[0]).toEqual({ value: '3.50', sample: '' });
    expect(m.rows[0]!.finish).toEqual({ value: '24.6 ft', sample: '', bar: 1 });
  });

  it('an empty or unavailable read is not drawn', () => {
    expect(fromRead(envelope({ coverage: 'empty' }))).toBeNull();
    expect(fromRead(envelope({ detail: { kind: 'distance_report', report: { rows: [] } } }))).toBeNull();
  });
});
