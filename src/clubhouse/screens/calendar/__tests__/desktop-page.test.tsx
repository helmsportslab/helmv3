import { LazyMotion, domAnimation } from 'motion/react';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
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
import { CalendarRouteSkeleton, CalendarSkeleton } from '../CalendarSkeleton';
import { CAL_HH } from '../model';
import { dot } from '../month-dnd';
import { TimeGrid } from '../views';
import { ClubhouseMarker } from '../../../shell/context';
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
    expect([...head.children].map((c) => c.className)).toEqual(['ch-cal-mast', 'ch-cal-bar', 'ch-cw-brief']);
    // One sheet: the head's strip is pinned over the hours and leaves with them, so the summary stands outside it.
    const sheet = head.parentElement!;
    expect([...sheet.children].map((c) => c.className)).toEqual(['ch-cal-head', 'ch-cal-body']);
    expect(sheet.contains(q('[data-under]'))).toBe(false);
    expect(sheet.previousElementSibling!.className).toBe('ch-cal-notes');
    expect(within(q('.ch-cal-notes')!).getByText(/Trips didn’t load/)).toBeTruthy();
    expect(q('.ch-cal-foot .ch-cal-legend')).not.toBeNull();
    expect(head.querySelector('.ch-cal-legend')).toBeNull();
  });
});

describe('the view switch and the key', () => {
  it('is the approved green switch, on the page and while it loads', () => {
    wrap(PREVIEW_CALENDAR);
    expect(q('.ch-cal-viewctl .ch-seg')!.classList).toContain('ch-seg--green');
    cleanup();
    render(<CalendarSkeleton />);
    expect(q('.ch-cal-viewctl .ch-seg')!.classList).toContain('ch-seg--green');
  });

  it('names Travel in Month, whose tiles it draws, and not Busy', async () => {
    const user = userEvent.setup();
    wrap(PREVIEW_CALENDAR);
    await user.click(screen.getByRole('radio', { name: /Month/ }));
    await waitFor(() => expect(q('.ch-mo')).not.toBeNull());
    expect(q('.ch-cal-legend')!.textContent).toContain('Travel');
    expect(q('.ch-cal-legend')!.textContent).not.toContain('Busy');
  });
});

