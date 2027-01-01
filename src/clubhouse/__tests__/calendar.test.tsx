import { LazyMotion, domAnimation } from 'motion/react';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { ReactElement } from 'react';
import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi, type Mock } from 'vitest';

/**
 * Calendar: every numbered state in docs/clubhouse/catalog/calendar.md, found by its number, and every hand contract
 * of docs/clubhouse/pages/P006-calendar/CONTRACT.md, found by its Bridge ID (6ccii) in a test title.
 */

const hapticSpy = vi.hoisted(() => vi.fn());
vi.mock('../lib/haptics', () => ({ haptic: hapticSpy }));
vi.mock('../lib/track', () => ({ chReport: vi.fn(), chTrail: vi.fn(), chTagSession: vi.fn() }));
const router = vi.hoisted(() => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn() }));
vi.mock('next/navigation', () => ({
  useRouter: () => router,
  useSearchParams: () => new URLSearchParams(),
  redirect: (to: string) => {
    throw new Error(`redirect:${to}`);
  },
}));
// The server side: the loader's reads (a table-level fake), what it logs, who is signed in, which team they work in,
// and whether the Clubhouse is on for them.
const logServer = vi.hoisted(() => vi.fn());
vi.mock('../lib/track-server', () => ({ chLogServer: logServer }));
// The device reads as in the team's zone, so CAL-11's "your time" stays out of these labels whatever zone the
// machine running the suite is in (CI runs in UTC); zone-gap.test.tsx covers CAL-11 itself.
vi.mock('../screens/calendar/device-zone', () => ({ useDeviceZone: () => null, readDeviceZone: () => null }));
const tables = vi.hoisted(() => ({ current: {} as import('./supabase-fake').ChFakeTables }));
vi.mock('@/lib/supabase/server', async () => (await import('./supabase-fake')).fakeServer(tables));
vi.mock('@/lib/auth/session', () => ({ getGolfSessionProfile: vi.fn() }));
vi.mock('../routes/team', () => ({ resolveClubhouseTeam: vi.fn() }));
// The route reads which change marks this device has seen from a cookie; there is no request in a test (P-14).
vi.mock('../lib/phone-hint', () => ({ marksHint: () => Promise.resolve([]) }));
const gate = vi.hoisted(() => ({ on: true }));
vi.mock('@/clubhouse/gate', () => ({ isClubhouseFor: (role: string | null) => gate.on && (role === 'coach' || role === 'player') }));
const a = vi.hoisted(() => ({
  createGolfEvent: vi.fn(),
  updateGolfEvent: vi.fn(),
  deleteGolfEvent: vi.fn(),
  deleteGolfEventPermanently: vi.fn(),
  respondToEvent: vi.fn(),
  addCoachBlockedTime: vi.fn(),
  deleteCoachBlockedTime: vi.fn(),
  createRecurringEvent: vi.fn(),
  deleteRecurringEvent: vi.fn(),
  editRecurringEvent: vi.fn(),
  getCalendarFeeds: vi.fn(),
  createCalendarFeed: vi.fn(),
  regenerateCalendarFeed: vi.fn(),
  deleteCalendarFeed: vi.fn(),
  getEventDocuments: vi.fn(),
  attachDocumentToEvent: vi.fn(),
  detachDocumentFromEvent: vi.fn(),
  getDocuments: vi.fn(),
  getPreviewUrl: vi.fn(),
  getAttendanceReport: vi.fn(),
  markAttendance: vi.fn(),
  getItineraryForEvent: vi.fn(),
  readPracticeOnEvent: vi.fn(),
}));
vi.mock('@/app/golf/actions/calendar-events', () => ({
  createGolfEvent: a.createGolfEvent,
  updateGolfEvent: a.updateGolfEvent,
  deleteGolfEvent: a.deleteGolfEvent,
  deleteGolfEventPermanently: a.deleteGolfEventPermanently,
  respondToEvent: a.respondToEvent,
}));
vi.mock('@/app/golf/actions/calendar-blocked-time', () => ({
  addCoachBlockedTime: a.addCoachBlockedTime,
  deleteCoachBlockedTime: a.deleteCoachBlockedTime,
}));
vi.mock('@/app/golf/actions/recurring-events', () => ({ createRecurringEvent: a.createRecurringEvent, deleteRecurringEvent: a.deleteRecurringEvent, editRecurringEvent: a.editRecurringEvent }));
vi.mock('@/app/golf/actions/calendar-feeds', () => ({ getCalendarFeeds: a.getCalendarFeeds, createCalendarFeed: a.createCalendarFeed, regenerateCalendarFeed: a.regenerateCalendarFeed, deleteCalendarFeed: a.deleteCalendarFeed }));
vi.mock('@/app/golf/actions/event-documents', () => ({ getEventDocuments: a.getEventDocuments, attachDocumentToEvent: a.attachDocumentToEvent, detachDocumentFromEvent: a.detachDocumentFromEvent }));
vi.mock('@/app/golf/actions/documents', () => ({ getDocuments: a.getDocuments, getPreviewUrl: a.getPreviewUrl }));
vi.mock('@/app/golf/actions/attendance', () => ({ getAttendanceReport: a.getAttendanceReport, markAttendance: a.markAttendance }));
// The linked trip on an open event (LinkedTrip): none, unless a case says otherwise.
vi.mock('@/app/golf/actions/practice-event', () => ({ readPracticeOnEvent: a.readPracticeOnEvent }));
vi.mock('@/app/golf/actions/travel', () => ({ getItineraryForEvent: a.getItineraryForEvent }));

import { getGolfSessionProfile } from '@/lib/auth/session';
import GolfCalendarPage from '@/app/golf/(dashboard)/dashboard/calendar/page';
import { loadCalendar, parseDate, parseNewType, parseView, type ChCalendarData } from '../data/calendar';
import { chReport, chTrail } from '../lib/track';
import { ClubhouseCalendarRoute } from '../routes/calendar';
import { resolveClubhouseTeam } from '../routes/team';
import { monthCells, type ChCalEvent, type ChCalType } from '../screens/calendar/model';
import { Calendar, washTargets } from '../screens/calendar/Calendar';
import { CalendarAtAddress } from '../screens/calendar/CalendarAtAddress';
import { CalendarSkeleton } from '../screens/calendar/CalendarSkeleton';
import { CalendarNoTeam } from '../screens/calendar/CalendarNoTeam';
import { CH_TOAST_ACTION_MS, ToastProvider } from '../ui/Toast';
import { PREVIEW_CALENDAR, PREVIEW_CALENDAR_PLAYER } from '../preview/fixtures-calendar';
import { clashesAt, snapQuarter } from '../screens/calendar/views';
import './dialog-polyfill';
import { asCommandDesk } from './command-desk';
import { resetOneKey, setOneKey } from '../shell/command/one-key';
import { accessibleName } from './label-in-name';

/** A numbered element that is actually on screen: a closed <dialog> doesn't count. */
const code = (c: string) => [...document.querySelectorAll(`[data-ch-code="${c}"]`)].find((el) => el.tagName !== 'DIALOG' || el.hasAttribute('open')) ?? null;
/** The live copy of a swapped part (a view or a day): the leaving one is aria-hidden while it fades (CH-6604, CH-6606). */
// What is on screen: not a view on its way out, nor the phone's neighbouring days (the day pager's hidden pages, P006-B2).
const live = (sel: string) => [...document.querySelectorAll(sel)].find((el) => !el.closest('.ch-swap__body[aria-hidden], .ch-calm-page[aria-hidden]')) ?? null;
async function expectCode(c: string, text?: RegExp) {
  await waitFor(() => expect(code(c)).not.toBeNull());
  if (text) expect(code(c)!.textContent).toMatch(text);
}
function wrap(data: ChCalendarData, props: { initialEvent?: string; initialNew?: boolean; initialWith?: string; initialType?: ChCalType; frozen?: boolean } = {}) {
  return render(
    <LazyMotion features={domAnimation}>
      <ToastProvider>
        <div className="ch-root" data-ui="clubhouse">
          <Calendar data={data} {...props} />
        </div>
      </ToastProvider>
    </LazyMotion>,
  );
}
const cal = (over: Partial<ChCalendarData> = {}): ChCalendarData => ({ ...PREVIEW_CALENDAR, ...over });
/** The Travel briefing ('e9') today at 1:30 PM, which has begun by the fixture's 2:40 PM, so its attendance is open (CAL-C46). */
const briefingToday: Partial<ChCalendarData> = { events: PREVIEW_CALENDAR.events.map((e) => (e.id === 'e9' ? { ...e, date: PREVIEW_CALENDAR.today } : e)) };
const fail = () => Promise.resolve({ success: false, error: 'nope' });
const never = () => new Promise<never>(() => {});
type User = ReturnType<typeof userEvent.setup>;
const eventMenu = async (user: User, item: string) => {
  await user.click(screen.getByRole('button', { name: 'More actions' }));
  await user.click(await screen.findByRole('menuitem', { name: item }));
};

beforeEach(() => {
  hapticSpy.mockClear();
  router.refresh.mockClear();
  router.push.mockClear();
  logServer.mockClear();
  vi.mocked(chReport).mockClear();
  vi.mocked(chTrail).mockClear();
  vi.mocked(getGolfSessionProfile).mockReset();
  vi.mocked(resolveClubhouseTeam).mockReset();
  gate.on = true;
  tables.current = {};
  for (const f of Object.values(a)) f.mockReset();
  a.getItineraryForEvent.mockResolvedValue({ success: true, data: null });
  a.readPracticeOnEvent.mockResolvedValue({ success: true, plans: 0, scores: 0 });
  a.getEventDocuments.mockResolvedValue({ success: true, data: [] });
  a.getCalendarFeeds.mockResolvedValue({ success: true, data: [] });
  a.getDocuments.mockResolvedValue({ success: true, data: [] });
  a.getAttendanceReport.mockResolvedValue({ success: true, data: { attendance: [] } });
});

describe('Calendar · drag to reschedule (P006-B3)', () => {
  afterEach(() => vi.useRealTimers());
  const block = (name: RegExp) => screen.getAllByRole('button', { name }).find((b) => b.classList.contains('ch-ev'))!;

  it('CH-6015 Alt+↓ moves a coach’s event 15 minutes with Undo; nothing is written, so no one is told, until the window closes', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    a.updateGolfEvent.mockResolvedValue({ success: true });
    wrap(cal());
    const travel = block(/^Travel briefing/);
    expect(accessibleName(travel)).toMatch(/Alt and the arrow keys move it; add Shift to change its length/);
    fireEvent.keyDown(travel, { key: 'ArrowDown', altKey: true });
    expect(screen.getByText('Moved to 1:45 PM')).toBeTruthy();
    expect(accessibleName(block(/^Travel briefing/))).toMatch(/1:45 – 2:30 PM/);
    expect(a.updateGolfEvent).not.toHaveBeenCalled();
    await act(async () => {
      vi.advanceTimersByTime(CH_TOAST_ACTION_MS);
    });
    expect(a.updateGolfEvent).toHaveBeenCalledWith('e9', expect.objectContaining({ startDate: '2026-10-15', startTime: '13:45', endTime: '14:30', allDay: false }));
    // A failed write puts it back and says so.
    a.updateGolfEvent.mockResolvedValue({ success: false, error: 'nope' });
    fireEvent.keyDown(block(/^Travel briefing/), { key: 'ArrowUp', altKey: true });
    await act(async () => {
      vi.advanceTimersByTime(CH_TOAST_ACTION_MS);
    });
    vi.useRealTimers();
    await expectCode('CH-6015', /Couldn’t move Travel briefing/);
    // Back on the server's copy (this test's refresh is a stub, so that is still the loaded 1:30).
    expect(accessibleName(block(/^Travel briefing/))).toMatch(/1:30 – 2:15 PM/);
  });

  it('Undo inside the window puts it back and writes nothing', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    wrap(cal());
    fireEvent.keyDown(block(/^Travel briefing/), { key: 'ArrowDown', altKey: true });
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    expect(accessibleName(block(/^Travel briefing/))).toMatch(/1:30 – 2:15 PM/);
    await act(async () => {
      vi.advanceTimersByTime(5000);
    });
    expect(a.updateGolfEvent).not.toHaveBeenCalled();
  });

  const moveToast = () => screen.getByText('Moved to 1:45 PM').closest('.ch-toast') as HTMLElement;

  it('the write waits with the toast: a mouse over it pauses both, and it is written once, as the toast closes', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    a.updateGolfEvent.mockResolvedValue({ success: true });
    const view = wrap(cal());
    fireEvent.keyDown(block(/^Travel briefing/), { key: 'ArrowDown', altKey: true });
    fireEvent.pointerOver(moveToast(), { pointerType: 'mouse' });
    await act(async () => {
      vi.advanceTimersByTime(CH_TOAST_ACTION_MS + 2000);
    });
    // Undo is still on screen, so nothing is written.
    expect(screen.getByRole('button', { name: 'Undo' })).toBeTruthy();
    expect(a.updateGolfEvent).not.toHaveBeenCalled();
    fireEvent.pointerOut(moveToast(), { pointerType: 'mouse', relatedTarget: document.body });
    await act(async () => {
      vi.advanceTimersByTime(CH_TOAST_ACTION_MS - 1000);
    });
    expect(a.updateGolfEvent).not.toHaveBeenCalled();
    await act(async () => {
      vi.advanceTimersByTime(1000);
    });
    expect(a.updateGolfEvent).toHaveBeenCalledTimes(1);
    // Leaving afterwards writes nothing more.
    act(() => {
      window.dispatchEvent(new Event('pagehide'));
    });
    view.unmount();
    expect(a.updateGolfEvent).toHaveBeenCalledTimes(1);
  });

  it('a move still on its Undo as the page closes asks the browser to deliver it; closing with nothing held changes no request', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const plain = window.fetch;
    wrap(cal());
    act(() => void window.dispatchEvent(new Event('pagehide')));
    expect(window.fetch).toBe(plain);
    fireEvent.keyDown(block(/^Travel briefing/), { key: 'ArrowDown', altKey: true });
    const at = a.updateGolfEvent.mockImplementation(async () => ({ success: window.fetch !== plain }));
    act(() => void window.dispatchEvent(new Event('pagehide')));
    await expect(at.mock.results[0]!.value).resolves.toEqual({ success: true });
    window.dispatchEvent(new Event('pageshow'));
    expect(window.fetch).toBe(plain);
  });

  it('Undo after the hover outlasts the 10-second window still puts it back, and nothing is ever written', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const view = wrap(cal());
    fireEvent.keyDown(block(/^Travel briefing/), { key: 'ArrowDown', altKey: true });
    fireEvent.pointerOver(moveToast(), { pointerType: 'mouse' });
    await act(async () => {
      vi.advanceTimersByTime(CH_TOAST_ACTION_MS + 2000);
    });
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    expect(accessibleName(block(/^Travel briefing/))).toMatch(/1:30 – 2:15 PM/);
    await act(async () => {
      vi.advanceTimersByTime(10_000);
    });
    act(() => {
      window.dispatchEvent(new Event('pagehide'));
    });
    view.unmount();
    expect(a.updateGolfEvent).not.toHaveBeenCalled();
  });

  it('Undo pressed twice undoes once and never claims the move was saved; the leaving toast takes no input', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const view = wrap(cal());
    fireEvent.keyDown(block(/^Travel briefing/), { key: 'ArrowDown', altKey: true });
    const undo = screen.getByRole('button', { name: 'Undo' });
    fireEvent.click(undo);
    fireEvent.click(undo);
    expect(screen.queryByText('Already saved. Drag it back to undo.')).toBeNull();
    expect(accessibleName(block(/^Travel briefing/))).toMatch(/1:30 – 2:15 PM/);
    // Still fading out, the card is inert: the second press reached a toast that takes no input.
    expect(undo.closest('.ch-toast')!.hasAttribute('inert')).toBe(true);
    await act(async () => {
      vi.advanceTimersByTime(10_000);
    });
    view.unmount();
    expect(a.updateGolfEvent).not.toHaveBeenCalled();
  });

  it('an Undo pressed after the move was written (the page was left, or the next move) says it already stands', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    a.updateGolfEvent.mockResolvedValue({ success: true });
    wrap(cal());
    fireEvent.keyDown(block(/^Travel briefing/), { key: 'ArrowDown', altKey: true });
    act(() => {
      window.dispatchEvent(new Event('pagehide'));
    });
    expect(a.updateGolfEvent).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    expect(screen.getByText('Already saved. Drag it back to undo.')).toBeTruthy();
    expect(accessibleName(block(/^Travel briefing/))).toMatch(/1:45 – 2:30 PM/);
    // P-4 6.3: further moves of the same event inside the window coalesce into one held write, from the last place.
    fireEvent.keyDown(block(/^Travel briefing/), { key: 'ArrowDown', altKey: true });
    fireEvent.keyDown(block(/^Travel briefing/), { key: 'ArrowDown', altKey: true });
    expect(a.updateGolfEvent).toHaveBeenCalledTimes(1);
    expect(screen.getByText('Moved to 2:15 PM')).toBeTruthy();
    await act(async () => {
      vi.advanceTimersByTime(CH_TOAST_ACTION_MS);
    });
    expect(a.updateGolfEvent).toHaveBeenCalledTimes(2);
    expect(a.updateGolfEvent).toHaveBeenLastCalledWith('e9', expect.objectContaining({ startTime: '14:15' }));
  });

  it('a class and a player’s view never drag; a series does (P-4 6.4: the drop asks which events)', () => {
    const { unmount } = wrap(cal());
    expect(block(/^Short-game block/).classList.contains('is-draggable')).toBe(true);
    expect(block(/^Priya\s· STAT 201/).classList.contains('is-draggable')).toBe(false);
    unmount();
    wrap(cal({ role: 'player', viewerPlayerId: 'jonah' }));
    expect(document.querySelector('.ch-ev.is-draggable')).toBeNull();
  });

  it('the clash check lights an invitee’s other event or class where the block would land', () => {
    const e = PREVIEW_CALENDAR.events.find((x) => x.id === 'e9')!;
    const hits = clashesAt(e, { date: '2026-10-14', start: 15.5, end: 16.25 }, PREVIEW_CALENDAR.events);
    expect(hits.size).toBeGreaterThan(0);
    expect(clashesAt(e, { date: '2026-10-14', start: 20, end: 20.75 }, PREVIEW_CALENDAR.events).size).toBe(0);
    expect(snapQuarter(13.62)).toBe(13.5);
    expect(snapQuarter(13.63)).toBe(13.75);
  });
});

/**
 * P-4 6.5: a held move's write comes back with a reason, each with its number. The move-burst, Command Z, series and
 * live-region cases are in calendar-held-moves.test.tsx.
 */
describe('Calendar · a held move comes back (P-4)', () => {
  const block = (name: RegExp) => screen.getAllByRole('button', { name }).find((b) => b.classList.contains('ch-ev'))!;
  const nudge = (keys: { shiftKey?: boolean; key?: string } = {}) => fireEvent.keyDown(block(/^Travel briefing/), { key: 'ArrowDown', altKey: true, ...keys });
  const series = () => block(/^Short-game block/);
  const expire = () =>
    act(async () => {
      vi.advanceTimersByTime(CH_TOAST_ACTION_MS);
    });
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    a.updateGolfEvent.mockReset().mockResolvedValue({ success: true });
    a.editRecurringEvent.mockReset().mockResolvedValue({ success: true });
  });
  afterEach(() => vi.useRealTimers());
  const code = (c: string) => document.querySelector(`[data-ch-code="${c}"]`);

  it('CH-6018 someone else changed it: back to the server’s time, and Move again resends with the new version', async () => {
    a.updateGolfEvent.mockResolvedValueOnce({
      success: false,
      error: 'This event changed since you opened it.',
      code: 'stale',
      current: { startTime: '2026-10-15T19:30:00+00:00', endTime: '2026-10-15T20:15:00+00:00', allDay: false, status: 'confirmed', updatedAt: 'v2' },
    });
    wrap(cal());
    nudge();
    await expire();
    vi.useRealTimers();
    await expectCode('CH-6018', /Travel briefing changed while you were moving it.*It’s now at 3:30 PM\. Yours wasn’t saved\./);
    expect(hapticSpy).toHaveBeenCalledWith('error');
    fireEvent.click(screen.getByRole('button', { name: 'Move again' }));
    await waitFor(() => expect(a.updateGolfEvent).toHaveBeenCalledTimes(2));
    expect(a.updateGolfEvent).toHaveBeenLastCalledWith('e9', expect.objectContaining({ startTime: '13:45', expectedUpdatedAt: 'v2' }));
  });

  it('CH-6022 gone, CH-6021 refused, CH-6020 a failed resize', async () => {
    a.updateGolfEvent.mockResolvedValueOnce({ success: false, error: 'This event was cancelled or deleted.', code: 'gone' });
    const view = wrap(cal());
    nudge();
    await expire();
    await act(async () => {});
    expect(code('CH-6022')!.textContent).toMatch(/Travel briefing was cancelled or deleted/);
    view.unmount();

    a.updateGolfEvent.mockResolvedValueOnce({ success: false, error: 'Only coaches can update team events', code: 'forbidden' });
    const v2 = wrap(cal());
    nudge();
    await expire();
    await act(async () => {});
    expect(code('CH-6021')!.textContent).toMatch(/Only coaches can move team events.*Nothing was changed\./);
    v2.unmount();

    a.updateGolfEvent.mockResolvedValueOnce({ success: false, error: 'nope' });
    wrap(cal());
    nudge({ shiftKey: true });
    await expire();
    await act(async () => {});
    expect(code('CH-6020')!.textContent).toMatch(/Couldn’t change the length of Travel briefing/);
  });

  it('CH-6019 a failed series move says nothing was changed', async () => {
    a.editRecurringEvent.mockResolvedValueOnce({ success: false, error: 'nope' });
    wrap(cal());
    fireEvent.keyDown(series(), { key: 'ArrowDown', altKey: true });
    fireEvent.click(screen.getByRole('menuitemradio', { name: 'This and following' }));
    await expire();
    await act(async () => {});
    expect(code('CH-6019')!.textContent).toMatch(/Couldn’t move the series.*Nothing was changed\. Try again\./);
  });
});

