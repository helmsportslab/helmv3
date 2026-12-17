import { cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { TeamRoundsSkeleton } from '../screens/rounds/TeamRoundsSkeleton';

afterEach(cleanup);

/**
 * Team rounds in waiting (CH-11413, RD-004 A-15): the design's loading picture, static. aria-busy with its label; no shimmer.
 */
describe('TeamRoundsSkeleton', () => {
  it('CH-11413 is busy with the label “Loading team rounds”', () => {
    const { container } = render(<TeamRoundsSkeleton />);
    const main = container.querySelector('main[data-ch-code="CH-11413"]')!;
    expect(main.getAttribute('aria-busy')).toBe('true');
    expect(main.getAttribute('aria-label')).toBe('Loading team rounds');
  });

  it('CH-11413 draws the design’s loading footprints: phone feature 172, title 18, two boards 210; desktop two blocks of 300 side by side', () => {
    const { container } = render(<TeamRoundsSkeleton />);
    const phone = [...container.querySelectorAll<HTMLElement>('.ch-trb-sk-phone .ch-skel')].map((n) => n.style.height);
    expect(phone).toEqual(['172px', '18px', '210px', '210px']);
    const desk = [...container.querySelectorAll<HTMLElement>('.ch-trb-top .ch-skel')].map((n) => n.style.height);
    expect(desk).toEqual(['300px', '300px']);
    // No figures, no tool bars and no rail: the picture draws none.
    expect(container.querySelector('.ch-trb-sk-bar, .ch-trb-sk-rail, .ch-trb-sk-figs')).toBeNull();
  });

  it('CH-11413 is static: no shimmer class and no inline animation', () => {
    const { container } = render(<TeamRoundsSkeleton />);
    expect(container.querySelector('[class*="shimmer"]')).toBeNull();
    expect(container.querySelector('[style*="animation"]')).toBeNull();
  });
});
