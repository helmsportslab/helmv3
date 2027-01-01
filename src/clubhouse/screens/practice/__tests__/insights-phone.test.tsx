import { cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { areaMix, hoursWeeks, hoursWords, insightWindow } from '../../../data/practice-insights-shape';
import { PI_DATA } from '../../../preview/fixtures-practice-insights';

const phone = vi.hoisted(() => ({ on: true }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }), usePathname: () => '/golf/dashboard/practice/insights', useSearchParams: () => new URLSearchParams() }));
vi.mock('../../../lib/use-phone', () => ({ useChPhone: () => phone.on, CH_PHONE_QUERY: '(max-width: 820px)' }));

import { InsightsPage } from '../InsightsPage';

afterEach(cleanup);

/**
 * #2929: on a phone, Minutes by area and Planned hours are grouped lists, not desktop tables squeezed into a 338 pt card, and
 * the area card's note is short. The desk keeps its tables. A chart's own table is for a reader alone (`.ch-sr-only`).
 */
describe('Practice insights on a phone (#2929)', () => {
  it('Minutes by area: rows, no table, every figure of the desk table, a short note', () => {
    phone.on = true;
    const { container } = render(<InsightsPage data={PI_DATA} />);
    expect(container.querySelector('.ch-pin-areas table')).toBeNull();
    const w = insightWindow(PI_DATA.today, 4);
    const mix = areaMix(PI_DATA.practices, w.from, w.to);
    const rows = container.querySelectorAll('.ch-pin-areas .ch-pin-row');
    expect(rows.length).toBe(mix.rows.length);
    mix.rows.forEach((r, i) => {
      expect(rows[i]!.textContent).toContain(hoursWords(r.minutes));
      expect(rows[i]!.textContent).toContain(`${r.pct}%`);
    });
    expect(container.querySelector('[data-ch="areas-total"]')!.textContent).toContain(hoursWords(mix.total));
    // One or two lines at caption size on a 338 pt card: well under the desk note's ~190 characters.
    expect(container.querySelector('.ch-pin-areas .ch-pin-foot')!.textContent!.length).toBeLessThanOrEqual(110);
  });

  it('Planned hours: a row a practice, no table, its minutes, times and own work', () => {
    phone.on = true;
    const { container } = render(<InsightsPage data={PI_DATA} view="hours" />);
    expect(container.querySelector('table:not(.ch-sr-only)')).toBeNull();
    const w = insightWindow(PI_DATA.today, 4);
    const weeks = hoursWeeks(PI_DATA.practices, w.from, w.to).filter((wk) => wk.rows.length > 0);
    const rows = container.querySelectorAll('.ch-pin-week .ch-pin-row');
    expect(rows.length).toBe(weeks.reduce((a, wk) => a + wk.rows.length, 0));
    const first = weeks[0]!.rows[0]!;
    expect(rows[0]!.textContent).toContain(`${first.minutes} min`);
    expect(rows[0]!.textContent).toContain(first.title);
    if (!first.allDay) expect(rows[0]!.textContent).toContain(`${first.start} to ${first.end}`);
    expect(container.querySelectorAll('[data-ch="week-total"]').length).toBe(weeks.length);
  });

  it('Back to the page opens the view and the weeks its address still names', () => {
    window.history.replaceState(null, '', '/golf/dashboard/practice/insights?view=hours&weeks=2');
    const { container } = render(<InsightsPage data={PI_DATA} />);
    expect(container.querySelector('.ch-pin-areas')).toBeNull();
    expect(container.querySelector('[data-ch="week-total"]')).not.toBeNull();
    window.history.replaceState(null, '', '/');
  });

  it('the desk keeps its tables', () => {
    phone.on = false;
    const { container, unmount } = render(<InsightsPage data={PI_DATA} />);
    expect(container.querySelector('table.ch-pin-tbl')).not.toBeNull();
    expect(container.querySelector('.ch-pin-row')).toBeNull();
    unmount();
    const hours = render(<InsightsPage data={PI_DATA} view="hours" />);
    expect(hours.container.querySelectorAll('table.ch-pin-tbl').length).toBeGreaterThan(0);
  });
});

/** Insights counts a practice once it has started and Planned hours from the day it is published: the empty words must hold beside the other tab. */
describe('Insights with nothing to count yet', () => {
  const w = insightWindow(PI_DATA.today, 4);
  const coming = PI_DATA.practices.filter((p) => p.upcoming && p.day >= w.from && p.day <= w.to);

  it.each([true, false])('a published practice still to come is said, never denied (phone: %s)', (on) => {
    phone.on = on;
    expect(coming.length).toBeGreaterThan(0);
    const { container, unmount } = render(<InsightsPage data={{ ...PI_DATA, practices: coming.slice(0, 1) }} />);
    expect(container.textContent).not.toContain('No published practice in');
    expect(container.textContent).toContain('No published practice has started in these weeks');
    expect(container.textContent).toContain('1 published practice still to come.');
    unmount();
    const hours = render(<InsightsPage data={{ ...PI_DATA, practices: coming.slice(0, 1) }} view="hours" />);
    expect(hours.container.textContent).toContain('still planned');
  });

  it('with no published practice in the weeks, says so; one after them does not count', () => {
    phone.on = true;
    const later = { ...coming[0]!, day: '2026-12-10' };
    const { container } = render(<InsightsPage data={{ ...PI_DATA, practices: [later] }} />);
    expect(container.textContent).toContain('No published practice in these weeks');
  });
});