describe('Calendar · overlaps sit side by side in the desk week (A26)', () => {
  it('the staff meeting and the team round each take a lane of their own; neither lies under or over the other', () => {
    wrap(cal());
    const round = screen.getByRole('button', { name: /^Team round, / });
    const busy = screen.getAllByRole('button', { name: /Staff meeting, / }).find((b) => b.className.includes('ch-ev--lane'))!;
    // A26 (owner, 19 Nov 2026): lanes side by side, not stacked. It was the cascade, the busy block under the round.
    expect(busy.className).not.toContain('ch-ev--under');
    expect(round.className).not.toContain('ch-ev--under');
    expect(busy.style.left).not.toBe(round.style.left);
    expect(busy.style.width).toBe(round.style.width);
    expect(round.style.width).toMatch(/^calc\(50% - 4px\)$/);
    // The cascade's under rule stays in calendar.css for a grid drawn without lanes.
    expect(readFileSync(join(__dirname, '..', 'styles', 'calendar.css'), 'utf8')).toMatch(/\.ch-ev--under \{\s*z-index: 0;/);
  });
});

describe('Calendar · new event deep link', () => {
  it('60103 ?new=1&type= opens the editor on that type (the phone Home’s quick chips); an unknown type is ignored', async () => {
    wrap(cal(), { initialNew: true, initialType: 'qualifier' });
    const chosen = await screen.findByRole('radio', { name: /Qualifier/ });
    expect(chosen.getAttribute('aria-checked')).toBe('true');
    expect(parseNewType('qualifier')).toBe('qualifier');
    expect(parseNewType('class')).toBeUndefined();
    expect(parseNewType('<script>')).toBeUndefined();
  });
});

describe('Calendar · saves that fail', () => {
  // Two replies below freeze the clock to the sample's day; nothing after them runs on it.
  afterEach(() => vi.useRealTimers());
  it('Find a time stays in the form whoever is invited, so Clear and Select all do not move the dialog', async () => {
    const user = userEvent.setup();
    wrap(cal(), { initialNew: true });
    const dlg = await screen.findByRole('dialog');
    const block = () => dlg.querySelectorAll('.ch-cal-ftb').length;
    expect(block()).toBe(1);
    const toggle = within(dlg).getByRole('button', { name: /^(Select all|Clear)$/ });
    await user.click(toggle);
    expect(block()).toBe(1);
    await user.click(toggle);
    expect(block()).toBe(1);
  });

  it('the Today card counts a new event as soon as it is published, before the re-read lands', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(`${PREVIEW_CALENDAR.today}T16:00:00Z`));
    const user = userEvent.setup();
    a.createGolfEvent.mockImplementation(() => new Promise(() => {}));
    wrap(cal(), { initialNew: true });
    const title = () => document.querySelector('.ch-in__title')!.textContent ?? '';
    const before = title();
    await user.type(await screen.findByRole('textbox', { name: 'Event title' }), 'Short game');
    await user.click(screen.getByRole('button', { name: 'Add event' }));
    await waitFor(() => expect(document.querySelector('dialog[open]')).toBeNull());
    // The reply never comes: only the event drawn at publish can have moved the count.
    expect(Number.parseInt(title(), 10)).toBe((Number.parseInt(before, 10) || 0) + 1);
  });

  it('CH-6101 CH-6001 61202 a new event needs a title; a failed publish keeps the editor with everything as typed', async () => {
    const user = userEvent.setup();
    a.createGolfEvent.mockImplementation(fail);
    wrap(cal(), { initialNew: true });
    await user.click(await screen.findByRole('button', { name: 'Add event' }));
    await expectCode('CH-6101', /Give the event a title/);
    expect(a.createGolfEvent).not.toHaveBeenCalled();
    await user.type(screen.getByRole('textbox', { name: 'Event title' }), 'Short game');
    await user.type(screen.getByPlaceholderText('Practice green, Finley GC'), 'Range bay 2');
    await user.click(screen.getByRole('button', { name: 'Add event' }));
    await expectCode('CH-6001', /Couldn’t add Short game/);
    expect((screen.getByRole('textbox', { name: 'Event title' }) as HTMLInputElement).value).toBe('Short game');
    expect((screen.getByPlaceholderText('Practice green, Finley GC') as HTMLInputElement).value).toBe('Range bay 2');
    expect(document.querySelector('dialog[open]')).not.toBeNull();
  });

  // C-17: no request id meant a Retry, or a second Publish, after a reply lost AFTER the server stored the event
  // published it twice and invited and notified everyone twice.
  it('C-17 a Retry or a second Publish of the same event sends the same request id; changing the event sends a new one', async () => {
    const user = userEvent.setup();
    const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
    a.createGolfEvent.mockImplementation(fail);
    wrap(cal(), { initialNew: true });
    await user.type(await screen.findByRole('textbox', { name: 'Event title' }), 'Short game');
    await user.click(screen.getByRole('button', { name: 'Add event' }));
    await expectCode('CH-6001', /Couldn’t add Short game/);
    // Pressing Add event again, twice: the same event, so the same id. The strip has no button of its own (approved design, 30 Dec 2026).
    await user.click(screen.getByRole('button', { name: 'Add event' }));
    await waitFor(() => expect(a.createGolfEvent).toHaveBeenCalledTimes(2));
    await user.click(await screen.findByRole('button', { name: 'Add event' }));
    await waitFor(() => expect(a.createGolfEvent).toHaveBeenCalledTimes(3));
    const ids = () => a.createGolfEvent.mock.calls.map((c) => (c[0] as { requestId?: string }).requestId);
    expect(ids()[0]).toMatch(UUID);
    expect(ids()[1]).toBe(ids()[0]);
    expect(ids()[2]).toBe(ids()[0]);
    // Different contents are a different event.
    await user.type(screen.getByRole('textbox', { name: 'Event title' }), ' drills');
    await user.click(screen.getByRole('button', { name: 'Add event' }));
    await waitFor(() => expect(a.createGolfEvent).toHaveBeenCalledTimes(4));
    expect(ids()[3]).toMatch(UUID);
    expect(ids()[3]).not.toBe(ids()[0]);
  });

  it('C-17 a repeating event sends a request id too, and keeps it across a Retry', async () => {
    const user = userEvent.setup();
    a.createRecurringEvent.mockImplementation(fail);
    wrap(cal(), { initialNew: true });
    await user.type(await screen.findByRole('textbox', { name: 'Event title' }), 'Lifting');
    await user.click(screen.getByRole('radio', { name: 'Weekly' }));
    await user.click(screen.getByRole('button', { name: 'Add event' }));
    await waitFor(() => expect(a.createRecurringEvent).toHaveBeenCalledTimes(1));
    await expectCode('CH-6001', /Couldn’t add Lifting/);
    await user.click(screen.getByRole('button', { name: 'Add event' }));
    await waitFor(() => expect(a.createRecurringEvent).toHaveBeenCalledTimes(2));
    const sent = a.createRecurringEvent.mock.calls.map((c) => (c[0] as { requestId?: string }).requestId);
    expect(sent[0]).toMatch(/^[0-9a-f-]{36}$/i);
    expect(sent[1]).toBe(sent[0]);
    expect(a.createGolfEvent).not.toHaveBeenCalled();
  });

  it('C-17 a published event whose invitations did not go out says so, and does not claim players were notified', async () => {
    const user = userEvent.setup();
    a.createGolfEvent.mockResolvedValue({ success: true, data: { eventId: 'new-1', invitationsError: "The event was created, but its invitations didn't all go out." } });
    wrap(cal(), { initialNew: true });
    await user.type(await screen.findByRole('textbox', { name: 'Event title' }), 'Short game');
    await user.click(screen.getByRole('button', { name: 'Add event' }));
    await waitFor(() => expect(a.createGolfEvent).toHaveBeenCalledTimes(1));
    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toMatch(/Added · Short game · invitations didn’t go out/);
    expect(alert.textContent).toMatch(/invite them again/);
    expect(screen.queryByText(/players notified/)).toBeNull();
  });

  it('C-17 a clean publish of an event that requires an RSVP still says players were notified', async () => {
    const user = userEvent.setup();
    a.createGolfEvent.mockResolvedValue({ success: true, data: { eventId: 'new-1' } });
    wrap(cal(), { initialNew: true });
    await user.type(await screen.findByRole('textbox', { name: 'Event title' }), 'Short game');
    await user.click(screen.getByRole('checkbox', { name: 'Ask players to accept' }));
    await user.click(screen.getByRole('button', { name: 'Add event' }));
    await waitFor(() => expect(a.createGolfEvent).toHaveBeenCalledTimes(1));
    expect(a.createGolfEvent.mock.calls[0]![0]).toMatchObject({ requiresRsvp: true });
    await screen.findByText(/Added · Short game · players notified/);
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('RSVP is off by default: a new event goes out with requiresRsvp false, and nothing claims anyone was notified (owner, 2026-10-08)', async () => {
    const user = userEvent.setup();
    a.createGolfEvent.mockResolvedValue({ success: true, data: { eventId: 'new-1' } });
    wrap(cal(), { initialNew: true });
    await user.type(await screen.findByRole('textbox', { name: 'Event title' }), 'Short game');
    const toggle = screen.getByRole('checkbox', { name: 'Ask players to accept' }) as HTMLInputElement;
    expect(toggle.checked).toBe(false);
    expect(screen.getByText('Invited players see it on their calendar.')).toBeTruthy();
    expect(screen.getByText('No notification sent')).toBeTruthy();
    expect(screen.queryByText('Attendees will be notified')).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Add event' }));
    await waitFor(() => expect(a.createGolfEvent).toHaveBeenCalledTimes(1));
    expect(a.createGolfEvent.mock.calls[0]![0]).toMatchObject({ requiresRsvp: false });
    await screen.findByText(/^Added · Short game$/);
    expect(screen.queryByText(/players notified/)).toBeNull();
  });

  it('a scroll that starts on a free-time lane leaves the time; a tap places it (Simulator, 2026-10-14)', async () => {
    wrap(cal(), { initialNew: true });
    const band = await screen.findByRole('slider', { name: 'Event time' });
    const lane = band.closest('.ch-lane') as HTMLElement;
    lane.getBoundingClientRect = () => ({ left: 0, width: 300, top: 0, height: 20, right: 300, bottom: 20, x: 0, y: 0, toJSON: () => ({}) });
    const start = band.getAttribute('aria-valuenow');
    // A finger lands on a lane and the sheet scrolls: no click follows, so the time stays.
    fireEvent.pointerDown(lane, { pointerType: 'touch', clientX: 280 });
    expect(band.getAttribute('aria-valuenow')).toBe(start);
    // The same finger lifting without a scroll is a tap, and the time moves there.
    fireEvent.click(lane, { clientX: 280 });
    const tapped = band.getAttribute('aria-valuenow');
    expect(tapped).not.toBe(start);
    // A mouse places it on the press, as before.
    fireEvent.pointerDown(lane, { pointerType: 'mouse', clientX: 20 });
    expect(band.getAttribute('aria-valuenow')).not.toBe(tapped);
  });

  it('a key sent to the document itself does not throw in the shortcut handler (Simulator, 2026-10-14)', async () => {
    wrap(cal());
    await screen.findByRole('heading', { level: 2 });
    const thrown: unknown[] = [];
    const onError = (e: ErrorEvent) => thrown.push(e.error);
    window.addEventListener('error', onError);
    try {
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    } finally {
      window.removeEventListener('error', onError);
    }
    expect(thrown).toEqual([]);
  });

  it('RSVP: a repeating series sends the toggle too, off unless turned on', async () => {
    const user = userEvent.setup();
    a.createRecurringEvent.mockResolvedValue({ success: true });
    wrap(cal(), { initialNew: true });
    await user.type(await screen.findByRole('textbox', { name: 'Event title' }), 'Lifting');
    await user.click(screen.getByRole('radio', { name: 'Weekly' }));
    await user.click(screen.getByRole('button', { name: 'Add event' }));
    await waitFor(() => expect(a.createRecurringEvent).toHaveBeenCalledTimes(1));
    expect(a.createRecurringEvent.mock.calls[0]![0]).toMatchObject({ requiresRsvp: false });
  });

  it('RSVP: editing keeps the event’s own setting, and turning it off is sent', async () => {
    const user = userEvent.setup();
    a.updateGolfEvent.mockResolvedValue({ success: true });
    // Travel briefing (e9) asks for replies.
    wrap(cal(), { initialEvent: 'e9' });
    await user.click(await screen.findByRole('button', { name: 'Edit event' }));
    const toggle = (await screen.findByRole('checkbox', { name: 'Ask players to accept' })) as HTMLInputElement;
    expect(toggle.checked).toBe(true);
    await user.click(toggle);
    await user.click(screen.getByRole('button', { name: 'Save changes' }));
    await waitFor(() => expect(a.updateGolfEvent).toHaveBeenCalledTimes(1));
    expect(a.updateGolfEvent.mock.calls[0]![1]).toMatchObject({ requiresRsvp: false });
  });

  it('CH-6102 an end before the start is refused', async () => {
    const user = userEvent.setup();
    wrap(cal(), { initialNew: true });
    await user.type(await screen.findByRole('textbox', { name: 'Event title' }), 'Range');
    // A new event opens on the first free time (P006 D3): start it in the afternoon, then end it in the morning.
    fireEvent.change(screen.getByLabelText('Start time'), { target: { value: '15:30' } });
    fireEvent.change(screen.getByLabelText('End time'), { target: { value: '09:00' } });
    await user.click(screen.getByRole('button', { name: 'Add event' }));
    await expectCode('CH-6102', /End has to be after the start/);
    expect(a.createGolfEvent).not.toHaveBeenCalled();
  });

  it('CH-6503 closing the editor with changes asks first', async () => {
    const user = userEvent.setup();
    wrap(cal(), { initialNew: true });
    await user.click(await screen.findByRole('button', { name: 'Cancel' }));
    expect(code('CH-6503')).toBeNull();
    wrap(cal(), { initialNew: true });
    const titles = await screen.findAllByRole('textbox', { name: 'Event title' });
    await user.type(titles[titles.length - 1]!, 'Range');
    const cancels = screen.getAllByRole('button', { name: 'Cancel' });
    await user.click(cancels[cancels.length - 1]!);
    await expectCode('CH-6503', /Discard this event\?/);
    expect(hapticSpy).not.toHaveBeenCalledWith('warning');
  });

  it("a class’s Compare schedules (coach) opens New event on the class’s day with only its player invited, so Find a time sets them side by side", async () => {
    const user = userEvent.setup();
    wrap(cal(), { initialEvent: 'c2' });
    await user.click(await screen.findByRole('button', { name: 'Compare schedules' }));
    await screen.findByRole('button', { name: 'Add event' });
    expect(screen.getByText(/^Find a time · /).textContent).toMatch(/14$/);
    const invited = screen.getAllByRole('checkbox', { checked: true }).map((c) => c.closest('label')?.textContent ?? '');
    expect(invited).toHaveLength(1);
    expect(invited[0]).toMatch(/Jonah/);
  });

  it("Duplicate opens New event with the event’s title, type, day, time, place and invitees, and publishes a new event", async () => {
    const user = userEvent.setup();
    a.createGolfEvent.mockResolvedValue({ success: true });
    wrap(cal(), { initialEvent: 'e9' });
    await eventMenu(user, 'Duplicate');
    await screen.findByRole('button', { name: 'Add event' });
    expect((screen.getByRole('textbox', { name: 'Event title' }) as HTMLInputElement).value).toBe('Travel briefing');
    await user.click(screen.getByRole('button', { name: 'Add event' }));
    await waitFor(() => expect(a.createGolfEvent).toHaveBeenCalledTimes(1));
    const sent = a.createGolfEvent.mock.calls[0]![0] as Record<string, unknown>;
    expect(sent).toMatchObject({ title: 'Travel briefing', eventType: 'meeting', startTime: '13:30', endTime: '14:15', location: 'Team room' });
    expect(String(sent.startDate)).toMatch(/-15$/);
    expect((sent.attendeeIds as string[]).length).toBe(PREVIEW_CALENDAR.people.length);
    expect(a.updateGolfEvent).not.toHaveBeenCalled();
  });

  it('CH-6501 CH-6002 cancelling asks first; a failed cancel says so', async () => {
    const user = userEvent.setup();
    a.deleteGolfEvent.mockImplementation(fail);
    wrap(cal(), { initialEvent: 'e9' });
    await eventMenu(user, 'Cancel event');
    await expectCode('CH-6501', /Cancel Travel briefing\?/);
    await user.click(screen.getByRole('button', { name: 'Cancel event' }));
    await expectCode('CH-6002', /Couldn’t cancel Travel briefing/);
  });

  it('CH-6501 61101 cancelling one event keeps its replies; the series scopes remove the dates to come and keep the played ones, and the question says which', async () => {
    const user = userEvent.setup();
    a.deleteGolfEvent.mockResolvedValue({ success: true });
    a.deleteRecurringEvent.mockResolvedValue({ success: true });
    wrap(cal(), { initialEvent: 'e4' });
    await eventMenu(user, 'Cancel event');
    await expectCode('CH-6501', /Cancel Short-game block\?/);
    const asked = () => code('CH-6501')!.textContent ?? '';
    expect(asked()).toMatch(/It stays on the calendar marked cancelled, with its replies and attendance, and everyone invited is notified/);
    await user.click(screen.getByRole('radio', { name: 'All upcoming' }));
    expect(asked()).toMatch(/Upcoming dates leave the calendar with their replies, and everyone invited is notified/);
    expect(asked()).toMatch(/Dates already played stay, with their attendance/);
    expect(asked()).not.toMatch(/It stays on the calendar/);
    await user.click(screen.getByRole('button', { name: 'Cancel events' }));
    await waitFor(() => expect(a.deleteRecurringEvent).toHaveBeenCalledWith('e4', '2026-10-14T12:00:00Z', 'all'));
    expect(a.deleteGolfEvent).not.toHaveBeenCalled();
  });

  it('CH-6003 CH-6206 CH-6402 calendar links: loading, failing to load, failing to create', async () => {
    const user = userEvent.setup();
    a.getCalendarFeeds.mockImplementationOnce(never);
    wrap(cal());
    await user.click(screen.getByRole('button', { name: /More/ }));
    await user.click(await screen.findByRole('menuitem', { name: /Subscribe in your calendar app/ }));
    await expectCode('CH-6402');
    await user.click(screen.getByRole('button', { name: 'Done' }));
    a.getCalendarFeeds.mockResolvedValueOnce({ success: false, error: 'x' });
    await user.click(screen.getByRole('button', { name: /More/ }));
    await user.click(await screen.findByRole('menuitem', { name: /Subscribe in your calendar app/ }));
    await expectCode('CH-6206', /Your calendar links didn’t load/);
    a.createCalendarFeed.mockImplementation(fail);
    await user.click(within(code('CH-6206') as HTMLElement).getByRole('button', { name: 'Try again' }));
    await user.click((await screen.findAllByRole('button', { name: 'Create link' }))[0]!);
    await expectCode('CH-6003', /Couldn’t create the calendar link/);
  });

  // The links' own checks (what is sent, what shows after, a player's one link) are in calendar-feed-manage.test.tsx.
  it('CH-6504 CH-6013 CH-6505 CH-6014 replacing or removing a calendar link asks first and says the old one stops; a refusal is a toast', async () => {
    const user = userEvent.setup();
    a.getCalendarFeeds.mockResolvedValue({ success: true, data: [{ id: 'f1', name: 'Team', type: 'team', url: 'https://x/feed.ics' }] });
    a.regenerateCalendarFeed.mockImplementation(fail);
    a.deleteCalendarFeed.mockImplementation(fail);
    wrap(cal());
    await user.click(screen.getByRole('button', { name: /More/ }));
    await user.click(await screen.findByRole('menuitem', { name: /Subscribe in your calendar app/ }));
    await user.click(await screen.findByRole('button', { name: 'New link' }));
    await expectCode('CH-6504', /current link stops working right away/);
    expect(a.regenerateCalendarFeed).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: 'Make a new link' }));
    await expectCode('CH-6013', /Couldn’t make a new Team schedule link/);
    expect(a.regenerateCalendarFeed).toHaveBeenCalledWith('team');
    await user.click(await screen.findByRole('button', { name: 'Remove' }));
    await expectCode('CH-6505', /link stops working right away/);
    await user.click(screen.getByRole('button', { name: 'Remove link' }));
    await expectCode('CH-6014', /Couldn’t remove the Team schedule link/);
    expect(a.deleteCalendarFeed).toHaveBeenCalledWith('team');
  });

  it('CH-6004 copying a calendar link fails', async () => {
    const user = userEvent.setup();
    vi.spyOn(navigator.clipboard, 'writeText').mockRejectedValue(new Error('denied'));
    a.getCalendarFeeds.mockResolvedValue({ success: true, data: [{ id: 'f1', name: 'Team', type: 'team', url: 'https://x/feed.ics' }] });
    wrap(cal());
    await user.click(screen.getByRole('button', { name: /More/ }));
    await user.click(await screen.findByRole('menuitem', { name: /Subscribe in your calendar app/ }));
    await user.click(await screen.findByRole('button', { name: 'Copy link' }));
    await expectCode('CH-6004', /Couldn’t copy the link/);
  });

  it('CH-6502 CH-6005 removing busy time asks first; a failed remove says so', async () => {
    const user = userEvent.setup();
    a.deleteCoachBlockedTime.mockImplementation(fail);
    wrap(cal(), { initialEvent: 'b1' });
    await user.click(await screen.findByRole('button', { name: 'Remove busy time' }));
    await expectCode('CH-6502', /Remove Recruiting call\?/);
    const confirm = within(code('CH-6502') as HTMLElement).getAllByRole('button', { name: 'Remove busy time' });
    await user.click(confirm[confirm.length - 1]!);
    await expectCode('CH-6005', /Couldn’t remove Recruiting call/);
  });

  it('CH-6103 CH-6104 CH-6006 61202 busy time needs a name and a sane time; a failed add keeps the sheet and what was typed', async () => {
    const user = userEvent.setup();
    a.addCoachBlockedTime.mockImplementation(fail);
    wrap(cal());
    await user.click(screen.getByRole('button', { name: /More/ }));
    await user.click(await screen.findByRole('menuitem', { name: /Add busy time/ }));
    const dialog = (await screen.findByRole('heading', { name: 'Add busy time' })).closest('dialog')!;
    const d = within(dialog as HTMLElement);
    fireEvent.change(d.getByLabelText('End time'), { target: { value: '06:00' } });
    await user.click(d.getByRole('button', { name: 'Add busy time' }));
    await expectCode('CH-6103', /Name the block/);
    await expectCode('CH-6104', /End has to be after the start/);
    await user.type(d.getByPlaceholderText('Recruiting call'), 'Film');
    fireEvent.change(d.getByLabelText('End time'), { target: { value: '20:00' } });
    await user.click(d.getByRole('button', { name: 'Add busy time' }));
    await expectCode('CH-6006', /Couldn’t add your busy time/);
    expect((d.getByPlaceholderText('Recruiting call') as HTMLInputElement).value).toBe('Film');
    expect(dialog.hasAttribute('open')).toBe(true);
  });

  it('CH-6006 a busy-time add sends a request id and keeps it across a Retry and a reopened sheet, so a lost reply cannot add it twice', async () => {
    const user = userEvent.setup();
    const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
    a.addCoachBlockedTime.mockImplementation(fail);
    wrap(cal());
    const open = async () => {
      await user.click(screen.getByRole('button', { name: /More/ }));
      await user.click(await screen.findByRole('menuitem', { name: /Add busy time/ }));
      return within((await screen.findByRole('heading', { name: 'Add busy time' })).closest('dialog') as HTMLElement);
    };
    let d = await open();
    await user.type(d.getByPlaceholderText('Recruiting call'), 'Film');
    await user.click(d.getByRole('button', { name: 'Add busy time' }));
    await expectCode('CH-6006', /Couldn’t add your busy time/);
    await user.click(await d.findByRole('button', { name: 'Add busy time' }));
    await waitFor(() => expect(a.addCoachBlockedTime).toHaveBeenCalledTimes(2));
    const ids = () => a.addCoachBlockedTime.mock.calls.map((c) => (c[0] as { requestId?: string }).requestId);
    expect(ids()[0]).toMatch(UUID);
    expect(ids()[1]).toBe(ids()[0]);
    // Closing and opening the sheet again, then adding the same block: still the same block, so the same id.
    await user.click(d.getByRole('button', { name: 'Cancel' }));
    // With a change in it the sheet asks first now (CH-8509).
    await user.click(await screen.findByRole('button', { name: 'Discard' }));
    d = await open();
    await user.type(d.getByPlaceholderText('Recruiting call'), 'Film');
    await user.click(d.getByRole('button', { name: 'Add busy time' }));
    await waitFor(() => expect(a.addCoachBlockedTime).toHaveBeenCalledTimes(3));
    expect(ids()[2]).toBe(ids()[0]);
    // Different contents are a different block.
    await user.type(d.getByPlaceholderText('Recruiting call'), ' review');
    await user.click(d.getByRole('button', { name: 'Add busy time' }));
    await waitFor(() => expect(a.addCoachBlockedTime).toHaveBeenCalledTimes(4));
    expect(ids()[3]).toMatch(UUID);
    expect(ids()[3]).not.toBe(ids()[0]);
    // Once an add lands, the next one with the same contents is a new block with a new id.
    a.addCoachBlockedTime.mockResolvedValue({ success: true, data: { id: 'b-new' } });
    await user.click(d.getByRole('button', { name: 'Add busy time' }));
    await waitFor(() => expect(a.addCoachBlockedTime).toHaveBeenCalledTimes(5));
    expect(ids()[4]).toBe(ids()[3]);
    d = await open();
    await user.type(d.getByPlaceholderText('Recruiting call'), 'Film review');
    await user.click(d.getByRole('button', { name: 'Add busy time' }));
    await waitFor(() => expect(a.addCoachBlockedTime).toHaveBeenCalledTimes(6));
    expect(ids()[5]).toMatch(UUID);
    expect(ids()[5]).not.toBe(ids()[3]);
  });

  it('CH-1990 a busy-time add that lands after the coach stopped waiting leaves the sheet opened since on the page', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
      let land: (v: { success: true; data: { id: string } }) => void = () => {};
      a.addCoachBlockedTime.mockImplementation(() => new Promise((r) => (land = r)));
      wrap(cal());
      const open = async () => {
        await user.click(screen.getByRole('button', { name: /More/ }));
        await user.click(await screen.findByRole('menuitem', { name: /Add busy time/ }));
        return within((await screen.findByRole('heading', { name: 'Add busy time' })).closest('dialog') as HTMLElement);
      };
      let d = await open();
      await user.type(d.getByPlaceholderText('Recruiting call'), 'Film');
      await user.click(d.getByRole('button', { name: 'Add busy time' }));
      await act(async () => vi.advanceTimersByTimeAsync(20_500));
      const slow = screen.getByText('This is taking longer than usual').closest('[data-ch-code="CH-1990"]') as HTMLElement;
      await user.click(within(slow).getByRole('button', { name: 'Cancel' }));
      await screen.findByText('Stopped waiting');
      await user.click(d.getAllByRole('button', { name: 'Cancel' }).at(-1)!);
      await user.click(await screen.findByRole('button', { name: 'Discard' }));
      d = await open();
      await user.type(d.getByPlaceholderText('Recruiting call'), 'Visit');
      await act(async () => land({ success: true, data: { id: 'b-late' } }));
      await screen.findByText('Busy time added · Film');
      const sheet = screen.getByRole('heading', { name: 'Add busy time' }).closest('dialog')!;
      expect(sheet.hasAttribute('open')).toBe(true);
      expect((within(sheet as HTMLElement).getByPlaceholderText('Recruiting call') as HTMLInputElement).value).toBe('Visit');
    } finally {
      // The open sheet's own tidying runs on this clock: let it finish here, or the next tests' menus never leave.
      cleanup();
      await vi.advanceTimersByTimeAsync(10_000);
      vi.useRealTimers();
    }
  });

  it('CH-6008 CH-6207 CH-6403 CH-6303 files: loading, failing, empty, and a failed remove', async () => {
    const user = userEvent.setup();
    a.getEventDocuments.mockImplementationOnce(never);
    const view = wrap(cal(), { initialEvent: 'e9' });
    await expectCode('CH-6403');
    view.unmount();
    a.getEventDocuments.mockResolvedValueOnce({ success: false, error: 'x' });
    const v2 = wrap(cal(), { initialEvent: 'e9' });
    await expectCode('CH-6207', /Files didn’t load/);
    v2.unmount();
    a.getEventDocuments.mockResolvedValueOnce({ success: true, data: [] });
    const v3 = wrap(cal(), { initialEvent: 'e9' });
    await expectCode('CH-6303', /No files yet/);
    v3.unmount();
    a.getEventDocuments.mockResolvedValue({ success: true, data: [{ document: { id: 'd1', title: 'Local rules', file_url: '#', file_size: 1000 }, note: null }] });
    a.detachDocumentFromEvent.mockImplementation(fail);
    wrap(cal(), { initialEvent: 'e9' });
    await user.click(await screen.findByRole('button', { name: 'Remove Local rules' }));
    await expectCode('CH-6008', /Couldn’t remove Local rules/);
    expect(screen.getByText('Local rules')).toBeTruthy();
  });

  it('CH-6009 undoing a removed file fails', async () => {
    const user = userEvent.setup();
    a.getEventDocuments.mockResolvedValue({ success: true, data: [{ document: { id: 'd1', title: 'Local rules', file_url: '#', file_size: 1000 }, note: null }] });
    a.detachDocumentFromEvent.mockResolvedValue({ success: true });
    a.attachDocumentToEvent.mockImplementation(fail);
    wrap(cal(), { initialEvent: 'e9' });
    await user.click(await screen.findByRole('button', { name: 'Remove Local rules' }));
    await user.click(await screen.findByRole('button', { name: 'Undo' }));
    await expectCode('CH-6009', /Couldn’t put Local rules back/);
  });

  it('CH-6024 a file that won’t open (no signed link) says so and closes the tab it opened', async () => {
    const user = userEvent.setup();
    const win = { location: { href: '' }, close: vi.fn() };
    const open = vi.spyOn(window, 'open').mockReturnValue(win as unknown as Window);
    try {
      a.getEventDocuments.mockResolvedValue({ success: true, data: [{ document: { id: 'd1', title: 'Local rules', file_url: '#', file_size: 1000 }, note: null }] });
      a.getPreviewUrl.mockResolvedValue({ data: null, error: 'Document not found' });
      wrap(cal(), { initialEvent: 'e9' });
      await user.click(await screen.findByRole('button', { name: 'Open Local rules' }));
      await expectCode('CH-6024', /Couldn’t open Local rules/);
      expect(a.getPreviewUrl).toHaveBeenCalledWith('d1');
      expect(win.close).toHaveBeenCalled();
    } finally {
      open.mockRestore();
    }
  });

  it('CH-6007 CH-6208 CH-6404 CH-6304 attaching: loading, failing, empty, and a failed attach', async () => {
    const user = userEvent.setup();
    a.getDocuments.mockImplementationOnce(never);
    wrap(cal(), { initialEvent: 'e9' });
    await user.click(await screen.findByRole('button', { name: 'Attach' }));
    await expectCode('CH-6404');
    const cancel = () => user.click(within(screen.getByRole('heading', { name: 'Attach a file' }).closest('dialog') as HTMLElement).getByRole('button', { name: 'Cancel' }));
    await cancel();
    a.getDocuments.mockResolvedValueOnce({ success: false, error: 'x' });
    await user.click(screen.getByRole('button', { name: 'Attach' }));
    await expectCode('CH-6208', /Documents didn’t load/);
    a.getDocuments.mockResolvedValueOnce({ success: true, data: [] });
    await user.click(within(code('CH-6208') as HTMLElement).getByRole('button', { name: 'Try again' }));
    await expectCode('CH-6304', /no documents yet/);
    await cancel();
    a.getDocuments.mockResolvedValue({ success: true, data: [{ id: 'd9', title: 'Pairings', file_size: 1000, category: 'Tournament' }] });
    a.attachDocumentToEvent.mockImplementation(fail);
    await user.click(screen.getByRole('button', { name: 'Attach' }));
    await user.click(await screen.findByText('Pairings'));
    const dlg = within(screen.getByRole('heading', { name: 'Attach a file' }).closest('dialog') as HTMLElement);
    await user.click(dlg.getByRole('button', { name: 'Attach' }));
    await expectCode('CH-6007', /Couldn’t attach the file/);
  });

  it('CH-6010 a player’s accept that fails goes back to Accept', async () => {
    // The reply is offered only before the meeting (Sat 17, 1 PM): on the sample's own day, never the real clock's.
    freezeClock();
    const user = userEvent.setup();
    a.respondToEvent.mockImplementation(fail);
    wrap(PREVIEW_CALENDAR_PLAYER, { initialEvent: 'e13' });
    const panel = within(await screen.findByRole('complementary', { name: 'Details' }));
    await user.click(await panel.findByRole('button', { name: 'Accept' }));
    await expectCode('CH-6010', /Couldn’t accept Round review/);
    expect(panel.getByRole('button', { name: 'Accept' })).toBeTruthy();
    // His next event, on the card above, is one he has accepted: only this one must not say so.
    expect(within(document.querySelector<HTMLElement>('.ch-in__reply')!).queryByText('Accepted')).toBeNull();
  });

  it('CH-6010 an accept lost on the network (the send throws) goes back too, never left showing as sent', async () => {
    // The reply is offered only before the meeting (Sat 17, 1 PM): on the sample's own day, never the real clock's.
    freezeClock();
    const user = userEvent.setup();
    a.respondToEvent.mockRejectedValueOnce(new Error('Failed to fetch'));
    wrap(PREVIEW_CALENDAR_PLAYER, { initialEvent: 'e13' });
    const panel = within(await screen.findByRole('complementary', { name: 'Details' }));
    await user.click(await panel.findByRole('button', { name: 'Accept' }));
    await expectCode('CH-6010', /Couldn’t accept Round review/);
    expect(panel.getByRole('button', { name: 'Accept' })).toBeTruthy();
    // His next event, on the card above, is one he has accepted: only this one must not say so.
    expect(within(document.querySelector<HTMLElement>('.ch-in__reply')!).queryByText('Accepted')).toBeNull();
  });

  it('CH-6011 CH-6209 CH-6405 attendance: loading, failing to load, failing to save', async () => {
    const user = userEvent.setup();
    a.getAttendanceReport.mockImplementationOnce(never);
    wrap(cal(briefingToday), { initialEvent: 'e9' });
    await user.click(await screen.findByRole('button', { name: 'Attendance' }));
    await expectCode('CH-6405');
    await user.click(screen.getByRole('button', { name: 'Travel briefing' }));
    a.getAttendanceReport.mockResolvedValueOnce({ success: false, error: 'x' });
    await user.click(await screen.findByRole('button', { name: 'Attendance' }));
    await expectCode('CH-6209', /Attendance didn’t load/);
    a.getAttendanceReport.mockResolvedValue({ success: true, data: { attendance: [] } });
    a.markAttendance.mockImplementation(fail);
    await user.click(within(code('CH-6209') as HTMLElement).getByRole('button', { name: 'Try again' }));
    await user.click(await screen.findByRole('button', { name: 'Mark all present' }));
    await expectCode('CH-6011', /Couldn’t save attendance/);
    // The marks are still held, so the button that sends them does, and nothing is left waiting.
    a.markAttendance.mockImplementation(async () => ({ success: true }));
    await user.click(screen.getByRole('button', { name: /Save attendance/ }));
    await screen.findByText('All saved');
  });

  it('CH-6012 copying the event link fails', async () => {
    const user = userEvent.setup();
    vi.spyOn(navigator.clipboard, 'writeText').mockRejectedValue(new Error('denied'));
    wrap(cal(), { initialEvent: 'e9' });
    await eventMenu(user, 'Copy link');
    await expectCode('CH-6012', /Couldn’t copy the link/);
  });
});

