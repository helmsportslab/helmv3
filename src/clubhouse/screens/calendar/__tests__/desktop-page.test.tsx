import { LazyMotion, domAnimation } from 'motion/react';
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { useLayoutEffect } from 'react';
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

describe('New event', () => {
  // Packaging, 2026-12-30: the masthead's button is the desktop's one New event. An empty day's panel had a second.
  it('is offered once, in the masthead, on a day with nothing on it', () => {
    wrap({ ...PREVIEW_CALENDAR, events: PREVIEW_CALENDAR.events.filter((e) => e.date < '2026-10-14') });
    expect(q('.ch-in__today h2')!.textContent).toBe('Nothing scheduled');
    const all = screen.getAllByRole('button', { name: /New event/ });
    expect(all).toHaveLength(1);
    expect(q('.ch-cal-mast')!.contains(all[0]!)).toBe(true);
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

  it('on a page months away, says nothing about days it never read', () => {
    const range = { from: '2027-04-01', to: '2027-06-30' };
    wrap({ ...PREVIEW_CALENDAR_PLAYER, anchor: '2027-05-12', range, events: [{ ...PREVIEW_CALENDAR_PLAYER.events[0]!, date: '2027-05-03' }] });
    expect(q('.ch-mynext')).toBeNull();
    expect(screen.queryByText(/Nothing to accept/)).toBeNull();
  });

  it('the next event’s card opens that event', async () => {
    wrap(PREVIEW_CALENDAR_PLAYER);
    // One heading: the card's own. Opened, the event's detail has it too.
    expect(screen.getAllByRole('heading', { name: 'Short-game block' })).toHaveLength(1);
    await userEvent.click(q('.ch-mynext__open')!);
    await waitFor(() => expect(screen.getAllByRole('heading', { name: 'Short-game block' })).toHaveLength(2));
  });

  it('with the replies not loaded, the card neither says accepted nor asks for it', () => {
    const me = PREVIEW_CALENDAR_PLAYER.viewerPlayerId!;
    const next = { ...PREVIEW_CALENDAR_PLAYER.events.find((e) => e.title === 'Short-game block')!, rsvpRequired: true, people: [me], rsvp: {}, startIso: '2026-10-14T19:30:00Z' };
    wrap({ ...PREVIEW_CALENDAR_PLAYER, events: [next], rsvpError: true });
    expect(q('.ch-mynext h2')!.textContent).toBe('Short-game block');
    expect(within(q('.ch-mynext')!).queryByText(/^Accept/)).toBeNull();
  });
});

/** A run of days has one entry a day, all with one id: the row named its first day, whichever day the overlap was on. */
describe('an overlap on a later day of a run', () => {
  const span = { from: '2026-10-15', to: '2026-10-17', start: 14, end: 12 };
  const add = (data: ChCalendarData): ChCalendarData => {
    const base = { ...data.events.find((e) => e.title === 'Short-game block')!, seriesId: null, recurring: null };
    const day = (date: string, start: number, end: number) => ({ ...base, id: 'trip', title: 'Winter camp', people: ['jonah'], date, start, end, span });
    const cls = { ...data.events.find((e) => e.type === 'class' && e.owner === 'jonah')!, id: 'late', date: '2026-10-17', start: 9, end: 10 };
    return { ...data, events: [day('2026-10-15', 14, 24), day('2026-10-16', 0, 24), day('2026-10-17', 0, 12), cls] };
  };
  const row = () => [...document.querySelectorAll('[data-ch-attention] .ch-in__need')].find((r) => /overlaps/i.test(r.textContent ?? ''))!.textContent;

  it('names the day it happens, for a coach and for a player', () => {
    wrap(add(PREVIEW_CALENDAR));
    expect(row()).toMatch(/Winter camp.*Sat 9/);
    cleanup();
    wrap({ ...add(PREVIEW_CALENDAR_PLAYER), rsvpError: true });
    expect(row()).toMatch(/Winter camp.*Sat$/);
  });
});

/** I-22: a step past the loaded dates waits for its own events; they arrived one paint before the date did, so the week
    being left showed empty for a frame and the slide carried that empty week off. */
describe('a step outside the loaded dates', () => {
  it('shows the new week and its events in one paint, as a step inside them does', () => {
    const painted: string[] = [];
    function Probe({ data }: { data: ChCalendarData }) {
      useLayoutEffect(() => {
        painted.push(q('.ch-cal-title')!.textContent ?? '');
      }, [data]);
      return null;
    }
    const page = (data: ChCalendarData) => (
      <LazyMotion features={domAnimation}>
        <ToastProvider>
          <div className="ch-root" data-ui="clubhouse">
            <Calendar data={data} />
            <Probe data={data} />
          </div>
        </ToastProvider>
      </LazyMotion>
    );
    const { rerender } = render(page(PREVIEW_CALENDAR));
    rerender(page({ ...PREVIEW_CALENDAR, anchor: '2027-02-10', range: { from: '2027-01-24', to: '2027-03-20' }, events: [] }));
    expect(painted[0]).toMatch(/Oct 11/);
    expect(painted[1]).toMatch(/Feb 7/);
    // Both are there for the slide: the week leaving and the one arriving.
    expect(document.querySelectorAll('.ch-swap .ch-swap .ch-swap__item').length).toBe(2);
  });
});

/** Print week: the app's print rule drops every button, and the week's dates are the button that opens the date picker, so the sheet had day numbers and no month. */
describe('the printed week', () => {
  it('keeps its dates, in ink', () => {
    const css = readFileSync(join(import.meta.dirname, '../../../styles/calendar.css'), 'utf8');
    const print = css.slice(css.lastIndexOf('@media print {'));
    expect(print).toMatch(/\.ch-cal \.ch-cal-title \{\s*display: flex !important;/);
    expect(print).toMatch(/\.ch-cal-title h1,[\s\S]*?color: var\(--ch-text-primary\);/);
  });
});

/** The iPhone page shares these classes: what only the desktop's green band and rows need stays inside the desktop's rules. */
describe('the iPhone’s own look', () => {
  it('the year, an event’s name and a row of Needs attention keep their base styles', () => {
    const css = readFileSync(join(import.meta.dirname, '../../../styles/calendar.css'), 'utf8');
    const base = (sel: string) => css.slice(css.indexOf(`\n${sel} {`)).split('}')[0]!;
    expect(base('.ch-cal-title__yr')).toContain('color: var(--ch-text-secondary);');
    expect(base('.ch-ev__t')).toContain('font: var(--ch-type-13-strong);');
    expect(base('.ch-in__need b')).toContain('font: var(--ch-type-14-strong);');
  });
});

/** An address with `?event=` opened the event in the panel and the page at now, so its block could be off the screen. */
describe('a link to one event', () => {
  const open = async (initialEvent?: string, over: Partial<ChCalendarData['events'][number]> = {}) => {
    const to = vi.fn();
    Object.defineProperty(HTMLElement.prototype, 'scrollTo', { configurable: true, value: to });
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, 100, 100));
    const e = PREVIEW_CALENDAR.events.find((x) => x.date === '2026-10-14' && x.start != null)!;
    const early = { ...e, id: 'early', date: '2026-10-12', start: 8, end: 9, ...over };
    render(
      <LazyMotion features={domAnimation}>
        <ToastProvider>
          <div className="ch-root" data-ui="clubhouse">
            <div id="ch-canvas">
              <Calendar data={{ ...PREVIEW_CALENDAR, events: [...PREVIEW_CALENDAR.events, early] }} initialEvent={initialEvent} />
            </div>
          </div>
        </ToastProvider>
      </LazyMotion>,
    );
    await new Promise((r) => requestAnimationFrame(() => r(null)));
    return (to.mock.calls[0]?.[0] as ScrollToOptions | undefined)?.top;
  };
  afterEach(() => {
    vi.restoreAllMocks();
    Reflect.deleteProperty(HTMLElement.prototype, 'scrollTo');
  });

  it('opens the page at that event’s hour, and at now without one', async () => {
    const from = 6;
    expect(await open('early')).toBe((8 - from) * CAL_HH);
    cleanup();
    expect(await open()).toBeGreaterThan((14 - from) * CAL_HH);
  });

  it('on a later day of a run that began before, stays at now rather than midnight', async () => {
    expect(await open('early', { start: 0, end: 24, span: { from: '2026-10-10', to: '2026-10-13', start: 7, end: 16 } })).toBeGreaterThan((14 - 6) * CAL_HH);
  });
});
