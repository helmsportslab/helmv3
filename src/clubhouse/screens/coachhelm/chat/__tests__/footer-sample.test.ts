import { describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }), usePathname: () => '/', useSearchParams: () => new URLSearchParams() }));

import type { Measurement, MeasurementSeries, ToolEnvelope } from '@/lib/coachhelm/v3/chat/provenance';
import { compileComposition } from '@/lib/coachhelm/v3/chat/visuals/compile-composition';
import { CompositionSpecV2, type ChartBlock } from '@/lib/coachhelm/v3/chat/visuals/composition';
import { ASK_CHART_QUESTIONS } from '../../../../preview/fixtures-ask-charts';
import { provenanceOf } from '../visual/CoachComposition';

/** 22 Dec 2026: Eli on eight rounds beside Theo on six was signed "8 rounds". The line under a card is true of every figure in it. */

function chart(key: string): ChartBlock {
  const c = ASK_CHART_QUESTIONS[key]!;
  const r = compileComposition(CompositionSpecV2.parse(c.spec), new Map<string, ToolEnvelope>(Object.entries(c.reads).map(([ref, x]) => [ref, x.envelope])), new Date('2026-12-10T14:00:00Z'));
  if (!r.ok) throw new Error(r.message);
  return r.composition.blocks[0] as ChartBlock;
}
const sampleOf = (ms: readonly Measurement[], series: readonly MeasurementSeries[] = []) => provenanceOf(ms, series, 'America/New_York')?.split(' · ')[0];
const some = chart('scorers').measurements[0]!;
const on = (sample_size: number, sample_unit: Measurement['sample_unit'], id = 'p-eli', kind: 'player' | 'team' = 'player'): Measurement => ({ ...some, entity: { kind, id, label: id }, sample_size, sample_unit });

describe('the sample under a card', () => {
  it('is one number when every player rests on it', () => {
    const c = chart('top_four');
    expect(provenanceOf(c.measurements, c.series, 'America/New_York')).toBe('9 rounds · Sep 1 to Nov 30 · computed Dec 10');
  });

  it('is both ends when players side by side differ, for figures and for lines over rounds', () => {
    expect(sampleOf([on(12, 'rounds', 'a'), on(9, 'rounds', 'b'), on(5, 'rounds', 'c')])).toBe('5 to 12 rounds each');
    for (const key of ['eli_apart', 'eli_trend']) expect(sampleOf(chart(key).measurements, chart(key).series), key).toBe('6 to 8 rounds each');
  });

  it('is the largest for one player, whose shorter trend has its own title, and beside a team’s own total', () => {
    expect(sampleOf([on(20, 'rounds'), on(9, 'rounds')])).toBe('20 rounds');
    expect(sampleOf([on(76, 'rounds', 't', 'team'), on(9, 'rounds', 'a'), on(5, 'rounds', 'b')])).toBe('76 rounds');
  });

  it('counts one thing: rounds when any figure does, and never holes in with attempts', () => {
    expect(sampleOf([on(126, 'attempts', 'a'), on(9, 'rounds', 'b')])).toBe('9 rounds');
    expect(sampleOf([on(162, 'holes', 'a'), on(412, 'attempts', 'b'), on(108, 'holes', 'c')])).toBe('108 to 162 holes each');
  });

  it('passes over a figure with no sample, and says nothing when none has one', () => {
    expect(sampleOf([on(0, 'rounds'), on(9, 'rounds')])).toBe('9 rounds');
    expect(sampleOf([on(0, 'rounds')])).toBe('Sep 1 to Nov 30');
    expect(provenanceOf([], [], 'America/New_York')).toBeNull();
  });

  it('writes a large one with its comma', () => {
    const c = chart('putting_bands');
    expect(sampleOf(c.measurements, c.series)).toBe('1,261 attempts');
  });
});
