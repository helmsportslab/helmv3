import { describe, expect, it } from 'vitest';
import type { Measurement, ToolEnvelope } from '../../provenance';
import { readFigure } from '../../provenance';
import { disagreements } from '../cross-check';

const figure = (over: Partial<Measurement> = {}): Measurement => ({
  ...readFigure({ metric_id: 'approach_proximity_175_plus_ft', metric_label: 'Proximity 175+ yd', unit: 'feet', value: 86, entity: { kind: 'player', id: 'p1', label: 'Owen Carter' }, window_start: '2026-10-01', window_end: '2026-12-10', sample_size: 45, sample_unit: 'shots', source: 'Stats page', method: 'x' }),
  ...over,
});
const read = (...measurements: Measurement[]): ToolEnvelope => ({ summary: 's', measurements, series: [], coverage: 'complete', coverage_note: null, as_of: '2026-12-22T00:00:00Z' });

describe('two reads of one figure', () => {
  it('that disagree are said, with the sample behind each', () => {
    const said = disagreements(new Map([['e1', read(figure())]]), read(figure({ value: 149.1, sample_size: 58 })));
    expect(said).toContain('Two reads disagree. Settle it before you answer, and give one figure');
    expect(said).toContain('Proximity 175+ yd, Owen Carter: 149.1 over 58 shots here, 86 over 45 shots in e1, for the same dates.');
  });

  it('a difference that is only rounding is none', () => {
    expect(disagreements(new Map([['e1', read(figure({ value: 46 }))]]), read(figure({ value: 46.4 })))).toBeNull();
    expect(disagreements(new Map([['e1', read(figure({ value: 46.4 }))]]), read(figure({ value: 46.6 })))).not.toBeNull();
  });

  it('another player, another window, another figure or a missing value is not a disagreement', () => {
    const now = read(figure({ value: 149 }));
    for (const other of [figure({ entity: { kind: 'player', id: 'p2', label: 'Cole Reyes' } }), figure({ window_start: '2026-08-01' }), figure({ metric_id: 'gir_pct' }), figure({ value: null }), figure({ unit: 'yards' })]) {
      expect(disagreements(new Map([['e1', read(other)]]), now)).toBeNull();
    }
    expect(disagreements(new Map(), now)).toBeNull();
  });

  it('names the latest read it disagrees with, once, and at most three figures', () => {
    const ids = ['a', 'b', 'c', 'd'];
    const was = read(...ids.map((metric_id) => figure({ metric_id, value: 1 })));
    const said = disagreements(new Map([['e1', was], ['e2', was]]), read(...ids.map((metric_id) => figure({ metric_id, value: 9 }))))!;
    expect(said.split('\n')).toHaveLength(4);
    expect(said).toContain('in e2');
    expect(said).not.toContain('in e1');
  });
});
