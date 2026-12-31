import { LazyMotion, domAnimation } from 'motion/react';
import { act, cleanup, fireEvent, render, renderHook, screen } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * calendar-02: a repeating event or a tournament round dragged on a phone asks the same question the desk asks, and
 * nothing is left standing at a time that was never saved. The question used to be drawn on the desk alone.
 */

const hapticSpy = vi.hoisted(() => vi.fn());
vi.mock('../lib/haptics', () => ({ haptic: hapticSpy, hapticScrub: vi.fn() }));
vi.mock('../lib/track', () => ({ chReport: vi.fn(), chTrail: vi.fn(), chTagSession: vi.fn() }));
const router = vi.hoisted(() => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn() }));
vi.mock('next/navigation', () => ({
  useRouter: () => router,
  redirect: (to: string) => {
    throw new Error(`redirect:${to}`);
  },
}));
vi.mock('../lib/track-server', () => ({ chLogServer: vi.fn() }));
vi.mock('@/lib/auth/session', () => ({ getGolfSessionProfile: vi.fn() }));
vi.mock('../routes/team', () => ({ resolveClubhouseTeam: vi.fn() }));
const a = vi.hoisted(() => ({
  ok: vi.fn(),
  updateGolfEvent: vi.fn(),
  editRecurringEvent: vi.fn(),
  updateTournamentRound: vi.fn(),
  getEventDocuments: vi.fn(),
  getCalendarFeeds: vi.fn(),
  getAttendanceReport: vi.fn(),
  getDocuments: vi.fn(),
}));
vi.mock('@/app/golf/actions/tournaments-calendar', () => ({ createTournamentFromCalendar: a.ok, updateTournamentRound: a.updateTournamentRound, setTournamentCancelled: a.ok, untrackTournament: a.ok }));
vi.mock('@/app/golf/actions/calendar-events', () => ({ createGolfEvent: a.ok, updateGolfEvent: a.updateGolfEvent, deleteGolfEvent: a.ok, respondToEvent: a.ok }));
vi.mock('@/app/golf/actions/calendar-blocked-time', () => ({ addCoachBlockedTime: a.ok, deleteCoachBlockedTime: a.ok }));
vi.mock('@/app/golf/actions/recurring-events', () => ({ createRecurringEvent: a.ok, deleteRecurringEvent: a.ok, editRecurringEvent: a.editRecurringEvent }));
vi.mock('@/app/golf/actions/calendar-feeds', () => ({ getCalendarFeeds: a.getCalendarFeeds, createCalendarFeed: a.ok, regenerateCalendarFeed: a.ok, deleteCalendarFeed: a.ok }));
vi.mock('@/app/golf/actions/event-documents', () => ({ getEventDocuments: a.getEventDocuments, attachDocumentToEvent: a.ok, detachDocumentFromEvent: a.ok }));
vi.mock('@/app/golf/actions/documents', () => ({ getDocuments: a.getDocuments }));
vi.mock('@/app/golf/actions/attendance', () => ({ getAttendanceReport: a.getAttendanceReport, markAttendance: a.ok }));
vi.mock('@/app/golf/actions/travel', () => ({ getItineraryForEvent: () => Promise.resolve({ success: true, data: null }) }));

import type { ChCalendarData } from '../data/calendar';
import { SeriesScopeMenu } from '../screens/calendar/drag-popovers';
import { Calendar } from '../screens/calendar/Calendar';
import { useTimeDrag } from '../screens/calendar/use-time-drag';
import { PEEK_HOLD_MS } from '../ui/Peek';
import { CH_TOAST_ACTION_MS, ToastProvider } from '../ui/Toast';
import { PREVIEW_CALENDAR } from '../preview/fixtures-calendar';
import './dialog-polyfill';
import { dayBounds, FOLD_MS, PHONE_HH } from '../screens/calendar/day-timeline';
import type { ChCalEvent, ChCalRoundRef } from '../screens/calendar/model';


function wrap(data: ChCalendarData) {
  return render(
    <LazyMotion features={domAnimation}>
      <ToastProvider>
        <div className="ch-root" data-ui="clubhouse">
          <Calendar data={data} />
        </div>
      </ToastProvider>
    </LazyMotion>,
  );
}

