import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }), usePathname: () => '/golf/dashboard', useSearchParams: () => new URLSearchParams() }));
vi.mock('../../../lib/use-phone', () => ({ useChPhone: () => false }));

import { PREVIEW_HOME, PREVIEW_HOME_ONE_DAY, PREVIEW_HOME_TOTALS_ONLY } from '../../../preview/fixtures';
import { CoachHome } from '../CoachHome';

afterEach(cleanup);

const NOW = '2026-10-14T18:40:00.000Z';

/**
 * Rounds posted as totals carry no greens, putts or holes. The Tile board's Team scoring reads only the round totals (the average
 * and the line), so a totals-only team draws as complete as any other and never reads a figure off nothing. A team with fewer than
 * two round days has no line, and the card says so as its own empty state.
 */
describe('coach Home, totals-only rounds read as deliberate', () => {
  it('Team scoring draws the average and the line from totals alone, with no figure standing in for greens or putts', () => {
    const { container } = render(<CoachHome data={PREVIEW_HOME_TOTALS_ONLY} now={NOW} />);
    const tile = container.querySelector('[data-tile="scoring"]')!;
    expect(tile.getAttribute('data-ch-mode')).toBe('ready');
    expect(tile.querySelector('.ch-h-scrub__line')).not.toBeNull();
    expect(tile.querySelector('.ch-h-avg b')!.textContent).toMatch(/\d/);
    expect(container.textContent).not.toMatch(/Totals only so far|Too few rounds|Needs \d rounds/);
  });

  it('one round day shows its average, one dot and how many rounds it rests on', () => {
    const { container } = render(<CoachHome data={PREVIEW_HOME_ONE_DAY} now={NOW} />);
    const tile = container.querySelector('[data-tile="scoring"]')!;
    expect(tile.getAttribute('data-ch-mode')).toBe('ready');
    expect(tile.querySelector('.ch-h-avg b')!.textContent).not.toBe('—');
    expect(tile.querySelectorAll('.ch-h-line__dot')).toHaveLength(1);
    expect(tile.querySelector('.ch-h-verdict')!.textContent).toMatch(/^\d+ rounds? so far$/);
    expect(screen.queryByText('No scoring line yet')).toBeNull();
  });

  it('a team with every figure keeps its line, with no empty card', () => {
    const { container } = render(<CoachHome data={PREVIEW_HOME} now={NOW} />);
    expect(container.querySelector('[data-tile="scoring"]')!.getAttribute('data-ch-mode')).toBe('ready');
    expect(screen.queryByText('No scoring line yet')).toBeNull();
  });
});