describe('a title of two facts', () => {
  it('holds its dot to the word before it, so no line starts with one', () => {
    expect(dot('Course prep · 9 holes · Oakmont')).toBe('Course prep\u00a0· 9 holes\u00a0· Oakmont');
    wrap(PREVIEW_CALENDAR);
    const titles = [...document.querySelectorAll('.ch-wk .ch-ev__t')].map((n) => n.textContent!).filter((t) => t.includes('·'));
    expect(titles.length).toBeGreaterThan(0);
    for (const t of titles) expect(t).toMatch(/\u00a0·/);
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
  const open = async (initialEvent?: string, over: Partial<ChCalendarData['events'][number]> = {}, more: Partial<ChCalendarData> = {}) => {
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
              <Calendar data={{ ...PREVIEW_CALENDAR, ...more, events: [...PREVIEW_CALENDAR.events, early] }} initialEvent={initialEvent} />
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

  it('stays at its top when part of it didn’t load, since that is said there, unless a link names an event', async () => {
    expect(await open(undefined, {}, { tripsError: true })).toBeUndefined();
    cleanup();
    expect(await open('early', {}, { tripsError: true })).toBe((8 - 6) * CAL_HH);
  });

  it('on a later day of a run that began before, stays at now rather than midnight', async () => {
    expect(await open('early', { start: 0, end: 24, span: { from: '2026-10-10', to: '2026-10-13', start: 7, end: 16 } })).toBeGreaterThan((14 - 6) * CAL_HH);
  });
});

describe('what is open, over the week', () => {
  const details = () => screen.getByRole('complementary', { name: 'Details' });
  const block = (id: string) => q(`.ch-wk [data-ev-id="${id}"]`)!;

  it('comes in on the side its own day is not on', async () => {
    const user = userEvent.setup();
    wrap(PREVIEW_CALENDAR);
    const on = (id: string) => new Date(`${PREVIEW_CALENDAR.events.find((e) => e.id === id)!.date}T12:00:00Z`).getUTCDay();
    // e3 is on Tuesday, e9 on Thursday.
    expect([on('e3'), on('e9')]).toEqual([2, 4]);
    await user.click(block('e3'));
    expect(details().dataset.side).toBe('end');
    await user.click(block('e9'));
    expect(details().dataset.side).toBe('start');
  });

  it('keeps what it said as it leaves, out of reach, and is empty once it has gone', async () => {
    const user = userEvent.setup();
    wrap(PREVIEW_CALENDAR);
    await user.click(block('e3'));
    await user.keyboard('{Escape}');
    expect(details().textContent).toContain('Range and wedges');
    expect(details().hasAttribute('inert')).toBe(true);
    // Leaving, it can't be read either: nothing in it is offered twice.
    expect(within(details()).queryByRole('heading')).toBeNull();
    await waitFor(() => expect(q('.ch-cal-body')!.hasAttribute('data-open')).toBe(false));
    expect(details().hasAttribute('inert')).toBe(false);
    // Its words went with it: none fade out again in the empty panel.
    expect(details().textContent).toBe('');
  });

  it('opened from the keyboard it takes focus, past the words it takes the place of: from the List, and from one event to another', async () => {
    const user = userEvent.setup();
    const titleHasFocus = (name: string) => {
      const at = document.activeElement as HTMLElement;
      expect(at.className).toContain('ch-in__title');
      expect(at.textContent).toContain(name);
      expect(at.closest('[inert]')).toBeNull();
    };
    const week = wrap(PREVIEW_CALENDAR);
    block('e3').focus();
    await user.keyboard('{Enter}');
    titleHasFocus('Range and wedges');
    block('e2').focus();
    await user.keyboard('{Enter}');
    titleHasFocus('Strength');
    week.unmount();
    wrap({ ...PREVIEW_CALENDAR, view: 'agenda' });
    const row = [...document.querySelectorAll<HTMLElement>('.ch-ag__row')].find((r) => r.textContent!.includes('Short-game block'))!;
    row.focus();
    await user.keyboard('{Enter}');
    titleHasFocus('Short-game block');
  });
});

describe('Needs attention', () => {
  const canvas = () => {
    const el = document.body.appendChild(Object.assign(document.createElement('div'), { id: 'ch-canvas' }));
    el.scrollTo = vi.fn() as unknown as typeof el.scrollTo;
    return el;
  };

  // W8: the player's button moved the page and left the keyboard behind.
  it('a player’s takes the keyboard to their first thing to answer, on the week and with an event open on the month', async () => {
    const user = userEvent.setup();
    const el = canvas();
    try {
      const week = wrap(PREVIEW_CALENDAR_PLAYER);
      const press = async () => {
        screen.getByRole('button', { name: /^Needs your attention · / }).focus();
        await user.keyboard('{Enter}');
      };
      await press();
      await waitFor(() => expect(q('[data-ch-attention]')!.contains(document.activeElement)).toBe(true));
      expect(document.activeElement!.tagName).toBe('BUTTON');
      week.unmount();
      wrap({ ...PREVIEW_CALENDAR_PLAYER, view: 'month' });
      await user.click(q('.ch-mo__ev')!);
      expect(q('.ch-in__title')).not.toBeNull();
      await press();
      await waitFor(() => expect(document.activeElement?.closest('[data-ch-attention]')).toBeTruthy());
    } finally {
      el.remove();
    }
  });
});

describe('overlaps', () => {
  // They were worked out from the events as saved, so a moved event's clash waited for the save to come back.
  it('are read from where the events are drawn: moving one onto another says so at once, and off it clears it', () => {
    const one = { ...PREVIEW_CALENDAR.events.find((e) => e.id === 'e5')!, id: 'a', title: 'First' };
    const two = { ...one, id: 'b', title: 'Second', date: '2026-10-15' };
    wrap({ ...PREVIEW_CALENDAR, view: 'month', events: [one, two] });
    const rows = () => q('[data-ch-attention]')!.querySelectorAll('.ch-in__need').length;
    const chip = () => [...document.querySelectorAll<HTMLElement>('.ch-mo__ev')].find((e) => e.textContent!.includes('Second'))!;
    expect(rows()).toBe(0);
    fireEvent.keyDown(chip(), { key: 'ArrowLeft', altKey: true });
    expect(rows()).toBeGreaterThan(0);
    fireEvent.keyDown(chip(), { key: 'ArrowRight', altKey: true });
    expect(rows()).toBe(0);
  });
});

describe('nothing on', () => {
  const none = (over: Partial<ChCalendarData> = {}, base = PREVIEW_CALENDAR) => wrap({ ...base, events: [], ...over });
  const card = () => q('[data-ch-code="CH-6301"]')!;

  it.each([
    ['day', 'No events on this day', 'Plan something for the team, or draw a time on the grid.'],
    ['week', 'No events this week', 'Plan something for the team, or draw a time on the grid.'],
    ['month', 'No events this month', 'Plan something for the team.'],
    ['agenda', 'No events coming up', 'Plan something for the team.'],
  ] as const)('%s: names the days on show and offers a coach a new event', async (view, title, body) => {
    const user = userEvent.setup();
    none({ view });
    expect(card().textContent).toContain(title);
    expect(card().textContent).toContain(body);
    // The days stay under it to press or draw on; the List has none.
    expect(!!q('.ch-wk__grid, .ch-mo')).toBe(view !== 'agenda');
    await user.click(within(card()).getByRole('button', { name: 'New event' }));
    expect(await screen.findByRole('dialog')).toBeTruthy();
  });

  it('a player is told where events come from, and has nothing to press', () => {
    none({ view: 'week' }, PREVIEW_CALENDAR_PLAYER);
    expect(card().textContent).toContain('Events your coach invites you to will show up here.');
    expect(within(card()).queryByRole('button')).toBeNull();
  });

  it('for the players chosen, others may have some: Show everyone clears the choice', async () => {
    const user = userEvent.setup();
    // One player's event, so the week is only empty for the rest.
    const one = PREVIEW_CALENDAR.events.find((e) => e.type === 'class' && e.date >= '2026-10-11' && e.date <= '2026-10-17')!;
    wrap({ ...PREVIEW_CALENDAR, events: [one] });
    expect(card()).toBeNull();
    const other = PREVIEW_CALENDAR.people.find((p) => p.id !== one.owner)!;
    await user.click(q('.ch-pp__trigger')!);
    await user.click([...document.querySelectorAll<HTMLElement>('.ch-pp__row')].find((r) => r.textContent!.includes(other.name))!);
    await user.keyboard('{Escape}');
    expect(card().textContent).toContain('No events this week for these players');
    // From the keyboard, focus goes to the choice it cleared; the button itself is gone.
    within(card()).getByRole('button', { name: 'Show everyone' }).focus();
    await user.keyboard('{Enter}');
    expect(card()).toBeNull();
    expect(document.activeElement).toBe(q('.ch-pp__trigger'));
  });
});

describe('the page as it loads', () => {
  const load = (el: React.ReactNode, role: 'coach' | 'player' = 'coach') =>
    render(
      <ClubhouseMarker role={role}>
        <LazyMotion features={domAnimation}>{el}</LazyMotion>
      </ClubhouseMarker>,
    );

  it('says the days it will show, the views and the panel’s headings, with nothing to press', () => {
    load(<CalendarSkeleton view="week" date="2026-10-14" />);
    expect(q('.ch-cal-title h1')!.textContent).toBe('Oct 11 – 17');
    expect([...document.querySelectorAll('.ch-wk__n')].map((n) => n.textContent)).toEqual(['11', '12', '13', '14', '15', '16', '17']);
    expect(q('.ch-in-wrap')!.textContent).toContain('Needs attention');
    expect(q('.ch-cal-head')!.hasAttribute('inert')).toBe(true);
  });

  it('an address that names no view waits on the role’s own: the coach’s week, the player’s List', () => {
    const coach = load(<CalendarRouteSkeleton />);
    expect(q('.ch-cal')!.dataset.view).toBe('week');
    coach.unmount();
    load(<CalendarRouteSkeleton />, 'player');
    expect(q('.ch-cal')!.dataset.view).toBe('agenda');
    expect(q('.ch-in-wrap')!.textContent).toContain('Needs you');
  });
});

/** Two pieces the Month and the List were built with, wired to the page when the parts were joined (31 Dec 2026). */
describe('Month and List, joined to the page', () => {
  const view = (name: string) => userEvent.click(screen.getByRole('radio', { name }));

  it('an event pressed in Month opens that event, not the first of its day', async () => {
    wrap(PREVIEW_CALENDAR);
    await view('Month');
    const day = await waitFor(() => {
      const cell = [...document.querySelectorAll('.ch-mo__cell')].find((c) => c.querySelectorAll('.ch-mo__ev').length > 1);
      expect(cell).toBeTruthy();
      return cell!;
    });
    const second = day.querySelectorAll<HTMLElement>('.ch-mo__ev')[1]!;
    const id = second.dataset.evId!;
    const name = PREVIEW_CALENDAR.events.find((e) => e.id === id)!.title;
    await userEvent.click(second);
    await waitFor(() => expect([...document.querySelectorAll('.ch-in__title')].map((t) => t.textContent)).toContain(name));
  });

  it('W12: a day, and the “2 more” under it, open that day, where every event of it can be read', async () => {
    const one = PREVIEW_CALENDAR.events.find((e) => e.title === 'Short-game block')!;
    const four = [1, 2, 3, 4, 5].map((n) => ({ ...one, id: `m${n}`, title: `Block ${n}`, date: '2026-10-21', start: 8 + n, end: 9 + n, seriesId: null }));
    wrap({ ...PREVIEW_CALENDAR, events: four });
    await view('Month');
    const more = await waitFor(() => {
      const el = q('.ch-mo__more');
      expect(el).not.toBeNull();
      return el!;
    });
    await userEvent.click(more);
    await waitFor(() => expect(screen.getByRole('radio', { name: 'Day' }).getAttribute('aria-checked')).toBe('true'));
    await waitFor(() => expect([...document.querySelectorAll('.ch-wk .ch-ev')].map((e) => e.getAttribute('data-ev-id')).sort()).toEqual(['m1', 'm2', 'm3', 'm4', 'm5']));
  });

  it('opened from the keyboard in Month, the panel takes focus and gives it back', async () => {
    wrap(PREVIEW_CALENDAR);
    await view('Month');
    const ev = await waitFor(() => {
      const el = q('.ch-mo__ev');
      expect(el).not.toBeNull();
      return el!;
    });
    const id = ev.getAttribute('data-ev-id');
    ev.focus();
    await userEvent.keyboard('{Enter}');
    await waitFor(() => expect(document.activeElement!.closest('.ch-in-wrap')).not.toBeNull());
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(document.activeElement!.getAttribute('data-ev-id')).toBe(id));
  });

  it('the List names the other event in an overlap', async () => {
    wrap(PREVIEW_CALENDAR);
    await view('List');
    await waitFor(() => expect(q('.ch-ag__clash')).not.toBeNull());
    const said = [...document.querySelectorAll('.ch-ag__clash')].map((c) => c.textContent!);
    expect(said.length).toBeGreaterThan(0);
    for (const s of said) expect(s).toMatch(/^Overlaps (?!another event)/);
  });
});
