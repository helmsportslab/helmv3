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

  it('CH-11413 stands in the finished page’s own boxes, so nothing moves as it lands: the board with its rows, and Practice', () => {
    const { container } = render(<TeamRoundsSkeleton />);
    // Approved design A (31 Dec 2026): the masthead, the switch and the Practice title are real, the rest are quiet bars.
    expect(container.querySelector('.ch-rf h1')!.textContent).toBe('Rounds');
    expect(container.querySelector('.ch-trb-main .ch-trb-top .ch-trl-board .ch-trl-br')).not.toBeNull();
    expect(container.querySelectorAll('.ch-trl-board .ch-trl-li')).toHaveLength(5);
    // 1 Jan 2027: what made the score stands beside the latest event, and Practice beside who is moving.
    expect(container.querySelector('.ch-trb-top')!.textContent).toContain('Behind the score');
    expect(container.querySelector('.ch-trw-pair')!.textContent).toContain('Practice');
    expect(container.querySelectorAll('.ch-trl-day').length).toBeGreaterThan(0);
    // Nothing on a page that is still loading can be pressed.
    expect(container.querySelector('.ch-trl-tools')!.closest('[inert]')).not.toBeNull();
    expect(container.querySelectorAll('.ch-skel').length).toBeGreaterThan(10);
  });

  it('CH-11413 is static: no shimmer class and no inline animation', () => {
    const { container } = render(<TeamRoundsSkeleton />);
    expect(container.querySelector('[class*="shimmer"]')).toBeNull();
    expect(container.querySelector('[style*="animation"]')).toBeNull();
  });
});