const PHONE = '(max-width: 820px), (max-height: 500px) and (pointer: coarse)';
const realMatch = window.matchMedia;
let rect: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  vi.useFakeTimers();
  if (!window.PointerEvent) vi.stubGlobal('PointerEvent', MouseEvent);
  window.matchMedia = ((q: string) => ({ ...realMatch(q), matches: q === PHONE })) as typeof window.matchMedia;
  Object.defineProperty(window, 'innerWidth', { configurable: true, value: 390 });
  window.scrollBy = vi.fn() as typeof window.scrollBy;
  rect = vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
    const zero = { top: 0, left: 0, width: 0, height: 0, right: 0, bottom: 0, x: 0, y: 0 };
    return ((this as HTMLElement).classList?.contains('ch-calm-ev') ? { ...zero, top: 300, bottom: 360, left: 4, width: 382, height: 60 } : zero) as DOMRect;
  });
  a.updateGolfEvent.mockReset().mockResolvedValue({ success: true });
  a.editRecurringEvent.mockReset().mockResolvedValue({ success: true });
  a.updateTournamentRound.mockReset().mockResolvedValue({ success: true, data: { version: 5, teeTimesShifted: 0 } });
  a.getEventDocuments.mockResolvedValue({ success: true, data: [] });
  a.getCalendarFeeds.mockResolvedValue({ success: true, data: [] });
  a.getAttendanceReport.mockResolvedValue({ success: true, data: [] });
  a.getDocuments.mockResolvedValue({ success: true, data: [] });
});
afterEach(() => {
  rect.mockRestore();
  cleanup();
  window.matchMedia = realMatch;
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const TODAY = PREVIEW_CALENDAR.today;
const row = (id: string) => document.querySelector<HTMLElement>(`.ch-calm-page:not(.is-side) li[data-ev-id="${id}"] .ch-calm-ev`)!;
const label = (id: string) => row(id).getAttribute('aria-label') ?? row(id).textContent ?? '';
const wait = (ms: number) => act(async () => void vi.advanceTimersByTime(ms));

/** Holds the event's row, drags it so it would start at `hour`, and lets go. */
async function dragTo(id: string, hour: number, events: ChCalEvent[]) {
  const el = row(id);
  const from = dayBounds(events.filter((e) => e.date === TODAY), TODAY).from;
  const y = 20 + (hour - from) * PHONE_HH;
  const move = (cy: number) => {
    fireEvent.pointerMove(el, { pointerType: 'touch', pointerId: 1, clientX: 200, clientY: cy });
    fireEvent.touchMove(el, { touches: [{ clientX: 200, clientY: cy }] });
  };
  fireEvent.touchStart(el, { touches: [{ clientX: 200, clientY: 320 }] });
  fireEvent.pointerDown(el, { pointerType: 'touch', isPrimary: true, pointerId: 1, clientX: 200, clientY: 320 });
  await wait(PEEK_HOLD_MS);
  move(332);
  move(y);
  await wait(100);
  fireEvent.touchEnd(el);
  await wait(FOLD_MS);
}

const day = (events: ChCalEvent[]): ChCalendarData => ({ ...PREVIEW_CALENDAR, view: 'day', anchor: TODAY, events });
const SERIES: ChCalEvent = { ...PREVIEW_CALENDAR.events.find((e) => e.id === 'e4')!, version: 'vs' };
const ref: ChCalRoundRef = { tournamentId: 'tour', name: 'Pinehurst Invitational', roundNo: 1, roundsCount: 1, version: 4, status: 'upcoming', startType: 'tee_times', lockedAt: null, lineup: 'draft', tournamentCancelled: false, courseLabel: null };
const ROUND: ChCalEvent = { ...SERIES, id: 'rd-1', type: 'tournament', title: 'Pinehurst Invitational', start: 15, end: 19, recurring: null, seriesId: null, round: ref };

describe('calendar-02: a move that has to ask, on the phone', () => {
  it('a repeating event asks which dates, and This and following is what gets written', async () => {
    wrap(day([SERIES]));
    await dragTo('e4', 16.5, [SERIES]);
    expect(screen.getByRole('menu', { name: 'Repeating event' })).toBeTruthy();
    expect(a.editRecurringEvent).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('menuitemradio', { name: 'This and following' }));
    await wait(CH_TOAST_ACTION_MS);
    expect(a.editRecurringEvent).toHaveBeenCalledTimes(1);
    expect(a.editRecurringEvent).toHaveBeenCalledWith(expect.objectContaining({ eventId: 'e4', scope: 'thisAndFuture', updates: expect.objectContaining({ startTime: '16:30', endTime: '18:00' }) }));
  });

  it('closing the question puts the event back and writes nothing', async () => {
    wrap(day([SERIES]));
    const before = label('e4');
    await dragTo('e4', 16.5, [SERIES]);
    expect(label('e4')).not.toBe(before);
    // Approved design (Calendar, 30 Dec 2026): the safe button says what it does.
    fireEvent.click(screen.getByRole('menuitem', { name: 'Keep it' }));
    expect(screen.queryByRole('menu', { name: 'Repeating event' })).toBeNull();
    expect(label('e4')).toBe(before);
    await wait(CH_TOAST_ACTION_MS);
    expect(a.editRecurringEvent).not.toHaveBeenCalled();
    expect(a.updateGolfEvent).not.toHaveBeenCalled();
  });

  it('a tournament round asks before it moves, and Move round is what saves it', async () => {
    wrap(day([ROUND]));
    await dragTo('rd-1', 16, [ROUND]);
    expect(screen.getByRole('dialog', { name: /^Move Pinehurst Invitational R1 to / })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Move round' }));
    await wait(CH_TOAST_ACTION_MS);
    expect(a.updateTournamentRound).toHaveBeenCalledTimes(1);
  });

  it('a round dropped out of order is refused in words the coach can see', async () => {
    const later: ChCalEvent = { ...ROUND, id: 'rd-2', title: 'Pinehurst Invitational', start: 19.5, end: 20.5, round: { ...ref, roundNo: 2, roundsCount: 2 } };
    const first: ChCalEvent = { ...ROUND, start: 15, end: 16, round: { ...ref, roundsCount: 2 } };
    wrap(day([first, later]));
    await dragTo('rd-1', 20, [first, later]);
    expect(screen.queryByRole('dialog', { name: /^Move Pinehurst/ })).toBeNull();
    const said = [...document.querySelectorAll<HTMLElement>('[data-ch-code="CH-6843"]')].find((el) => !el.classList.contains('ch-sr-only'));
    expect(said?.textContent).toContain('R1 can’t move after R2. Move R2 first.');
  });

  it('the question stays on screen when the first row with that event is off it (a neighbouring day’s page)', () => {
    rect.mockImplementation(function (this: Element) {
      const at = (top: number, left: number) => ({ top, bottom: top + 60, left, right: left + 382, width: 382, height: 60, x: left, y: top }) as DOMRect;
      const id = (this as HTMLElement).id;
      return id === 'far' ? at(2000, -390) : id === 'near' ? at(400, 4) : at(0, 0);
    });
    render(
      <LazyMotion features={domAnimation}>
        <div className="ch-root">
          <div id="far" data-ev-id="x" />
          <div id="near" data-ev-id="x" />
          <SeriesScopeMenu anchorId="x" dayChanged={false} onPick={() => {}} onCancel={() => {}} />
        </div>
      </LazyMotion>,
    );
    expect(screen.getByRole('menu', { name: 'Repeating event' }).style.top).toBe('468px');
    cleanup();
    render(
      <LazyMotion features={domAnimation}>
        <div className="ch-root">
          <div id="far" data-ev-id="x" />
          <SeriesScopeMenu anchorId="x" dayChanged={false} onPick={() => {}} onCancel={() => {}} />
        </div>
      </LazyMotion>,
    );
    expect(parseFloat(screen.getByRole('menu', { name: 'Repeating event' }).style.top)).toBeLessThanOrEqual(window.innerHeight - 180 - 8);
  });
});

describe('the phone’s day view', () => {
  it('EAR-C46 the arrows beside a day’s name step one day', async () => {
    wrap({ ...day([SERIES]), anchor: '2026-10-11' });
    expect(screen.queryByRole('button', { name: /(Next|Previous) week/ })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Next day' }));
    await wait(FOLD_MS);
    expect(location.search).toContain('date=2026-10-12');
    fireEvent.click(screen.getByRole('button', { name: 'Previous day' }));
    await wait(FOLD_MS);
    expect(location.search).toContain('date=2026-10-11');
  });

  it('EAR-C91 opening an event that moved to another day is silent', () => {
    const src = readFileSync('src/clubhouse/screens/calendar/CalendarPhone.tsx', 'utf8');
    const rows = src.match(/<MovedAwayRow[^\n]*/g) ?? [];
    expect(rows.length).toBe(2);
    for (const r of rows) expect(r).not.toContain('haptic');
  });
});

describe('a card let go where it was', () => {
  const animate = vi.fn(() => ({ cancel: () => {}, finished: Promise.resolve() }) as unknown as Animation);
  beforeEach(() => {
    animate.mockClear();
    Element.prototype.animate = animate as typeof Element.prototype.animate;
  });
  afterEach(() => {
    delete (Element.prototype as Partial<Element>).animate;
  });

  it('CAL-C42 on the phone eases back into its slot before the day folds', async () => {
    wrap(day([SERIES]));
    const el = row('e4');
    const from = dayBounds([SERIES], TODAY).from;
    const y = 20 + (SERIES.start! + 0.1 - from) * PHONE_HH;
    const move = (cy: number) => {
      fireEvent.pointerMove(el, { pointerType: 'touch', pointerId: 1, clientX: 200, clientY: cy });
      fireEvent.touchMove(el, { touches: [{ clientX: 200, clientY: cy }] });
    };
    fireEvent.touchStart(el, { touches: [{ clientX: 200, clientY: 320 }] });
    fireEvent.pointerDown(el, { pointerType: 'touch', isPrimary: true, pointerId: 1, clientX: 200, clientY: 320 });
    await wait(PEEK_HOLD_MS);
    move(332);
    move(y);
    await wait(100);
    animate.mockClear();
    fireEvent.touchEnd(el);
    const card = document.querySelector<HTMLElement>('.ch-tl__card');
    expect(card).toBeTruthy();
    expect(animate.mock.contexts).toContain(card);
    expect(a.updateGolfEvent).not.toHaveBeenCalled();
    await wait(FOLD_MS);
    expect(document.querySelector('.ch-tl__card')).toBeNull();
  });

  it('CAL-C42 on a computer glides back to where it was when Escape is pressed', async () => {
    const grid = document.createElement('div');
    grid.getBoundingClientRect = () => ({ top: 0, left: 0, width: 760, height: 900, right: 760, bottom: 900, x: 0, y: 0 }) as DOMRect;
    const { result } = renderHook(() => useTimeDrag({ grid: { current: grid }, dates: [TODAY], bounds: { from: 6, to: 21 }, hourPx: 60, rail: 60, events: [SERIES], coach: true, onDrop: vi.fn() }));
    const at = (h: number) => (h - 6) * 60;
    act(() => result.current.bind(SERIES)!.onPointerDown({ button: 0, pointerType: 'mouse', clientX: 200, clientY: at(SERIES.start!) + 4, altKey: false, stopPropagation: () => {}, preventDefault: () => {} } as never));
    act(() => void window.dispatchEvent(new MouseEvent('pointermove', { clientX: 200, clientY: at(SERIES.start! + 2) })));
    expect(result.current.state?.to.start).toBeCloseTo(SERIES.start! + 2, 0);
    act(() => void window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })));
    expect(result.current.state?.to).toEqual({ date: SERIES.date, start: SERIES.start, end: SERIES.end });
    await wait(1000);
    expect(result.current.state).toBeNull();
  });
});

describe('CAL-C63 the question a drop asks', () => {
  it('grows from the event it is about, and stays to fade when it closes', async () => {
    wrap(day([SERIES]));
    await dragTo('e4', 16.5, [SERIES]);
    const menu = screen.getByRole('menu', { name: 'Repeating event' });
    expect(menu.style.transformOrigin).toMatch(/^(top|bottom) left$|^[\d.]+px (0px|100%)$/);
    fireEvent.click(screen.getByRole('menuitemradio', { name: 'This event' }));
    expect(menu.isConnected).toBe(true);
    expect(menu.hasAttribute('inert')).toBe(true);
    expect(menu.getAttribute('aria-hidden')).toBe('true');
  });

  it('the Find a time band moves by transform, so it glides between quarters', () => {
    const editor = readFileSync('src/clubhouse/screens/calendar/editor.tsx', 'utf8');
    const css = readFileSync('src/clubhouse/styles/calendar.css', 'utf8');
    expect(editor).not.toMatch(/is-prop[^\n]*\n?[^\n]*left: `\$\{pct\(win\[0\]\)\}%`/);
    expect(css).toMatch(/\.ch-cal-ft \.is-prop \{[^}]*transition: transform/);
  });
});
