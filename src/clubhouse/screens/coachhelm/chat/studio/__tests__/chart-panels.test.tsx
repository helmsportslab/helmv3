// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ToolEnvelope } from '@/lib/coachhelm/v3/chat/provenance';
import { compileComposition } from '@/lib/coachhelm/v3/chat/visuals/compile-composition';
import { CompositionSpecV2, type ChartBlock } from '@/lib/coachhelm/v3/chat/visuals/composition';
import { ASK_CHART_QUESTIONS } from '../../../../../preview/fixtures-ask-charts';
import { Studio } from '..';
import { fromBlock } from '../from';
import type { StudioPart, StudioSize } from '../types';

vi.mock('server-only', () => ({}));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }), usePathname: () => '/', useSearchParams: () => new URLSearchParams() }));

afterEach(cleanup);

/** One of the preview's questions as the card draws it. */
function partFor(key: string): Extract<StudioPart, { kind: 'chart' }> {
  const c = ASK_CHART_QUESTIONS[key]!;
  const r = compileComposition(CompositionSpecV2.parse(c.spec), new Map<string, ToolEnvelope>(Object.entries(c.reads).map(([ref, x]) => [ref, x.envelope])), new Date('2026-12-10T14:00:00Z'));
  if (!r.ok) throw new Error(r.message);
  return fromBlock(r.composition.blocks[0] as ChartBlock) as Extract<StudioPart, { kind: 'chart' }>;
}
const draw = (part: StudioPart, size: StudioSize) => render(<Studio part={part} size={size} />).container;
/** The line over the panels: beside the chart's own title, or alone where the card above it has the title. */
const head = (el: HTMLElement) => el.querySelector('.ch-aks-title, .ch-aks-gc__aside')?.textContent ?? '';
const own = (el: HTMLElement) => [...el.querySelectorAll('.ch-aks-gc__ptitle > small')].map((x) => x.textContent);

// 22 Dec 2026: on a phone the small panels hid each line's words and nothing else named the dashed line.
describe('small panels say what their dashed line is', () => {
  it('on a phone once, above the panels, which have no room for it', () => {
    const el = draw(partFor('top_four'), 'compact');
    expect(head(el)).toContain('Dashed: Team average');
    expect(el.querySelector('.ch-aks-gc')!.hasAttribute('data-refs')).toBe(false);
  });

  it('on a desk each with its own figure, and not again above them', () => {
    const el = draw(partFor('top_four'), 'full');
    expect(own(el)).toEqual(['Dashed: Team average 59%', 'Dashed: Team average 63%', 'Dashed: Team average 49%']);
    expect(head(el)).not.toContain('Dashed');
  });

  it('measured against different things, each keeps its own words on a phone too', () => {
    const part = partFor('top_four');
    const [first, ...rest] = part.data.chart.panels;
    const el = draw({ ...part, data: { ...part.data, chart: { ...part.data.chart, panels: [{ ...first!, reference: { ...first!.reference!, label: 'Tour' } }, ...rest] } } }, 'compact');
    expect(head(el)).not.toContain('Dashed');
    expect(el.querySelector('.ch-aks-gc')!.getAttribute('data-refs')).toBe('2');
    expect(own(el)[0]).toContain('Dashed: Tour');
  });

  it('one panel says it above, with its figure, at either size', () => {
    for (const size of ['compact', 'full'] as const) {
      expect(head(draw(partFor('scorers'), size))).toContain('Dashed: Team average 74.6');
      cleanup();
    }
  });
});

describe('small panels side by side', () => {
  it('have a line chart’s whole width on a phone: a line is drawn at 240 or more, and half a phone is about 150', () => {
    const el = draw(partFor('eli_apart'), 'compact');
    expect([...el.querySelectorAll('.ch-aks-gc__panel .ch-aks-gc__plot > svg')]).toHaveLength(2);
    const css = readFileSync(join(process.cwd(), 'src/clubhouse/styles/coachhelm-ask-studio.css'), 'utf8');
    const two = css.indexOf(".ch-aks-gc[data-panels][data-size='compact'] .ch-aks-gc__panels {");
    const one = css.indexOf(".ch-aks-gc[data-panels][data-size='compact'] .ch-aks-gc__panels:has(.ch-aks-gc__plot) {\n  grid-template-columns: minmax(0, 1fr);");
    expect(two).toBeGreaterThan(0);
    expect(one).toBeGreaterThan(two);
  });

  it('keep a name and its note together over the rows, so the rows of a neighbour can line up with them', () => {
    const el = draw(partFor('starters_sg'), 'compact');
    for (const panel of el.querySelectorAll('.ch-aks-gc__panel')) expect([...panel.children].map((x) => x.className)).toEqual(['ch-aks-gc__phead', 'ch-aks-gc__rows']);
    expect([...el.querySelectorAll('.ch-aks-gc__phead')].filter((x) => x.textContent?.includes('approach is the outlier'))).toHaveLength(1);
  });
});
