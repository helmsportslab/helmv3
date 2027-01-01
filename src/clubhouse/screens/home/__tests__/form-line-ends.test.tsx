import { cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }), usePathname: () => '/golf/dashboard', useSearchParams: () => new URLSearchParams() }));

import { PREVIEW_HOME } from '../../../preview/fixtures';
import { TeamScoringTile } from '../ScoringTile';

afterEach(cleanup);

/**
 * W3 (owner's preview, 11 Nov 2026): Team scoring was "a green area with a V in it": no dates, nothing marked, and its boldest
 * figure was a change the card itself called "No clear change". On the Tile board (RD-002) it is the shared scoring line: the
 * first and last day under it, the end value labelled beside the last dot, one verdict line over it that is signed only when the
 * change clears its standard error. (The best and toughest day pins and the "dodge" of a value under its dot were the old
 * chart's; the board's line has neither.)
 */
describe('Team scoring line', () => {
  const form = PREVIEW_HOME.phone.form!;
  const tile = (f = form, phone = true) => render(<TeamScoringTile form={f} win="last10" fail={false} phone={phone} />);

  it('dates its ends and labels the last score, with nothing drawn between them', () => {
    const { container } = tile();
    const ax = [...container.querySelectorAll('.ch-h-line__axis span')].map((t) => t.textContent);
    expect(ax).toEqual(['Sep 2', 'Oct 13']);
    expect(container.querySelector('.ch-h-line__end')!.textContent).toBe('73.4');
    expect(container.querySelectorAll('.ch-h-line__dot')).toHaveLength(form.line.length);
    expect(container.querySelector('.ch-h-line')!.getAttribute('aria-label')).toBe(`Team scoring, the team’s average on each of its last ${form.line.length} round days, from 74.6 to 73.4.`);
  });

  it('shows the score scale in strokes using the interior extremes, with the team average named as the line they are read against', () => {
    const { container } = tile({ ...form, line: [73, 70.5, 75.2, 71], lineDays: undefined });
    const ticks = [...container.querySelectorAll('.ch-h-line__tick')].map((t) => t.textContent);
    expect([ticks[0], ticks[ticks.length - 1]]).toEqual(['75.2', '70.5']);
    const figure = container.querySelector('figure.ch-h-line')!;
    expect(document.getElementById(figure.getAttribute('aria-describedby')!)!.textContent).toBe(`1: 73.0; 2: 70.5; 3: 75.2; 4: 71.0. Avg ${form.avg!.toFixed(1)}`);
    expect(container.querySelector('.ch-h-line__parlabel')!.textContent).toBe(`Avg ${form.avg!.toFixed(1)}`);
    // The lowest day says its own score where the axis is not beside it.
    expect(container.querySelector('.ch-h-line__low')!.textContent).toBe('70.5');
  });

  it('never invents a best or toughest day', () => {
    const { container } = tile();
    expect(container.textContent).not.toMatch(/Best day|toughest/);
  });

  it('a change under its standard error is words only; a clear one is signed (HOME-P-09)', () => {
    const { container, rerender } = tile();
    const verdict = () => container.querySelector('.ch-h-verdict')!.textContent;
    expect(verdict()).toContain('No clear change vs previous 10');
    expect(verdict()).not.toMatch(/^[+−]/);
    rerender(<TeamScoringTile form={{ ...form, deltaSe: 0.3 }} win="last10" fail={false} phone />);
    expect(verdict()).toMatch(/^−\d\.\d · Better than previous 10/);
  });

  it('draws no dates without the days (an older fixture)', () => {
    const { container } = tile({ ...form, lineDays: undefined });
    expect([...container.querySelectorAll('.ch-h-line__axis span')].map((t) => t.textContent)).toEqual(['', '']);
    expect(container.querySelector('.ch-h-line__end')!.textContent).toBe('73.4');
  });
});