describe('Calendar · seeds from other pages', () => {
  const invitees = () => screen.getAllByRole('checkbox').filter((c) => (c as HTMLInputElement).checked).map((c) => c.closest('label')?.textContent ?? '');

  it('60103 a new event invites the whole team (Home: New event)', async () => {
    wrap(cal(), { initialNew: true });
    await screen.findByRole('button', { name: 'Add event' });
    expect(invitees()).toHaveLength(PREVIEW_CALENDAR.people.length);
    expect(screen.getByRole('radio', { name: 'Practice' }).getAttribute('aria-checked')).toBe('true');
  });

  it('60103 a page re-read that lands while the editor is open (a slower refresh, a Retry elsewhere) keeps what the coach typed', async () => {
    const user = userEvent.setup();
    const tree = (data: ChCalendarData) => (
      <LazyMotion features={domAnimation}>
        <ToastProvider>
          <div className="ch-root" data-ui="clubhouse">
            <Calendar data={data} initialNew />
          </div>
        </ToastProvider>
      </LazyMotion>
    );
    const { rerender } = render(tree(cal()));
    await user.type(await screen.findByRole('textbox', { name: 'Event title' }), 'Short game');
    await user.click(screen.getByRole('radio', { name: 'Meeting' }));
    // The same page, read again: equal data in new arrays.
    rerender(tree(cal({ people: PREVIEW_CALENDAR.people.map((p) => ({ ...p })), events: [...PREVIEW_CALENDAR.events] })));
    expect((screen.getByRole('textbox', { name: 'Event title' }) as HTMLInputElement).value).toBe('Short game');
    expect(screen.getByRole('radio', { name: 'Meeting' }).getAttribute('aria-checked')).toBe('true');
  });

  it('60103 Plan 1:1 (?new=1&with=<player>) opens a meeting with only that player invited (D-52), and the address is cleaned so a reload does not open it again', async () => {
    const written = vi.spyOn(window.history, 'replaceState');
    window.history.replaceState(null, '', '/golf/dashboard/calendar?new=1&with=jonah&type=meeting&date=2026-10-14');
    wrap(cal(), { initialNew: true, initialWith: 'jonah' });
    await screen.findByRole('button', { name: 'Add event' });
    expect(invitees()).toEqual([expect.stringContaining('Jonah Okafor')]);
    expect(screen.getByRole('radio', { name: 'Meeting' }).getAttribute('aria-checked')).toBe('true');
    expect(screen.getByText(/Invite · 1 of/)).toBeTruthy();
    // The seeds are dropped from the address; everything else in it stays. Read from what the screen wrote, not from the
    // address now: an overlay closed by an earlier test can still be on its way back through history (jsdom does that
    // later), and it moves the address under this test.
    expect(written).toHaveBeenCalledWith(null, '', '/golf/dashboard/calendar?date=2026-10-14');
    written.mockRestore();
    window.history.replaceState(null, '', '/');
  });

  it('60103 a 1:1 with a player the Calendar does not list invites nobody, never the whole team', async () => {
    wrap(cal(), { initialNew: true, initialWith: 'not-on-team' });
    await screen.findByRole('button', { name: 'Add event' });
    expect(invitees()).toEqual([]);
  });
});

describe('Calendar · reads that fail', () => {
  it('CH-6201 events do not load: a notice, never an empty calendar', async () => {
    const user = userEvent.setup();
    wrap(cal({ eventsError: true, events: [] }));
    await expectCode('CH-6201', /The calendar didn’t load/);
    await user.click(within(code('CH-6201') as HTMLElement).getByRole('button', { name: 'Try again' }));
    expect(router.refresh).toHaveBeenCalled();
  });

  it('CH-6202 CH-6203 CH-6212 busy time, classes and the timezone each say so', () => {
    for (const [c, failed, words] of [
      ['CH-6202', { busyError: true }, /Your busy time didn’t load/],
      ['CH-6203', { classesError: true }, /Class schedules didn’t load/],
      ['CH-6212', { settingsError: true }, /Times are shown in Eastern time/],
    ] as const) {
      const one = wrap(cal(failed));
      expect([c, code(c)?.textContent]).toEqual([c, expect.stringMatching(words)]);
      expect(code('CH-1209')).toBeNull();
      one.unmount();
    }
    // Several at once: the page says so once (CH-1209), naming each; with no place of their own but that stack, the
    // three fold into it rather than repeat it on the next line.
    wrap(cal({ busyError: true, classesError: true, settingsError: true }));
    expect(code('CH-1209')!.textContent).toMatch(/Your team’s timezone, your busy time and class schedules didn’t load/);
    for (const c of ['CH-6202', 'CH-6203', 'CH-6212']) expect([c, code(c)]).toEqual([c, null]);
  });

  it('CH-6214 the trips do not load: the page says so with Try again, and folds into CH-1209 with another failure', async () => {
    const user = userEvent.setup();
    const one = wrap(cal({ tripsError: true }));
    expect(code('CH-6214')!.textContent).toMatch(/Trips didn’t load.*Team events are complete/);
    expect(code('CH-1209')).toBeNull();
    await user.click(within(code('CH-6214') as HTMLElement).getByRole('button', { name: 'Try again' }));
    expect(router.refresh).toHaveBeenCalled();
    one.unmount();
    wrap(cal({ tripsError: true, busyError: true }));
    expect(code('CH-1209')!.textContent).toMatch(/Your busy time and trips didn’t load/);
    expect(code('CH-6214')).toBeNull();
  });

  it('CH-6214 a calendar whose trips loaded says nothing about them', () => {
    wrap(cal());
    expect(code('CH-6214')).toBeNull();
  });

  it('CH-6213 the roster does not load: the page says so, and the editor never claims an empty roster or "0 of 0"', async () => {
    const user = userEvent.setup();
    wrap(cal({ people: [], membersError: true }), { frozen: true });
    expect(code('CH-6213')!.textContent).toMatch(/The roster didn’t load/);
    await user.click(screen.getByRole('button', { name: /New event/ }));
    await waitFor(() => expect(document.querySelectorAll('[data-ch-code="CH-6213"]').length).toBe(2));
    expect(screen.queryByText(/No active players on the roster yet/)).toBeNull();
    expect(screen.queryByText(/Invite · 0 of 0/)).toBeNull();
  });

  it('CH-6204 CH-6205 replies do not load: a notice with Try again, in the summary and on the event', async () => {
    const user = userEvent.setup();
    wrap(cal({ rsvpError: true }));
    await expectCode('CH-6204', /Replies didn’t load/);
    await user.click(within(code('CH-6204') as HTMLElement).getByRole('button', { name: 'Try again' }));
    expect(router.refresh).toHaveBeenCalled();
    wrap(cal({ rsvpError: true }), { initialEvent: 'e9' });
    await expectCode('CH-6205', /Replies didn’t load/);
  });

  it('CH-6210 a crash in the calendar grid is contained', () => {
    const quiet = vi.spyOn(console, 'error').mockImplementation(() => {});
    const e9 = PREVIEW_CALENDAR.events.find((e) => e.id === 'e9')!;
    wrap(cal({ events: [{ ...e9, title: {} as never }] }));
    expect(code('CH-6210')!.textContent).toMatch(/The calendar couldn’t be shown/);
    expect(screen.getByRole('button', { name: /New event/ })).toBeTruthy();
    quiet.mockRestore();
  });

  it('CH-6211 a crash in the detail panel is contained', () => {
    const quiet = vi.spyOn(console, 'error').mockImplementation(() => {});
    const e9 = PREVIEW_CALENDAR.events.find((e) => e.id === 'e9')!;
    wrap(cal({ events: [...PREVIEW_CALENDAR.events.filter((e) => e.id !== 'e9'), { ...e9, notes: {} as never }] }), { initialEvent: 'e9' });
    expect(code('CH-6211')!.textContent).toMatch(/The detail panel couldn’t be shown/);
    quiet.mockRestore();
  });
});

describe('Calendar · empty and loading', () => {
  it('CH-6301 nothing in the agenda range', () => {
    wrap(cal({ events: [], view: 'agenda' }));
    expect(code('CH-6301')!.textContent).toMatch(/No events coming up/);
  });

  it('CH-6309 a team that has never scheduled anything: the page is the first-run empty; its one New event opens the editor', async () => {
    const user = userEvent.setup();
    wrap(cal({ events: [], firstRun: true }));
    expect(code('CH-6309')!.textContent).toMatch(/No events yet/);
    expect(code('CH-6301')).toBeNull();
    // The head's New event steps aside: the empty state's is the one action, under the verb used everywhere else.
    expect(screen.getAllByRole('button', { name: /New event/ })).toHaveLength(1);
    expect(screen.queryByRole('button', { name: 'Create event' })).toBeNull();
    await user.click(within(code('CH-6309') as HTMLElement).getByRole('button', { name: 'New event' }));
    expect(await screen.findByRole('dialog')).toBeInTheDocument();
  });

  it('CH-6309 a player never gets it, and a failed read never claims it', () => {
    const { unmount } = wrap({ ...PREVIEW_CALENDAR_PLAYER, events: [], firstRun: true });
    expect(code('CH-6309')).toBeNull();
    unmount();
    wrap(cal({ events: [], firstRun: true, eventsError: true }));
    expect(code('CH-6309')).toBeNull();
  });

  it('CH-6302 CH-6306 nothing scheduled, nothing needing attention; a coach gets New event (#2855)', async () => {
    const user = userEvent.setup();
    wrap(cal({ events: [] }), { frozen: true });
    expect(code('CH-6302')!.textContent).toBe('Nothing scheduled');
    expect(code('CH-6306')!.textContent).toMatch(/No overlaps, and nothing waiting to be accepted/);
    // The masthead's New event, and the empty week's own over the grid (Calendar approved design, 30 Dec 2026); the panel has none.
    const all = screen.getAllByRole('button', { name: /New event/ });
    expect(all.map((b) => b.closest('.ch-cal-mast, .ch-cal-gridempty, .ch-in-wrap')!.className)).toEqual(['ch-cal-mast', 'ch-cal-gridempty']);
    await user.click(all[1]!);
    expect(await screen.findByRole('dialog')).toBeInTheDocument();
  });

  // #2855: the Today plate looks past today for the next event (fixture today: Wed 14 Oct, 2:40 PM).
  const teamEvent = (id: string, title: string, date: string, start: number) => ({ ...PREVIEW_CALENDAR.events.find((e) => e.type === 'practice')!, id, title, date, start, end: start + 2, allDay: false, cancelled: false, location: null });

  it('CH-6302 nothing today names tomorrow’s event with its day and time', () => {
    wrap(cal({ events: [teamEvent('t1', 'Range and wedges', '2026-10-15', 15.5)] }), { frozen: true });
    const panel = document.querySelector('.ch-in') as HTMLElement;
    expect(code('CH-6302')!.textContent).toBe('Nothing today');
    const nextRow = panel.querySelector('.ch-in__next')!;
    expect(nextRow.textContent).toMatch(/Tomorrow/);
    expect(nextRow.textContent).toMatch(/Range and wedges/);
    expect(within(panel).queryByRole('button', { name: 'New event' })).toBeNull();
  });

  it('every event today has started: done for today, and still the next event', () => {
    wrap(cal({ events: [teamEvent('t0', 'Morning lift', '2026-10-14', 7), teamEvent('t2', 'Qualifier walk', '2026-10-16', 9)] }), { frozen: true });
    const panel = document.querySelector('.ch-in') as HTMLElement;
    expect(panel.querySelector('.ch-in__title')!.textContent).toBe('Done for today · 1 team event');
    expect(panel.querySelector('.ch-in__next')!.textContent).toMatch(/Fri 16.*Qualifier walk/);
  });

  it('an event still running today keeps the day open, not done for today', () => {
    wrap(cal({ events: [teamEvent('t0', 'Afternoon range', '2026-10-14', 13), teamEvent('t2', 'Qualifier walk', '2026-10-16', 9)] }), { frozen: true });
    const panel = document.querySelector('.ch-in') as HTMLElement;
    expect(panel.querySelector('.ch-in__title')!.textContent).toBe('1 team event today');
  });

  it('a day with only an all-day event is not done for today', () => {
    wrap(cal({ events: [{ ...teamEvent('t0', 'Travel day', '2026-10-14', 0), start: null, end: null, allDay: true }] }), { frozen: true });
    const panel = document.querySelector('.ch-in') as HTMLElement;
    expect(panel.querySelector('.ch-in__title')!.textContent).toBe('1 team event today');
  });

  it('CH-6401 the route skeleton is busy', () => {
    render(<CalendarSkeleton />);
    expect(code('CH-6401')!.getAttribute('aria-busy')).toBe('true');
  });
});

describe('Calendar · haptics and accessibility', () => {
  it('CH-6701 opening an event is plain navigation, so it is silent (D-70, F-0071)', async () => {
    const user = userEvent.setup();
    wrap(cal());
    hapticSpy.mockClear();
    await user.click(screen.getAllByRole('button', { name: /Travel briefing/ })[0]!);
    expect(screen.getByRole('complementary', { name: 'Details' }).textContent).toMatch(/Travel briefing/);
    expect(hapticSpy).not.toHaveBeenCalled();
  });

  it('CH-6801 61002 events are named with their time, and overlaps are said out loud', () => {
    wrap(cal());
    expect(screen.getAllByRole('button', { name: /Travel briefing, 1:30/ }).length).toBeGreaterThan(0);
    expect(screen.getAllByRole('button', { name: /schedule overlap/ }).length).toBeGreaterThan(0);
  });

  it('CH-6802 the detail panel is a live region; the event title field has a name and its error', async () => {
    const user = userEvent.setup();
    wrap(cal(), { initialNew: true });
    expect(screen.getByRole('complementary', { name: 'Details' }).getAttribute('aria-live')).toBe('polite');
    await user.click(await screen.findByRole('button', { name: 'Add event' }));
    const title = screen.getByRole('textbox', { name: 'Event title' });
    expect(title.getAttribute('aria-invalid')).toBe('true');
    expect(title.getAttribute('aria-describedby')).toBe('ch-ed-title-err');
  });
});

describe('Calendar · no team', () => {
  it('CH-6307 a coach or player with no team gets the v2 page empty state', () => {
    const { unmount } = render(<CalendarNoTeam coach />);
    const el = code('CH-6307')!;
    // CONS-10: the one no-team state, a v2 page state.
    expect(el.classList.contains('ch-es--page')).toBe(true);
    expect(within(el as HTMLElement).getByRole('heading', { level: 2, name: 'You aren’t on a team yet' })).toBeTruthy();
    expect(el.textContent).toMatch(/once your team is set up/);
    expect(within(el as HTMLElement).getByRole('link', { name: 'Open team settings' }).getAttribute('href')).toBe('/golf/dashboard/settings?section=team');
    unmount();
    render(<CalendarNoTeam coach={false} />);
    expect(code('CH-6307')!.textContent).toMatch(/once a coach adds you/);
    // A player joins a team from Golf profile (CH-8302).
    expect(screen.getByRole('link', { name: 'Open team settings' }).getAttribute('href')).toBe('/golf/dashboard/settings?section=golf');
  });
});

