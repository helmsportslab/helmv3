import { cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { TeamRoundsSkeleton } from '../screens/rounds/TeamRoundsSkeleton';

afterEach(cleanup);

/**
 * Team rounds in waiting (CH-11413, RD-004 A-15): the page's footprints, static. Figures, two tool bars, the feature block,
 * a section title and a board, and the Players rail of six rows on desktop. aria-busy with its label; no shimmer.
 */
describe('TeamRoundsSkeleton', () => {
  it('CH-11413 is busy with the label “Loading team rounds”', () => {
    const { container } = render(<TeamRoundsSkeleton />);
    const main = container.querySelector('main[data-ch-code="CH-11413"]')!;
    expect(main.getAttribute('aria-busy')).toBe('true');
    expect(main.getAttribute('aria-label')).toBe('Loading team rounds');
  });

  it('CH-11413 draws the figures, two tool bars, the feature block, a section title and a board, and a rail of six rows', () => {
    const { container } = render(<TeamRoundsSkeleton />);
    expect(container.querySelectorAll('.ch-trb-sk-bar')).toHaveLength(2);
    const blocks = [...container.querySelectorAll<HTMLElement>('.ch-trb-main .ch-skel')].map((n) => n.style.height);
    expect(blocks).toEqual(['236px', '18px', '200px']);
    const phoneFigs = container.querySelector<HTMLElement>('.ch-trb-sk-figs .ch-skel')!;
    expect(phoneFigs.style.height).toBe('64px');
    const rail = [...container.querySelectorAll<HTMLElement>('.ch-trb-sk-rail .ch-skel')];
    expect(rail.map((n) => n.style.height)).toEqual(Array(6).fill('56px'));
  });

  it('CH-11413 is static: no shimmer class and no inline animation', () => {
    const { container } = render(<TeamRoundsSkeleton />);
    expect(container.querySelector('[class*="shimmer"]')).toBeNull();
    expect(container.querySelector('[style*="animation"]')).toBeNull();
  });
});
