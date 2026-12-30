import { LazyMotion, domAnimation } from 'motion/react';
import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/** The desktop page of the approved design (Calendar, 2026-12-30): one green masthead, 64px hours, the time now in the rail, the player's own panel. */

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn() }), usePathname: () => '/golf/dashboard/calendar', useSearchParams: () => new URLSearchParams() }));
vi.mock('../../../lib/haptics', () => ({ haptic: vi.fn(), hapticScrub: vi.fn() }));

import '../../../__tests__/dialog-polyfill';
import { PREVIEW_CALENDAR, PREVIEW_CALENDAR_PLAYER } from '../../../preview/fixtures-calendar';
import { Calendar } from '../Calendar';
import { CAL_HH } from '../model';
import { TimeGrid } from '../views';
import { ToastProvider } from '../../../ui/Toast';
import type { ChCalendarData } from '../../../data/calendar';

beforeEach(() => {
  // The sample's own moment: Wed Oct 14 2026, 2:40 PM Eastern.
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-10-14T18:40:00Z'));
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

const wrap = (data: ChCalendarData) =>
  render(
    <LazyMotion features={domAnimation}>
      <ToastProvider>
        <div className="ch-root" data-ui="clubhouse">
          <Calendar data={data} />
        </div>
      </ToastProvider>
    </LazyMotion>,
  );
const q = (s: string) => document.querySelector<HTMLElement>(s);

describe('the masthead and what hangs from it', () => {
  it('holds the date and the views together, with the notices above it and the legend under the grid', () => {
    wrap({ ...PREVIEW_CALENDAR, tripsError: true });
    const head = q('.ch-cal-head')!;
    expect([...head.children].map((c) => c.className)).toEqual(['ch-cal-mast', 'ch-cal-bar']);
    expect(head.previousElementSibling!.className).toBe('ch-cal-notes');
    expect(within(q('.ch-cal-notes')!).getByText(/Trips didn’t load/)).toBeTruthy();
    expect(head.nextElementSibling!.className).toBe('ch-cal-body');
    expect(q('.ch-cal-foot .ch-cal-legend')).not.toBeNull();
    expect(head.querySelector('.ch-cal-legend')).toBeNull();
  });
});

describe('the time now', () => {
  const at = (hour: number) =>
    render(<TimeGrid dates={['2026-10-20']} events={[]} people={new Map()} now={{ date: '2026-10-20', hour }} selId={null} flagged={new Set()} onSelect={() => {}} onDay={() => {}} />).container;

  it('is told once, in the rail, at its own height', () => {
    const tag = at(14 + 40 / 60).querySelectorAll<HTMLElement>('.ch-wk__nowlbl');
    expect(tag.length).toBe(1);
    expect(tag[0]!.closest('.ch-wk__rail')).not.toBeNull();
    expect(parseFloat(tag[0]!.style.top)).toBeCloseTo((14 + 40 / 60 - 6) * CAL_HH, 1);
  });

  it('an hour’s label it would lie on gives way, and only that one', () => {
    const near = (hour: number) => [...at(hour).querySelectorAll('.ch-wk__rail [data-near]')].map((n) => n.textContent);
    expect(near(14.1)).toEqual(['2 PM']);
    expect(near(14.5)).toEqual([]);
  });
});

describe('a player’s panel', () => {
  it('leads with their next event and what they have to answer, not the team’s day', () => {
    wrap(PREVIEW_CALENDAR_PLAYER);
    const panel = q('.ch-in-wrap[data-under]')!;
    expect(panel.querySelector('.ch-mynext')).not.toBeNull();
    expect(panel.querySelector('[data-ch-attention] .ch-mt')).not.toBeNull();
    expect(within(panel).queryByText(/team events? today/)).toBeNull();
  });

  // The button counts the overlaps even when the replies didn't load, so the list it goes to still has to show them.
  it('with the replies not loaded, the overlaps the button counts are still in the list it goes to', () => {
    wrap({ ...PREVIEW_CALENDAR_PLAYER, rsvpError: true });
    expect(screen.getByRole('button', { name: /^Needs your attention · \d+$/ })).toBeTruthy();
    expect(within(q('[data-ch-attention]')!).getByRole('button', { name: /1:1 with Jonah/ })).toBeTruthy();
  });
});
