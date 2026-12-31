import { LazyMotion, domAnimation } from 'motion/react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * Calendar audit 2026-12-03, the screens:
 * - F4: a late start keeps its length only to 11:59 PM, so Publish sends a time the server takes.
 * - F13: the coach's own blocked time counts in the editor's check, in the overlap list and in open times.
 * - F22: the phone List shows a range whose events are all past, as the desktop list does.
 * - F23: one occurrence of a series edited on its own says it repeats.
 * - F24: `?new=1` with a date opens the editor on that day, on the phone too.
 * - F25: `?event=<id>` for an event the viewer can't open says so.
 */

vi.mock('../../../lib/haptics', () => ({ haptic: vi.fn() }));
vi.mock('../../../lib/track', () => ({ chReport: vi.fn(), chTrail: vi.fn(), chTagSession: vi.fn() }));
const router = vi.hoisted(() => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn() }));
vi.mock('next/navigation', () => ({
  useRouter: () => router,
  redirect: (to: string) => {
    throw new Error(`redirect:${to}`);
  },
}));
vi.mock('../../../lib/track-server', () => ({ chLogServer: vi.fn() }));
vi.mock('@/lib/auth/session', () => ({ getGolfSessionProfile: vi.fn() }));
vi.mock('../../../routes/team', () => ({ resolveClubhouseTeam: vi.fn() }));
const a = vi.hoisted(() => ({
  ok: vi.fn(),
  createGolfEvent: vi.fn(),
  getEventDocuments: vi.fn(),
  getCalendarFeeds: vi.fn(),
  getAttendanceReport: vi.fn(),
  getDocuments: vi.fn(),
}));
vi.mock('@/app/golf/actions/calendar-events', () => ({ createGolfEvent: a.createGolfEvent, updateGolfEvent: a.ok, deleteGolfEvent: a.ok, respondToEvent: a.ok }));
vi.mock('@/app/golf/actions/calendar-blocked-time', () => ({ addCoachBlockedTime: a.ok, deleteCoachBlockedTime: a.ok }));
vi.mock('@/app/golf/actions/recurring-events', () => ({ createRecurringEvent: a.ok, deleteRecurringEvent: a.ok, editRecurringEvent: a.ok }));
vi.mock('@/app/golf/actions/calendar-feeds', () => ({ getCalendarFeeds: a.getCalendarFeeds, createCalendarFeed: a.ok, regenerateCalendarFeed: a.ok, deleteCalendarFeed: a.ok }));
vi.mock('@/app/golf/actions/event-documents', () => ({ getEventDocuments: a.getEventDocuments, attachDocumentToEvent: a.ok, detachDocumentFromEvent: a.ok }));
vi.mock('@/app/golf/actions/documents', () => ({ getDocuments: a.getDocuments }));
vi.mock('@/app/golf/actions/attendance', () => ({ getAttendanceReport: a.getAttendanceReport, markAttendance: a.ok }));
vi.mock('@/app/golf/actions/travel', () => ({ getItineraryForEvent: () => Promise.resolve({ success: true, data: null }) }));

import type { ChCalendarData } from '../../../data/calendar';
import { Calendar } from '../Calendar';
import { COACH_WHO, findOverlaps, openTimes, type ChCalEvent } from '../model';
import { ToastProvider } from '../../../ui/Toast';
import { PREVIEW_CALENDAR } from '../../../preview/fixtures-calendar';
import '../../../__tests__/dialog-polyfill';

const PHONE_Q = '(max-width: 820px), (max-height: 500px) and (pointer: coarse)';
const realMatch = window.matchMedia;
function asPhone() {
  window.matchMedia = ((q: string) => ({ ...realMatch(q), matches: q === PHONE_Q })) as typeof window.matchMedia;
}

