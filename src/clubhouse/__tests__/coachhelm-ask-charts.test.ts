import { describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

import type { ToolEnvelope } from '@/lib/coachhelm/v3/chat/provenance';
import { compileComposition } from '@/lib/coachhelm/v3/chat/visuals/compile-composition';
import { CompositionSpecV2, type ChartBlock } from '@/lib/coachhelm/v3/chat/visuals/composition';
import { buildAssistantTurn } from '../data/coachhelm-chat-thread';
import { ASK_CHART_QUESTIONS, askChartMessages } from '../preview/fixtures-ask-charts';
import { chartLayout } from '../screens/coachhelm/chat/studio/chart-layout';
import { fromBlock } from '../screens/coachhelm/chat/studio/from';

/** The chart grammar's preview questions, and how each lays out: the chart follows the question. */

function chartFor(key: string): ChartBlock {
  const c = ASK_CHART_QUESTIONS[key]!;
  const reads = new Map<string, ToolEnvelope>(Object.entries(c.reads).map(([ref, r]) => [ref, r.envelope]));
  const r = compileComposition(CompositionSpecV2.parse(c.spec), reads, new Date('2026-12-10T14:00:00Z'));
  if (!r.ok) throw new Error(r.message);
  expect(r.dropped, key).toEqual([]);
  return r.composition.blocks[0] as ChartBlock;
}

describe('the chart grammar on the preview', () => {
  it('compiles every question with nothing dropped, and builds its turn', () => {
    for (const key of Object.keys(ASK_CHART_QUESTIONS)) {
      expect(chartFor(key).type).toBe('chart');
      expect(askChartMessages(key)).toHaveLength(2);
    }
    expect(askChartMessages('nope')).toBeNull();
  });

  it('ranks scorers best first (lower is better), with the team average and a note pinned to one player', () => {
    const l = chartLayout(chartFor('scorers'));
    const rows = l.panels[0]!.rows!;
    expect(rows.map((r) => r.label)).toEqual(['Eli Brandt', 'Sofia Alvarez', 'Jonah Okafor', 'Priya Natarajan', 'Theo Marchetti', 'Ava Lindqvist']);
    expect(rows[0]!.on).toBe(true);
    expect(l.quiet).toBe(true);
    expect(rows.find((r) => r.label === 'Theo Marchetti')!.note).toBe('fewer rounds after the wrist');
    expect(l.panels[0]!.reference).toEqual({ label: 'Team average', value: 74.6, display: '74.6' });
    expect(l.lowerBetter).toBe(true);
  });

  it('draws strokes gained either side of zero, in gain and loss', () => {
    const l = chartLayout(chartFor('jonah_sg'));
    const p = l.panels[0]!;
    expect(p.domain[0]).toBe(-p.domain[1]);
    expect(p.rows!.map((r) => r.values[0]!.tone)).toEqual(['gain', 'loss', 'gain', 'loss']);
    expect(p.rows!.find((r) => r.key === 'sg_approach')!.note).toBe('most of it from long irons');
  });

  it('draws two players as lines, Eli in ink, with the swing change pinned to its round', () => {
    const l = chartLayout(chartFor('eli_trend'));
    const lines = l.panels[0]!.lines!;
    expect(lines.map((x) => [x.label, x.on])).toEqual([['Eli Brandt', true], ['Theo Marchetti', false]]);
    expect(lines[0]!.points.find((p) => p.key === '2026-10-06')!.note).toBe('swing change');
    expect(lines[1]!.points.every((p) => p.note === null)).toBe(true);
  });

  it('cuts small multiples by measure on one scale each, and by player on one shared scale', () => {
    const byMetric = chartLayout(chartFor('top_four'));
    expect(byMetric.panels.map((p) => p.title)).toEqual(['Greens in regulation', 'Fairways hit', 'Scrambling']);
    expect(byMetric.panels.every((p) => p.reference?.label === 'Team average')).toBe(true);
    const byPlayer = chartLayout(chartFor('starters_sg'));
    expect(byPlayer.panels).toHaveLength(4);
    expect(new Set(byPlayer.panels.map((p) => p.domain.join()))).toHaveProperty('size', 1);
    expect(byPlayer.panels.find((p) => p.title === 'Jonah Okafor')!.note).toBe('approach is the outlier');
  });

  it('sets two players side by side on each measure, the highlighted one in ink', () => {
    const l = chartLayout(chartFor('jonah_sofia'));
    expect(l.groups.map((g) => g.label)).toEqual(['Jonah Okafor', 'Sofia Alvarez']);
    expect(l.lit).toEqual(['p-sofia']);
    expect(l.quiet).toBe(false);
    expect(l.panels[0]!.rows!.every((r) => r.values.length === 2)).toBe(true);
  });

  it('is drawn by the chart component', () => {
    expect(fromBlock(chartFor('putting_bands')).kind).toBe('chart');
  });

  it('answers with the chart alone: every read is a source under it, and a hidden read keeps its caveat', () => {
    const [, answer] = askChartMessages('eli_trend')!;
    const turn = buildAssistantTurn(answer!, { isLast: true, busy: false });
    expect(turn.blocks.map((b) => b.kind)).toEqual(['text', 'composition', 'text']);
    expect(turn.envelopes).toHaveLength(2);
    // A partial read the chart never drew moves to Sources too, and its caveat moves to the chart's foot.
    const other = ASK_CHART_QUESTIONS.scorers!.reads.e1!.envelope;
    const partialRead = { ...other, coverage: 'partial' as const, coverage_note: 'Two of Theo’s rounds have no score.' };
    const parts = [...(answer!.parts as unknown[]), { type: 'data-evidence', id: 'evidence-e5', data: { tool: 'get_team_stats', envelope: partialRead, ref: 'e5' } }];
    const partial = buildAssistantTurn({ ...answer!, parts } as typeof answer & object, { isLast: true, busy: false });
    expect(partial.blocks.map((b) => b.kind)).toEqual(['text', 'composition', 'text']);
    const c = partial.blocks.find((b) => b.kind === 'composition') as { composition: { coverageNotes: string[] } } | undefined;
    expect(c?.composition.coverageNotes).toContain('Two of Theo’s rounds have no score.');
  });
});
