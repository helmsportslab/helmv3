import { cleanup, render, fireEvent } from '@testing-library/react';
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
 * chart's; the board's line has neither.) RD-011 made the line a slider: a finger or the arrow keys read any round day.
 */
describe('Team scoring line', () => {
  const form = PREVIEW_HOME.phone.form!;
  const tile = (f = form, phone = true) => render(<TeamScoringTile form={f} win="last10" fail={false} phone={phone} />);

  it('dates its ends and rests on the last score, one point a round day', () => {
    const { container } = tile();
    const ax = [...container.querySelectorAll('.ch-h-scrub__axis span')].map((t) => t.textContent);
    expect(ax).toEqual(['Sep 2', 'Oct 13']);
    expect(container.querySelector('[role="slider"]')!.getAttribute('aria-valuetext')).toMatch(/73\.4$/);
    expect(container.querySelectorAll('.ch-h-scrub__pts > i')).toHaveLength(form.line.length);
    expect(container.querySelector('.ch-h-scrub__plot')!.getAttribute('aria-label')).toBe(`Team scoring, the team’s average on each of its last ${form.line.length} round days, from 74.6 to 73.4.`);
  });

  it('reads any round day from the keyboard, and goes back to the average when it leaves', () => {
    const { container } = tile();
    const plot = container.querySelector('[role="slider"]')!;
    expect(container.querySelector('.ch-h-scrub__read')).toBeNull();
    fireEvent.keyDown(plot, { key: 'Home' });
    expect(plot.getAttribute('aria-valuenow')).toBe('1');
    expect(container.querySelector('.ch-h-scrub__read')!.textContent).toContain('74.6');
    fireEvent.blur(plot);
    expect(container.querySelector('.ch-h-scrub__read')).toBeNull();
    expect(plot.getAttribute('aria-valuenow')).toBe(String(form.line.length));
  });

  it('never invents a best or toughest day', () => {
    const { container } = tile();
    expect(container.textContent).not.toMatch(/Best day|toughest/);
  });

  it('a change under its standard error is words only; a clear one is signed (HOME-P-09)', () => {
    const { container, rerender } = tile({ ...form, deltaSe: 1.0 });
    const verdict = () => container.querySelector('.ch-h-verdict')!.textContent;
    expect(verdict()).toContain('No clear change vs previous 10');
    expect(verdict()).not.toMatch(/^[+−]/);
    rerender(<TeamScoringTile form={{ ...form, deltaSe: 0.3 }} win="last10" fail={false} phone />);
    expect(verdict()).toMatch(/^−\d\.\d · Better than previous 10/);
  });

  it('draws no dates without the days (an older fixture)', () => {
    const { container } = tile({ ...form, lineDays: undefined });
    expect([...container.querySelectorAll('.ch-h-scrub__axis span')].map((t) => t.textContent)).toEqual(['', '']);
    expect(container.querySelector('[role="slider"]')!.getAttribute('aria-valuetext')).toMatch(/73\.4$/);
  });
});
