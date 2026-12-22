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

  it('the whole team’s table says it is the team’s, and carries that into a tapped cell’s question', () => {
    const m = matrixOf(envelope({ detail: { kind: 'distance_report', report, team_id: 't1', players: [{ approaches: 4, short_game: 0 }, { approaches: 0, short_game: 2 }, { approaches: 0, short_game: 0 }] } }));
    expect(m.aside).toBe('Whole team, 2 players\u00a0· Fewer is better, last 10 rounds');
    expect(m.scope).toBe('the whole team, last 10 rounds');
    expect(matrixOf(envelope()).aside).not.toMatch(/team/);
  });

  it('last season is set beside this one, the firm changes first, and a cell too thin to compare is left out', () => {
    const cell = { area: 'approach', band: '50–75', lie: 'fairway', unit: 'strokes', this_season: 3.1, last_season: 3.3, n_this: 20, n_last: 24, change: -0.2, verdict: 'tentative' };
    const changes = [
      cell,
      { ...cell, band: '75–100', lie: 'rough', this_season: 3.4, last_season: 3.3, change: 0.1, verdict: 'steady' },
      { ...cell, area: 'green_hit', lie: null, unit: 'feet', this_season: 20.4, last_season: 26, change: -5.6, verdict: 'steady' },
      { ...cell, band: '>100–125', verdict: 'thin' },
    ];
    const m = matrixOf(envelope({ detail: { kind: 'distance_report', report, last_season: { changes } } }));
    expect(m.changes).toEqual([
      { id: 'green_hit:50–75:', where: '50–75 yards, finish on green hits', change: '5.6 ft closer', detail: '20.4, was 26.0\u00a0· 20 and 24 shots' },
      { id: 'approach:75–100:rough', where: '75–100 yards, rough', change: '0.10 more', detail: '3.40, was 3.30\u00a0· 20 and 24 shots' },
      { id: 'approach:50–75:fairway', where: '50–75 yards, fairway', change: '0.20 fewer', detail: '3.10, was 3.30\u00a0· 20 and 24 shots\u00a0· early sign' },
    ]);
    expect(matrixOf(envelope()).changes).toBeUndefined();
  });
});

describe('get_practice with a plan is drawn as the saved run sheet', () => {
  const plan = (detail: Record<string, unknown>) => fromRead(envelope({ detail: { kind: 'practice_plan', title: 'Thursday practice', status: 'draft', total_minutes: 60, href: '/golf/dashboard/practice/plan/p1', ...detail } }));
  it('its blocks in order with their start, minutes and who has them', () => {
    const part = plan({ blocks: [{ n: 1, starts: '3:30 pm', minutes: 15, title: 'Warm-up', place: 'Range', coach: null, drill: null, who: 'Everyone' }, { n: 2, starts: null, minutes: 45, title: 'Wedges', stations: [{}, {}], who: null }] });
    expect(part).toMatchObject({ kind: 'practice_plan', data: { form: 'saved', sheet: { title: 'Thursday practice', status: 'Draft\u00a0· 60 minutes', blocks: [{ id: '1', starts: '3:30 pm', minutes: 15, title: 'Warm-up', detail: 'Range\u00a0· Everyone' }, { id: '2', starts: null, minutes: 45, title: 'Wedges', detail: '2 stations' }] } } });
  });
  it('says when players hold an older version, and an empty plan draws nothing', () => {
    expect(plan({ status: 'published', edited_after_publish: true, blocks: [{ n: 1, minutes: 15, title: 'Warm-up' }] })).toMatchObject({ data: { sheet: { status: 'Published, edits not sent\u00a0· 60 minutes' } } });
    expect(plan({ blocks: [] })).toBeNull();
  });
});
