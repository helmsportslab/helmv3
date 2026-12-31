import { LazyMotion, domAnimation } from 'motion/react';
import { act, cleanup, fireEvent, render, within, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

const haptic = vi.hoisted(() => vi.fn());
vi.mock('../../../lib/haptics', () => ({ haptic }));
vi.mock('../../../lib/track', () => ({ chReport: vi.fn(), chTrail: vi.fn(), chTagSession: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn() }), redirect: vi.fn() }));
vi.mock('../../../lib/track-server', () => ({ chLogServer: vi.fn() }));
vi.mock('@/lib/auth/session', () => ({ getGolfSessionProfile: vi.fn() }));
vi.mock('../../../routes/team', () => ({ resolveClubhouseTeam: vi.fn() }));
const ok = vi.hoisted(() => vi.fn(() => Promise.resolve({ success: true, data: [] })));
const respond = vi.hoisted(() => vi.fn());
vi.mock('@/app/golf/actions/calendar-events', () => ({ createGolfEvent: ok, updateGolfEvent: ok, deleteGolfEvent: ok, respondToEvent: respond }));
vi.mock('@/app/golf/actions/calendar-blocked-time', () => ({ addCoachBlockedTime: ok, deleteCoachBlockedTime: ok }));
vi.mock('@/app/golf/actions/recurring-events', () => ({ createRecurringEvent: ok, deleteRecurringEvent: ok, editRecurringEvent: ok }));
vi.mock('@/app/golf/actions/calendar-feeds', () => ({ getCalendarFeeds: ok, createCalendarFeed: ok, regenerateCalendarFeed: ok, deleteCalendarFeed: ok }));
vi.mock('@/app/golf/actions/event-documents', () => ({ getEventDocuments: ok, attachDocumentToEvent: ok, detachDocumentFromEvent: ok }));
vi.mock('@/app/golf/actions/documents', () => ({ getDocuments: ok }));
vi.mock('@/app/golf/actions/attendance', () => ({ getAttendanceReport: ok, markAttendance: ok }));
vi.mock('@/app/golf/actions/travel', () => ({ getItineraryForEvent: () => Promise.resolve({ success: true, data: null }) }));

import type { ChCalendarData } from '../../../data/calendar';
import type { ChCalEvent } from '../model';
import { Calendar } from '../Calendar';
import { ToastProvider } from '../../../ui/Toast';
import { PREVIEW_CALENDAR_PLAYER } from '../../../preview/fixtures-calendar';
import '../../../__tests__/dialog-polyfill';

afterEach(() => {
  cleanup();
  respond.mockReset();
  haptic.mockClear();
});

const TZ = 'America/New_York';
const DAY = '2026-12-03';
const ev = (over: Partial<ChCalEvent> = {}): ChCalEvent => ({
  id: 'meet',
  type: 'meeting',
  title: 'Team meeting',
  date: DAY,
  start: 15.5,
  end: 17,
  allDay: false,
  location: 'Practice green',
  notes: 'Wedges inside 60 yards, then the up-and-down ladder.',
  recurring: null,
  people: ['jonah'],
  rsvp: {},
  rsvpRequired: true,
  owner: null,
  busyOnly: false,
  instructor: null,
  pattern: null,
  canEdit: false,
  cancelled: false,
  seriesId: null,
  // 3:30 PM Eastern on 3 December.
  startIso: '2026-12-03T20:30:00Z',
  span: null,
  ...over,
});

const page = (data: ChCalendarData) => (
  <LazyMotion features={domAnimation}>
    <ToastProvider>
      <div className="ch-root" data-ui="clubhouse">
        <Calendar frozen data={data} initialEvent="meet" />
      </div>
    </ToastProvider>
  </LazyMotion>
);

const data = (e: ChCalEvent): ChCalendarData => ({ ...PREVIEW_CALENDAR_PLAYER, today: DAY, nowHour: 9, anchor: DAY, view: 'day', range: { from: '2026-11-29', to: '2026-12-12' }, timezone: TZ, events: [e] });

