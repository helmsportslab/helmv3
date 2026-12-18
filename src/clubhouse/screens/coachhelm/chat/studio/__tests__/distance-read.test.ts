import { describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

import type { ToolEnvelope } from '@/lib/coachhelm/v3/chat/provenance';
import { fromRead } from '..';

const report = {
  short_game: [
    { band: '0–10', strokes: { fairway: { value: 2.1, n: 8 }, rough: { value: null, n: 0 }, sand: { value: null, n: 0 } } },
    { band: '10–20', strokes: { fairway: { value: null, n: 0 }, rough: { value: null, n: 0 }, sand: { value: null, n: 0 } } },
  ],
  rows: [
    { band: '50–75', strokes: { fairway: { value: 3.5, n: 2 }, rough: { value: 3.5, n: 4 }, sand: { value: 3, n: 1 } }, proximity_green_hit: { value: 24.6, n: 5 } },
    { band: '>100–125', strokes: { fairway: { value: 3.09, n: 22 }, rough: { value: null, n: 0 }, sand: { value: 3, n: 1 } }, proximity_green_hit: { value: 20.9, n: 20 } },
  ],
  limitations: ['Proximity is on green hits only.'],
};
const envelope = (over: Partial<ToolEnvelope> = {}): ToolEnvelope => ({ summary: '', measurements: [], series: [], detail: { kind: 'distance_report', report }, coverage: 'complete', coverage_note: null, as_of: '2026-12-18T00:00:00Z', window_label: 'last 10 rounds', ...over });

describe('get_distance_report is drawn as its table', () => {
  it('a row per start, a column per lie, each cell the average with its shots, a dash where nothing was logged', () => {
    const part = fromRead(envelope());
    expect(part?.kind).toBe('table');
    const t = (part!.data as { table: { columns: string[]; rows: string[][]; caption: string } }).table;
    expect(t.columns).toEqual(['Start', 'Fairway', 'Rough', 'Sand', 'Green-hit finish']);
    expect(t.rows).toEqual([
      ['50–75 yd', '3.50 (2)', '3.50 (4)', '3.00 (1)', '24.6 ft (5)'],
      ['>100–125 yd', '3.09 (22)', '–', '3.00 (1)', '20.9 ft (20)'],
      ['0–10 yd, around the green', '2.10 (8)', '–', '–', '–'],
    ]);
    expect(t.caption).toContain('last 10 rounds');
    expect(t.caption).toContain('Proximity is on green hits only.');
  });

  it('a read with no counts shows the average and no invented sample', () => {
    const noCounts = { ...report, rows: [{ ...report.rows[0]!, strokes: { fairway: { value: 3.5, n: null }, rough: { value: null, n: null }, sand: { value: null, n: null } }, proximity_green_hit: { value: 24.6, n: null } }] };
    const part = fromRead(envelope({ detail: { kind: 'distance_report', report: noCounts } }));
    expect((part!.data as { table: { rows: string[][] } }).table.rows[0]).toEqual(['50–75 yd', '3.50', '–', '–', '24.6 ft']);
  });

  it('an empty or unavailable read is not drawn', () => {
    expect(fromRead(envelope({ coverage: 'empty' }))).toBeNull();
    expect(fromRead(envelope({ detail: { kind: 'distance_report', report: { rows: [] } } }))).toBeNull();
  });
});