describe('Calendar · phone (v2, Coach - Calendar - Mobile.html)', () => {
  const real = window.matchMedia;
  beforeEach(() => {
    window.matchMedia = ((q: string) => ({ ...real(q), matches: q === '(max-width: 820px), (max-height: 500px) and (pointer: coarse)' })) as typeof window.matchMedia;
  });
  afterEach(() => {
    window.matchMedia = real;
  });

  it('61901 Day: the week strip and the chosen day’s agenda, classes in their place', async () => {
    const user = userEvent.setup();
    wrap(cal());
    // The masthead names the day (Calendar approved design A, 30 Dec 2026); it named the month.
    expect(screen.getByRole('heading', { level: 2, name: 'Wed, Oct 14' })).toBeTruthy();
    const strip = screen.getByRole('list', { name: 'This week' });
    expect(within(strip).getAllByRole('button')).toHaveLength(7);
    // F-0011: each day's name opens with its face, the weekday's letter and the date.
    expect(within(strip).getByRole('button', { name: /^W 14, Wed 14/ }).getAttribute('aria-pressed')).toBe('true');
    expect(live('.ch-calm-dayk')!.textContent).toMatch(/Wed, October 14/);
    expect(screen.getByRole('button', { name: /^Short-game block, 3:30 PM to 5:00 PM/ })).toBeTruthy();
    // Coaches see a class in its slot, with its owner.
    expect(screen.getByRole('button', { name: /^Priya\s· STAT 201/ })).toBeTruthy();
    await user.click(within(strip).getByRole('button', { name: /^T 15, Thu 15/ }));
    expect(hapticSpy).toHaveBeenCalledWith('select');
    expect(live('.ch-calm-dayk')!.textContent).toMatch(/Thu, October 15/);
    expect(screen.getByRole('button', { name: /^Travel briefing/ })).toBeTruthy();
    // Opening the event from the day's agenda is plain navigation: no tick (D-70, F-0071).
    hapticSpy.mockClear();
    await user.click(screen.getByRole('button', { name: /^Travel briefing/ }));
    expect(hapticSpy).not.toHaveBeenCalled();
  });

  it('row 81: the coach’s More on the phone opens desktop’s items without Print, and Add busy time opens its sheet; a player’s holds their practice hours and Subscribe, which opens its sheet (Calendar’s approved design)', async () => {
    const user = userEvent.setup();
    wrap(cal());
    await user.click(screen.getByRole('button', { name: 'More' }));
    const menu = await screen.findByRole('menu', { name: 'More' });
    const items = within(menu).getAllByRole('menuitem').map((i) => i.textContent);
    expect(items).toContain('Subscribe in your calendar app');
    expect(items).toContain('Add busy time');
    expect(items.some((t) => /^Print/.test(t ?? ''))).toBe(false);
    expect(items[0]).toBe('Practice hours');
    await user.click(within(menu).getByRole('menuitem', { name: /Add busy time/ }));
    expect(await screen.findByRole('heading', { name: 'Add busy time' })).toBeTruthy();
    cleanup();
    wrap(cal({ role: 'player', viewerPlayerId: 'jonah' }));
    await user.click(screen.getByRole('button', { name: 'More' }));
    const mine = await screen.findByRole('menu', { name: 'More' });
    expect(within(mine).getAllByRole('menuitem').map((i) => i.textContent)).toEqual(['Your practice hours', 'Subscribe in your calendar app']);
    await user.click(within(mine).getByRole('menuitem', { name: 'Subscribe in your calendar app' }));
    expect(await screen.findByRole('dialog', { name: /Subscribe/ })).toBeTruthy();
  });

  it('B10.4 away from today, a Today key brings the phone back; on today it is not there', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    try {
      // 2:40 PM Wed 14 October in New York, the day the page opens on.
      vi.setSystemTime(new Date('2026-10-14T18:40:00Z'));
      const user = userEvent.setup();
      wrap(cal());
      expect(screen.queryByRole('button', { name: 'Today' })).toBeNull();
      const strip = screen.getByRole('list', { name: 'This week' });
      await user.click(within(strip).getByRole('button', { name: /^T 15, Thu 15/ }));
      await user.click(screen.getByRole('button', { name: 'Today' }));
      expect(live('.ch-calm-dayk')!.textContent).toMatch(/Wed, October 14/);
      expect(screen.queryByRole('button', { name: 'Today' })).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });

  it('61901 Day: once the day is behind us the now line closes the agenda, and with events still to come it sits before them', () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    try {
      // 11:30 PM Wed 14 October in New York: every event is over.
      vi.setSystemTime(new Date('2026-10-15T03:30:00Z'));
      const { unmount } = wrap(cal());
      const lines = screen.getAllByRole('separator', { name: /^Now,/ });
      expect(lines).toHaveLength(1);
      expect(live('.ch-calm-agenda')!.lastElementChild!.contains(lines[0]!)).toBe(true);
      unmount();
      // 2:40 PM: the line sits before the first event still to start.
      vi.setSystemTime(new Date('2026-10-14T18:40:00Z'));
      wrap(cal());
      const mid = screen.getByRole('separator', { name: /^Now,/ });
      // The row after the line; it sits in its peek wrapper (P006-C3), which draws no box.
      const after = mid.nextElementSibling!;
      const row = after.matches('.ch-peek-target') ? after.querySelector('button')! : after;
      expect(accessibleName(row)).toMatch(/^Short-game block/);
    } finally {
      vi.useRealTimers();
    }
  });

  it('L6 MO-9 B a save on the phone washes the saved event’s own row, not the whole day', async () => {
    const user = userEvent.setup();
    a.updateGolfEvent.mockResolvedValue({ success: true });
    // Travel briefing (e9).
    wrap(cal(), { initialEvent: 'e9' });
    await user.click(await screen.findByRole('button', { name: 'Edit event' }));
    await user.click(screen.getByRole('button', { name: 'Save changes' }));
    await waitFor(() => expect(a.updateGolfEvent).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(document.querySelector('.ch-calm-agenda > li[data-ch-saved]')).not.toBeNull());
    const washed = [...document.querySelectorAll('[data-ch-saved]')];
    expect(washed.length).toBeGreaterThan(0);
    for (const el of washed) expect(el.getAttribute('data-ev-id')).toBe('e9');
    expect(document.querySelector('.ch-calm-agenda[data-ch-saved]')).toBeNull();
  });

  it('L6 MO-9 B the phone falls back to the day’s agenda only when the saved row is not in it', () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    try {
      vi.setSystemTime(new Date('2026-10-14T18:40:00Z'));
      wrap(cal());
      const agenda = live('.ch-calm-agenda')!;
      expect(agenda.getAttribute('data-date')).toBe('2026-10-14');
      const row = agenda.querySelector<HTMLElement>(':scope > li[data-ev-id]')!;
      const id = row.getAttribute('data-ev-id')!;
      // The scout's finding (#2729): the wash only looked inside the desk's `.ch-cal`, so the phone never washed.
      expect(washTargets(document, '2026-10-14', [id])).toContain(row);
      expect(washTargets(document, '2026-10-14', [id])).not.toContain(agenda);
      expect(washTargets(document, '2026-10-14', ['not-on-this-day'])).toContain(agenda);
      expect(washTargets(document, '2026-10-14', [])).toContain(agenda);
    } finally {
      vi.useRealTimers();
    }
  });

  it('61901 an event opens the detail panel in a sheet, with its responses', async () => {
    const user = userEvent.setup();
    wrap(cal());
    await user.click(screen.getByRole('button', { name: /^Short-game block/ }));
    const sheet = await screen.findByRole('dialog', { name: 'Short-game block' });
    expect(within(sheet).getByText('Responses')).toBeTruthy();
  });

  it('61901 Month: a compact grid; a day opens its Day view', async () => {
    const user = userEvent.setup();
    wrap(cal());
    await user.click(screen.getByRole('radio', { name: 'Month' }));
    const day = await screen.findByRole('button', { name: /^Fri, October 16: .*competition/ });
    await user.click(day);
    expect(live('.ch-calm-dayk')!.textContent).toMatch(/Fri, October 16/);
  });

  it('Month lists the chosen day under the grid, as Day does: its heading, its count and rows that open the event', async () => {
    const user = userEvent.setup();
    wrap(cal());
    await user.click(screen.getByRole('radio', { name: 'Month' }));
    await screen.findByRole('grid');
    const under = live('.ch-calm-monthday') as HTMLElement;
    expect(under.querySelector('.ch-calm-dayk')!.textContent).toMatch(/Wed, October 14/);
    // The list comes after the grid and its legend, not before them.
    expect(screen.getByRole('grid').compareDocumentPosition(under) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    await user.click(within(under).getByRole('button', { name: /^Short-game block, 3:30 PM to 5:00 PM/ }));
    expect(await screen.findByRole('dialog', { name: 'Short-game block' })).toBeTruthy();
  });

  describe('Month on react-day-picker', () => {
    beforeEach(() => freezeClock());
    afterEach(() => vi.useRealTimers());
    /** A window wide enough that a turned month moves in place instead of asking the server. */
    const wide = { range: { from: '2026-01-01', to: '2026-12-31' } };
    const grid = () => screen.getByRole('grid');
    const days = () => within(grid()).getAllByRole('gridcell');
    const title = () => screen.getByRole('heading', { level: 2 }).textContent;
    const day = (name: RegExp) => within(grid()).getByRole('button', { name });

    it('61901 the grid lays out the same dates as monthCells: whole weeks from Sunday, four rows or six, the other months’ days marked', () => {
      for (const anchor of ['2026-02-11', '2026-08-19', '2026-10-14']) {
        const { unmount } = wrap(cal({ ...wide, view: 'month', anchor }));
        const cells = monthCells(anchor);
        expect(days().map((d) => d.getAttribute('data-day'))).toEqual(cells.map((c) => c.date));
        expect(days().map((d) => d.querySelector('button')!.classList.contains('is-out'))).toEqual(cells.map((c) => c.out));
        expect(within(grid()).getAllByRole('row', { hidden: true })).toHaveLength(cells.length / 7 + 1);
        unmount();
      }
      // February 2026 opens on a Sunday and fills four weeks; August 2026 needs six.
      expect(monthCells('2026-02-11')).toHaveLength(28);
      expect(monthCells('2026-08-19')).toHaveLength(42);
    });

    it('61901 the chosen day is the selected cell in the green ring, today the green disc, each day says its events; choosing one opens it with a tick', async () => {
      const user = userEvent.setup();
      wrap(cal({ ...wide, view: 'month', anchor: '2026-10-20' }));
      const chosen = day(/^Tue, October 20/);
      expect(chosen.className).toContain('is-on');
      expect(chosen.closest('[role="gridcell"]')!.getAttribute('aria-selected')).toBe('true');
      expect(day(/^Wed, October 14/).className).toContain('is-today');
      expect(day(/^Wed, October 14/).className).not.toContain('is-on');
      expect(day(/^Fri, October 16: .*competition/).querySelector('i.is-major')).not.toBeNull();
      // Only the chosen day is in the tab order; the arrows walk the rest.
      expect(within(grid()).getAllByRole('button').filter((b) => b.tabIndex === 0)).toEqual([chosen]);
      hapticSpy.mockClear();
      await user.click(day(/^Fri, October 16/));
      expect(hapticSpy).toHaveBeenCalledWith('select');
      expect(live('.ch-calm-dayk')!.textContent).toMatch(/Fri, October 16/);
    });

    it('61901 inside the grid the arrows walk the days without turning the month; Page Down turns it with one tick, as the Calendar’s arrows do from outside', async () => {
      const user = userEvent.setup();
      wrap(cal({ ...wide, view: 'month', anchor: '2026-10-14' }));
      day(/^Wed, October 14/).focus();
      hapticSpy.mockClear();
      await user.keyboard('{ArrowRight}');
      expect(document.activeElement).toBe(day(/^Thu, October 15/));
      expect(title()).toBe('October');
      expect(hapticSpy).not.toHaveBeenCalled();
      await user.keyboard('{PageDown}');
      await waitFor(() => expect(title()).toBe('November'));
      expect(hapticSpy.mock.calls.filter((c) => c[0] === 'select')).toHaveLength(1);
      expect(router.push).not.toHaveBeenCalled();
      // From outside the grid, the Calendar's own arrows still step the month.
      (document.activeElement as HTMLElement).blur();
      await user.keyboard('{ArrowLeft}');
      await waitFor(() => expect(title()).toBe('October'));
    });

    /** A finger across the grid: down, moves `ms` apart, and up unless `hold` (jsdom's own clock would make every drag a flick). */
    const finger = (target: Element, from: [number, number], to: [number, number], { ms = 16, hold = false } = {}) => {
      const send = (type: string, x: number, y: number, t: number) => {
        const ev = new PointerEvent(type, { bubbles: true, cancelable: true, isPrimary: true, pointerId: 7, pointerType: 'touch', clientX: x, clientY: y });
        Object.defineProperty(ev, 'timeStamp', { value: t });
        target.dispatchEvent(ev);
      };
      act(() => {
        send('pointerdown', from[0], from[1], 0);
        for (let i = 1; i <= 6; i++) send('pointermove', from[0] + ((to[0] - from[0]) * i) / 6, from[1] + ((to[1] - from[1]) * i) / 6, i * ms);
        if (!hold) send('pointerup', to[0], to[1], 6 * ms);
      });
    };

    it('CAL-C25 the month follows the finger, and springs home when it is let go short', async () => {
      wrap(cal({ ...wide, view: 'month', anchor: '2026-10-14' }));
      const grid = document.querySelector<HTMLElement>('section.ch-calm-month')!;
      finger(day(/^Wed, October 14/), [300, 300], [240, 302], { ms: 60, hold: true });
      expect(grid.style.translate).toMatch(/^-60px/);
      // Let go there, slowly: not far enough to turn.
      finger(day(/^Wed, October 14/), [300, 300], [240, 302], { ms: 60 });
      expect(grid.style.translate).toBe('');
      expect(title()).toBe('October');
    });

    it('61901 a sideways swipe across the grid turns the month with one tick, and the tap it ends on opens nothing', async () => {
      wrap(cal({ ...wide, view: 'month', anchor: '2026-10-14' }));
      const swipe = (target: Element, from: number, to: number, down = 6) => finger(target, [from, 300], [to, 300 + down]);
      hapticSpy.mockClear();
      const start = day(/^Wed, October 14/);
      swipe(start, 300, 200);
      fireEvent.click(start);
      await waitFor(() => expect(title()).toBe('November'));
      expect(screen.queryByRole('grid')).not.toBeNull();
      expect(hapticSpy.mock.calls.filter((c) => c[0] === 'select')).toHaveLength(1);
      // Back the other way; a short or mostly vertical drag is not a swipe.
      swipe(day(/^Wed, November 11/), 120, 260);
      await waitFor(() => expect(title()).toBe('October'));
      finger(day(/^Wed, October 14/), [200, 300], [230, 306], { ms: 40 });
      swipe(day(/^Wed, October 14/), 200, 260, 120);
      expect(title()).toBe('October');
      expect(hapticSpy.mock.calls.filter((c) => c[0] === 'select')).toHaveLength(2);
    });

    it('60302 a month past the loaded window is asked for; a second swipe or Page Down while it loads steps on from it, as the arrows do', async () => {
      const user = userEvent.setup();
      // The fixture's window ends on 25 November, so November's whole weeks are not loaded yet.
      wrap(cal({ view: 'month', anchor: '2026-10-14' }));
      const swipeLeft = (target: Element) => finger(target, [300, 300], [200, 300]);
      swipeLeft(day(/^Wed, October 14/));
      await waitFor(() => expect(router.push).toHaveBeenCalledTimes(1));
      expect(router.push).toHaveBeenLastCalledWith(expect.stringContaining('date=2026-11-01'), { scroll: false });
      // The page still shows October while November is on its way: the next turn asks for December, not November again.
      expect(title()).toBe('October');
      swipeLeft(day(/^Wed, October 14/));
      await waitFor(() => expect(router.push).toHaveBeenCalledTimes(2));
      expect(router.push).toHaveBeenLastCalledWith(expect.stringContaining('date=2026-12-01'), { scroll: false });
      day(/^Wed, October 14/).focus();
      await user.keyboard('{PageDown}');
      await waitFor(() => expect(router.push).toHaveBeenCalledTimes(3));
      expect(router.push).toHaveBeenLastCalledWith(expect.stringContaining('date=2027-01-01'), { scroll: false });
    });
  });

  it('CH-6606 choosing a day moves the strip’s green plate to it and swaps in its agenda under a day heading', async () => {
    const user = userEvent.setup();
    wrap(cal());
    const strip = screen.getByRole('list', { name: 'This week' });
    expect(strip.style.getPropertyValue('--ch-wks-at')).toBe('3');
    expect(screen.getByRole('heading', { level: 3, name: 'Wed, October 14' })).toBeTruthy();
    await user.click(within(strip).getByRole('button', { name: /^T 15, Thu 15/ }));
    expect(strip.style.getPropertyValue('--ch-wks-at')).toBe('4');
    expect(live('.ch-calm-dayk')!.textContent).toMatch(/Thu, October 15/);
    // The day that left is hidden from assistive tech while it fades.
    for (const h of screen.queryAllByRole('heading', { level: 3 })) expect(h.textContent).not.toMatch(/Wed, October 14/);
  });

  it('P006-B2 a swipe that settles on the next day turns to it with one tick; the week steps reach the weeks around', async () => {
    const user = userEvent.setup();
    wrap(cal());
    const pager = document.querySelector('.ch-calm-pager') as HTMLElement;
    Object.defineProperty(pager, 'clientWidth', { configurable: true, value: 350 });
    hapticSpy.mockClear();
    act(() => {
      pager.scrollLeft = 700;
      pager.dispatchEvent(new Event('scroll'));
      pager.dispatchEvent(new Event('scrollend'));
    });
    await waitFor(() => expect(live('.ch-calm-dayk')!.textContent).toMatch(/Thu, October 15/));
    expect(hapticSpy.mock.calls).toEqual([['select']]);
    // The neighbouring days are there for the swipe, but hidden from assistive tech.
    // The week's hours stand under the day since the more-detail round (1 Jan 2027).
    expect(screen.getAllByRole('heading', { level: 3 }).map((h) => h.textContent)).toEqual(['Thu, October 15', 'Week of Oct 11']);
    // The arrows beside the day's name step a day; the strip above pages by the week (EAR-C46).
    await user.click(screen.getByRole('button', { name: 'Next day' }));
    await waitFor(() => expect(live('.ch-calm-dayk')!.textContent).toMatch(/Fri, October 16/));
  });

  it('CH-6308 a day with nothing on it says so', async () => {
    const user = userEvent.setup();
    wrap(cal());
    await user.click(within(screen.getByRole('list', { name: 'This week' })).getByRole('button', { name: /^S 11, Sun 11/ }));
    await expectCode('CH-6308', /No events on this day/);
    // The coach's empty day has its own New event (the neighbouring days drawn for the swipe have none), and no
    // "0 events" over the empty state.
    expect(within(live('[data-ch-code="CH-6308"]') as HTMLElement).getByRole('button', { name: 'New event' })).toBeTruthy();
    expect(screen.queryByText(/^0 events/)).toBeNull();
  });

  it('CH-6201 the calendar didn’t load: the notice, never an empty day', () => {
    wrap(cal({ eventsError: true, events: [] }));
    expect(code('CH-6201')).not.toBeNull();
    expect(code('CH-6308')).toBeNull();
    // The strip and the day arrows need no events, so they stay to move the page; the notice stands where the day's
    // list goes, and nothing claims a day has no events.
    const strip = screen.getByRole('list', { name: 'This week' });
    expect(within(strip).getAllByRole('button')).toHaveLength(7);
    expect(within(strip).queryByRole('button', { name: /events?$/ })).toBeNull();
    expect(screen.getByRole('button', { name: 'Previous day' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Next day' })).toBeTruthy();
    expect(strip.compareDocumentPosition(code('CH-6201')!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('61901 60802 a player sees their team events and only their own class', () => {
    wrap(PREVIEW_CALENDAR_PLAYER);
    expect(screen.getByRole('button', { name: /^Short-game block/ })).toBeTruthy();
    expect(screen.queryByRole('button', { name: /Priya\s· STAT 201/ })).toBeNull();
  });
});

/** Wed 14 October 2026, 2:40 PM in New York: the day the sample was drawn for, so "today" is the day the tests expect. */
const freezeClock = () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-10-14T18:40:00Z'));
};
const openMore = async (user: User, item: RegExp) => {
  await user.click(screen.getByRole('button', { name: 'More' }));
  await user.click(await screen.findByRole('menuitem', { name: item }));
};
const dialogOpen = () => document.querySelector('dialog[open]') !== null;
const noDialogOpen = () => expect(dialogOpen()).toBe(false);

describe('Calendar · Print and the jump panel', () => {
  beforeEach(freezeClock);
  afterEach(() => vi.useRealTimers());

  it("More › Print week prints what is on screen (the board’s Print week), and names the view it prints", async () => {
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    const print = vi.spyOn(window, 'print').mockImplementation(() => {});
    try {
      wrap(cal());
      await openMore(user, /^Print week$/);
      expect(print).toHaveBeenCalledTimes(1);
    } finally {
      print.mockRestore();
    }
  });

  it('the jump panel has its own Close, as Esc and an outside click do', async () => {
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    wrap(cal());
    const title = screen.getByRole('button', { name: /Jump to a date/ });
    await user.click(title);
    const panel = screen.getByRole('dialog', { name: 'Jump to a date' });
    await user.click(within(panel).getByRole('button', { name: 'Close' }));
    expect(screen.queryByRole('dialog', { name: 'Jump to a date' })).toBeNull();
    expect(title.getAttribute('aria-expanded')).toBe('false');
  });
});

describe('Calendar · the failure toast’s Retry', () => {
  beforeEach(freezeClock);
  afterEach(() => vi.useRealTimers());

  type Scenario = {
    name: string;
    code: string;
    write: () => Mock;
    failed: RegExp;
    done: string;
    drive: (user: User) => Promise<void>;
    /** A pop-up says its own failure and stays open, so its own button sends again (approved design, 30 Dec 2026). None: the toast’s Try again. */
    again?: string;
    /** After the refused write: nothing that follows a landed write has happened. */
    notYet: () => void;
    /** After Retry lands: everything the button would have done has happened. */
    landed: () => Promise<void>;
  };
  const refreshed = () => waitFor(() => expect(router.refresh).toHaveBeenCalled());
  /** The scenarios whose write is a confirmed destructive one: it lands with the warning (Article XX). */
  const DESTRUCTIVE = new Set(['cancelling an event', 'removing busy time']);
  const scenarios: Scenario[] = [
    {
      name: 'publishing an event',
      code: 'CH-6001',
      write: () => a.createGolfEvent,
      failed: /Couldn’t add Short game/,
      // RSVP is off by default, and an event without it notifies nobody (owner, 2026-10-08).
      done: 'Added · Short game',
      again: 'Add event',
      drive: async (user) => {
        wrap(cal(), { initialNew: true });
        await user.type(await screen.findByRole('textbox', { name: 'Event title' }), 'Short game');
        await user.click(screen.getByRole('button', { name: 'Add event' }));
      },
      notYet: () => {
        expect(dialogOpen()).toBe(true);
        expect(router.refresh).not.toHaveBeenCalled();
      },
      landed: async () => {
        await waitFor(noDialogOpen);
        await refreshed();
      },
    },
    {
      name: 'cancelling an event',
      code: 'CH-6002',
      write: () => a.deleteGolfEvent,
      failed: /Couldn’t cancel Travel briefing/,
      done: 'Cancelled · Travel briefing · attendees notified',
      again: 'Cancel event',
      drive: async (user) => {
        wrap(cal(), { initialEvent: 'e9' });
        await eventMenu(user, 'Cancel event');
        await expectCode('CH-6501', /Cancel Travel briefing\?/);
        await user.click(screen.getByRole('button', { name: 'Cancel event' }));
      },
      notYet: () => {
        expect(dialogOpen()).toBe(true);
        expect(router.refresh).not.toHaveBeenCalled();
      },
      landed: async () => {
        await waitFor(noDialogOpen);
        await refreshed();
      },
    },
    {
      name: 'creating a calendar-app link',
      code: 'CH-6003',
      write: () => a.createCalendarFeed,
      failed: /Couldn’t create the calendar link/,
      done: 'Team schedule link ready',
      drive: async (user) => {
        a.getCalendarFeeds.mockResolvedValueOnce({ success: true, data: [] }).mockResolvedValue({ success: true, data: [{ id: 'f1', name: 'Team', type: 'team', url: 'https://x/feed.ics' }] });
        wrap(cal());
        await openMore(user, /Subscribe in your calendar app/);
        await user.click((await screen.findAllByRole('button', { name: 'Create link' }))[0]!);
      },
      notYet: () => {
        expect(a.getCalendarFeeds).toHaveBeenCalledTimes(1);
        expect(screen.queryByRole('button', { name: 'Copy link' })).toBeNull();
      },
      landed: async () => {
        await screen.findByRole('button', { name: 'Copy link' });
        expect(a.getCalendarFeeds).toHaveBeenCalledTimes(2);
      },
    },
    {
      name: 'removing busy time',
      code: 'CH-6005',
      write: () => a.deleteCoachBlockedTime,
      failed: /Couldn’t remove Recruiting call/,
      done: 'Removed · Recruiting call',
      again: 'Remove busy time',
      drive: async (user) => {
        wrap(cal(), { initialEvent: 'b1' });
        await user.click(await screen.findByRole('button', { name: 'Remove busy time' }));
        await expectCode('CH-6502', /Remove Recruiting call\?/);
        const confirm = within(code('CH-6502') as HTMLElement).getAllByRole('button', { name: 'Remove busy time' });
        await user.click(confirm[confirm.length - 1]!);
      },
      notYet: () => {
        expect(dialogOpen()).toBe(true);
        expect(router.refresh).not.toHaveBeenCalled();
      },
      landed: async () => {
        await waitFor(noDialogOpen);
        await refreshed();
        // The panel has left the block it just removed.
        expect(screen.queryByRole('button', { name: 'Remove busy time' })).toBeNull();
      },
    },
    {
      name: 'adding busy time',
      code: 'CH-6006',
      write: () => a.addCoachBlockedTime,
      failed: /Couldn’t add your busy time/,
      done: 'Busy time added · Film',
      again: 'Add busy time',
      drive: async (user) => {
        wrap(cal());
        await openMore(user, /Add busy time/);
        const d = within((await screen.findByRole('heading', { name: 'Add busy time' })).closest('dialog') as HTMLElement);
        await user.type(d.getByPlaceholderText('Recruiting call'), 'Film');
        await user.click(d.getByRole('button', { name: 'Add busy time' }));
      },
      notYet: () => {
        expect(dialogOpen()).toBe(true);
        expect(router.refresh).not.toHaveBeenCalled();
      },
      landed: async () => {
        await waitFor(noDialogOpen);
        await refreshed();
      },
    },
    {
      name: 'attaching a file',
      code: 'CH-6007',
      write: () => a.attachDocumentToEvent,
      failed: /Couldn’t attach the file/,
      done: 'Attached · Pairings',
      again: 'Attach',
      drive: async (user) => {
        a.getDocuments.mockResolvedValue({ success: true, data: [{ id: 'd9', title: 'Pairings', file_size: 1000, category: 'Tournament' }] });
        wrap(cal(), { initialEvent: 'e9' });
        await user.click(await screen.findByRole('button', { name: 'Attach' }));
        await user.click(await screen.findByText('Pairings'));
        await user.click(within(screen.getByRole('heading', { name: 'Attach a file' }).closest('dialog') as HTMLElement).getByRole('button', { name: 'Attach' }));
      },
      notYet: () => {
        expect(dialogOpen()).toBe(true);
        expect(a.getEventDocuments).toHaveBeenCalledTimes(1);
      },
      landed: async () => {
        await waitFor(noDialogOpen);
        // The event’s files are read again, so the new one shows.
        await waitFor(() => expect(a.getEventDocuments).toHaveBeenCalledTimes(2));
      },
    },
    {
      name: 'a player’s accept',
      code: 'CH-6010',
      write: () => a.respondToEvent,
      failed: /Couldn’t accept Round review/,
      done: 'Accepted · Round review',
      drive: async (user) => {
        wrap(PREVIEW_CALENDAR_PLAYER, { initialEvent: 'e13' });
        await user.click(await screen.findByRole('button', { name: 'Accept' }));
      },
      notYet: () => {
        expect(screen.getByRole('button', { name: 'Accept' })).toBeTruthy();
        expect(router.refresh).not.toHaveBeenCalled();
      },
      landed: async () => {
        await waitFor(() => expect(document.querySelector('.ch-in__reply')!.textContent).toBe('Accepted'));
        await refreshed();
      },
    },
  ];

  for (const sc of scenarios) {
    it(`61401 60901 ${sc.name}: trying again sends the same write again, and everything a landed write does follows this time too`, async () => {
      const user = userEvent.setup();
      const write = sc.write();
      write.mockResolvedValueOnce({ success: false, error: 'nope' }).mockResolvedValue({ success: true });
      await sc.drive(user);
      await expectCode(sc.code, sc.failed);
      expect(write).toHaveBeenCalledTimes(1);
      sc.notYet();
      hapticSpy.mockClear();
      if (sc.again) {
        // The strip is in the pop-up, says so aloud, has no button, and no toast covers it.
        expect(code(sc.code)!.closest('dialog')).not.toBeNull();
        expect(code(sc.code)!.getAttribute('role')).toBe('alert');
        expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull();
        await user.click(within(code(sc.code)!.closest('dialog') as HTMLElement).getByRole('button', { name: sc.again }));
      } else await user.click(screen.getByRole('button', { name: 'Try again' }));
      await waitFor(() => expect(write).toHaveBeenCalledTimes(2));
      expect(write.mock.calls[1]).toEqual(write.mock.calls[0]);
      await screen.findByText(sc.done);
      // A confirmed destructive write lands with the warning, not the success (Article XX).
      expect(hapticSpy).toHaveBeenCalledWith(DESTRUCTIVE.has(sc.name) ? 'warning' : 'success');
      await sc.landed();
    });
  }

  it('10703 offline, none of these writes is sent: the pop-up, or the shell’s toast, names what did not happen, the warning haptic fires, and nothing moves on', async () => {
    const line = vi.spyOn(window.navigator, 'onLine', 'get').mockReturnValue(false);
    try {
      for (const sc of scenarios) {
        const user = userEvent.setup();
        hapticSpy.mockClear();
        router.refresh.mockClear();
        for (const f of Object.values(a)) f.mockClear();
        const write = sc.write();
        await sc.drive(user);
        await expectCode('CH-1903', sc.failed);
        expect([sc.name, write.mock.calls.length, hapticSpy.mock.calls.some(([kind]) => kind === 'warning')]).toEqual([sc.name, 0, true]);
        sc.notYet();
        cleanup();
      }
    } finally {
      line.mockRestore();
    }
    // Every write scenario renders and fails in turn: about 1.7s locally, past 5s on CI runners.
  }, 20_000);
});

// Calendar’s approved design, 30 Dec 2026 (stage 2, part 8).
describe('Calendar · pop-ups, questions and failed saves', () => {
  const busySheet = async (user: User) => {
    await openMore(user, /Add busy time/);
    return (await screen.findByRole('heading', { name: 'Add busy time' })).closest('dialog') as HTMLDialogElement;
  };
  const asking = () => code('CH-8509') as HTMLElement | null;

  it.each([
    ['Cancel', (dlg: HTMLElement) => fireEvent.click(within(dlg).getByRole('button', { name: 'Cancel' }))],
    ['Close', (dlg: HTMLElement) => fireEvent.click(within(dlg).getByRole('button', { name: 'Close' }))],
    ['Escape', (dlg: HTMLElement) => fireEvent(dlg, new Event('cancel', { cancelable: true }))],
  ])('CH-8509 busy time with a change asks before %s closes it, and Keep editing keeps what was typed', async (_how, leave) => {
    const user = userEvent.setup();
    wrap(cal());
    const dlg = await busySheet(user);
    await user.type(within(dlg).getByPlaceholderText('Recruiting call'), 'Film');
    leave(dlg);
    await waitFor(() => expect(asking()).not.toBeNull());
    await user.click(within(asking()!).getByRole('button', { name: 'Keep editing' }));
    await waitFor(() => expect(asking()).toBeNull());
    expect((screen.getByPlaceholderText('Recruiting call') as HTMLInputElement).value).toBe('Film');
    leave(dlg);
    await waitFor(() => expect(asking()).not.toBeNull());
    await user.click(within(asking()!).getByRole('button', { name: 'Discard' }));
    await waitFor(noDialogOpen);
    expect(a.addCoachBlockedTime).not.toHaveBeenCalled();
  });

  it('busy time with nothing changed closes at once', async () => {
    const user = userEvent.setup();
    wrap(cal());
    const dlg = await busySheet(user);
    await user.click(within(dlg).getByRole('button', { name: 'Cancel' }));
    await waitFor(noDialogOpen);
    expect(asking()).toBeNull();
  });

  it('red is for what is lost for good: Cancel event can be undone, Delete permanently and the rest of a series can’t', async () => {
    const user = userEvent.setup();
    const view = wrap(cal(), { initialEvent: 'e4' });
    await user.click(screen.getByRole('button', { name: 'More actions' }));
    const item = await screen.findByRole('menuitem', { name: 'Cancel event' });
    expect(item.className).not.toMatch(/is-danger/);
    await user.click(item);
    const ask = within(code('CH-6501') as HTMLElement);
    expect(ask.getByRole('button', { name: 'Cancel event' }).className).toMatch(/ch-btn--primary/);
    expect(ask.getByRole('button', { name: 'Keep it' })).toBeTruthy();
    await user.click(ask.getByRole('radio', { name: 'This and following' }));
    expect(ask.getByRole('button', { name: 'Cancel events' }).className).toMatch(/ch-btn--danger/);
    view.unmount();
    wrap(cal({ events: PREVIEW_CALENDAR.events.map((e) => (e.id === 'e9' ? { ...e, cancelled: true } : e)) }), { initialEvent: 'e9' });
    await user.click(screen.getByRole('button', { name: 'More actions' }));
    expect((await screen.findByRole('menuitem', { name: 'Delete permanently' })).className).toMatch(/is-danger/);
    expect((await screen.findByRole('menuitem', { name: 'Restore event' })).className).not.toMatch(/is-danger/);
  });

  it('offline, a pop-up says so over its own buttons and keeps what was typed', async () => {
    const user = userEvent.setup();
    const line = vi.spyOn(window.navigator, 'onLine', 'get').mockReturnValue(false);
    try {
      wrap(cal());
      const dlg = await busySheet(user);
      await user.type(within(dlg).getByPlaceholderText('Recruiting call'), 'Film');
      await user.click(within(dlg).getByRole('button', { name: 'Add busy time' }));
      expect((await within(dlg).findByRole('alert')).textContent).toBe('Couldn’t add your busy time: you’re offlineNothing was changed. Reconnect, then try again.');
      expect((within(dlg).getByPlaceholderText('Recruiting call') as HTMLInputElement).value).toBe('Film');
      expect(a.addCoachBlockedTime).not.toHaveBeenCalled();
    } finally {
      line.mockRestore();
    }
  });

  it('the strip goes when the button is pressed again, and a sheet opened again has none', async () => {
    const user = userEvent.setup();
    a.addCoachBlockedTime.mockImplementationOnce(fail).mockImplementationOnce(never);
    wrap(cal());
    const dlg = await busySheet(user);
    await user.type(within(dlg).getByPlaceholderText('Recruiting call'), 'Film');
    await user.click(within(dlg).getByRole('button', { name: 'Add busy time' }));
    await within(dlg).findByRole('alert');
    await user.click(within(dlg).getByRole('button', { name: 'Add busy time' }));
    await waitFor(() => expect(within(dlg).queryByRole('alert')).toBeNull());
    // Still on its way: a second press sends nothing more.
    fireEvent.click(within(dlg).getAllByRole('button').at(-1)!);
    expect(a.addCoachBlockedTime).toHaveBeenCalledTimes(2);
  });

  it('a cancel that fails after its question closed is a toast of its own, never a strip in the next question', async () => {
    const user = userEvent.setup();
    let answer: (v: unknown) => void = () => {};
    a.deleteGolfEvent.mockImplementationOnce(() => new Promise((r) => (answer = r)));
    wrap(cal(), { initialEvent: 'e9' });
    await eventMenu(user, 'Cancel event');
    await user.click(within(code('CH-6501') as HTMLElement).getByRole('button', { name: 'Cancel event' }));
    await user.click(within(code('CH-6501') as HTMLElement).getByRole('button', { name: 'Keep it' }));
    await waitFor(noDialogOpen);
    await eventMenu(user, 'Cancel event');
    await act(async () => answer({ success: false, error: 'Only coaches can cancel this event' }));
    await expectCode('CH-6002', /Couldn’t cancel Travel briefing/);
    expect(document.querySelector('.ch-savefail')).toBeNull();
    // The server's reason is kept, as it was before the strip.
    expect(code('CH-6002')!.textContent).toMatch(/Only coaches can cancel this event/);
    await user.click(screen.getByRole('button', { name: 'Try again' }));
    await waitFor(() => expect(a.deleteGolfEvent).toHaveBeenCalledTimes(2));
    expect(a.deleteGolfEvent.mock.calls[1]).toEqual(a.deleteGolfEvent.mock.calls[0]);
  });

  it('a cancel that lands late closes its own question, never the one now asked of another event', async () => {
    const user = userEvent.setup();
    let answer: (v: unknown) => void = () => {};
    a.deleteGolfEvent.mockImplementationOnce(() => new Promise((r) => (answer = r)));
    wrap(cal(), { initialEvent: 'e9' });
    await eventMenu(user, 'Cancel event');
    await user.click(within(code('CH-6501') as HTMLElement).getByRole('button', { name: 'Cancel event' }));
    await user.click(within(code('CH-6501') as HTMLElement).getByRole('button', { name: 'Keep it' }));
    await waitFor(noDialogOpen);
    await user.click(screen.getAllByRole('button', { name: /^Range and wedges/ })[0]!);
    await waitFor(() => expect([...document.querySelectorAll('.ch-in__title')].some((t) => t.textContent!.includes('Range and wedges'))).toBe(true));
    await eventMenu(user, 'Cancel event');
    expect(code('CH-6501')!.textContent).toMatch(/Cancel Range and wedges/);
    await act(async () => answer({ success: true }));
    await screen.findByText(/^Cancelled · Travel briefing/);
    expect(document.querySelector('dialog[open]')!.textContent).toMatch(/Cancel Range and wedges/);
  });

  describe('an answer that comes after the next form has opened', () => {
    const twoForms = async (user: ReturnType<typeof userEvent.setup>) => {
      let answer: (v: unknown) => void = () => {};
      a.createGolfEvent.mockImplementationOnce(() => new Promise((r) => (answer = r)));
      wrap(cal(), { initialNew: true });
      await user.type(await screen.findByRole('textbox', { name: 'Event title' }), 'Short game');
      await user.click(screen.getByRole('button', { name: 'Add event' }));
      await waitFor(noDialogOpen);
      await user.click(screen.getAllByRole('button', { name: /New event/ })[0]!);
      const title = (await screen.findByRole('textbox', { name: 'Event title' })) as HTMLInputElement;
      await user.clear(title);
      await user.type(title, 'Film');
      return async (v: unknown) => act(async () => answer(v));
    };
    const typed = () => (screen.getByRole('textbox', { name: 'Event title' }) as HTMLInputElement).value;

    it('saved: the second form stays, with what is typed in it', async () => {
      const user = userEvent.setup();
      const answer = await twoForms(user);
      await answer({ success: true, data: { id: 'x1' } });
      await screen.findByText(/^Added · Short game/);
      expect(typed()).toBe('Film');
      expect(document.querySelector('dialog[open]')).not.toBeNull();
    });

    it('failed: the second form is not written over, and Try again sends the first as it was typed', async () => {
      const user = userEvent.setup();
      const answer = await twoForms(user);
      await answer({ success: false, error: 'nope' });
      await expectCode('CH-6001', /Couldn’t add Short game/);
      expect(document.querySelector('.ch-savefail')).toBeNull();
      expect(typed()).toBe('Film');
      a.createGolfEvent.mockResolvedValue({ success: true, data: { id: 'x1' } });
      await user.click(screen.getByRole('button', { name: 'Try again' }));
      await waitFor(() => expect(a.createGolfEvent).toHaveBeenCalledTimes(2));
      expect((a.createGolfEvent.mock.calls[1]![0] as { title: string }).title).toBe('Short game');
      await screen.findByText(/^Added · Short game/);
      expect(typed()).toBe('Film');
    });
  });

  it('an edit that fails after the editor closed gives the server’s reason, and never says the changes are still in it', async () => {
    const user = userEvent.setup();
    let answer: (v: unknown) => void = () => {};
    a.updateGolfEvent.mockImplementationOnce(() => new Promise((r) => (answer = r)));
    wrap(cal(), { initialEvent: 'e9' });
    await user.click(screen.getByRole('button', { name: /^Edit/ }));
    const title = (await screen.findByLabelText('Event title')) as HTMLInputElement;
    await user.type(title, ' two');
    const dlg = title.closest('dialog') as HTMLElement;
    await user.click(within(dlg).getByRole('button', { name: 'Save changes' }));
    await user.click(within(dlg).getByRole('button', { name: 'Cancel' }));
    await waitFor(noDialogOpen);
    await act(async () => answer({ success: false, error: 'Only coaches can edit this event' }));
    await expectCode('CH-6001', /Couldn’t save Travel briefing two/);
    expect(code('CH-6001')!.textContent).toMatch(/Only coaches can edit this event/);
    expect(code('CH-6001')!.textContent).not.toMatch(/still in the editor/);
  });

  it('a save that was never answered is reported once, not twice', async () => {
    const user = userEvent.setup();
    a.addCoachBlockedTime.mockRejectedValueOnce(new Error('dropped'));
    wrap(cal());
    const dlg = await busySheet(user);
    await user.type(within(dlg).getByPlaceholderText('Recruiting call'), 'Film');
    vi.mocked(chReport).mockClear();
    await user.click(within(dlg).getByRole('button', { name: 'Add busy time' }));
    await within(dlg).findByRole('alert');
    expect(vi.mocked(chReport)).toHaveBeenCalledTimes(1);
  });

  it('a removal whose block left the page meanwhile still says it failed', async () => {
    const user = userEvent.setup();
    let answer: (v: unknown) => void = () => {};
    a.deleteCoachBlockedTime.mockImplementationOnce(() => new Promise((r) => (answer = r)));
    const data = cal();
    const busy = { ...PREVIEW_CALENDAR.events.find((e) => e.id === 'e9')!, id: 'bz', type: 'busy' as const, title: 'Dentist', busy: { from: PREVIEW_CALENDAR.events.find((e) => e.id === 'e9')!.date, to: PREVIEW_CALENDAR.events.find((e) => e.id === 'e9')!.date, rule: null } };
    const view = wrap(cal({ events: [...data.events, busy] }), { initialEvent: 'bz' });
    await user.click(await screen.findByRole('button', { name: /^Remove/ }));
    const ask = await screen.findByRole('heading', { name: /Remove Dentist/ });
    await user.click(within(ask.closest('dialog') as HTMLElement).getByRole('button', { name: 'Remove busy time' }));
    await user.click(within(ask.closest('dialog') as HTMLElement).getByRole('button', { name: 'Keep it' }));
    await user.click(screen.getAllByRole('button', { name: 'Today' })[0]!);
    await act(async () => answer({ success: false, error: 'x' }));
    await waitFor(() => expect(screen.getByText(/Couldn’t remove/)).toBeTruthy());
    view.unmount();
  });

  it('a question that failed keeps the event on the calendar, says so, and is clean the next time it is asked', async () => {
    const user = userEvent.setup();
    a.deleteGolfEvent.mockImplementationOnce(fail);
    wrap(cal(), { initialEvent: 'e9' });
    await eventMenu(user, 'Cancel event');
    await user.click(within(code('CH-6501') as HTMLElement).getByRole('button', { name: 'Cancel event' }));
    expect((await screen.findByRole('alert')).textContent).toMatch(/^Couldn’t cancel Travel briefing.*It’s still on the calendar\. Try again\.$/);
    await user.click(within(code('CH-6501') as HTMLElement).getByRole('button', { name: 'Keep it' }));
    await waitFor(noDialogOpen);
    await eventMenu(user, 'Cancel event');
    expect(code('CH-6002')).toBeNull();
  });
});

/* ───────── the server side: the loader, the route and the page ───────── */

const NY = { data: { timezone: 'America/New_York' } };
const rosterRow = (id: string, first: string, last: string) => ({ player: { id, first_name: first, last_name: last, graduation_year: 2027 } });
const ROSTER = [rosterRow('p1', 'Ana', 'Ruiz'), rosterRow('p2', 'Ben', 'Cole'), rosterRow('p3', 'Cy', 'Diaz')];
const eventRow = (id: string, over: Record<string, unknown> = {}) => ({
  id,
  title: `Event ${id}`,
  event_type: 'practice',
  start_time: '2026-10-14T19:30:00Z',
  end_time: '2026-10-14T21:00:00Z',
  location: 'Range',
  description: null,
  status: 'confirmed',
  all_day: false,
  recurrence_rule: null,
  parent_event_id: null,
  // The loader cases below are about replies, so their events ask for them; the RSVP-off case sets this itself.
  requires_rsvp: true,
  ...over,
});
const classRow = (id: string, playerId: string) => ({ id, player_id: playerId, instructor: 'Dr. Osei', days: ['T', 'R'], semester: 'Fall 2026', building: 'Hanes', room: '120' });
const classEventRow = (id: string, classId: string) =>
  eventRow(id, { event_type: 'class', title: `Class ${id}`, description: `[class:${classId}]`, start_time: '2026-10-14T13:00:00Z', end_time: '2026-10-14T14:15:00Z' });
const replyRow = (event_id: string, player_id: string, status: string | null) => ({ id: `${event_id}-${player_id}`, event_id, player_id, status });
const blockRow = { id: 'b1', title: 'Recruiting call', reason: null, description: null, start_date: '2026-10-15', end_date: '2026-10-15', start_time: '09:00', end_time: '10:00', all_day: false, recurrence_rule: null };
/** Every table the loader reads, answering as a healthy team would. */
const healthy = (): Record<string, { data?: unknown; error?: unknown }> => ({
  golf_team_settings: NY,
  golf_teams: { data: { name: 'Varsity' } },
  golf_team_members: { data: ROSTER },
  golf_events: { data: [eventRow('e1'), eventRow('e2', { start_time: '2026-10-15T19:30:00Z', end_time: '2026-10-15T20:30:00Z' })] },
  golf_player_classes: { data: [classRow('k1', 'p1'), classRow('k2', 'p2')] },
  // A player's live plans come through the player function (players can't select golf_practice_plan_versions).
  'rpc:golf_practice_plan_player_live': { data: [] },
  golf_event_attendance: { data: [replyRow('e1', 'p1', 'accepted'), replyRow('e1', 'p2', 'declined'), replyRow('e1', 'p3', null), replyRow('e2', 'p2', 'tentative')] },
  golf_coach_blocked_time: { data: [blockRow] },
});
/** Serve tables to the loader; each answer records the filters it was asked with, and the order tables were read in. */
function serve(answers: Record<string, { data?: unknown; error?: unknown }>) {
  const asked: Record<string, Array<Array<[string, unknown[]]>>> = {};
  const order: string[] = [];
  tables.current = Object.fromEntries(
    Object.entries(answers).map(([table, answer]) => [
      table,
      (filters: Array<[string, unknown[]]>) => {
        (asked[table] ??= []).push(filters);
        order.push(table);
        return answer;
      },
    ]),
  ) as never;
  return { asked, order };
}
const load = (over: Partial<Parameters<typeof loadCalendar>[0]> = {}) =>
  loadCalendar({ role: 'coach', teamId: 't1', viewerPlayerId: null, coachId: 'c1', view: 'week', date: '2026-10-14', ...over });
const asPlayer = (playerId: string) => ({ role: 'player' as const, viewerPlayerId: playerId, coachId: null });
const signedInAs = (who: 'coach' | 'player') => {
  vi.mocked(getGolfSessionProfile).mockResolvedValue((who === 'coach' ? { coach: { id: 'c1' }, player: null } : { coach: null, player: { id: 'p2' } }) as never);
};
const teamOf = (who: 'coach' | 'player' | 'none') => {
  vi.mocked(resolveClubhouseTeam).mockResolvedValue(who === 'coach' ? { role: 'coach', teamId: 't1', coachId: 'c1' } : who === 'player' ? { role: 'player', teamId: 't1', playerId: 'p2' } : null);
};
type RouteEl = ReactElement<{ data: ChCalendarData; initialEvent?: string; initialNew?: boolean; initialWith?: string; initialType?: string; coach?: boolean }>;

describe('Calendar · the loader', () => {
  beforeEach(freezeClock);
  afterEach(() => vi.useRealTimers());

  it('D2-8 a meeting with no invitees is the coach’s own: players never get it; when the invite list failed to load, no meeting at all (fail closed)', async () => {
    const rows = { data: [eventRow('e1'), eventRow('m-private', { event_type: 'meeting', title: 'Parent call' }), eventRow('m-team', { event_type: 'meeting' })] };
    const replies = { data: [replyRow('e1', 'p2', 'accepted'), replyRow('m-team', 'p2', null)] };
    serve({ ...healthy(), golf_events: rows, golf_event_attendance: replies });
    expect((await load()).events.map((e) => e.id)).toEqual(expect.arrayContaining(['m-private', 'm-team']));
    serve({ ...healthy(), golf_events: rows, golf_event_attendance: replies });
    const ids = (await load(asPlayer('p2'))).events.map((e) => e.id);
    expect(ids).toContain('m-team');
    expect(ids).not.toContain('m-private');
    // Their own rows failed, and there is no count function to fall back on (before migration 20261017102000).
    serve({ ...healthy(), golf_events: rows, golf_event_attendance: { error: { message: 'boom' } } });
    expect((await load(asPlayer('p2'))).events.map((e) => e.id)).toEqual(['e1']);
  });

  it('CH-6214 a failed trips read is carried as tripsError, never as a calendar with no trips; the events still load', async () => {
    serve(healthy());
    expect((await load()).tripsError).toBe(false);
    serve({ ...healthy(), golf_travel_itineraries: { error: { message: 'boom' } } });
    const data = await load();
    expect(data.tripsError).toBe(true);
    expect(data.eventsError).toBe(false);
    expect(data.events.map((e) => e.id)).toEqual(expect.arrayContaining(['e1', 'e2']));
    expect(logServer).toHaveBeenCalledWith('calendar', 'trips', expect.anything(), 'calendar');
  });

  it('CH-6309 the loader counts the team’s events for a coach: none ever is the first run; any, a failed count, or a player is not', async () => {
    serve({ ...healthy(), golf_events: { data: [], count: 0 } as { data?: unknown } });
    expect((await load()).firstRun).toBe(true);
    serve({ ...healthy(), golf_events: { data: [], count: 3 } as { data?: unknown } });
    expect((await load()).firstRun).toBe(false);
    serve({ ...healthy(), golf_events: { data: [], count: 0 } as { data?: unknown } });
    expect((await load(asPlayer('p2'))).firstRun).toBe(false);
    serve({ ...healthy(), golf_events: { data: [], count: 0, error: { message: 'boom' } } as { data?: unknown } });
    expect((await load()).firstRun).toBe(false);
  });

  it('60104 61501 times are the team’s zone: today and the checked hour come from it, a timed event lands on its local day, an all-day date is never shifted', async () => {
    serve({
      ...healthy(),
      golf_events: {
        data: [
          eventRow('late', { start_time: '2026-10-15T02:00:00Z', end_time: '2026-10-15T03:30:00Z' }),
          eventRow('cross', { start_time: '2026-10-15T02:30:00Z', end_time: '2026-10-15T05:00:00Z' }),
          eventRow('span', { all_day: true, start_time: '2026-10-16T00:00:00+00:00', end_time: '2026-10-17T00:00:00+00:00' }),
        ],
      },
    });
    const d = await load();
    expect([d.timezone, d.zoneLabel, d.today]).toEqual(['America/New_York', 'Eastern time', '2026-10-14']);
    expect(d.nowHour).toBeCloseTo(14 + 40 / 60, 5);
    const at = (id: string) => d.events.filter((e) => e.id === id).map((e) => [e.date, e.start, e.end, e.allDay]);
    // 10:00 to 11:30 PM on the 14th in New York is the 15th in UTC: it is filed under the 14th.
    expect(at('late')).toEqual([['2026-10-14', 22, 23.5, false]]);
    // A run that crosses midnight is on both days, as production's calendar places it: its start to midnight, then
    // midnight to its end.
    expect(at('cross')).toEqual([
      ['2026-10-14', 22.5, 24, false],
      ['2026-10-15', 0, 1, false],
    ]);
    // An all-day row keeps its stored dates, one entry per day, each naming the whole span.
    expect(at('span')).toEqual([
      ['2026-10-16', null, null, true],
      ['2026-10-17', null, null, true],
    ]);
    expect(d.events.find((e) => e.id === 'span')!.span).toEqual({ from: '2026-10-16', to: '2026-10-17' });
    // Without a saved zone the team is on Eastern time, and the page says so.
    serve({ ...healthy(), golf_team_settings: { error: { message: 'boom' } } });
    const fallback = await load();
    expect([fallback.timezone, fallback.zoneLabel, fallback.settingsError]).toEqual(['America/New_York', 'Eastern time', true]);
  });

  it('60802 60808 a player’s loader reads only their own classes and no busy time; a coach reads every rostered player’s classes and only their own busy time', async () => {
    const events = { data: [eventRow('e1'), classEventRow('c1', 'k1'), classEventRow('c2', 'k2'), classEventRow('c3', 'k-gone')] };
    const owners = (d: ChCalendarData) => d.events.filter((e) => e.type === 'class').map((e) => [e.id, e.owner]);
    const asCoach = serve({ ...healthy(), golf_events: events });
    const coach = await load();
    // A class block whose class no one here owns (k-gone) is not drawn for the coach either: a block with no owner
    // overlapped no one and named no one (calendar audit F9). The classes read succeeded, so it is not a load failure.
    expect(owners(coach)).toEqual([['c1', 'p1'], ['c2', 'p2']]);
    expect(coach.events.filter((e) => e.type === 'busy').map((e) => e.title)).toEqual(['Recruiting call']);
    expect(asCoach.asked.golf_coach_blocked_time).toHaveLength(1);
    expect(asCoach.asked.golf_coach_blocked_time![0]).toContainEqual(['eq', ['coach_id', 'c1']]);
    expect(coach.people.map((p) => p.id)).toEqual(['p1', 'p2', 'p3']);
    // The player is handed a coach id here on purpose: the loader must not use it.
    const asPl = serve({ ...healthy(), golf_events: events });
    const player = await load({ ...asPlayer('p2'), coachId: 'c1' });
    expect(owners(player)).toEqual([['c2', 'p2']]);
    expect(player.events.some((e) => e.type === 'busy')).toBe(false);
    expect(asPl.asked.golf_coach_blocked_time).toBeUndefined();
    expect(player.people.map((p) => p.id)).toEqual(['p2']);
  });

  it('60803 a player’s data carries only their own place on the invite list and their own reply; a coach’s carries everyone’s', async () => {
    serve(healthy());
    const coach = await load();
    const e1 = (d: ChCalendarData) => d.events.find((e) => e.id === 'e1')!;
    expect([e1(coach).people, e1(coach).rsvp]).toEqual([['p1', 'p2', 'p3'], { p1: 'accepted', p2: 'declined', p3: 'pending' }]);
    const p2 = await load(asPlayer('p2'));
    expect([e1(p2).people, e1(p2).rsvp]).toEqual([['p2'], { p2: 'declined' }]);
    expect([p2.events.find((e) => e.id === 'e2')!.people, p2.events.find((e) => e.id === 'e2')!.rsvp]).toEqual([['p2'], { p2: 'maybe' }]);
    // Nothing of a teammate is anywhere in what the player’s browser is sent.
    expect(JSON.stringify(p2)).not.toMatch(/"p1"|"p3"|Ana|Ruiz|Cy Diaz/);
    // A player who was not invited to an event has no place on it and no reply to it.
    const p9 = await load(asPlayer('p9'));
    expect([e1(p9).people, e1(p9).rsvp]).toEqual([[], {}]);
    // The screen still finds the reply this player owes, from that trimmed data.
    const p3 = await load(asPlayer('p3'));
    wrap(p3);
    expect(document.querySelector('.ch-mt')!.textContent).toMatch(/Event e1/);
  });

  it('RSVP off by default: a row with requires_rsvp false or null loads as not asking for replies, and a class never does (owner, 2026-10-08)', async () => {
    const { asked } = serve({ ...healthy(), golf_events: { data: [eventRow('e1'), eventRow('e2', { requires_rsvp: false }), eventRow('e3', { requires_rsvp: null }), classEventRow('c1', 'k1')] } });
    const d = await load();
    const flags = Object.fromEntries(d.events.filter((e) => e.type !== 'busy').map((e) => [e.id, e.rsvpRequired]));
    expect(flags).toEqual({ e1: true, e2: false, e3: false, c1: false });
    expect(JSON.stringify(asked.golf_events![0])).toMatch(/requires_rsvp/);
  });

  it('62101 the loader reads each table once for the whole screen (the events twice: the window, and the coach’s count for CH-6309), in three rounds: the team, then events with classes and busy time, then the shown events’ replies by id', async () => {
    const { asked, order } = serve({ ...healthy(), golf_events: { data: [eventRow('e1'), eventRow('e2'), eventRow('e3'), classEventRow('c1', 'k1')] } });
    await load();
    expect(Object.fromEntries(Object.entries(asked).map(([table, calls]) => [table, calls.length]))).toEqual({
      golf_team_settings: 1,
      golf_teams: 1,
      golf_team_members: 1,
      golf_events: 2,
      golf_player_classes: 1,
      golf_coach_blocked_time: 1,
      golf_event_attendance: 1,
    });
    expect(order.slice(0, 3).sort()).toEqual(['golf_team_members', 'golf_team_settings', 'golf_teams']);
    expect(order.slice(3, 7).sort()).toEqual(['golf_coach_blocked_time', 'golf_events', 'golf_events', 'golf_player_classes']);
    expect(order.at(-1)).toBe('golf_event_attendance');
    // The replies are asked for once, by the ids of the events shown (an index read), never one event at a time and never
    // through a join on the event (golf_events!inner), which walked every team's replies on production (836ms mean).
    expect(asked.golf_event_attendance![0]).toContainEqual(['in', ['event_id', ['e1', 'e2', 'e3']]]);
    expect(JSON.stringify(asked.golf_event_attendance![0])).not.toMatch(/golf_events/);
  });

  it('the coach’s people carry availability, a player’s never do (it is the coach’s to see, v1)', async () => {
    const withAvail = [
      { availability: 'injured', ...rosterRow('p1', 'Ana', 'Ruiz') },
      { availability: 'bogus', ...rosterRow('p2', 'Ben', 'Cole') },
      { availability: 'away', ...rosterRow('p3', 'Cy', 'Diaz') },
    ];
    serve({ ...healthy(), golf_team_members: { data: withAvail } });
    const coach = await load();
    expect(Object.fromEntries(coach.people.map((p) => [p.id, p.availability]))).toEqual({ p1: 'injured', p2: 'available', p3: 'away' });
    serve({ ...healthy(), golf_team_members: { data: withAvail } });
    const player = await load({ role: 'player', viewerPlayerId: 'p2', coachId: null });
    for (const p of player.people) expect(p).not.toHaveProperty('availability');
  });

  it('62301 a read that fails is logged under calendar and named on the page, never thrown; a write that fails is reported under calendar with its action, after a breadcrumb', async () => {
    const boom = { error: { message: 'boom' } };
    serve({ ...healthy(), golf_team_settings: boom, golf_teams: boom, golf_team_members: boom, golf_events: boom, golf_player_classes: boom, golf_coach_blocked_time: boom });
    const down = await load();
    expect(logServer.mock.calls.map(([surface, read, , area]) => `${surface}.${read}.${area}`).sort()).toEqual([
      'calendar.blockedTime.calendar',
      'calendar.classes.calendar',
      'calendar.eventCount.calendar',
      'calendar.events.calendar',
      'calendar.members.teams',
      'calendar.team.teams',
      'calendar.teamSettings.calendar',
    ]);
    expect([down.eventsError, down.classesError, down.settingsError, down.busyError]).toEqual([true, true, true, true]);
    logServer.mockClear();
    serve({ ...healthy(), golf_event_attendance: boom });
    const noReplies = await load();
    expect(logServer.mock.calls.map(([, read]) => read)).toEqual(['attendance']);
    expect([noReplies.rsvpError, noReplies.eventsError]).toEqual([true, false]);
    // On the page: a refused publish leaves a breadcrumb for the intent, then the action, then a report under calendar.
    const user = userEvent.setup();
    a.createGolfEvent.mockImplementation(fail);
    wrap(cal(), { initialNew: true });
    await user.type(await screen.findByRole('textbox', { name: 'Event title' }), 'Short game');
    await user.click(screen.getByRole('button', { name: 'Add event' }));
    await expectCode('CH-6001');
    expect(vi.mocked(chTrail).mock.calls.map(([m]) => m)).toEqual(expect.arrayContaining(['calendar create submit', 'action calendar.saveEvent']));
    expect(vi.mocked(chReport)).toHaveBeenCalledWith(expect.any(Error), { surface: 'calendar', action: 'calendar.saveEvent', severity: 'low' });
    // A section that cannot load reports under its own surface.
    a.getCalendarFeeds.mockResolvedValue({ success: false, error: 'x' });
    await user.click(screen.getByRole('button', { name: 'Cancel' }));
    await user.click(screen.getByRole('button', { name: 'Discard' }));
    await openMore(user, /Subscribe in your calendar app/);
    await expectCode('CH-6206');
    expect(vi.mocked(chReport)).toHaveBeenCalledWith(expect.any(Error), { surface: 'calendar.subscribe', severity: 'low' });
  });
});

describe('Calendar · who may open it, and what the route reads for them', () => {
  beforeEach(freezeClock);
  afterEach(() => vi.useRealTimers());
  const route = (props: Parameters<typeof ClubhouseCalendarRoute>[0] = {}) => ClubhouseCalendarRoute(props) as Promise<RouteEl | null>;

  it('60805 nobody signed in reads nothing; a coach or player with no team gets the no-team page and nothing is read; each role is loaded as itself', async () => {
    let reads = 0;
    tables.current = new Proxy({}, { get: () => () => (reads++, { data: null }) }) as never;
    vi.mocked(getGolfSessionProfile).mockResolvedValue(null);
    expect(await route()).toBeNull();
    expect(resolveClubhouseTeam).not.toHaveBeenCalled();
    for (const who of ['coach', 'player'] as const) {
      signedInAs(who);
      teamOf('none');
      const el = (await route())!;
      expect([el.type, el.props.coach]).toEqual([CalendarNoTeam, who === 'coach']);
    }
    expect(reads).toBe(0);
    // A coach is loaded as a coach with their own id, and reads their own busy time.
    const asCoach = serve(healthy());
    signedInAs('coach');
    teamOf('coach');
    const coach = (await route())!;
    expect([coach.type, coach.props.data.role, coach.props.data.viewerPlayerId, coach.props.data.teamId]).toEqual([CalendarAtAddress, 'coach', null, 't1']);
    expect(asCoach.asked.golf_coach_blocked_time![0]).toContainEqual(['eq', ['coach_id', 'c1']]);
    // A player is loaded as that player, with no coach id, and reads no busy time.
    const playerReads = serve(healthy());
    signedInAs('player');
    teamOf('player');
    const player = (await route())!;
    expect([player.props.data.role, player.props.data.viewerPlayerId, player.props.data.people.map((p) => p.id)]).toEqual(['player', 'p2', ['p2']]);
    expect(playerReads.asked.golf_coach_blocked_time).toBeUndefined();
    // A team the player's membership read could not resolve is an error for the route error view, not "no team".
    vi.mocked(resolveClubhouseTeam).mockRejectedValue(new Error('Clubhouse: the player team membership read failed'));
    await expect(route()).rejects.toThrow(/membership read failed/);
  });

  it('60102 60103 the address decides the view, the day, the open event and the new-event seeds; what is not a real value falls back, and the page passes each through', async () => {
    serve(healthy());
    signedInAs('coach');
    teamOf('coach');
    const el = (await route({ view: 'month', date: '2026-10-20', event: 'e1', isNew: true, withPlayer: 'p2', newType: 'qualifier' }))!;
    expect([el.props.data.view, el.props.data.anchor, el.props.initialEvent, el.props.initialNew, el.props.initialWith, el.props.initialType]).toEqual(['month', '2026-10-20', 'e1', true, 'p2', 'qualifier']);
    // The loaded window follows the day asked for, not today.
    expect(el.props.data.range.from <= '2026-10-20' && '2026-10-20' <= el.props.data.range.to).toBe(true);
    const junk = (await route({ view: 'year', date: 'yesterday', newType: '<script>' }))!;
    expect([junk.props.data.view, junk.props.data.anchor, junk.props.initialType]).toEqual(['week', '2026-10-14', undefined]);
    expect(['day', 'week', 'month', 'agenda', 'year', undefined, '<x>'].map((v) => parseView(v))).toEqual(['day', 'week', 'month', 'agenda', 'week', 'week', 'week']);
    expect(['2026-10-20', '2026-02-30', '2026-13-01', '20261020', '', undefined].map((v) => parseDate(v, 'today'))).toEqual(['2026-10-20', 'today', 'today', 'today', 'today', 'today']);
    // The page: signed out goes to login; a coach or a player gets the route with the address's own words.
    const page = (searchParams: Record<string, string>) => GolfCalendarPage({ searchParams: Promise.resolve(searchParams) });
    vi.mocked(getGolfSessionProfile).mockResolvedValue(null);
    await expect(page({})).rejects.toThrow('redirect:/golf/login');
    for (const who of ['coach', 'player'] as const) {
      signedInAs(who);
      const routed = (await page({ view: 'day', date: '2026-10-20', event: 'e1', new: '1', with: 'p2', type: 'meeting' })) as ReactElement<Record<string, unknown>>;
      expect([routed.type, routed.props]).toEqual([ClubhouseCalendarRoute, { view: 'day', date: '2026-10-20', event: 'e1', isNew: true, withPlayer: 'p2', newType: 'meeting', setUp: false }]);
      // Only new=1 asks for the editor.
      expect(((await page({ new: 'true' })) as ReactElement<{ isNew: boolean }>).props.isNew).toBe(false);
      // P-5: setup=1 opens the editor with Track on (Set up from calendar); anything else does not.
      expect(((await page({ event: 'e1', setup: '1' })) as ReactElement<{ setUp: boolean }>).props.setUp).toBe(true);
      expect(((await page({ event: 'e1', setup: 'yes' })) as ReactElement<{ setUp: boolean }>).props.setUp).toBe(false);
    }
  });
});

/* ───────── the screen: what each role is given, and how it moves ───────── */

const tree = (data: ChCalendarData, props: { initialEvent?: string; initialNew?: boolean; initialWith?: string; initialType?: ChCalType } = {}) => (
  <LazyMotion features={domAnimation}>
    <ToastProvider>
      <div className="ch-root" data-ui="clubhouse">
        <Calendar data={data} {...props} />
      </div>
    </ToastProvider>
  </LazyMotion>
);
// The words on show: the ones before slide out beside them, hidden from assistive tech (motion row 8).
const title = () => [...screen.getByRole('heading', { level: 1 }).querySelectorAll('.ch-swap__body:not([aria-hidden])')].map((w) => w.textContent).join('');
const menuItems = () => screen.getAllByRole('menuitem').map((el) => el.textContent);
const jonahsFiles = { document: { id: 'd1', title: 'Local rules', file_url: '#', file_size: 1000 }, note: null };

describe('Calendar · what each role is given', () => {
  beforeEach(freezeClock);
  afterEach(() => vi.useRealTimers());

  it('60101 Calendar opens on the week of today for a coach and for a player: the title, the count of team events, the zone and the day’s panel', () => {
    const coach = wrap(cal());
    expect(title()).toBe('Oct 11 – 17');
    expect(document.querySelector('.ch-cal-sub')!.textContent).toBe('14 team events this week · Eastern time');
    expect(screen.getByRole('heading', { level: 2, name: '4 team events today' })).toBeTruthy();
    expect(screen.getByText('Needs attention')).toBeTruthy();
    expect(screen.getByText('Checked 2:40 PM')).toBeTruthy();
    expect(screen.getByRole('button', { name: /New event/ })).toBeTruthy();
    coach.unmount();
    wrap(PREVIEW_CALENDAR_PLAYER);
    expect(title()).toBe('Oct 11 – 17');
    // Not the coach's Parent call, which invites no one (D2-8; Decision B: a player sees only meetings they're on).
    expect(document.querySelector('.ch-cal-sub')!.textContent).toBe('13 team events this week · Eastern time');
    // Jonah's 1:1 overlaps the short-game block, so his panel names his attention, not only his replies (wave 7).
    expect(screen.getByRole('region', { name: 'Needs your attention' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: /New event/ })).toBeNull();
  });

  // Owner, 2026-11-11: the desktop week takes the full width and the panel lies under it, so the toolbar says what waits there.
  it('the week’s toolbar says how much needs attention, in the list’s own words, and goes to the list; the other views show it only where their summary is not beside them, and a quiet week has none', async () => {
    const user = userEvent.setup();
    const canvas = document.body.appendChild(Object.assign(document.createElement('div'), { id: 'ch-canvas' }));
    const scrollTo = vi.fn();
    canvas.scrollTo = scrollTo as unknown as typeof canvas.scrollTo;
    try {
      const coach = wrap(cal());
      expect(document.querySelector('.ch-cal-body')!.getAttribute('data-view')).toBe('week');
      const sec = document.querySelector<HTMLElement>('[data-ch-attention]')!;
      expect(within(sec).getByText('Needs attention')).toBeTruthy();
      // The count is everything waiting: the rows shown and the ones the list only counts ("4 more events are waiting").
      const waiting = sec.querySelectorAll('.ch-in__need').length + Number(/(\d+) more/.exec(sec.textContent ?? '')?.[1] ?? 0);
      expect(waiting).toBeGreaterThan(0);
      const btn = screen.getByRole('button', { name: `Needs attention · ${waiting}` });
      expect(btn.className).toContain('ch-btn--ghost');
      expect(btn.closest('.ch-cal-bar')).not.toBeNull();
      // Pressed, the list's heading comes to rest 16px under the top bar (56px where the shell has not said).
      sec.getBoundingClientRect = () => ({ top: 1475, bottom: 1849, left: 0, right: 0, width: 0, height: 374, x: 0, y: 1475, toJSON: () => ({}) });
      await user.click(btn);
      await waitFor(() => expect(scrollTo).toHaveBeenCalledWith(expect.objectContaining({ top: 1475 - 56 - 16 })));
      expect(document.activeElement?.className ?? '').not.toContain('ch-in__need');
      // From the keyboard, focus goes with the page, to the list's first row.
      btn.focus();
      await user.keyboard('{Enter}');
      await waitFor(() => expect(document.activeElement).toBe(sec.querySelector('.ch-in__need')));
      // Day, Month and List keep the panel beside them on a wide canvas, so calendar.css hides it there and shows it where
      // the summary is not beside the view (approved design, 30 Dec 2026).
      const css = readFileSync(join(process.cwd(), 'src/clubhouse/styles/calendar.css'), 'utf8');
      expect(css).toMatch(/\.ch-cal:not\(\[data-view='week'\]\) \.ch-cal-key \{\s*display: none;/);
      expect(css).toMatch(/@container \(max-width: 999\.98px\) \{\s*\.ch-cal\[data-view='month'\] \.ch-cal-key \{\s*display: inline-flex;/);
      expect(css).toMatch(/@container \(max-width: 719\.98px\) \{\s*\.ch-cal\.ch-cal \.ch-cal-key \{\s*display: inline-flex;/);
      coach.unmount();
      // A player's reads as their list does.
      const player = wrap(PREVIEW_CALENDAR_PLAYER);
      const theirs = document.querySelector<HTMLElement>('[data-ch-attention]')!;
      const all = theirs.querySelectorAll('.ch-mt__li').length + Number(/Show (\d+) more/.exec(theirs.textContent ?? '')?.[1] ?? 0);
      expect(all).toBeGreaterThan(0);
      expect(screen.getByRole('button', { name: `Needs your attention · ${all}` })).toBeTruthy();
      player.unmount();
      // Nothing waiting: no button.
      wrap(cal({ events: [] }));
      expect(document.querySelector('.ch-cal-attn')).toBeNull();
    } finally {
      canvas.remove();
    }
  });

  // The full-width week's panel lay under the grid: an opened event's detail was off the screen.
  describe('something open in the full-width week', () => {
    const body = () => document.querySelector<HTMLElement>('.ch-cal-body')!;
    const details = () => screen.getByRole('complementary', { name: 'Details' });
    const summary = () => document.querySelector<HTMLElement>('.ch-in-wrap[data-under]')!;
    const block = (id: string) => document.querySelector<HTMLElement>(`.ch-wk [data-ev-id="${id}"]`)!;

    it('closed, the week is whole: the summary is under it and the Details region is on the page, empty', () => {
      wrap(cal());
      expect(body().hasAttribute('data-open')).toBe(false);
      expect(within(summary()).getByText('Needs attention')).toBeTruthy();
      expect(summary().getAttribute('aria-label')).toBe('This week');
      expect(details().textContent).toBe('');
      expect(details().hasAttribute('data-enter')).toBe(false);
      // In that order: the view and the panel over it, then the summary, in a place of its own under both.
      expect([...body().children].map((c) => (c === details() ? 'details' : 'view'))).toEqual(['view', 'details']);
      expect(body().compareDocumentPosition(summary()) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
      expect(body().contains(summary())).toBe(false);
    });

    it('an event opens in the panel beside the grid, fading in; the summary stays under the grid; closing empties the panel', async () => {
      const user = userEvent.setup();
      wrap(cal());
      await user.click(block('e3'));
      expect(body().hasAttribute('data-open')).toBe(true);
      expect(within(details()).getByRole('heading', { name: 'Range and wedges' })).toBeTruthy();
      expect(details().hasAttribute('data-enter')).toBe(true);
      expect(within(summary()).getByText('Needs attention')).toBeTruthy();
      expect(within(details()).queryByText('Needs attention')).toBeNull();
      // Another event opens in the panel already there.
      await user.click(block('e2'));
      expect(within(details()).getByRole('heading', { name: 'Strength' })).toBeTruthy();
      await user.keyboard('{Escape}');
      // It keeps what it said while it leaves, out of reach, and is empty once it has gone.
      expect(details().hasAttribute('inert')).toBe(true);
      await waitFor(() => expect(body().hasAttribute('data-open')).toBe(false));
      await waitFor(() => expect(within(details()).queryByRole('heading')).toBeNull());
    });

    it('a row of the summary opens beside the grid too, and the list stays where it is', async () => {
      const user = userEvent.setup();
      wrap(cal());
      const rows = summary().querySelectorAll('.ch-in__need').length;
      await user.click(summary().querySelector<HTMLElement>('.ch-in__need')!);
      expect(body().hasAttribute('data-open')).toBe(true);
      expect(details().textContent).not.toBe('');
      expect(summary().querySelectorAll('.ch-in__need')).toHaveLength(rows);
    });

    it('an event the page loads with is simply there: no fade on the first paint, nor when another opens in its place', async () => {
      const user = userEvent.setup();
      wrap(cal(), { initialEvent: 'e3' });
      expect(body().hasAttribute('data-open')).toBe(true);
      expect(details().hasAttribute('data-enter')).toBe(false);
      await user.click(block('e2'));
      expect(details().hasAttribute('data-enter')).toBe(false);
    });

    it('the week narrows as the panel opens: the second click of a double click does not open the block that slid under the pointer', () => {
      wrap(cal());
      fireEvent.click(block('e3'), { detail: 1 });
      expect(within(details()).getByRole('heading', { name: 'Range and wedges' })).toBeTruthy();
      fireEvent.click(block('e2'), { detail: 2 });
      expect(within(details()).getByRole('heading', { name: 'Range and wedges' })).toBeTruthy();
      // A click of its own opens it.
      fireEvent.click(block('e2'), { detail: 1 });
      expect(within(details()).getByRole('heading', { name: 'Strength' })).toBeTruthy();
    });

    it('Day, Month and List are as they were: one panel, with the summary in it', () => {
      for (const view of ['day', 'month', 'agenda'] as const) {
        const page = wrap(cal({ view }));
        expect(body().hasAttribute('data-open')).toBe(false);
        expect(document.querySelector('.ch-in-wrap[data-under]')).toBeNull();
        expect(within(details()).getByText('Needs attention')).toBeTruthy();
        page.unmount();
      }
    });
  });

  // Owner, 2026-11-11: with the week's button the toolbar wrapped its legend onto a second row.
  // Under the grid since the approved Calendar (design A, 30 Dec 2026): it was in the week's pinned head and the toolbar.
  it('the legend is under the Day, Week and Month grids and names what they draw, Travel on the week and month and Busy on the week; List has none', () => {
    const legend = () => document.querySelector<HTMLElement>('.ch-cal-legend')!;
    const items = () => [...legend().querySelectorAll('span')].map((x) => x.textContent);
    const dots = () => [...legend().querySelectorAll('i')].map((x) => x.className);
    const coach = wrap(cal());
    expect(document.querySelectorAll('.ch-cal-legend')).toHaveLength(1);
    expect(legend().parentElement!.className).toBe('ch-cal-foot');
    expect(legend().getAttribute('aria-hidden')).toBe('true');
    expect(items()).toEqual(['Practice', 'Competition', 'Meeting', 'Classes', 'Travel', 'Busy']);
    expect(dots()).toEqual(['ch-dot-practice', 'ch-dot-qualifier', 'ch-dot-meeting', 'ch-dot-class', 'ch-dot-travel', 'ch-dot-busy']);
    expect(document.querySelector('.ch-cal-bar .ch-cal-legend')).toBeNull();
    coach.unmount();
    // Busy time is the coach's alone.
    const player = wrap(PREVIEW_CALENDAR_PLAYER);
    expect(items()).toEqual(['Practice', 'Competition', 'Meeting', 'Classes', 'Travel']);
    player.unmount();
    for (const [view, names] of [
      ['day', ['Practice', 'Competition', 'Meeting', 'Classes']],
      ['month', ['Practice', 'Competition', 'Meeting', 'Travel']],
    ] as const) {
      const page = wrap(cal({ view }));
      expect(document.querySelectorAll('.ch-cal-legend')).toHaveLength(1);
      expect(legend().parentElement!.className).toBe('ch-cal-foot');
      expect(items()).toEqual(names);
      page.unmount();
    }
    // List writes each event's type on its row.
    wrap(cal({ view: 'agenda' }));
    expect(document.querySelector('.ch-cal-legend')).toBeNull();
  });

  it('60801 a player has no planning tools: no New event or N key, no editor from ?new=1, no busy time, people filter, overlap panel, responses, attendance, edit or cancel; a coach has them', async () => {
    const user = userEvent.setup();
    const seeded = { initialNew: true, initialWith: 'jonah', initialEvent: 'e9' };
    const player = wrap(PREVIEW_CALENDAR_PLAYER, seeded);
    expect(screen.queryByRole('button', { name: /New event/ })).toBeNull();
    expect(dialogOpen()).toBe(false);
    await user.keyboard('n');
    expect(dialogOpen()).toBe(false);
    expect(screen.queryByRole('button', { name: /, choose people$/ })).toBeNull();
    // Wave 7: a player sees their own clashes flagged (Jonah's 1:1 and the short-game block), but has no Overlap panel
    // to move or keep them: no Review here, and no Overlaps item under More (below).
    expect(screen.queryAllByRole('button', { name: /schedule overlap/ }).length).toBeGreaterThan(0);
    expect(screen.queryByRole('button', { name: 'Review' })).toBeNull();
    // The panel: their own Accept (Jonah has accepted the briefing, so it reads Accepted), but no responses, attendance,
    // edit, attach or remove.
    expect(document.querySelector('.ch-in__reply')!.textContent).toBe('Accepted');
    expect(screen.queryByText('Responses')).toBeNull();
    for (const name of ['Attendance', 'Edit event', 'Attach']) expect(screen.queryByRole('button', { name })).toBeNull();
    await user.click(screen.getByRole('button', { name: 'More actions' }));
    expect(menuItems()).toEqual(['Copy link']);
    await user.keyboard('{Escape}');
    // The first menu leaves on a short exit; on a loaded runner it was still in the DOM when the next one opened (CI).
    await waitFor(() => expect(screen.queryByRole('menu')).toBeNull());
    await user.click(screen.getByRole('button', { name: 'More' }));
    // Printing is not planning: a player prints their week too, and reads their own practice hours (F-03).
    expect(menuItems()).toEqual(['Your practice hours', 'Subscribe in your calendar app', 'Print week']);
    player.unmount();
    // The same address, for a coach.
    wrap(cal(briefingToday), seeded);
    await screen.findByRole('button', { name: 'Add event' });
    expect(dialogOpen()).toBe(true);
    for (const name of [/New event/, /, choose people$/, 'Attendance', 'Edit event', 'Attach']) expect(screen.getAllByRole('button', { name }).length).toBeGreaterThan(0);
    expect(screen.getByText('Responses')).toBeTruthy();
    expect(screen.getAllByRole('button', { name: /schedule overlap/ }).length).toBeGreaterThan(0);
  });

  it('60807 a player is offered Accept only on an event they are invited to that has not started and is not cancelled', () => {
    // The player's Accept section (Jonah has accepted the briefing, so it reads Accepted there).
    const reply = () => document.querySelector('.ch-in__reply');
    const patched = (id: string, patch: Partial<ChCalEvent>): ChCalendarData => ({ ...PREVIEW_CALENDAR_PLAYER, events: PREVIEW_CALENDAR_PLAYER.events.map((e) => (e.id === id ? { ...e, ...patch } : e)) });
    let view = wrap(PREVIEW_CALENDAR_PLAYER, { initialEvent: 'e9' });
    expect(reply()).not.toBeNull();
    view.unmount();
    view = wrap(patched('e9', { people: [], rsvp: {} }), { initialEvent: 'e9' });
    expect(reply()).toBeNull();
    view.unmount();
    // The 13th has started: Accept is gone, and it says plainly the player didn't accept (owner, 2026-12-03: no line
    // about when replies closed).
    view = wrap(PREVIEW_CALENDAR_PLAYER, { initialEvent: 'e3' });
    expect(screen.queryByRole('button', { name: 'Accept' })).toBeNull();
    expect(reply()!.textContent).toMatch(/^(Not accepted|Accepted)$/);
    view.unmount();
    wrap(patched('e9', { cancelled: true }), { initialEvent: 'e9' });
    expect(reply()).toBeNull();
  });

  it('60804 the calendar-app sheet offers a player only their own schedule link, because the server refuses a team link to anyone but a coach', async () => {
    const user = userEvent.setup();
    a.getCalendarFeeds.mockResolvedValue({ success: true, data: [] });
    const player = wrap(PREVIEW_CALENDAR_PLAYER);
    await openMore(user, /Subscribe in your calendar app/);
    await screen.findByText('My schedule');
    expect(screen.queryByText('Team schedule')).toBeNull();
    expect(screen.getAllByRole('button', { name: 'Create link' })).toHaveLength(1);
    player.unmount();
    wrap(cal());
    await openMore(user, /Subscribe in your calendar app/);
    await screen.findByText('Team schedule');
    expect(screen.getAllByRole('button', { name: 'Create link' })).toHaveLength(2);
  });

  it('61001 the editor says who is busy at the chosen time, and still lets the event go out', async () => {
    const user = userEvent.setup();
    a.createGolfEvent.mockResolvedValue({ success: true });
    wrap(cal(), { initialNew: true, initialWith: 'jonah' });
    await screen.findByRole('button', { name: 'Add event' });
    // A new event opens on Jonah's free time (P006 D3); the coach moves it onto practice, where he is busy.
    expect(screen.queryByText('Jonah is busy at this time.')).toBeNull();
    fireEvent.change(screen.getByLabelText('Start time'), { target: { value: '15:30' } });
    expect(screen.getByText('Jonah is busy at this time.')).toBeTruthy();
    expect(screen.getByText('Busy at this time')).toBeTruthy();
    await user.type(screen.getByRole('textbox', { name: 'Event title' }), '1:1 with Jonah');
    await user.click(screen.getByRole('button', { name: 'Add event' }));
    await waitFor(() => expect(a.createGolfEvent).toHaveBeenCalledTimes(1));
  });

  it('the clash line sits right after the time fields it checks', async () => {
    wrap(cal(), { initialNew: true, initialWith: 'jonah' });
    await screen.findByRole('button', { name: 'Add event' });
    fireEvent.change(screen.getByLabelText('Start time'), { target: { value: '15:30' } });
    const clash = screen.getByText('Jonah is busy at this time.').closest('.ch-verify')!;
    const times = screen.getByLabelText('End time').closest('.ch-ed__row')!;
    expect(times.nextElementSibling).toBe(clash);
    expect(times.compareDocumentPosition(clash) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    // Said once: the clash line moved, it was not copied.
    expect(screen.getAllByText('Jonah is busy at this time.')).toHaveLength(1);
  });

  it('the new-event editor is a full-page phone sheet: its dialog wears the frame class and never rests at medium', async () => {
    wrap(cal(), { initialNew: true });
    await screen.findByRole('button', { name: 'Add event' });
    const dialog = document.querySelector('dialog.ch-ed-sheet');
    expect(dialog).not.toBeNull();
    expect(dialog!.hasAttribute('data-ch-medium')).toBe(false);
    // The note sits in the footer under its own class, so the phone puts it on a line above the two keys.
    expect(dialog!.querySelector('.ch-modal__foot .ch-ed__note')).not.toBeNull();
  });
});

describe('Calendar · moving around', () => {
  beforeEach(freezeClock);
  afterEach(() => vi.useRealTimers());

  it('60302 stepping inside the loaded window moves in place and rewrites the address; stepping past it asks the server for the next window', async () => {
    const user = userEvent.setup();
    const replace = vi.spyOn(window.history, 'replaceState');
    wrap(cal());
    const next = () => user.click(screen.getByRole('button', { name: 'Next week' }));
    await next();
    expect(title()).toBe('Oct 18 – 24');
    expect(replace).toHaveBeenLastCalledWith(null, '', '/golf/dashboard/calendar?date=2026-10-21');
    // The window runs to 25 November: five more weeks stay inside it.
    for (let i = 0; i < 5; i++) await next();
    expect(title()).toBe('Nov 22 – 28');
    expect(router.push).not.toHaveBeenCalled();
    await next();
    expect(router.push).toHaveBeenCalledWith('/golf/dashboard/calendar?date=2026-12-02', { scroll: false });
    // A second tap before that week lands steps on from it (last choice wins), and the page still labels the week it shows.
    await next();
    expect(router.push).toHaveBeenLastCalledWith('/golf/dashboard/calendar?date=2026-12-09', { scroll: false });
    expect(title()).toBe('Nov 22 – 28');
    replace.mockRestore();
  });

  it('CH-6605 CH-6604 another week slides in and another view settles in; the one before leaves the accessibility tree at once', async () => {
    const user = userEvent.setup();
    wrap(cal());
    const leaving = () => [...document.querySelectorAll('.ch-cal-body .ch-swap__body[aria-hidden]')];
    expect(leaving()).toHaveLength(0);
    await user.click(screen.getByRole('button', { name: 'Next week' }));
    // The week before slides out behind the next one (jsdom never finishes the fade).
    expect(leaving()).toHaveLength(1);
    expect(leaving()[0]!.querySelector('.ch-wk')).not.toBeNull();
    await user.click(screen.getByRole('radio', { name: 'Month' }));
    // The week view as a whole now fades out behind the month (the outer swap's leaving copy).
    const outer = leaving().filter((e) => !e.parentElement!.closest('.ch-swap__body[aria-hidden]'));
    expect(outer.some((e) => e.querySelector('.ch-wk'))).toBe(true);
    const live = [...document.querySelectorAll('.ch-cal-body .ch-mo')].filter((e) => !e.closest('.ch-swap__body[aria-hidden]'));
    expect(live).toHaveLength(1);
  });

  it('60303 when the server sends a new view or day, the screen follows it', () => {
    const view = wrap(cal());
    expect(title()).toBe('Oct 11 – 17');
    view.rerender(tree(cal({ view: 'day', anchor: '2026-10-21' })));
    expect(title()).toBe('Wed, October 21');
    view.rerender(tree(cal({ view: 'month', anchor: '2026-11-04' })));
    expect(title()).toBe('November');
  });

  it('CH-6305 60102 an event named in the address opens its panel; one that has left the loaded range says so, and an unknown one opens nothing', () => {
    const view = wrap(cal(), { initialEvent: 'e9' });
    expect(screen.getByRole('heading', { level: 2, name: 'Travel briefing' })).toBeTruthy();
    view.rerender(tree(cal({ events: PREVIEW_CALENDAR.events.filter((e) => e.id !== 'e9') }), { initialEvent: 'e9' }));
    expect(code('CH-6305')!.textContent).toMatch(/This event isn’t in the loaded range anymore/);
    view.unmount();
    wrap(cal(), { initialEvent: 'not-an-event' });
    expect(code('CH-6305')).toBeNull();
    expect(screen.getByRole('heading', { level: 2, name: '4 team events today' })).toBeTruthy();
  });

  it('62001 N opens New event for a coach, T goes to today, the arrows step by the view, Esc closes the panel; none fires while typing, with a dialog open or in the agenda', async () => {
    // N and T are page letters, which listen where the command layer runs (#2874).
    const restore = asCommandDesk();
    onTestFinished(restore);
    const user = userEvent.setup();
    const view = wrap(cal());
    await user.keyboard('{ArrowRight}{ArrowRight}');
    expect(title()).toBe('Oct 25 – 31');
    await user.keyboard('{ArrowLeft}{ArrowLeft}{ArrowLeft}');
    expect(title()).toBe('Oct 4 – 10');
    await user.keyboard('t');
    expect(title()).toBe('Oct 11 – 17');
    // Esc closes the panel of the open event.
    await user.click(screen.getAllByRole('button', { name: /^Travel briefing/ })[0]!);
    expect(screen.getByRole('heading', { level: 2, name: 'Travel briefing' })).toBeTruthy();
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('heading', { level: 2, name: 'Travel briefing' })).toBeNull();
    // Typing in a field is typing: the people search takes a T and the week stays where it was.
    await user.keyboard('{ArrowRight}');
    await user.click(screen.getByRole('button', { name: /, choose people$/ }));
    await user.type(screen.getByRole('searchbox', { name: 'Find a player' }), 'nt');
    expect((screen.getByRole('searchbox', { name: 'Find a player' }) as HTMLInputElement).value).toBe('nt');
    expect(title()).toBe('Oct 18 – 24');
    expect(dialogOpen()).toBe(false);
    await user.click(screen.getByRole('button', { name: 'Done' }));
    // N opens the editor; with it open the arrows do nothing to the week behind it.
    await user.keyboard('n');
    expect(dialogOpen()).toBe(true);
    await user.keyboard('{ArrowRight}');
    expect(title()).toBe('Oct 18 – 24');
    view.unmount();
    // The agenda has no week to step through.
    wrap(cal({ view: 'agenda' }));
    expect(title()).toBe('October');
    await user.keyboard('{ArrowRight}');
    expect(title()).toBe('October');
  });

  it('#2874 N and T do nothing with one-key shortcuts off or where the command layer is off; the arrows still step', async () => {
    const restore = asCommandDesk();
    onTestFinished(() => {
      restore();
      setOneKey(true);
      resetOneKey();
    });
    setOneKey(false);
    const user = userEvent.setup();
    const view = wrap(cal());
    await user.keyboard('{ArrowRight}');
    expect(title()).toBe('Oct 18 – 24');
    await user.keyboard('t');
    expect(title()).toBe('Oct 18 – 24');
    await user.keyboard('n');
    expect(dialogOpen()).toBe(false);
    view.unmount();
    setOneKey(true);
    restore();
    wrap(cal());
    await user.keyboard('n');
    expect(dialogOpen()).toBe(false);
    await user.keyboard('{ArrowRight}t');
    expect(title()).toBe('Oct 18 – 24');
  });

  it('61402 Try again on a page notice has the server read the page again; on a section it reads only that section', async () => {
    const user = userEvent.setup();
    // One part failed: its own notice reads the page again.
    for (const [c, failed] of [
      ['CH-6202', { busyError: true }],
      ['CH-6203', { classesError: true }],
      ['CH-6212', { settingsError: true }],
      ['CH-6204', { rsvpError: true }],
    ] as const) {
      const one = wrap(cal(failed));
      router.refresh.mockClear();
      await user.click(within(code(c) as HTMLElement).getByRole('button', { name: 'Try again' }));
      expect([c, router.refresh.mock.calls.length]).toEqual([c, 1]);
      one.unmount();
    }
    // Several: one Try again, on the page's notice (CH-1209). Replies keep their line in the inspector without a button
    // of their own; the page-wide parts fold into the notice.
    const view = wrap(cal({ busyError: true, classesError: true, settingsError: true, rsvpError: true }));
    expect(within(code('CH-6204') as HTMLElement).queryByRole('button', { name: 'Try again' })).toBeNull();
    expect(screen.getAllByRole('button', { name: 'Try again' })).toHaveLength(1);
    router.refresh.mockClear();
    await user.click(within(code('CH-1209') as HTMLElement).getByRole('button', { name: 'Try again' }));
    expect(router.refresh).toHaveBeenCalledTimes(1);
    view.unmount();
    router.refresh.mockClear();
    // The calendar-app links.
    a.getCalendarFeeds.mockResolvedValueOnce({ success: false, error: 'x' }).mockResolvedValue({ success: true, data: [] });
    const links = wrap(cal());
    await openMore(user, /Subscribe in your calendar app/);
    await expectCode('CH-6206');
    await user.click(within(code('CH-6206') as HTMLElement).getByRole('button', { name: 'Try again' }));
    await screen.findAllByRole('button', { name: 'Create link' });
    expect(a.getCalendarFeeds).toHaveBeenCalledTimes(2);
    links.unmount();
    // An event’s files.
    a.getEventDocuments.mockResolvedValueOnce({ success: false, error: 'x' }).mockResolvedValue({ success: true, data: [] });
    const files = wrap(cal(), { initialEvent: 'e9' });
    await expectCode('CH-6207');
    await user.click(within(code('CH-6207') as HTMLElement).getByRole('button', { name: 'Try again' }));
    await expectCode('CH-6303');
    expect(a.getEventDocuments).toHaveBeenCalledTimes(2);
    files.unmount();
    // Attendance.
    a.getAttendanceReport.mockResolvedValueOnce({ success: false, error: 'x' });
    wrap(cal(briefingToday), { initialEvent: 'e9' });
    await user.click(await screen.findByRole('button', { name: 'Attendance' }));
    await expectCode('CH-6209');
    await user.click(within(code('CH-6209') as HTMLElement).getByRole('button', { name: 'Try again' }));
    await screen.findByRole('button', { name: 'Mark all present' });
    expect(a.getAttendanceReport).toHaveBeenCalledTimes(2);
    // None of the four asked the server to read the whole page again.
    expect(router.refresh).not.toHaveBeenCalled();
  });
});

describe('Calendar · changes that show at once, and changes that are kept', () => {
  beforeEach(freezeClock);
  afterEach(() => vi.useRealTimers());

  it('61301 a player’s accept shows at once, before the server answers, and goes back if it refuses', async () => {
    const user = userEvent.setup();
    let settle: (v: unknown) => void = () => {};
    a.respondToEvent.mockImplementation(() => new Promise((r) => (settle = r)));
    wrap(PREVIEW_CALENDAR_PLAYER, { initialEvent: 'e13' });
    const said = () => document.querySelector('.ch-in__reply')!.textContent;
    await user.click(screen.getByRole('button', { name: 'Accept' }));
    expect(said()).toBe('Accepted');
    await act(async () => settle({ success: false, error: 'nope' }));
    await expectCode('CH-6010');
    expect(screen.getByRole('button', { name: 'Accept' })).toBeTruthy();
  });

  it('61302 removing a file takes it off the list at once with Undo; Undo puts it back and reads the list again; a refused or thrown Undo says so', async () => {
    const user = userEvent.setup();
    a.getEventDocuments.mockResolvedValue({ success: true, data: [jonahsFiles] });
    // In flight the file is already gone, and it comes back if the server refuses.
    let settle: (v: unknown) => void = () => {};
    a.detachDocumentFromEvent.mockImplementation(() => new Promise((r) => (settle = r)));
    const first = wrap(cal(), { initialEvent: 'e9' });
    await user.click(await screen.findByRole('button', { name: 'Remove Local rules' }));
    expect(screen.queryByText('Local rules')).toBeNull();
    await act(async () => settle({ success: false, error: 'nope' }));
    await expectCode('CH-6008');
    expect(screen.getByText('Local rules')).toBeTruthy();
    first.unmount();
    // Landed: Undo attaches it again and the list is read again.
    a.detachDocumentFromEvent.mockResolvedValue({ success: true });
    a.attachDocumentToEvent.mockResolvedValue({ success: true });
    a.getEventDocuments.mockClear();
    const second = wrap(cal(), { initialEvent: 'e9' });
    await user.click(await screen.findByRole('button', { name: 'Remove Local rules' }));
    await user.click(await screen.findByRole('button', { name: 'Undo' }));
    await waitFor(() => expect(a.attachDocumentToEvent).toHaveBeenCalledWith('e9', 'd1', undefined));
    await waitFor(() => expect(a.getEventDocuments).toHaveBeenCalledTimes(2));
    second.unmount();
    // An Undo that throws is not lost: it is reported, and the person is told to attach it again.
    a.attachDocumentToEvent.mockRejectedValue(new Error('connection lost'));
    wrap(cal(), { initialEvent: 'e9' });
    await user.click(await screen.findByRole('button', { name: 'Remove Local rules' }));
    await user.click(await screen.findByRole('button', { name: 'Undo' }));
    await expectCode('CH-6009', /Couldn’t put Local rules back/);
    expect(vi.mocked(chReport)).toHaveBeenCalledWith(expect.any(Error), { surface: 'calendar.files', action: 'calendar.undoDetach', severity: 'low' });
    expect(hapticSpy).toHaveBeenLastCalledWith('error');
  });

  it('60701 removing a file, or undoing that, sends nothing while offline: the file stays and the toast says nothing was changed', async () => {
    const user = userEvent.setup();
    a.getEventDocuments.mockResolvedValue({ success: true, data: [jonahsFiles] });
    a.detachDocumentFromEvent.mockResolvedValue({ success: true });
    const line = vi.spyOn(window.navigator, 'onLine', 'get').mockReturnValue(false);
    try {
      wrap(cal(), { initialEvent: 'e9' });
      await user.click(await screen.findByRole('button', { name: 'Remove Local rules' }));
      await screen.findByText(/Couldn’t remove Local rules: you’re offline/);
      expect(a.detachDocumentFromEvent).not.toHaveBeenCalled();
      expect(screen.getByText('Local rules')).toBeTruthy();
      expect(hapticSpy).toHaveBeenLastCalledWith('warning');
      // Back online the remove lands; gone again, Undo sends nothing.
      line.mockReturnValue(true);
      await user.click(screen.getByRole('button', { name: 'Remove Local rules' }));
      const undo = await screen.findByRole('button', { name: 'Undo' });
      line.mockReturnValue(false);
      await user.click(undo);
      await screen.findByText(/Couldn’t put Local rules back: you’re offline/);
      expect(a.attachDocumentToEvent).not.toHaveBeenCalled();
    } finally {
      line.mockRestore();
    }
  });

  it('61203 attendance that saves in part keeps the marks that did not save, shows the rest as Saved, and offers to save what is left', async () => {
    const user = userEvent.setup();
    a.markAttendance.mockImplementation(async (_event: string, player: string) => (player === 'theo' ? { success: false, error: 'nope' } : { success: true }));
    wrap(cal(briefingToday), { initialEvent: 'e9' });
    await user.click(await screen.findByRole('button', { name: 'Attendance' }));
    await user.click(await screen.findByRole('button', { name: 'Mark all present' }));
    await expectCode('CH-6011');
    expect(screen.getAllByText('Saved')).toHaveLength(5);
    expect(screen.getAllByText('Unsaved')).toHaveLength(1);
    expect(screen.getByRole('button', { name: 'Save attendance · 1' })).toBeTruthy();
  });
});

describe('Calendar · a cancelled event can be restored or deleted, as in production (Fairway EventActionsMenu)', () => {
  const cancelled = () => cal({ events: PREVIEW_CALENDAR.events.map((e) => (e.id === 'e9' ? { ...e, cancelled: true } : e)) });

  it('CH-6016 Restore event sends the event back to confirmed (updateGolfEvent, status only) and re-reads; a failed restore says so', async () => {
    const user = userEvent.setup();
    a.updateGolfEvent.mockResolvedValueOnce({ success: true });
    wrap(cancelled(), { initialEvent: 'e9' });
    await eventMenu(user, 'Restore event');
    await waitFor(() => expect(a.updateGolfEvent).toHaveBeenCalledWith('e9', { status: 'confirmed' }));
    await screen.findByText('Restored · Travel briefing');
    expect(router.refresh).toHaveBeenCalled();
    a.updateGolfEvent.mockImplementation(fail);
    await eventMenu(user, 'Restore event');
    await expectCode('CH-6016', /Couldn’t restore Travel briefing/);
  });

  it('CH-6506 CH-6017 Delete permanently asks first, with the warning haptic when the confirmed delete lands; it deletes, closes the panel and re-reads; a failed delete says so', async () => {
    const user = userEvent.setup();
    a.deleteGolfEventPermanently.mockImplementationOnce(fail);
    wrap(cancelled(), { initialEvent: 'e9' });
    await eventMenu(user, 'Delete permanently');
    await expectCode('CH-6506', /Delete Travel briefing permanently\?.*Every reply and attendance record for it is erased, and this can’t be undone\./);
    expect(a.deleteGolfEventPermanently).not.toHaveBeenCalled();
    hapticSpy.mockClear();
    await user.click(screen.getByRole('button', { name: 'Delete permanently' }));
    expect(hapticSpy).not.toHaveBeenCalledWith('warning');
    await expectCode('CH-6017', /Couldn’t delete Travel briefing/);
    expect(a.deleteGolfEventPermanently).toHaveBeenCalledWith('e9');
    a.deleteGolfEventPermanently.mockResolvedValue({ success: true });
    await user.click(screen.getByRole('button', { name: 'Delete permanently' }));
    await screen.findByText('Deleted · Travel briefing');
    // The confirmed delete lands with the warning, not as the question opened or the key was pressed (Article XX).
    expect(hapticSpy).toHaveBeenCalledWith('warning');
    expect(router.refresh).toHaveBeenCalled();
    await waitFor(() => expect(screen.queryByRole('heading', { name: 'Travel briefing' })).toBeNull());
  });

  it('CH-6506 names the trip that stays behind (HUB-C03); with no trip, or when that read fails, it says what it says today', async () => {
    const user = userEvent.setup();
    a.getItineraryForEvent.mockResolvedValue({ success: true, data: { id: 't1', event_name: 'Seahawk', destination: 'Wilmington' } });
    const view = wrap(cancelled(), { initialEvent: 'e9' });
    await eventMenu(user, 'Delete permanently');
    await expectCode('CH-6506', /is erased, and this can’t be undone\.The trip “Seahawk” stays on Travel without its calendar event\. Check who’s on it\./);
    view.unmount();
    a.getItineraryForEvent.mockResolvedValue({ success: false, error: 'timeout' });
    wrap(cancelled(), { initialEvent: 'e9' });
    await eventMenu(user, 'Delete permanently');
    await expectCode('CH-6506', /is erased, and this can’t be undone\.(?!The trip)/);
  });

  describe('a practice: what its plan and scores mean for the delete (PRAC-C11)', () => {
    const cancelledPractice = () => cal({ events: PREVIEW_CALENDAR.events.map((e) => (e.id === 'e10' ? { ...e, cancelled: true } : e)) });
    const ask = async (user: User) => {
      wrap(cancelledPractice(), { initialEvent: 'e10' });
      await eventMenu(user, 'Delete permanently');
    };
    const question = () => within(code('CH-6506') as HTMLElement);

    it('CH-6506 a plan is named, and Delete waits for that answer', async () => {
      const user = userEvent.setup();
      let answer: (v: unknown) => void = () => {};
      a.readPracticeOnEvent.mockReturnValue(new Promise((r) => (answer = r)));
      await ask(user);
      expect((question().getByRole('button', { name: 'Checking…' }) as HTMLButtonElement).disabled).toBe(true);
      expect((question().getByRole('button', { name: 'Keep it' }) as HTMLButtonElement).disabled).toBe(false);
      await act(async () => answer({ success: true, plans: 1, scores: 0 }));
      await expectCode('CH-6506', /Every reply and attendance record for it, and its practice plan, is erased, and this can’t be undone\./);
      expect(a.readPracticeOnEvent).toHaveBeenCalledWith('e10');
      expect((question().getByRole('button', { name: 'Delete permanently' }) as HTMLButtonElement).disabled).toBe(false);
    });

    it('CH-6506 players’ scores keep it: it says how many, and offers no delete', async () => {
      const user = userEvent.setup();
      a.readPracticeOnEvent.mockResolvedValue({ success: true, plans: 1, scores: 12 });
      await ask(user);
      await expectCode('CH-6506', /Keep Course prep · 9 holes\?.*Its plan has 12 drill scores from players, so this practice can’t be deleted\. It stays cancelled on the calendar\./);
      expect(question().queryByRole('button', { name: 'Delete permanently' })).toBeNull();
      expect(question().getByRole('button', { name: 'Keep it' })).toBeTruthy();
      expect(a.deleteGolfEventPermanently).not.toHaveBeenCalled();
    });

    it('CH-6506 when the check fails it says so and tries again; a practice with no plan reads as it does today', async () => {
      const user = userEvent.setup();
      a.readPracticeOnEvent.mockResolvedValueOnce({ success: false, error: 'Couldn’t check this practice for a plan or scores. Try again.' });
      await ask(user);
      await expectCode('CH-6506', /Couldn’t check this practice for a plan or scores\./);
      expect(question().queryByRole('button', { name: 'Delete permanently' })).toBeNull();
      a.readPracticeOnEvent.mockResolvedValue({ success: true, plans: 0, scores: 0 });
      await user.click(question().getByRole('button', { name: 'Try again' }));
      await question().findByRole('button', { name: 'Delete permanently' });
      expect(code('CH-6506')!.textContent).toMatch(/permanently\?Every reply and attendance record for it is erased, and this can’t be undone\./);
      expect(a.readPracticeOnEvent).toHaveBeenCalledTimes(2);
    });

    it('CH-6501 cancelling the rest of a practice series says its plans go too', async () => {
      const user = userEvent.setup();
      wrap(cal({ events: PREVIEW_CALENDAR.events.map((e) => (e.id === 'e10' ? { ...e, seriesId: 's1' } : e)) }), { initialEvent: 'e10' });
      await eventMenu(user, 'Cancel event');
      expect(code('CH-6501')!.textContent).not.toMatch(/Plans on those practices/);
      await user.click(screen.getByRole('radio', { name: 'All upcoming' }));
      await expectCode('CH-6501', /Plans on those practices are deleted too\. Practices with players’ scores can’t be\./);
    });
  });

  it('a live event offers neither, and a player never gets them (the server refuses a player too)', async () => {
    const user = userEvent.setup();
    wrap(cal(), { initialEvent: 'e9' });
    await user.click(await screen.findByRole('button', { name: 'More actions' }));
    expect(screen.queryByRole('menuitem', { name: 'Restore event' })).toBeNull();
    expect(screen.queryByRole('menuitem', { name: 'Delete permanently' })).toBeNull();
    cleanup();
    wrap(cal({ ...cancelled(), role: 'player', viewerPlayerId: PREVIEW_CALENDAR.people[0]!.id }), { initialEvent: 'e9' });
    await user.click(await screen.findByRole('button', { name: 'More actions' }));
    expect(screen.queryByRole('menuitem', { name: 'Restore event' })).toBeNull();
    expect(screen.queryByRole('menuitem', { name: 'Delete permanently' })).toBeNull();
  });
});

describe('Calendar · this file', () => {
  it('62401 every catalog row of kinds 0 to 5 that is not marked preview is named by a test here (or in the practice hours tests), and so is every Bridge ID this page proves', () => {
    const root = process.cwd();
    const read = (file: string) => readFileSync(join(root, file), 'utf8');
    // Practice hours (F-03) is proved in its own files, under the page's own folder and its server action. Its stand-in
    // while it loads (CH-6480) is proved in hours-skeleton.test.
    const own = [
      'src/clubhouse/__tests__/calendar.test.tsx',
      'src/clubhouse/__tests__/practice-hours.test.tsx',
      'src/clubhouse/__tests__/hours-skeleton.test.tsx',
      'src/app/golf/actions/__tests__/hours.test.ts',
      // Copy a week (CAL-3) is proved in its own file (CH-6025).
      'src/clubhouse/__tests__/calendar-copy-week.test.tsx',
      // An event that changed while its form was open is proved beside the other two-people cases (CH-6026).
      'src/clubhouse/__tests__/calendar-audit.test.tsx',
      // Linking a trip to the tournament on its days is proved beside the other trip cases (CH-6062).
      'src/clubhouse/__tests__/calendar-trips.test.tsx',
    ]
      .map(read)
      .join('\n');
    const rows = [...read('docs/clubhouse/catalog/calendar.md').matchAll(/^\|\s*(CH-6[0-5]\d\d)\s*\|.*$/gm)]
      .filter((m) => !/\|\s*preview\s*\|\s*$/.test(m[0].trim()) && !/retired/i.test(m[0]))
      .map((m) => m[1]!);
    // A floor, so an unreadable catalog can't pass by finding nothing.
    expect(rows.length).toBeGreaterThanOrEqual(44);
    expect(rows.filter((c) => !own.includes(c))).toEqual([]);
    // Every hand contract the registry marks implemented is named in a test title of one of the files it lists.
    const bridge = JSON.parse(read('config/clubhouse/bridge-contracts.json')) as Array<{ id: number; page: string; chCode?: string; status: string; tests?: string[] }>;
    const titles = (file: string) => read(file).split('\n').filter((l) => /^\s*(it|describe|test)(\.each\(.*\))?\(/.test(l) || /^\s*(it|test)\(`/.test(l));
    const unnamed = bridge.filter((r) => r.page === 'P006' && !r.chCode && r.status === 'implemented').filter((r) => !(r.tests ?? []).some((f) => titles(f).some((l) => l.includes(String(r.id)))));
    expect(unnamed.map((r) => r.id)).toEqual([]);
  });
});

describe('Calendar · attendees peek (P003-C1)', () => {
  it('the coach’s attendee rows peek at each player; nothing new is read for it', async () => {
    wrap(cal(), { initialEvent: 'e9' });
    await waitFor(() => expect(document.querySelectorAll('.ch-in__person').length).toBeGreaterThan(0));
    const rows = [...document.querySelectorAll('.ch-in__person')];
    expect(rows.every((r) => r.parentElement?.classList.contains('ch-peek-target'))).toBe(true);
  });
});

describe('Calendar · a player’s own week (wave 7)', () => {
  // The preview's day: Wednesday 14 October, 2:40 PM Eastern.
  beforeEach(freezeClock);
  afterEach(() => vi.useRealTimers());

  it('Decision B, the preview as the loader builds it: no meeting the player isn’t on, and no teammate’s reply or place', () => {
    const payload = JSON.stringify(PREVIEW_CALENDAR_PLAYER);
    expect(payload).not.toMatch(/Parent call|Natarajan family/);
    for (const e of PREVIEW_CALENDAR_PLAYER.events) {
      expect(e.people.every((p) => p === 'jonah'), e.id).toBe(true);
      expect(Object.keys(e.rsvp).every((p) => p === 'jonah'), e.id).toBe(true);
    }
    expect(PREVIEW_CALENDAR_PLAYER.events.some((e) => e.id === 'e5')).toBe(true);
  });

  it('item 15: the player’s own class is titled without their own name; a coach still sees whose it is', () => {
    const player = wrap(PREVIEW_CALENDAR_PLAYER);
    expect(screen.getAllByText('ECON 101').length).toBeGreaterThan(0);
    expect(screen.queryByText(/Jonah\s· ECON 101/)).toBeNull();
    player.unmount();
    wrap(cal());
    expect(screen.getAllByText(/Jonah\s· ECON 101/).length).toBeGreaterThan(0);
  });

  it('item 4: a player is told their own clash, with Message coach, and is never offered the coach’s move or keep', async () => {
    const user = userEvent.setup();
    wrap(PREVIEW_CALENDAR_PLAYER);
    // The day's panel lists it under their attention, and opens the event, not an Overlap panel.
    const sec = screen.getByRole('region', { name: 'Needs your attention' });
    // What it overlaps, and when the two begin to. The hours are in the event it opens (below).
    const row = within(sec).getByRole('button', { name: /^1:1 with Jonah\s*Overlaps Short-game block, Wed 4:45 PM$/ });
    await user.click(row);
    await screen.findByRole('heading', { name: '1:1 with Jonah' });
    const warn = document.querySelector('.ch-cal-warn') as HTMLElement | null;
    expect(warn!.textContent).toMatch(/Schedule overlap.*Overlaps Short-game block 4:45–5:00 PM\./);
    expect(within(warn!).getByRole('link', { name: 'Message coach' }).getAttribute('href')).toBe('/golf/dashboard/messages');
    expect(screen.queryByRole('button', { name: 'Review' })).toBeNull();
  });

  describe('on the phone', () => {
    const real = window.matchMedia;
    beforeEach(() => {
      window.matchMedia = ((q: string) => ({ ...real(q), matches: q === '(max-width: 820px), (max-height: 500px) and (pointer: coarse)' })) as typeof window.matchMedia;
    });
    afterEach(() => {
      window.matchMedia = real;
    });

    it('item 2: an event still to accept is marked: an Accept badge, “to accept” in its label, and an amber dot on its day', async () => {
      const user = userEvent.setup();
      wrap(PREVIEW_CALENDAR_PLAYER);
      const strip = screen.getByRole('list', { name: 'This week' });
      const sat = within(strip).getByRole('button', { name: /^S 17, Sat 17/ });
      expect(sat.getAttribute('aria-label')).toMatch(/, to accept$/);
      expect(sat.querySelector('.is-reply')).not.toBeNull();
      const wed = within(strip).getByRole('button', { name: /^W 14, Wed 14/ });
      expect(wed.getAttribute('aria-label')).not.toMatch(/accept/);
      expect(wed.querySelector('.is-reply')).toBeNull();
      // The player's own class, on the phone, without their own name.
      expect(screen.getByRole('button', { name: /^ECON 101, / })).toBeTruthy();
      await user.click(sat);
      const row = screen.getByRole('button', { name: /^Round review, .*to accept/ });
      expect(within(row).getByText('Accept')).toBeTruthy();
      // An older answer (a maybe, here) is not asked for again on the row, and shows no Maybe mark either.
      const nine = screen.getByRole('button', { name: /^Recovery nine/ });
      expect(within(nine).queryByText('Accept')).toBeNull();
      expect(within(nine).queryByText('Maybe')).toBeNull();
    });

    it('an overlap is said in words under the row, naming what it overlaps, never a bare mark', () => {
      wrap(PREVIEW_CALENDAR_PLAYER);
      const row = screen.getByRole('button', { name: /^1:1 with Jonah, .*, overlaps Short-game block/ });
      expect(row.querySelector('.ch-calm-ev__clash')!.textContent).toBe('Overlaps Short-game block');
      // The line is in the row's text column, under the place; nothing stands alone at the row's end.
      expect(row.querySelector('.ch-calm-ev__b .ch-calm-ev__clash')).not.toBeNull();
      expect(row.querySelector('.ch-calm-ev__w')).toBeNull();
      // A row that overlaps nothing says nothing.
      expect(screen.getByRole('button', { name: /^Putting ladder/ }).querySelector('.ch-calm-ev__clash')).toBeNull();
    });

    it('a coach’s strip and rows never carry a player’s reply mark', () => {
      wrap(cal());
      expect(document.querySelector('.ch-wks .is-reply')).toBeNull();
      expect(screen.queryByText('Accept')).toBeNull();
    });
  });
});

describe('Calendar · change marks (P-14)', () => {
  beforeEach(freezeClock);
  afterEach(() => vi.useRealTimers());

  it('CH-6023 a stored mark the loader cannot read is reported once, and its event still loads with a bare Changed badge', async () => {
    const at = '2026-10-14T18:14:00.000Z';
    const good = { v: 1, id: '6f1c2a90-aaaa-4bbb-8ccc-000000000001', first_at: at, at, by: 'c1', by_names: ['Maya Reyes'], fields: ['start_time'], from: { start_time: '2026-10-14T19:00:00Z', end_time: '2026-10-14T20:30:00Z', all_day: false, location: 'Range', title: 'Event e3', event_type: 'practice', cancelled: false } };
    serve({
      ...healthy(),
      golf_events: { data: [eventRow('e1', { change: { v: 2, id: 'x', at } }), eventRow('e2', { change: { v: 3, id: 'y', at } }), eventRow('e3', { change: good }), eventRow('e4', { change: null })] },
    });
    const data = await load();
    expect(data.events.filter((e) => e.type !== 'busy').map((e) => e.id)).toEqual(['e1', 'e2', 'e3', 'e4']);
    expect(data.events.find((e) => e.id === 'e1')?.change).toMatchObject({ partial: true, badge: 'Changed', panelLine1: 'Changed' });
    expect(data.events.find((e) => e.id === 'e3')?.change).toMatchObject({ partial: false, badge: 'Moved', was: { time: '3:00 PM' }, byMe: true });
    expect(data.events.find((e) => e.id === 'e4')?.change).toBeNull();
    const reports = logServer.mock.calls.filter((c) => c[1] === 'changeMark');
    expect(reports).toHaveLength(1);
    expect(String((reports[0]![2] as Error).message)).toMatch(/^CH-6023: 2 change mark/);
  });

  it('a player is never shown "By you", and the device\'s seen marks come through with the data', async () => {
    const at = '2026-10-14T18:14:00.000Z';
    const mark = { v: 1, id: '6f1c2a90-aaaa-4bbb-8ccc-000000000001', first_at: at, at, by: 'c1', by_names: ['Maya Reyes'], fields: ['start_time'], from: { start_time: '2026-10-14T19:00:00Z', end_time: '2026-10-14T20:30:00Z', all_day: false, location: 'Range', title: 'Event e1', event_type: 'practice', cancelled: false } };
    serve({ ...healthy(), golf_events: { data: [eventRow('e1', { change: mark })] } });
    const data = await load({ ...asPlayer('p2'), marks: [['6f1c2a90', 's']] });
    expect(data.events[0]!.change).toMatchObject({ byMe: false, panelLine2: 'By Coach Reyes · 2:14 PM' });
    expect(data.marks).toEqual([['6f1c2a90', 's']]);
  });
});

/**
 * P-5 (tournaments from the calendar): every calendar code the tournament section, the four tournament actions and the
 * round guard can show. Each refusal the RPCs raise maps to one catalog number and one string; the section's own states
 * are rendered. The editor flow end to end (save, toast, focus) is calendar-tournament-section.test.tsx.
 */
describe('P-5 tournaments from the calendar', () => {
  const p5 = async () => ({
    refusals: await import('../screens/tournaments/fields/refusals'),
    model: await import('../screens/tournaments/fields/rounds-model'),
    section: await import('../screens/calendar/editor-tournament'),
    fields: await import('../screens/tournaments/fields/TournamentFields'),
  });
  const course = { id: '00000000-0000-4000-8000-0000000000c1', label: 'Pinehurst No. 2', teeId: null, teeLine: null };
  const noWrites = { courses: vi.fn(async () => []), tees: vi.fn(async () => []) } as never;
  const inMotion = (ui: ReactElement) => render(<LazyMotion features={domAnimation}>{ui}</LazyMotion>);

  it('CH-6040: a tournament set up from the editor toasts its name with Open to the desk, and no Undo', async () => {
    const { section } = await p5();
    expect(section.tournamentSavedToast('Pinehurst Invitational', 'tour-1')).toEqual({ code: 'CH-6040', title: 'Pinehurst Invitational is set up in Tournaments', action: 'Open', href: '/golf/dashboard/tournaments/tour-1' });
  });

  it.each([
    ['already_tracked', {}, 'CH-6048', 'This event is already set up in Tournaments.'],
    ['event_not_found', {}, 'CH-6049', 'This event was deleted or moved to another team.'],
    ['round_started', { round: 2 }, 'CH-6050', 'R2 is under way, so it can’t be changed.'],
    ['round_has_scores', { round: 2 }, 'CH-6051', 'R2 has scores, so it can’t be cancelled.'],
    ['qualifier_not_found', {}, 'CH-6052', 'That qualifier was deleted. Pick another or choose None.'],
    ['trip_not_found', {}, 'CH-6053', 'That trip is already linked to another event. Pick another or choose None.'],
    ['round_fields_locked', { name: 'Pinehurst Invitational' }, 'CH-6054', 'This event is part of Pinehurst Invitational. Its type, name and course can’t be changed from the calendar. Its day, times and notes are changed with Edit round.'],
    ['language', {}, 'CH-6063', 'This has language GolfHelm doesn’t accept. Change it, then try again.'],
    ['not_coach', {}, 'CH-6055', 'Only coaches on this team can set up tournaments.'],
    ['failed', { save: 'create' }, 'CH-6056', 'Couldn’t set up the tournament. Nothing was saved.'],
    ['qualifier_linked', {}, 'CH-6057', 'That qualifier already counts toward another event. Pick another or choose None.'],
    ['round_order', { round: 2, after: 3, save: 'cancel' }, 'CH-6058', 'R2 can’t come back where it was: R3 is now before it. Move R3 first, then restore R2.'],
    ['entries_unavailable', {}, 'CH-6059', 'The lineup can’t be saved from here yet. Save without it.'],
    ['failed', { round: 2, save: 'round' }, 'CH-6060', 'Couldn’t save R2. Nothing was changed.'],
    ['failed', { name: 'Pinehurst Invitational', save: 'cancel' }, 'CH-6061', 'Couldn’t change Pinehurst Invitational. Nothing was changed.'],
    ['round_count', {}, 'CH-6142', 'A tournament has up to 6 rounds.'],
    ['round_order', { round: 2, before: 1 }, 'CH-6143', 'Rounds go in order. R2 can’t start before R1.'],
    ['bad_name', {}, 'CH-6147', 'Add a name for the tournament, up to 120 characters.'],
    ['event_is_series', {}, 'CH-6148', 'A repeating event can’t become a tournament. Make a new event for it.'],
    ['event_cancelled', {}, 'CH-6149', 'A cancelled event can’t become a tournament. Restore it first.'],
    ['stale', {}, 'CH-6241', 'This tournament changed since you opened it. Reload to see the latest.'],
  ] as const)('refusal %s %o is %s', async (refusal, ctx, code, text) => {
    const { refusals } = await p5();
    expect(refusals.refusalNotice(refusal, ctx)).toEqual({ code, text });
  });

  it('every refusal the actions can return has a catalogued code', async () => {
    const { refusals } = await p5();
    const catalog = readFileSync(join(process.cwd(), 'docs/clubhouse/catalog/calendar.md'), 'utf8');
    for (const code of Object.values(refusals.REFUSAL_CODE).filter((c) => c.startsWith('CH-6'))) expect(catalog).toContain(`| ${code} |`);
  });

  it('CH-6140, CH-6141, CH-6142, CH-6145, CH-6146, CH-6147: the section validates before it saves', async () => {
    const { model } = await p5();
    const s = (over: Partial<import('../screens/tournaments/fields/rounds-model').ChTourState> = {}) => ({ ...model.initialTourState('2026-11-05', '2026-11-07'), name: 'Pinehurst Invitational', course, ...over });
    expect(model.validate(s())).toEqual({});
    expect(model.validate(s({ course: null })).course?.code).toBe('CH-6140');
    expect(model.validate(s({ lastDay: '2026-11-04' })).days?.code).toBe('CH-6141');
    expect(model.validate({ ...model.initialTourState('2026-11-01', '2026-11-07'), name: 'Long', course }).rounds?.code).toBe('CH-6142');
    expect(model.validate(s({ counting: 'custom', play: 3, count: 4 })).counting?.code).toBe('CH-6145');
    expect(model.validate(s({ resultsUrl: 'http://golfstat.com' })).resultsUrl?.code).toBe('CH-6146');
    expect(model.validate(s({ name: ' ' })).name?.code).toBe('CH-6147');
  });

  it('CH-6148, CH-6149: a repeating or cancelled tournament event cannot turn Track on, and says why', async () => {
    const { model, section } = await p5();
    const props = { track: false, onTrack: vi.fn(), legacy: true, state: model.initialTourState('2026-11-05'), onChange: vi.fn(), errors: {}, showErrors: false, timezone: 'America/New_York', courseWrites: noWrites, announce: vi.fn() };
    const { rerender } = inMotion(<section.TournamentSection {...props} block="series" />);
    expect(screen.getByRole('switch', { name: 'Track in Tournaments' })).toHaveProperty('disabled', true);
    expect(document.querySelector('[data-ch-code="CH-6148"]')?.textContent).toBe(section.TRACK_HINT.series);
    rerender(
      <LazyMotion features={domAnimation}>
        <section.TournamentSection {...props} block="cancelled" />
      </LazyMotion>,
    );
    expect(document.querySelector('[data-ch-code="CH-6149"]')?.textContent).toBe(section.TRACK_HINT.cancelled);
    expect(document.querySelector('[data-ch-code="CH-6640"]')).not.toBeNull();
  });

  it('CH-6144: Track on for a round of a removed tournament points to Set up from calendar', async () => {
    const { model, section } = await p5();
    inMotion(<section.TournamentSection track onTrack={vi.fn()} legacy={false} block={null} state={{ ...model.initialTourState('2026-11-05'), course }} onChange={vi.fn()} errors={{}} showErrors={false} timezone="America/New_York" courseWrites={noWrites} announce={vi.fn()} orphan={{ round: 2 }} />);
    const note = document.querySelector('[data-ch-code="CH-6144"]');
    expect(note?.textContent).toMatch(/^This was R2 of a tournament that was removed\./);
    expect(within(note as HTMLElement).getByRole('link', { name: 'Open Set up from calendar' }).getAttribute('href')).toBe('/golf/dashboard/tournaments');
  });

  it('CH-6340: the course picker with no match offers the typed words as the course name', async () => {
    const { CoursePicker } = await import('../screens/qualifiers/CoursePicker');
    const onPickLoose = vi.fn();
    const writes = { courses: vi.fn(async () => []), tees: vi.fn(async () => []) } as never;
    inMotion(<CoursePicker round={1} title="Course" onClose={vi.fn()} onPick={vi.fn()} writes={writes} allowTyped onPickLoose={onPickLoose} />);
    const picker = await screen.findByRole('dialog', { name: 'Course' });
    fireEvent.change(within(picker).getByRole('searchbox', { name: 'Search courses' }), { target: { value: 'Southern Pines' } });
    await waitFor(() => expect(picker.querySelector('[data-ch-code="CH-6340"]')).not.toBeNull(), { timeout: 2000 });
    fireEvent.click(within(picker).getByRole('button', { name: 'Use “Southern Pines” as the course name' }));
    expect(onPickLoose).toHaveBeenCalledWith(1, expect.objectContaining({ courseId: null, courseName: 'Southern Pines' }));
  });

  it('CH-6041: a round moved from round mode says where it went, or that it has no tee time', async () => {
    const { roundSavedToast } = await import('../screens/calendar/editor-round');
    expect(roundSavedToast({ label: 'R2', date: '2026-11-06', tee: '08:30', moved: true, teeTimesShifted: 0 })).toEqual({ code: 'CH-6041', title: 'R2 moved to Fri, Nov 6, 8:30 AM' });
    expect(roundSavedToast({ label: 'R2', date: '2026-11-06', tee: null, moved: true, teeTimesShifted: 0 })).toEqual({ code: 'CH-6041', title: 'R2 has no tee time now' });
  });

  it('CH-6240: round mode for a round whose tournament didn’t load says so and keeps only its time', async () => {
    const { RoundEditor } = await import('../screens/calendar/editor-round');
    const base = PREVIEW_CALENDAR.events.find((e) => e.type === 'tournament' && !e.allDay)!;
    inMotion(
      <ToastProvider>
        <RoundEditor event={{ ...base, roundRefFailed: true, round: undefined }} onClose={vi.fn()} onSaved={vi.fn()} people={PREVIEW_CALENDAR.people} timezone="America/New_York" />
      </ToastProvider>,
    );
    const dlg = await screen.findByRole('dialog', { name: 'Edit round' });
    expect(dlg.querySelector('[data-ch-code="CH-6240"]')?.textContent).toBe('The tournament for this round didn’t load. You can still change its time.');
    expect(within(dlg).queryByRole('radiogroup', { name: 'Start' })).toBeNull();
  });

  it('CH-6042, CH-6043, CH-6044: cancelling a round or the tournament toasts with Undo; restoring says it is back', async () => {
    const { cancelToast } = await import('../screens/calendar/cancel-round');
    const r = { roundNo: 2, name: 'Pinehurst Invitational' };
    expect(cancelToast('round', r, false)).toEqual({ code: 'CH-6042', title: 'R2 is cancelled' });
    expect(cancelToast('tournament', r, false)).toEqual({ code: 'CH-6043', title: 'Pinehurst Invitational is cancelled' });
    expect(cancelToast('round', r, true)).toEqual({ code: 'CH-6044', title: 'R2 is back on the calendar' });
  });

  it('CH-6540, CH-6541: the cancel confirm asks about the round, and switches to the whole tournament', async () => {
    const { CancelRoundDialog } = await import('../screens/calendar/cancel-round');
    const base = PREVIEW_CALENDAR.events.find((e) => e.type === 'tournament' && !e.allDay)!;
    const round = { tournamentId: 't1', name: 'Pinehurst Invitational', roundNo: 2, roundsCount: 3, version: 4, status: 'upcoming' as const, startType: 'tee_times' as const, lockedAt: null, lineup: 'none' as const, tournamentCancelled: false };
    const onConfirm = vi.fn();
    inMotion(<CancelRoundDialog event={{ ...base, round }} onClose={vi.fn()} onConfirm={onConfirm} />);
    const dlg = await screen.findByRole('dialog', { name: 'Cancel R2 of Pinehurst Invitational?' });
    expect(dlg.getAttribute('data-ch-code') ?? dlg.querySelector('[data-ch-code]')?.getAttribute('data-ch-code')).toBe('CH-6540');
    fireEvent.click(within(dlg).getByRole('button', { name: 'Cancel the whole tournament instead' }));
    const t2 = await screen.findByRole('dialog', { name: 'Cancel Pinehurst Invitational?' });
    expect(document.querySelector('[data-ch-code="CH-6541"]')).not.toBeNull();
    fireEvent.click(within(t2).getByRole('button', { name: 'Cancel tournament' }));
    expect(onConfirm).toHaveBeenCalledWith('tournament', null);
  });

  it('CH-6841: a longer range says the new round count once, politely', async () => {
    const { model, fields } = await p5();
    const announce = vi.fn();
    const onChange = vi.fn();
    inMotion(<fields.TournamentFields state={{ ...model.initialTourState('2026-11-05', '2026-11-06'), course }} onChange={onChange} errors={{}} showErrors={false} timezone="America/New_York" courseWrites={noWrites} announce={announce} />);
    const last = screen.getByRole('combobox', { name: 'Last day' });
    fireEvent.change(last, { target: { value: '2026-11-07' } });
    fireEvent.blur(last);
    await waitFor(() => expect(announce).toHaveBeenCalledWith('3 rounds, Thursday, November 5 to Saturday, November 7.'));
    expect(onChange.mock.calls.at(-1)?.[0].rounds).toHaveLength(3);
  });
});

describe('Calendar · Publish shows the event at once (F-0029)', () => {
  it('the editor closes and the new event is on the calendar before the server answers', async () => {
    const user = userEvent.setup();
    let release: (v: { success: boolean; data?: unknown }) => void = () => {};
    a.createGolfEvent.mockImplementation(() => new Promise((r) => (release = r)));
    wrap(cal(), { initialNew: true });
    await user.type(await screen.findByRole('textbox', { name: 'Event title' }), 'Short game');
    await user.click(screen.getByRole('button', { name: 'Add event' }));
    await waitFor(() => expect(document.querySelector('dialog[open]')).toBeNull());
    expect(screen.getAllByRole('button', { name: /^Short game/ }).length).toBeGreaterThan(0);
    release({ success: true, data: { id: 'e-new' } });
    await waitFor(() => expect(router.refresh).toHaveBeenCalled());
  });

  it('a failed publish takes the block back and reopens the editor with everything as typed', async () => {
    const user = userEvent.setup();
    let release: (v: { success: boolean; error?: string }) => void = () => {};
    a.createGolfEvent.mockImplementation(() => new Promise((r) => (release = r)));
    wrap(cal(), { initialNew: true });
    await user.type(await screen.findByRole('textbox', { name: 'Event title' }), 'Short game');
    await user.click(screen.getByRole('button', { name: 'Add event' }));
    await waitFor(() => expect(document.querySelector('dialog[open]')).toBeNull());
    release({ success: false, error: 'nope' });
    await expectCode('CH-6001', /Couldn’t add Short game/);
    expect(screen.queryAllByRole('button', { name: /^Short game/ })).toHaveLength(0);
    expect(document.querySelector('dialog[open]')).not.toBeNull();
    expect((screen.getByRole('textbox', { name: 'Event title' }) as HTMLInputElement).value).toBe('Short game');
  });
});

describe('Calendar · a practice whose plan didn’t load (GAP-S-28)', () => {
  beforeEach(freezeClock);
  afterEach(() => vi.useRealTimers());

  it('CH-6290 the loader flags a failed plan read on each practice; a missing plan table only leaves the row out', async () => {
    serve({ ...healthy(), golf_practice_plans: { error: { code: 'XX000', message: 'boom' } } });
    let d = await load();
    expect(d.plansError).toBe(true);
    const practices = d.events.filter((e) => e.type === 'practice');
    expect(practices.length).toBeGreaterThan(0);
    expect(practices.every((e) => e.planFailed === true && e.plan === undefined)).toBe(true);
    serve({ ...healthy(), 'rpc:golf_practice_plan_player_live': { error: { code: 'XX000', message: 'boom' } } });
    expect((await load(asPlayer('p2'))).plansError).toBe(true);
    serve({ ...healthy(), golf_practice_plans: { error: { code: 'PGRST205', message: 'Could not find the table' } } });
    d = await load();
    expect(d.plansError).toBe(false);
    expect(d.events.some((e) => e.planFailed || e.plan)).toBe(false);
    serve(healthy());
    d = await load();
    expect(d.plansError).toBe(false);
    expect(d.events.find((e) => e.type === 'practice')?.plan).toEqual({ state: 'none' });
  });

  it('CH-6290 the event sheet says the plan didn’t load where the plan shows, with Try again, never Build plan', async () => {
    wrap(cal({ plansError: true, events: PREVIEW_CALENDAR.events.map((e) => (e.id === 'e3' ? { ...e, plan: undefined, planFailed: true as const } : e)) }), { initialEvent: 'e3' });
    await expectCode('CH-6290', /The practice plan didn’t load/);
    expect(within(code('CH-6290') as HTMLElement).getByRole('button', { name: 'Try again' })).toBeTruthy();
    expect(screen.queryByRole('link', { name: 'Build plan' })).toBeNull();
  });
});
