import { cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../../lib/haptics', () => ({ haptic: vi.fn() }));
vi.mock('../../../lib/track', () => ({ chReport: vi.fn(), chTrail: vi.fn(), chTagSession: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn() }) }));
vi.mock('@/lib/supabase/client', () => ({
  createClient: () => ({
    channel: () => {
      const ch = { on: () => ch, subscribe: () => ch };
      return ch;
    },
    removeChannel: vi.fn(),
  }),
}));

import { tourFixture } from '../../../preview/fixtures-tournaments';
import { EventDesk } from '../EventDesk';
import type { ChTourDeskSearch } from '../types';
import '../../../__tests__/dialog-polyfill';

afterEach(cleanup);

/**
 * #2928: the event desk's head is a title, one meta line of facts with one state chip at its end, and the actions. It
 * used to be a row of five pills (three facts, two states) that wrapped to three rows on a phone, and it said the
 * counting rule twice. Shot-data coverage moved to the Holes tab.
 */
const desk = tourFixture('ready').desks.e32!;
const search = (tab: ChTourDeskSearch['tab']): ChTourDeskSearch => ({ tab, round: 'all', view: 'team', holes: 'to-par' });
const chips = (el: Element) => el.querySelectorAll('.ch-badge, .ch-trust').length;

describe('the event desk head (#2928)', () => {
  for (const phone of [false, true]) {
    it(`${phone ? 'phone' : 'desk'}: one line of facts and at most one state chip`, () => {
      const { container } = render(<EventDesk data={desk} search={search('overview')} load="ready" phone={phone} />);
      const meta = container.querySelector('.ch-tour-desk-meta') as HTMLElement;
      expect(meta.querySelector('.ch-tour-desk-meta__l')!.textContent).toBe('54 holes · stroke play · 6 count 5');
      expect(chips(meta)).toBe(1);
      // A finished, published event says Official, not Completed and Official side by side.
      expect(meta.textContent).toContain('Official');
      expect(meta.textContent).not.toContain('Completed');
      expect(meta.textContent).not.toContain('each round');
      expect(meta.textContent).not.toContain('shot data');
    });
  }

  for (const phone of [false, true]) {
    it(`${phone ? 'phone' : 'desk'}: a cancelled event says Cancelled, never Finished, and offers no lineup or round to start`, () => {
      const rounds = desk.event.rounds.map((r) => ({ ...r, status: 'upcoming' as const, cancelled: 'calendar' as const }));
      const off = { ...desk, event: { ...desk.event, rounds, status: 'upcoming' as const, show: 'final' as const, trust: 'none' as unknown as typeof desk.event.trust, mood: 'prep' as const, cancelled: true } };
      const { container } = render(<EventDesk data={off} search={search('overview')} load="ready" phone={phone} />);
      expect(container.querySelector('.ch-tour-desk-meta')!.textContent).toMatch(/Cancelled$/);
      expect(container.querySelector('[data-ctl="CTL-P016-013"], [data-ctl="CTL-P016-014"], [data-ctl="CTL-P016-015"]')).toBeNull();
    });
  }

  it('a live event keeps its own state chip', () => {
    const live = { ...desk, event: { ...desk.event, status: 'live' as const, show: 'live' as const, trust: 'live' as const } };
    const { container } = render(<EventDesk data={live} search={search('overview')} load="ready" phone={false} />);
    const meta = container.querySelector('.ch-tour-desk-meta') as HTMLElement;
    expect(chips(meta)).toBe(1);
    expect(meta.textContent).toMatch(/Live$/);
  });

  it('shot-data coverage is on the Holes tab, amber while cards are missing their shots', () => {
    const { container } = render(<EventDesk data={desk} search={search('holes')} load="ready" phone={false} />);
    const cov = container.querySelector('#ch-tour-desk-panel-holes [data-ch-tour-cov]') as HTMLElement;
    const { scorecards, withShots } = desk.event.coverage;
    expect(cov.textContent).toBe(`${withShots} of ${scorecards} scorecards with shot data`);
    expect(cov.classList.contains('is-warn')).toBe(withShots < scorecards);
  });
});