function wrap(data: ChCalendarData, props: { initialEvent?: string; initialNew?: boolean; frozen?: boolean } = {}) {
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
const ev = (o: Partial<ChCalEvent>): ChCalEvent => ({
  id: 'x',
  type: 'practice',
  title: 'Practice',
  date: '2026-10-14',
  start: 15,
  end: 17,
  allDay: false,
  location: null,
  notes: null,
  recurring: null,
  people: [],
  rsvp: {},
  owner: null,
  busyOnly: false,
  instructor: null,
  pattern: null,
  canEdit: true,
  cancelled: false,
  seriesId: null,
  startIso: '2026-10-14T19:00:00Z',
  span: null,
  rsvpRequired: false,
  ...o,
});
const cal = (events: ChCalEvent[], over: Partial<ChCalendarData> = {}): ChCalendarData => ({ ...PREVIEW_CALENDAR, events, ...over });

beforeEach(() => {
  for (const f of Object.values(a)) f.mockReset();
  a.ok.mockResolvedValue({ success: true });
  a.createGolfEvent.mockResolvedValue({ success: true, data: { id: 'new' } });
  a.getEventDocuments.mockResolvedValue({ success: true, data: [] });
  a.getCalendarFeeds.mockResolvedValue({ success: true, data: [] });
  a.getAttendanceReport.mockResolvedValue({ success: true, data: { attendance: [] } });
});
afterEach(() => {
  window.matchMedia = realMatch;
});

describe('F4 · a late start never ends past 11:59 PM', () => {
  it('a 10:30 PM start keeps its length only to 11:59 PM, and Publish sends 23:59', async () => {
    const user = userEvent.setup();
    wrap(cal([]), { initialNew: true });
    await user.type(screen.getByRole('textbox', { name: 'Event title' }), 'Night putting');
    fireEvent.change(screen.getByLabelText('Start time'), { target: { value: '22:30' } });
    expect((screen.getByLabelText('End time') as HTMLInputElement).value).toBe('11:59 PM');
    expect(screen.getByLabelText('End time').getAttribute('aria-invalid')).not.toBe('true');
    await user.click(screen.getByRole('button', { name: 'Add event' }));
    await waitFor(() => expect(a.createGolfEvent).toHaveBeenCalled());
    expect(a.createGolfEvent.mock.calls[0]![0]).toMatchObject({ startTime: '22:30', endTime: '23:59' });
  });

});

describe('F13 · the coach’s blocked time counts', () => {
  const block = ev({ id: 'blk', type: 'busy', title: 'Recruiting call', start: 9, end: 10, busyOnly: true });

  it('the model reports an event over blocked time, and open times leave it out', () => {
    const practice = ev({ id: 'pr', start: 9.5, end: 11 });
    const found = findOverlaps([practice, block]);
    expect(found).toEqual([expect.objectContaining({ eventId: 'pr', withId: 'blk', who: COACH_WHO, from: 9.5, to: 10 })]);
    // Blocked time is never itself an event that overlaps something.
    expect(found.some((o) => o.eventId === 'blk')).toBe(false);
    for (const [s, e] of openTimes([block], [], '2026-10-14', 1, undefined, 9)) expect(s >= 10 || e <= 9).toBe(true);
  });

  it('an all-day block covers the whole day', () => {
    const away = ev({ id: 'away', type: 'busy', title: 'Away', start: null, end: null, allDay: true, busyOnly: true });
    expect(findOverlaps([ev({ id: 'pr', start: 15, end: 17 }), away])).toEqual([expect.objectContaining({ eventId: 'pr', withId: 'away', who: COACH_WHO, from: 15, to: 17 })]);
    expect(openTimes([away], [], '2026-10-14', 1)).toEqual([]);
  });

  it('the editor says an event overlaps the coach’s blocked time', () => {
    wrap(cal([block]), { initialNew: true });
    fireEvent.change(screen.getByLabelText('Start time'), { target: { value: '09:00' } });
    expect(screen.getByText(/This overlaps your blocked time, Recruiting call/)).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Start time'), { target: { value: '13:00' } });
    expect(screen.queryByText(/This overlaps your blocked time/)).toBeNull();
  });
});

describe('F22 · the phone List with only past events', () => {
  it('lists them instead of saying the range is empty', () => {
    asPhone();
    wrap(cal([ev({ id: 'old', title: 'Old qualifier', type: 'qualifier', date: '2026-10-12', startIso: '2026-10-12T19:00:00Z' })], { view: 'agenda' }), { frozen: true });
    expect(screen.queryByText('Nothing on the calendar in this range')).toBeNull();
    // #2854: a "No events coming up" card, then the past events already open (not one "Show N earlier days" button).
    expect(document.querySelector('.ch-ag')).toBeTruthy();
    expect(screen.getByText('No events coming up')).toBeTruthy();
    expect(screen.getByText('Old qualifier')).toBeTruthy();
    expect(screen.getByRole('button', { name: /Hide earlier days/ })).toBeTruthy();
  });

  it('a range with an event today or later keeps its earlier days folded and has no card', () => {
    asPhone();
    wrap(
      cal(
        [
          ev({ id: 'old', title: 'Old qualifier', type: 'qualifier', date: '2026-10-12', startIso: '2026-10-12T19:00:00Z' }),
          ev({ id: 'new', title: 'Range work', date: '2026-10-16', startIso: '2026-10-16T19:00:00Z' }),
        ],
        { view: 'agenda', today: '2026-10-14' },
      ),
      { frozen: true },
    );
    expect(screen.queryByText('No events coming up')).toBeNull();
    expect(screen.queryByText('Old qualifier')).toBeNull();
    expect(screen.getByRole('button', { name: /Show 1 earlier day/ })).toBeTruthy();
  });
  it('says no events are coming up under the folded earlier days, instead of a blank page', () => {
    asPhone();
    wrap(cal([ev({ id: 'old', title: 'Old qualifier', type: 'qualifier', date: '2026-10-12', startIso: '2026-10-12T19:00:00Z' })], { view: 'agenda' }), { frozen: true });
    expect(screen.getByText('No events coming up')).toBeTruthy();
  });
});

describe('F23 · one occurrence of a series edited on its own', () => {
  it('the review says it repeats, editing this event', async () => {
    const user = userEvent.setup();
    wrap(cal([ev({ id: 'occ', title: 'Range work', seriesId: 'root', recurring: null })]), { initialEvent: 'occ' });
    await user.click(await screen.findByRole('button', { name: 'Edit event' }));
    expect(screen.getByText('Repeats (editing this event)')).toBeTruthy();
    expect(screen.queryByText('Does not repeat')).toBeNull();
  });
});

describe('F24 · ?new=1 on the phone opens on the day being viewed', () => {
  it('the new event’s date is the viewed day, not today', () => {
    asPhone();
    wrap(cal([], { anchor: '2026-10-20' }), { initialNew: true });
    // The phone's fields are buttons; the review line says the day.
    expect(document.querySelector('.ch-rcpt')?.textContent).toContain('Tue, Oct 20');
  });
});

describe('F25 · ?event= for an event the viewer can’t open', () => {
  it('says the event isn’t available', async () => {
    wrap(cal([], { eventUnavailable: true }), { initialEvent: '11111111-2222-4333-8444-555555555555' });
    expect(await screen.findByText('This event isn’t available')).toBeTruthy();
  });

  it('says nothing when the event is there', async () => {
    wrap(cal([ev({ id: 'here' })], { eventUnavailable: false }), { initialEvent: 'here' });
    await screen.findByRole('button', { name: 'Edit event' });
    expect(screen.queryByText('This event isn’t available')).toBeNull();
  });
});
