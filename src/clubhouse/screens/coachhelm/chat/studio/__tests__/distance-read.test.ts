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
    expect(m.rows[0]!.lies).toMatchObject([{ value: '3.50', sample: '2 shots', few: true }, { value: '3.50', sample: '4 shots', few: true }, { value: '3.00', sample: '1 shot', few: true }]);
    // The bar is a length on the column's own axis (the longest is whole), never a verdict.
    expect(m.rows[0]!.finish).toEqual({ value: '24.6 ft', sample: '5 finishes', bar: 1, heat: 1 });
    expect(m.rows[1]!.finish!.bar).toBeCloseTo(20.9 / 24.6, 5);
    // A cell with nothing logged has no figure and says so, never a zero.
    expect(m.rows[1]!.lies[1]).toEqual({ value: null, sample: 'No shots', heat: null });
    expect(m.notes[0]).toBe('Proximity is on green hits only.');
    expect(m.notes[1]).toMatch(/^Warmer cells took more strokes/);
    // One strokes scale across the whole table: the lowest figure is 0 and the highest is 1, a missing cell carries none.
    const heats = [...m.rows, ...m.short].flatMap((r) => r.lies.map((c) => c.heat));
    expect(Math.min(...heats.filter((h): h is number => h != null))).toBe(0);
    expect(Math.max(...heats.filter((h): h is number => h != null))).toBe(1);
    expect(m.rows[1]!.lies[1]!.heat).toBeNull();
  });

  it('carries only the short-game rows that have a logged shot', () => {
    const m = matrixOf(envelope());
    expect(m.short.map((r) => r.label)).toEqual(['0–10']);
    expect(m.short[0]!.lies[0]).toEqual({ value: '2.10', sample: '8 shots', heat: 0 });
    // Enough shots to read: no `few`. Fewer than five: set quieter, and the count is beside it.
    expect(m.rows[1]!.lies[0]).toMatchObject({ value: '3.09', sample: '22 shots' });
    expect(m.rows[1]!.lies[0]!.few).toBeUndefined();
  });

  it('a read with no counts shows the average and no sample it cannot stand behind', () => {
    const none = { value: null, n: null };
    const noCounts = { ...report, short_game: [], rows: [{ ...report.rows[0]!, strokes: { fairway: { value: 3.5, n: null }, rough: none, sand: none }, proximity_green_hit: { value: 24.6, n: null } }] };
    const m = matrixOf(envelope({ detail: { kind: 'distance_report', report: noCounts } }));
    expect(m.rows[0]!.lies[0]).toEqual({ value: '3.50', sample: '', heat: null });
    expect(m.rows[0]!.finish).toEqual({ value: '24.6 ft', sample: '', bar: 1, heat: 1 });
  });

  it('an empty or unavailable read is not drawn', () => {
    expect(fromRead(envelope({ coverage: 'empty' }))).toBeNull();
    expect(fromRead(envelope({ detail: { kind: 'distance_report', report: { rows: [] } } }))).toBeNull();
  });
});

describe('ask_distance_report_v1 off: the plain table', () => {
  it('draws the same cells and counts with no heat, no bars and a plain mark; the matrix stays the default', () => {
    const matrix = matrixOf(envelope());
    const plain = matrixOf(envelope({ detail: { kind: 'distance_report', render: 'table', report } }));
    const stripped = (m: typeof matrix) => JSON.stringify([...m.rows.flatMap((r) => [...r.lies, r.finish]), ...m.short.flatMap((r) => r.lies)].map((c) => c && { value: c.value, sample: c.sample, few: c.few }));
    expect(stripped(plain)).toBe(stripped(matrix));
    expect(plain.plain).toBe(true);
    expect(matrix.plain).toBeUndefined();
    for (const c of [...plain.rows.flatMap((r) => [...r.lies, r.finish]), ...plain.short.flatMap((r) => r.lies)]) {
      expect(c?.heat).toBeUndefined();
      expect(c?.bar).toBeUndefined();
    }
    expect(plain.notes.join(' ')).not.toMatch(/Warmer cells/);
    expect(matrix.notes.join(' ')).toMatch(/Warmer cells/);
    expect(plain.rows.map((r) => r.label)).toEqual(matrix.rows.map((r) => r.label));
  });

  it('an old read with no stamp is the matrix', () => {
    expect(matrixOf(envelope({ detail: { kind: 'distance_report', report } })).plain).toBeUndefined();
  });
});
