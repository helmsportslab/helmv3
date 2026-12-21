import { describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

import type { Measurement, MeasurementSeries, ToolEnvelope } from '../../provenance';
import { compileComposition } from '../compile-composition';
import { CompositionSpecV2, ValidatedComposition, type ChartBlock } from '../composition';

/** The chart grammar (composition.ts `ChartSpec`): the model designs the chart; every figure is the reads'. */

const NOW = new Date('2026-12-11T12:00:00.000Z');
const P1 = { kind: 'player' as const, id: 'p1', label: 'Maya Chen' };
const P2 = { kind: 'player' as const, id: 'p2', label: 'Jules Ortega' };
const P3 = { kind: 'player' as const, id: 'p3', label: 'Ava Brooks' };

function m(metric_id: string, value: number | null, over: Partial<Measurement> = {}): Measurement {
  return {
    metric_id,
    metric_label: metric_id,
    unit: 'score',
    value,
    entity: P1,
    window_start: '2026-09-01',
    window_end: '2026-11-30',
    sample_size: 8,
    sample_unit: 'rounds',
    as_of: '2026-12-10T00:00:00.000Z',
    coverage: 'complete',
    coverage_note: null,
    source: 'rounds',
    method: 'test',
    denominator: null,
    benchmark: null,
    direction: 'lower_better',
    ...over,
  };
}

function series(metric_id: string, values: number[], over: Partial<MeasurementSeries> = {}, buckets?: string[]): MeasurementSeries {
  return {
    metric_id,
    metric_label: metric_id,
    unit: 'score',
    entity: P1,
    points: values.map((value, i) => ({ at: `2026-10-${String(i + 10)}`, value, bucket: buckets?.[i] ?? null, sample_size: 4 })),
    window_start: '2026-09-01',
    window_end: '2026-11-30',
    as_of: '2026-12-10T00:00:00.000Z',
    coverage: 'complete',
    coverage_note: null,
    source: 'rounds',
    method: 'test',
    benchmark: null,
    direction: 'lower_better',
    ...over,
  };
}

const env = (over: Partial<ToolEnvelope>): ToolEnvelope => ({ summary: 'x', measurements: [], series: [], coverage: 'complete', coverage_note: null, as_of: '2026-12-10T00:00:00.000Z', ...over });

const team = env({
  measurements: [
    m('scoring_average', 74.2, { entity: P2, comparisons: [{ kind: 'team', label: 'Team average', value: 74.0, place_percent: null, place: null, place_of: null, note: null, missing_reason: null }] }),
    m('scoring_average', 72.6, { comparisons: [{ kind: 'team', label: 'Team average', value: 74.0, place_percent: null, place: null, place_of: null, note: null, missing_reason: null }] }),
    m('scoring_average', 75.1, { entity: P3 }),
  ],
});
const sg = env({
  measurements: [
    m('sg_tee', 0.6, { unit: 'strokes', direction: 'higher_better' }),
    m('sg_approach', -1.2, { unit: 'strokes', direction: 'higher_better' }),
    m('sg_putting', -0.4, { unit: 'strokes', direction: 'higher_better' }),
  ],
});
const rounds = env({ series: [series('score_to_par', [6, 4, 5, 2, 1]), series('score_to_par', [3, 3, 4, 5, 6], { entity: P2 })] });
const bands = env({ series: [series('make_rate', [92, 71, 44, 18], { unit: 'percent', direction: 'higher_better' }, ['0-3 ft', '3-6 ft', '6-10 ft', '10-20 ft'])] });
const reads = new Map([
  ['e1', team],
  ['e2', sg],
  ['e3', rounds],
  ['e4', bands],
]);

const compile = (block: Record<string, unknown>, title = 'Where the team stands') => compileComposition(CompositionSpecV2.parse({ title, blocks: [{ type: 'chart', ...block }] }), reads, NOW);
const chartOf = (r: ReturnType<typeof compile>): ChartBlock => {
  if (!r.ok) throw new Error(r.message + r.dropped.join('; '));
  return r.composition.blocks[0] as ChartBlock;
};

describe('the chart grammar', () => {
  it('ranks players on one measure from the reads, with the team average the reads carried', () => {
    const r = compile({ refs: ['e1'], mark: 'dot', by: 'player', sort: 'best_first', reference: 'team', highlight: ['Maya Chen'], notes: [{ on: 'Jules Ortega', text: 'back from injury' }] });
    const c = chartOf(r);
    expect(c.measurements.map((x) => x.value)).toEqual([74.2, 72.6, 75.1]);
    expect(c.references.scoring_average).toEqual({ kind: 'team', label: 'Team average', value: 74 });
    expect(c.highlight).toEqual(['p1']);
    expect(c.notes).toEqual([{ key: 'p2', text: 'back from injury' }]);
    expect(r.ok && r.dropped).toEqual([]);
    // It is stored as the thread parses it, and its read moves to Sources.
    expect(r.ok && ValidatedComposition.safeParse(r.composition).success).toBe(true);
    expect(r.ok && r.composition.evidenceRefs).toEqual(['e1']);
    expect(r.ok && r.composition.schemaVersion).toBe(2);
  });

  it('draws strokes gained either side of zero, and refuses diverging for figures that are not signed', () => {
    expect(chartOf(compile({ refs: ['e2'], mark: 'diverging', by: 'metric', reference: 'zero' })).references.sg_tee?.kind).toBe('zero');
    const bad = compile({ refs: ['e1'], mark: 'diverging', by: 'player' });
    expect(bad.ok).toBe(false);
    expect(bad.dropped[0]).toMatch(/diverging is for signed figures/);
  });

  it('draws several players over rounds as lines, pins a note to a round by its date in words, and drops one it cannot place', () => {
    const r = compile({ refs: ['e3'], mark: 'line', by: 'round', highlight: ['p1'], notes: [{ on: 'Oct 13', text: 'new putter' }, { on: 'Pebble Beach', text: 'windy' }] });
    const c = chartOf(r);
    expect(c.series).toHaveLength(2);
    expect(c.notes).toEqual([{ key: '2026-10-13', text: 'new putter' }]);
    expect(r.ok && r.dropped.join(' ')).toMatch(/a note on "Pebble Beach" named nothing/);
  });

  it('draws distance bands, and says so when a reference the reads do not carry is asked for', () => {
    const r = compile({ refs: ['e4'], mark: 'bar', by: 'band', highlight: ['6-10 ft'], reference: 'tour' });
    const c = chartOf(r);
    expect(c.highlight).toEqual(['6-10 ft']);
    expect(c.references).toEqual({});
    expect(r.ok && r.dropped.join(' ')).toMatch(/no Tour figure in those reads/);
  });

  it('never draws a figure the model wrote', () => {
    const r = compile({ refs: ['e1'], mark: 'bar', by: 'player', notes: [{ on: 'p1', text: 'two strokes better' }, { on: 'p2', text: 'down 2 shots' }] });
    expect(chartOf(r).notes).toEqual([{ key: 'p1', text: 'two strokes better' }]);
    expect(r.ok && r.dropped.join(' ')).toMatch(/may not contain a number/);
    // The chart's own title too: left out, and the chart is drawn.
    const titled = compile({ refs: ['e1'], mark: 'bar', by: 'player', title: 'Top 3' });
    expect(chartOf(titled).title).toBeNull();
    expect(titled.ok && titled.adjusted.join(' ')).toMatch(/its own title held a number/);
  });

  it('refuses a design that cannot be read honestly, and says what to change', () => {
    const cases: Array<[Record<string, unknown>, RegExp]> = [
      [{ refs: ['e1'], mark: 'line', by: 'player' }, /a line runs over rounds/],
      [{ refs: ['e9'], mark: 'bar', by: 'player' }, /no usable read named e9/],
      [{ refs: ['e1'], mark: 'bar', by: 'round' }, /no series over rounds/],
      [{ refs: ['e4'], mark: 'bar', by: 'round' }, /no series over rounds/],
    ];
    for (const [block, why] of cases) {
      const r = compile(block);
      expect(r.ok, JSON.stringify(block)).toBe(false);
      expect(r.dropped.join(' ')).toMatch(why);
    }
  });

  // Production, 18 Dec 2026: one question asked for the same chart six times, each refused for the layout below.
  it('settles a layout that names one thing twice, draws the same figures and says what changed', () => {
    const two = env({ measurements: [P1, P2].flatMap((entity, i) => ['sg_tee', 'sg_approach'].map((id, j) => m(id, i + j / 10, { entity, unit: 'strokes', direction: 'higher_better' }))) });
    const from = new Map([...reads, ['e6', two]]);
    const draw = (block: Record<string, unknown>) => {
      const r = compileComposition(CompositionSpecV2.parse({ title: 'Strokes gained', blocks: [{ type: 'chart', ...block }] }), from, NOW);
      if (!r.ok) throw new Error(r.dropped.join('; '));
      const c = r.composition.blocks[0] as ChartBlock;
      return { by: c.by, split: c.split, values: c.measurements.map((x) => x.value), adjusted: r.adjusted.join(' ') };
    };
    const one = [0.6, -1.2, -0.4];
    expect(draw({ refs: ['e2'], mark: 'diverging', by: 'metric', split: 'metric' })).toEqual({ by: 'metric', split: 'none', values: one, adjusted: expect.stringMatching(/there is one player/) });
    expect(draw({ refs: ['e2'], mark: 'bar', by: 'player' })).toEqual({ by: 'metric', split: 'none', values: one, adjusted: expect.stringMatching(/measures run along the axis/) });
    const pairs = [0, 0.1, 1, 1.1];
    expect(draw({ refs: ['e6'], mark: 'diverging', by: 'metric', split: 'metric' })).toEqual({ by: 'metric', split: 'player', values: pairs, adjusted: expect.stringMatching(/one panel per player/) });
    expect(draw({ refs: ['e6'], mark: 'diverging', by: 'player' })).toEqual({ by: 'player', split: 'metric', values: pairs, adjusted: expect.stringMatching(/one panel per measure/) });
    expect(draw({ refs: ['e6'], mark: 'diverging', by: 'player', split: 'player' })).toMatchObject({ split: 'metric', values: pairs });
    // A design that is already clear is left alone.
    expect(draw({ refs: ['e6'], mark: 'diverging', by: 'metric', split: 'player' })).toEqual({ by: 'metric', split: 'player', values: pairs, adjusted: '' });
  });

  it('a strokes gained chart over a read that also holds other figures draws the strokes gained ones, unless a measure was named', () => {
    const mixed = env({ measurements: [...sg.measurements, m('scoring_average', 74.2), m('gir', 58, { unit: 'percent', direction: 'higher_better' })] });
    const at = (block: Record<string, unknown>) => compileComposition(CompositionSpecV2.parse({ title: 'Strokes gained', blocks: [{ type: 'chart', refs: ['e1'], mark: 'diverging', by: 'metric', ...block }] }), new Map([['e1', mixed]]), NOW);
    const r = at({ reference: 'zero' });
    expect(r.ok && (r.composition.blocks[0] as ChartBlock).measurements.map((x) => x.metric_id)).toEqual(['sg_tee', 'sg_approach', 'sg_putting']);
    expect(r.ok && r.adjusted.join(' ')).toMatch(/only the strokes gained figures are drawn/);
    // Named, and it cannot share the axis: still refused, with the reason.
    const named = at({ metricIds: ['sg_tee', 'gir'] });
    expect(named.ok).toBe(false);
    expect(named.dropped.join(' ')).toMatch(/must share a unit/);
  });

  it('splits into small panels and caps how many', () => {
    const many = env({ measurements: Array.from({ length: 8 }, (_, i) => m('scoring_average', 70 + i, { entity: { kind: 'player', id: `x${i}`, label: `Player ${i}` } })) });
    const r = compileComposition(CompositionSpecV2.parse({ title: 'Each player', blocks: [{ type: 'chart', refs: ['e1'], mark: 'bar', by: 'metric', split: 'player' }] }), new Map([['e1', many]]), NOW);
    expect(r.ok).toBe(false);
    expect(r.dropped.join(' ')).toMatch(/at most 6 panels/);
  });
});