/** A server answer the test settles by hand, so the moment before it lands can be read. */
function deferred<T>() {
  let settle!: (v: T) => void;
  const promise = new Promise<T>((res) => (settle = res));
  return { promise, settle };
}
const reply = (c: HTMLElement) => c.querySelector('.ch-in__reply') as HTMLElement;

/**
 * Wiring check (2026-12-30): Accept is replaced by the word Accepted, so the focus that was on it went to the page and a
 * keyboard or screen reader user lost their place. And the panel kept the answer it opened with when the server's changed.
 */
describe('the reply keeps its place and follows the server', () => {
  it('focus moves from Accept to Accepted, and back to Accept when the server refuses', async () => {
    const answer = deferred<{ success: boolean; error?: string }>();
    respond.mockReturnValue(answer.promise);
    const { container } = render(page(data(ev())));
    const accept = within(reply(container)).getByRole('button', { name: 'Accept' });
    accept.focus();
    fireEvent.click(accept);
    expect(document.activeElement).toBe(reply(container).querySelector('.ch-in__said'));
    await act(async () => answer.settle({ success: false, error: 'It can’t be accepted now.' }));
    expect(document.activeElement).toBe(within(reply(container)).getByRole('button', { name: 'Accept' }));
  });

  it('a refusal that lands after the player moved on leaves their focus alone', async () => {
    const answer = deferred<{ success: boolean; error?: string }>();
    respond.mockReturnValue(answer.promise);
    const { container } = render(page(data(ev())));
    const accept = within(reply(container)).getByRole('button', { name: 'Accept' });
    accept.focus();
    fireEvent.click(accept);
    const elsewhere = within(container).getAllByRole('button', { name: 'More actions' })[0]!;
    elsewhere.focus();
    await act(async () => answer.settle({ success: false, error: 'no' }));
    expect(within(reply(container)).getByRole('button', { name: 'Accept' })).toBeTruthy();
    expect(document.activeElement).toBe(elsewhere);
  });

  it('a tap that never focused the button moves no focus', async () => {
    respond.mockResolvedValue({ success: true });
    const { container } = render(page(data(ev())));
    const before = document.activeElement;
    await act(async () => void fireEvent.click(within(reply(container)).getByRole('button', { name: 'Accept' })));
    expect(reply(container).textContent).toBe('Accepted');
    expect(document.activeElement).toBe(before);
  });

  it('a double tap writes once', async () => {
    const answer = deferred<{ success: boolean }>();
    respond.mockReturnValue(answer.promise);
    const { container } = render(page(data(ev())));
    const accept = within(reply(container)).getByRole('button', { name: 'Accept' });
    act(() => (accept.click(), accept.click()));
    await act(async () => answer.settle({ success: true }));
    expect(respond).toHaveBeenCalledTimes(1);
    expect(reply(container).textContent).toBe('Accepted');
  });

  it('accepted on another device while the panel is open: it reads Accepted; asked again, Accept is back', () => {
    const { container, rerender } = render(page(data(ev())));
    rerender(page(data(ev({ rsvp: { jonah: 'accepted' } }))));
    expect(reply(container).textContent).toBe('Accepted');
    rerender(page(data(ev({ rsvp: { jonah: 'pending' } }))));
    expect(within(reply(container)).getByRole('button', { name: 'Accept' })).toBeTruthy();
  });
});

describe('Copy link', () => {
  // With the day in it, the page trusted the day: a moved event opened its old day, and one that was gone said nothing.
  it('names the event and leaves its day to the page', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
    const { container } = render(page(data(ev())));
    const more = within(container.querySelector('.ch-in-wrap') as HTMLElement).getByRole('button', { name: 'More actions' });
    fireEvent.pointerDown(more, { button: 0, pointerType: 'mouse' });
    fireEvent.click(more);
    await act(async () => void fireEvent.click(await screen.findByRole('menuitem', { name: /Copy link/ })));
    expect(writeText).toHaveBeenCalledWith(expect.stringMatching(/\/golf\/dashboard\/calendar\?event=[^&]+$/));
  });
});
