import { LazyMotion, domAnimation } from 'motion/react';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/** Calendar swap audit (spec §8): write paths that changed data the coach didn't touch. Mocks as in calendar.test.tsx. */

const hapticSpy = vi.hoisted(() => vi.fn());
vi.mock('../lib/haptics', () => ({ haptic: hapticSpy }));
vi.mock('../lib/track', () => ({ chReport: vi.fn(), chTrail: vi.fn(), chTagSession: vi.fn() }));
const router = vi.hoisted(() => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn() }));
vi.mock('next/navigation', () => ({
  useRouter: () => router,
  redirect: (to: string) => {
    throw new Error(`redirect:${to}`);
  },
}));
// The server side: the loader's reads (a table-level fake), what it logs, who is signed in, which team they work in,
// and whether the Clubhouse is on for them.
const logServer = vi.hoisted(() => vi.fn());
vi.mock('../lib/track-server', () => ({ chLogServer: logServer }));
const tables = vi.hoisted(() => ({ current: {} as import('./supabase-fake').ChFakeTables }));
vi.mock('@/lib/supabase/server', async () => (await import('./supabase-fake')).fakeServer(tables));
vi.mock('@/lib/auth/session', () => ({ getGolfSessionProfile: vi.fn() }));
vi.mock('../routes/team', () => ({ resolveClubhouseTeam: vi.fn() }));
const gate = vi.hoisted(() => ({ on: true }));
vi.mock('@/clubhouse/gate', () => ({ isClubhouseFor: (role: string | null) => gate.on && (role === 'coach' || role === 'player') }));
const a = vi.hoisted(() => ({
  createGolfEvent: vi.fn(),
  updateGolfEvent: vi.fn(),
  deleteGolfEvent: vi.fn(),
  respondToEvent: vi.fn(),
  addCoachBlockedTime: vi.fn(),
  deleteCoachBlockedTime: vi.fn(),
  createRecurringEvent: vi.fn(),
  deleteRecurringEvent: vi.fn(),
  editRecurringEvent: vi.fn(),
  getCalendarFeeds: vi.fn(),
  createCalendarFeed: vi.fn(),
  updateCoachBlockedTime: vi.fn(),
  getEventDocuments: vi.fn(),
  attachDocumentToEvent: vi.fn(),
  detachDocumentFromEvent: vi.fn(),
  getDocuments: vi.fn(),
  getAttendanceReport: vi.fn(),
  markAttendance: vi.fn(),
}));
vi.mock('@/app/golf/actions/calendar-events', () => ({
  createGolfEvent: a.createGolfEvent,
  updateGolfEvent: a.updateGolfEvent,
  deleteGolfEvent: a.deleteGolfEvent,
  respondToEvent: a.respondToEvent,
}));
vi.mock('@/app/golf/actions/calendar-blocked-time', () => ({
  addCoachBlockedTime: a.addCoachBlockedTime,
  updateCoachBlockedTime: a.updateCoachBlockedTime,
  deleteCoachBlockedTime: a.deleteCoachBlockedTime,
}));
vi.mock('@/app/golf/actions/recurring-events', () => ({ createRecurringEvent: a.createRecurringEvent, deleteRecurringEvent: a.deleteRecurringEvent, editRecurringEvent: a.editRecurringEvent }));
vi.mock('@/app/golf/actions/calendar-feeds', () => ({ getCalendarFeeds: a.getCalendarFeeds, createCalendarFeed: a.createCalendarFeed }));
vi.mock('@/app/golf/actions/event-documents', () => ({ getEventDocuments: a.getEventDocuments, attachDocumentToEvent: a.attachDocumentToEvent, detachDocumentFromEvent: a.detachDocumentFromEvent }));
vi.mock('@/app/golf/actions/documents', () => ({ getDocuments: a.getDocuments }));
vi.mock('@/app/golf/actions/attendance', () => ({ getAttendanceReport: a.getAttendanceReport, markAttendance: a.markAttendance }));
// The linked trip on an open event (LinkedTrip): none, unless a case says otherwise.
vi.mock('@/app/golf/actions/travel', () => ({ getItineraryForEvent: () => Promise.resolve({ success: true, data: null }) }));

import { loadCalendar, type ChCalendarData } from '../data/calendar';
import { busyFor, findOverlaps, openTimes, type ChCalEvent } from '../screens/calendar/model';
import { Calendar } from '../screens/calendar/Calendar';
import { ToastProvider } from '../ui/Toast';
import { PREVIEW_CALENDAR } from '../preview/fixtures-calendar';
import './dialog-polyfill';

function wrap(data: ChCalendarData, initialEvent?: string) {
  return render(
    <LazyMotion features={domAnimation}>
      <ToastProvider>
        <div className="ch-root" data-ui="clubhouse">
          <Calendar data={data} initialEvent={initialEvent} />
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
  // These cases cover an event that asks for replies; the off case sets it false.
  rsvpRequired: true,
  ...o,
});
const cal = (events: ChCalEvent[], over: Partial<ChCalendarData> = {}): ChCalendarData => ({ ...PREVIEW_CALENDAR, events, ...over });
const ok = () => Promise.resolve({ success: true });
const retitle = async (user: ReturnType<typeof userEvent.setup>, title: string) => {
  const box = await screen.findByRole('textbox', { name: 'Event title' });
  await user.clear(box);
  await user.type(box, title);
};

beforeEach(() => {
  for (const f of Object.values(a)) f.mockReset();
  a.getEventDocuments.mockResolvedValue({ success: true, data: [] });
  a.getCalendarFeeds.mockResolvedValue({ success: true, data: [] });
  a.getAttendanceReport.mockResolvedValue({ success: true, data: { attendance: [] } });
  a.updateGolfEvent.mockImplementation(ok);
  a.editRecurringEvent.mockImplementation(ok);
});

describe('Calendar · swap audit §8 edits', () => {
  // The loader repeats a multi-day all-day event on each day it covers, each entry carrying the whole span.
  const tour = (['2026-10-16', '2026-10-17', '2026-10-18'] as const).map((d) =>
    ev({ id: 'tour', type: 'tournament', title: 'Fall Invitational', date: d, start: null, end: null, allDay: true, span: { from: '2026-10-16', to: '2026-10-18' }, startIso: '2026-10-16T00:00:00+00:00' }),
  );

  // C-17: updateGolfEvent used to swallow a failed invitation write, so the coach saw a clean "Saved" for players who
  // were never invited. It now answers `data.invitationsError`, and the editor says so instead of a plain "Saved".
  it('C-17 an edit that saved without its new invitations says so, and does not toast a plain "Saved"', async () => {
    const user = userEvent.setup();
    a.updateGolfEvent.mockResolvedValue({ success: true, data: { invitationsError: "The changes were saved, but the new invitations didn't go out." } });
    wrap(cal(tour), 'tour');
    await user.click(await screen.findByRole('button', { name: 'Edit event' }));
    await retitle(user, 'Fall Invitational (final)');
    await user.click(screen.getByRole('button', { name: 'Save changes' }));
    await waitFor(() => expect(a.updateGolfEvent).toHaveBeenCalledTimes(1));
    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toMatch(/Saved · Fall Invitational \(final\) · invitations didn’t go out/);
    expect(alert.textContent).toMatch(/new invitations didn't go out/);
    expect(screen.queryByText(/^Saved · Fall Invitational \(final\)$/)).toBeNull();
  });

  it('C-17 a clean edit still toasts a plain "Saved"', async () => {
    const user = userEvent.setup();
    wrap(cal(tour), 'tour');
    await user.click(await screen.findByRole('button', { name: 'Edit event' }));
    await retitle(user, 'Fall Invitational (final)');
    await user.click(screen.getByRole('button', { name: 'Save changes' }));
    await screen.findByText('Saved · Fall Invitational (final)');
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('CAL-06 a title-only edit of a three-day tournament keeps all three days', async () => {
    const user = userEvent.setup();
    wrap(cal(tour), 'tour');
    await user.click(await screen.findByRole('button', { name: 'Edit event' }));
    await retitle(user, 'Fall Invitational (final)');
    await user.click(screen.getByRole('button', { name: 'Save changes' }));
    await waitFor(() => expect(a.updateGolfEvent).toHaveBeenCalled());
    expect(a.updateGolfEvent.mock.calls[0]![1]).toMatchObject({ title: 'Fall Invitational (final)', allDay: true, startDate: '2026-10-16', endDate: '2026-10-18' });
  });

  it('CAL-06 moving a multi-day event moves its whole span', async () => {
    const user = userEvent.setup();
    a.createGolfEvent.mockImplementation(ok);
    wrap(cal(tour), 'tour');
    await user.click(await screen.findByRole('button', { name: 'Edit event' }));
    fireEvent.change(screen.getByLabelText('Date'), { target: { value: '2026-10-23' } });
    await user.click(screen.getByRole('button', { name: 'Save changes' }));
    await waitFor(() => expect(a.updateGolfEvent).toHaveBeenCalled());
    expect(a.updateGolfEvent.mock.calls[0]![1]).toMatchObject({ startDate: '2026-10-23', endDate: '2026-10-25' });
  });

  it('CAL-06 Duplicate of a multi-day event publishes the same number of days', async () => {
    const user = userEvent.setup();
    a.createGolfEvent.mockImplementation(ok);
    wrap(cal(tour), 'tour');
    await user.click(await screen.findByRole('button', { name: 'More actions' }));
    await user.click(await screen.findByRole('menuitem', { name: 'Duplicate' }));
    await user.click(await screen.findByRole('button', { name: 'Add event' }));
    await waitFor(() => expect(a.createGolfEvent).toHaveBeenCalled());
    expect(a.createGolfEvent.mock.calls[0]![0]).toMatchObject({ allDay: true, startDate: '2026-10-16', endDate: '2026-10-18' });
  });

  it('CAL-06 an overnight event (10 PM to past midnight) can be retitled: no "24:00" end is sent, the stored end is kept', async () => {
    const user = userEvent.setup();
    wrap(cal([ev({ id: 'bus', type: 'travel', title: 'Night bus', start: 22, end: 24 })]), 'bus');
    await user.click(await screen.findByRole('button', { name: 'Edit event' }));
    await retitle(user, 'Night bus to Pinehurst');
    await user.click(screen.getByRole('button', { name: 'Save changes' }));
    await waitFor(() => expect(a.updateGolfEvent).toHaveBeenCalled());
    const sent = a.updateGolfEvent.mock.calls[0]![1] as Record<string, unknown>;
    expect(sent).toMatchObject({ title: 'Night bus to Pinehurst', startDate: '2026-10-14', startTime: '22:00' });
    expect(sent.endTime).toBeUndefined();
    expect(sent.endDate).toBeUndefined();
  });

  it('CAL-06 moving an overnight event to another day asks for an end time instead of keeping the old end', async () => {
    const user = userEvent.setup();
    wrap(cal([ev({ id: 'bus', type: 'travel', title: 'Night bus', start: 22, end: 24 })]), 'bus');
    await user.click(await screen.findByRole('button', { name: 'Edit event' }));
    fireEvent.change(screen.getByLabelText('Date'), { target: { value: '2026-10-21' } });
    await user.click(screen.getByRole('button', { name: 'Save changes' }));
    expect(await screen.findByText(/ran past midnight\. Pick an end time/)).toBeTruthy();
    expect(a.updateGolfEvent).not.toHaveBeenCalled();
    fireEvent.change(screen.getByLabelText('End time'), { target: { value: '23:45' } });
    await user.click(screen.getByRole('button', { name: 'Save changes' }));
    await waitFor(() => expect(a.updateGolfEvent).toHaveBeenCalled());
    expect(a.updateGolfEvent.mock.calls[0]![1]).toMatchObject({ startDate: '2026-10-21', endDate: '2026-10-21', startTime: '22:00', endTime: '23:45' });
  });

  it('CAL-21 a title-only series edit leaves every occurrence’s own notes and place alone', async () => {
    const user = userEvent.setup();
    wrap(cal([ev({ id: 'rp', title: 'Range work', seriesId: 'rp', recurring: 'Weekly on Wed' })]), 'rp');
    await user.click(await screen.findByRole('button', { name: 'Edit event' }));
    await retitle(user, 'Range and wedges');
    await user.click(screen.getByRole('radio', { name: 'All upcoming' }));
    await user.click(screen.getByRole('button', { name: 'Save changes' }));
    await waitFor(() => expect(a.editRecurringEvent).toHaveBeenCalled());
    const updates = (a.editRecurringEvent.mock.calls[0]![0] as { updates: Record<string, unknown> }).updates;
    expect(updates.title).toBe('Range and wedges');
    expect('description' in updates).toBe(false);
    expect('location' in updates).toBe(false);
  });

  it('CAL-20 a series edit can clear notes and place, and cannot flip All day for the series', async () => {
    const user = userEvent.setup();
    wrap(cal([ev({ id: 'rp', title: 'Range work', seriesId: 'rp', recurring: 'Weekly on Wed', location: 'Range', notes: 'Bring wedges' })]), 'rp');
    await user.click(await screen.findByRole('button', { name: 'Edit event' }));
    await user.click(screen.getByRole('radio', { name: 'All upcoming' }));
    expect((screen.getByRole('checkbox', { name: 'All day' }) as HTMLInputElement).disabled).toBe(true);
    await user.clear(screen.getByPlaceholderText("What to bring, what you’ll work on"));
    await user.clear(screen.getByPlaceholderText('Practice green, Finley GC'));
    await user.click(screen.getByRole('button', { name: 'Save changes' }));
    await waitFor(() => expect(a.editRecurringEvent).toHaveBeenCalled());
    expect(a.editRecurringEvent.mock.calls[0]![0]).toMatchObject({ scope: 'all', updates: { description: '', location: '' } });
  });
});

describe('60807 Calendar · RSVP off unless the coach turns it on (owner, 2026-10-08)', () => {
  // A week ahead of the real clock: an ended event steps back and takes no replies (P006, 2026-10-15), so a fixed date
  // turned this suite red the day after it.
  const ahead = new Date(Date.now() + 7 * 86_400_000).toISOString().slice(0, 10);
  // Its stored start is on the same day: the reply locks at that instant, as the server does.
  const off = (o: Partial<ChCalEvent> = {}) => ev({ id: 'np', title: 'Range work', date: ahead, startIso: `${ahead}T19:00:00Z`, people: ['theo', 'sofia'], rsvp: { theo: 'accepted' }, rsvpRequired: false, ...o });

  it('the coach’s detail lists who is invited with no reply counts or badges, and Needs attention never asks for replies', async () => {
    wrap(cal([off()]), 'np');
    await screen.findByRole('heading', { name: 'Range work' });
    expect(screen.getByText('Invited')).toBeTruthy();
    expect(screen.getByText('2 players')).toBeTruthy();
    expect(screen.queryByText('Responses')).toBeNull();
    expect(screen.queryByText('Going')).toBeNull();
    expect(screen.queryByText('No reply')).toBeNull();
    expect(screen.queryByText(/replies pending|reply pending/)).toBeNull();
  });

  it('a player invited to it gets no reply control', async () => {
    wrap(cal([off()], { role: 'player', viewerPlayerId: 'sofia' }), 'np');
    await within(screen.getByRole('complementary', { name: 'Details' })).findByRole('heading', { name: 'Range work' });
    // Nowhere on the page: not in the event, and not on the card for a player's next event.
    expect(screen.queryByRole('button', { name: /^Accept/ })).toBeNull();
    expect(screen.queryByText('Your reply')).toBeNull();
    expect(screen.queryByText('Coach is waiting on you')).toBeNull();
  });

  it('the same event with RSVP on shows the responses and Accept', async () => {
    const view = wrap(cal([off({ rsvpRequired: true })]), 'np');
    await screen.findByText('Responses');
    view.unmount();
    wrap(cal([off({ rsvpRequired: true })], { role: 'player', viewerPlayerId: 'sofia' }), 'np');
    expect(await within(screen.getByRole('complementary', { name: 'Details' })).findByRole('button', { name: 'Accept' })).toBeTruthy();
  });

  it('cancelling it says no one is notified, and the toast claims no notification', async () => {
    const user = userEvent.setup();
    a.deleteGolfEvent.mockResolvedValue({ success: true });
    wrap(cal([off()]), 'np');
    await user.click(await screen.findByRole('button', { name: 'More actions' }));
    await user.click(await screen.findByRole('menuitem', { name: 'Cancel event' }));
    await screen.findByText(/marked cancelled, with its attendance, and no one is notified\./);
    await user.click(screen.getByRole('button', { name: 'Cancel event' }));
    await screen.findByText(/^Cancelled · Range work$/);
  });

  it('a series edit sends the RSVP setting only when the coach changed it', async () => {
    const user = userEvent.setup();
    wrap(cal([off({ seriesId: 'np', recurring: 'Weekly on Thu' })]), 'np');
    await user.click(await screen.findByRole('button', { name: 'Edit event' }));
    await retitle(user, 'Range and wedges');
    await user.click(screen.getByRole('radio', { name: 'All upcoming' }));
    await user.click(screen.getByRole('button', { name: 'Save changes' }));
    await waitFor(() => expect(a.editRecurringEvent).toHaveBeenCalledTimes(1));
    expect('requiresRsvp' in (a.editRecurringEvent.mock.calls[0]![0] as { updates: Record<string, unknown> }).updates).toBe(false);
  });

  it('a series edit that turns RSVP on sends it for the whole scope', async () => {
    const user = userEvent.setup();
    wrap(cal([off({ seriesId: 'np', recurring: 'Weekly on Thu' })]), 'np');
    await user.click(await screen.findByRole('button', { name: 'Edit event' }));
    await user.click(screen.getByRole('checkbox', { name: 'Ask players to accept' }));
    await user.click(screen.getByRole('radio', { name: 'All upcoming' }));
    await user.click(screen.getByRole('button', { name: 'Save changes' }));
    await waitFor(() => expect(a.editRecurringEvent).toHaveBeenCalledTimes(1));
    expect(a.editRecurringEvent.mock.calls[0]![0]).toMatchObject({ scope: 'all', updates: { requiresRsvp: true } });
  });

  it('taking attendance on it shows no reply beside each player', async () => {
    const user = userEvent.setup();
    a.getAttendanceReport.mockResolvedValue({ success: true, data: { attendance: [] } });
    wrap(cal([off({ date: '2026-10-14', startIso: '2026-10-14T19:00:00Z', start: 15, end: 16 })]), 'np');
    await user.click(await screen.findByRole('button', { name: 'Attendance' }));
    await screen.findByRole('button', { name: 'Mark all present' });
    expect(screen.getAllByText('Not marked')).toHaveLength(2);
    expect(screen.queryByText('Going')).toBeNull();
  });
});

describe('Calendar · swap audit §8 reads', () => {
  it('CAL-07 week view shows an event that starts after 9 PM and one that ends before 6 AM', async () => {
    wrap(
      cal([
        ev({ id: 'late', title: 'Late film session', start: 21.5, end: 22.5 }),
        ev({ id: 'early', title: 'Early bus', date: '2026-10-15', start: 5, end: 5.75 }),
      ]),
    );
    expect(await screen.findByRole('button', { name: /^Late film session/ })).toBeTruthy();
    expect(screen.getByRole('button', { name: /^Early bus/ })).toBeTruthy();
  });

  it('CAL-09 when replies did not load, an event is never described as having no one invited', async () => {
    wrap(cal([ev({ id: 'm', title: 'Team meeting', people: [] })], { rsvpError: true }), 'm');
    await screen.findByRole('heading', { name: 'Team meeting' });
    expect(screen.queryByText(/No players invited/)).toBeNull();
  });

  it('CAL-25 CAL-26 a cancelled event is not busy time: the editor, Find a time and overlaps agree', () => {
    const p = 'p1';
    const live = ev({ id: 'new', people: [p], start: 15, end: 17 });
    const off = ev({ id: 'off', people: [p], start: 15.5, end: 16.5, cancelled: true });
    expect(busyFor([live, off], p, '2026-10-14', 'new')).toEqual([]);
    expect(findOverlaps([live, off])).toEqual([]);
    expect(openTimes([live, off], [p], '2026-10-14', 2, 'new', 15)).toContainEqual([15, 17]);
  });
});

describe('Calendar · swap audit §8 deep link', () => {
  const FAR = '11111111-2222-4333-8444-555555555555';
  /** A team in New York, today 14 October 2026; the linked event is far outside the loaded window. */
  const serveFar = (row: { start_time: string; end_time?: string; all_day: boolean } | null) => {
    const asked: Array<Array<[string, unknown[]]>> = [];
    tables.current = {
      golf_team_settings: { data: { timezone: 'America/New_York' } },
      golf_teams: { data: { name: 'Varsity' } },
      golf_team_members: { data: [] },
      golf_player_classes: { data: [] },
      golf_event_attendance: { data: [] },
      golf_coach_blocked_time: { data: [] },
      golf_events: (filters) => {
        asked.push(filters);
        const byId = filters.some(([k, args]) => k === 'eq' && args[0] === 'id');
        return byId ? { data: row } : { data: [], count: 1 };
      },
    };
    return asked;
  };
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-10-14T18:40:00Z'));
  });
  afterEach(() => vi.useRealTimers());

  it('CAL-03 ?event= with no date opens the calendar on that event’s own day, read within the team', async () => {
    const asked = serveFar({ start_time: '2027-03-08T02:30:00+00:00', all_day: false });
    const d = await loadCalendar({ role: 'coach', teamId: 't1', viewerPlayerId: null, coachId: 'c1', view: 'week', event: FAR });
    // 02:30 UTC on 8 March is 9:30 PM on 7 March in New York.
    expect(d.anchor).toBe('2027-03-07');
    expect(d.range.from <= '2027-03-07' && d.range.to >= '2027-03-07').toBe(true);
    expect(asked[0]).toEqual(expect.arrayContaining([['eq', ['id', FAR]], ['eq', ['team_id', 't1']]]));
  });

  it('CAL-03 a date beside the event is kept while the event is on it; one moved since opens where it is now, and one gone says so', async () => {
    const link = async (date?: string) => loadCalendar({ role: 'coach', teamId: 't1', viewerPlayerId: null, view: 'week', event: FAR, date });
    serveFar({ start_time: '2027-03-07T00:00:00+00:00', end_time: '2027-03-09T00:00:00+00:00', all_day: true });
    expect((await link('2027-03-08')).anchor).toBe('2027-03-08');
    expect((await link('2026-11-02')).anchor).toBe('2027-03-07');
    expect((await link('not-a-day')).anchor).toBe('2027-03-07');
    serveFar({ start_time: '2027-03-08T02:30:00+00:00', all_day: false });
    expect((await link('2027-03-08')).anchor).toBe('2027-03-07');
    serveFar(null);
    const gone = await link('2026-11-02');
    expect([gone.anchor, gone.eventUnavailable]).toEqual(['2026-11-02', true]);
  });

  it('CAL-03 an unknown or malformed id falls back to today', async () => {
    serveFar({ start_time: '2027-03-07T00:00:00+00:00', all_day: true });
    expect((await loadCalendar({ role: 'coach', teamId: 't1', viewerPlayerId: null, view: 'week', event: FAR })).anchor).toBe('2027-03-07');
    serveFar(null);
    expect((await loadCalendar({ role: 'coach', teamId: 't1', viewerPlayerId: null, view: 'week', event: FAR })).anchor).toBe('2026-10-14');
    const asked = serveFar({ start_time: '2027-03-07T00:00:00+00:00', all_day: true });
    expect((await loadCalendar({ role: 'coach', teamId: 't1', viewerPlayerId: null, view: 'week', event: 'not-an-id' })).anchor).toBe('2026-10-14');
    expect(asked.some((f) => f.some(([k, args]) => k === 'eq' && args[0] === 'id'))).toBe(false);
  });
});

describe('Calendar · all-day rows written as the team’s own day edges (audit F8)', () => {
  const row = (id: string, start: string, end: string) => ({
    id, team_id: 't1', title: id, event_type: 'tournament', start_time: start, end_time: end, all_day: true, status: 'scheduled',
    location: null, description: null, requires_rsvp: false, rsvp_deadline: null, parent_event_id: null, recurrence_rule: null,
    cancelled_at: null, cancellation_reason: null, updated_at: '2026-10-01T00:00:00+00:00', course_id: null, metadata: null, created_by: null,
  });
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-10-14T18:40:00Z'));
  });
  afterEach(() => vi.useRealTimers());

  it('a two-day row from midnight ET to 11:59 PM ET draws two days, not three; a UTC-midnight row reads as before', async () => {
    tables.current = {
      golf_team_settings: { data: { timezone: 'America/New_York' } },
      golf_teams: { data: { name: 'Varsity' } },
      golf_team_members: { data: [] },
      golf_player_classes: { data: [] },
      golf_event_attendance: { data: [] },
      golf_coach_blocked_time: { data: [] },
      golf_events: {
        data: [
          row('Edges', '2026-10-02T04:00:00+00:00', '2026-10-04T03:59:00+00:00'),
          row('Plain', '2026-10-09T00:00:00+00:00', '2026-10-10T00:00:00+00:00'),
        ],
        count: 2,
      },
    };
    const d = await loadCalendar({ role: 'coach', teamId: 't1', viewerPlayerId: null, coachId: 'c1', view: 'month', date: '2026-10-14' });
    const days = (id: string) => d.events.filter((e) => e.id === id).map((e) => e.date);
    expect(days('Edges')).toEqual(['2026-10-02', '2026-10-03']);
    expect(days('Plain')).toEqual(['2026-10-09', '2026-10-10']);
  });

  it('L7 the first-run count leaves out class meetings synced from players’ schedules', async () => {
    const asked: Array<Array<[string, unknown[]]>> = [];
    tables.current = {
      golf_team_settings: { data: { timezone: 'America/New_York' } },
      golf_teams: { data: { name: 'Varsity' } },
      golf_team_members: { data: [] },
      golf_player_classes: { data: [] },
      golf_event_attendance: { data: [] },
      golf_coach_blocked_time: { data: [] },
      golf_events: (filters) => {
        asked.push(filters);
        return { data: [], count: 0 };
      },
    };
    const d = await loadCalendar({ role: 'coach', teamId: 't1', viewerPlayerId: null, coachId: 'c1', view: 'month', date: '2026-10-14' });
    expect(d.firstRun).toBe(true);
    expect(asked.some((f) => f.some(([k, args]) => k === 'neq' && args[0] === 'event_type' && args[1] === 'class'))).toBe(true);
  });
});

describe('Calendar · an event someone else changed while it was open (calendar-04, CH-6026)', () => {
  const opened = ev({ id: 'ed', title: 'Short game', location: 'Range', notes: 'Bring wedges', canEdit: true, version: 'v1' });
  const page = (events: ChCalEvent[]) => (
    <LazyMotion features={domAnimation}>
      <ToastProvider>
        <div className="ch-root" data-ui="clubhouse">
          <Calendar data={cal(events)} initialEvent="ed" />
        </div>
      </ToastProvider>
    </LazyMotion>
  );
  const stale = { success: false, code: 'stale', error: 'This event changed since you opened it.' };

  it('a save sends the version the form was opened with, for one event and for a series', async () => {
    const user = userEvent.setup();
    const first = render(page([opened]));
    await user.click(await screen.findByRole('button', { name: 'Edit event' }));
    await retitle(user, 'Short game 2');
    await user.click(screen.getByRole('button', { name: 'Save changes' }));
    await waitFor(() => expect(a.updateGolfEvent.mock.calls[0]?.[1]).toMatchObject({ title: 'Short game 2', expectedUpdatedAt: 'v1' }));
    first.unmount();
    render(page([{ ...opened, seriesId: 's1' }]));
    await user.click(await screen.findByRole('button', { name: 'Edit event' }));
    await retitle(user, 'Short game 3');
    await user.click(screen.getByRole('radio', { name: 'All upcoming' }));
    await user.click(screen.getByRole('button', { name: 'Save changes' }));
    await waitFor(() => expect(a.editRecurringEvent.mock.calls[0]?.[0]).toMatchObject({ scope: 'all', expectedUpdatedAt: 'v1' }));
  });

  it('a refused save keeps what was typed, says what changed, and the next save keeps both', async () => {
    const user = userEvent.setup();
    a.updateGolfEvent.mockResolvedValueOnce(stale);
    const { rerender } = render(page([opened]));
    await user.click(await screen.findByRole('button', { name: 'Edit event' }));
    await retitle(user, 'Bunker play');
    await user.click(screen.getByRole('button', { name: 'Save changes' }));
    await waitFor(() => expect(router.refresh).toHaveBeenCalled());
    // The page re-reads: another coach moved it an hour later and changed the place.
    rerender(page([{ ...opened, start: 16, end: 18, location: 'North green', version: 'v2' }]));
    const note = await screen.findByText(/changed while you were editing/);
    const box = note.closest('[role="alert"]') as HTMLElement;
    expect(box.textContent).toMatch(/When: Wed, Oct 14 · 4:00 – 6:00 PM/);
    expect(box.textContent).toMatch(/North green/);
    expect(box.textContent).not.toMatch(/Bring wedges/);
    expect((screen.getByRole('textbox', { name: 'Event title' }) as HTMLInputElement).value).toBe('Bunker play');
    await user.click(screen.getByRole('button', { name: 'Save changes' }));
    await waitFor(() => expect(a.updateGolfEvent).toHaveBeenCalledTimes(2));
    expect(a.updateGolfEvent.mock.calls[1]![1]).toMatchObject({ title: 'Bunker play', location: 'North green', startTime: '16:00', expectedUpdatedAt: 'v2' });
  });

  it('a field both coaches changed keeps mine and shows theirs; Use the latest takes theirs', async () => {
    const user = userEvent.setup();
    a.updateGolfEvent.mockResolvedValueOnce(stale);
    const { rerender } = render(page([opened]));
    await user.click(await screen.findByRole('button', { name: 'Edit event' }));
    await retitle(user, 'Bunker play');
    await user.click(screen.getByRole('button', { name: 'Save changes' }));
    await waitFor(() => expect(a.updateGolfEvent).toHaveBeenCalledTimes(1));
    rerender(page([{ ...opened, title: 'Putting', version: 'v2' }]));
    const note = await screen.findByText(/changed while you were editing/);
    expect(note.closest('[role="alert"]')!.textContent).toMatch(/Putting/);
    const box = () => screen.getByRole('textbox', { name: 'Event title' }) as HTMLInputElement;
    expect(box().value).toBe('Bunker play');
    await user.click(screen.getByRole('button', { name: 'Use the latest' }));
    expect(box().value).toBe('Putting');
    expect(screen.queryByText(/changed while you were editing/)).toBeNull();
  });

  it('a newer version with nothing different in it is saved over once, without asking', async () => {
    const user = userEvent.setup();
    a.updateGolfEvent.mockResolvedValueOnce(stale);
    const { rerender } = render(page([opened]));
    await user.click(await screen.findByRole('button', { name: 'Edit event' }));
    await retitle(user, 'Bunker play');
    await user.click(screen.getByRole('button', { name: 'Save changes' }));
    await waitFor(() => expect(a.updateGolfEvent).toHaveBeenCalledTimes(1));
    rerender(page([{ ...opened, version: 'v2' }]));
    await waitFor(() => expect(a.updateGolfEvent.mock.calls[1]?.[1]).toMatchObject({ title: 'Bunker play', expectedUpdatedAt: 'v2' }));
  });
});

describe('Calendar · swap audit §8 attendance', () => {
  // The Travel briefing ('e9') today at 1:30 PM, which has begun, so its attendance is open (CAL-C46).
  const board = () => cal(PREVIEW_CALENDAR.events.map((e) => (e.id === 'e9' ? { ...e, date: PREVIEW_CALENDAR.today } : e)));

  it('CAL-23 Mark all present fills only players with no mark: a saved Late or No-show is never overwritten', async () => {
    const user = userEvent.setup();
    a.getAttendanceReport.mockResolvedValue({ success: true, data: { attendance: [{ player_id: 'theo', attendance_status: 'late' }, { player_id: 'sofia', attendance_status: 'no_show' }] } });
    a.markAttendance.mockImplementation(ok);
    wrap(board(), 'e9');
    await user.click(await screen.findByRole('button', { name: 'Attendance' }));
    await user.click(await screen.findByRole('button', { name: 'Mark all present' }));
    await waitFor(() => expect(a.markAttendance).toHaveBeenCalledTimes(4));
    const players = a.markAttendance.mock.calls.map((c) => c[1]);
    expect(players).not.toContain('theo');
    expect(players).not.toContain('sofia');
  });

  it('CAL-24 the toast’s Retry after a partial save resends only the marks that failed', async () => {
    const user = userEvent.setup();
    a.markAttendance.mockImplementation(async (_e: string, player: string) => (player === 'theo' ? { success: false, error: 'nope' } : { success: true }));
    wrap(board(), 'e9');
    await user.click(await screen.findByRole('button', { name: 'Attendance' }));
    await user.click(await screen.findByRole('button', { name: 'Mark all present' }));
    await waitFor(() => expect(screen.getAllByText('Unsaved')).toHaveLength(1));
    a.markAttendance.mockClear();
    a.markAttendance.mockImplementation(ok);
    await user.click(await screen.findByRole('button', { name: 'Try again' }));
    await waitFor(() => expect(a.markAttendance).toHaveBeenCalledTimes(1));
    expect(a.markAttendance.mock.calls[0]![1]).toBe('theo');
  });

  /** calendar-09: marks lived only in the page until Save, so Back or a closed panel threw a whole team's attendance away. */
  const mark = async (user: ReturnType<typeof userEvent.setup>, who: string, to: string) => {
    const seg = await screen.findByRole('radiogroup', { name: new RegExp(`Attendance for ${who}`) });
    await user.click(within(seg).getByRole('radio', { name: to }));
  };

  it('calendar-09 each mark saves as it is tapped, so Back loses nothing', async () => {
    const user = userEvent.setup();
    a.markAttendance.mockImplementation(ok);
    wrap(board(), 'e9');
    await user.click(await screen.findByRole('button', { name: 'Attendance' }));
    await mark(user, 'Theo', 'Present');
    await mark(user, 'Sofia', 'Late');
    await user.click(screen.getByRole('button', { name: 'Travel briefing' }));
    await waitFor(() => expect(a.markAttendance.mock.calls.map((c) => [c[1], c[2]])).toEqual([['theo', 'present'], ['sofia', 'late']]));
  });

  it('calendar-09 a mark tapped while another is still saving goes out after it, even once the page is left', async () => {
    const user = userEvent.setup();
    let land!: (r: { success: boolean }) => void;
    a.markAttendance.mockImplementationOnce(() => new Promise((r) => (land = r))).mockImplementation(ok);
    const { unmount } = wrap(board(), 'e9');
    await user.click(await screen.findByRole('button', { name: 'Attendance' }));
    await mark(user, 'Theo', 'Present');
    await mark(user, 'Theo', 'Late');
    expect(a.markAttendance).toHaveBeenCalledTimes(1);
    unmount();
    land({ success: true });
    await waitFor(() => expect(a.markAttendance.mock.calls.map((c) => c[2])).toEqual(['present', 'late']));
  });

  it('calendar-09 Undo after Mark all present clears only the marks it made', async () => {
    const user = userEvent.setup();
    a.getAttendanceReport.mockResolvedValue({ success: true, data: { attendance: [{ player_id: 'theo', attendance_status: 'late' }] } });
    a.markAttendance.mockImplementation(ok);
    wrap(board(), 'e9');
    await user.click(await screen.findByRole('button', { name: 'Attendance' }));
    await user.click(await screen.findByRole('button', { name: 'Mark all present' }));
    await waitFor(() => expect(a.markAttendance).toHaveBeenCalledTimes(5));
    a.markAttendance.mockClear();
    await user.click(await screen.findByRole('button', { name: 'Undo' }));
    await waitFor(() => expect(a.markAttendance).toHaveBeenCalledTimes(5));
    expect(a.markAttendance.mock.calls.every((c) => c[2] === 'clear' && c[1] !== 'theo')).toBe(true);
  });

  it('calendar-09 a mark that didn’t save is still there, and offered again, after Back', async () => {
    const user = userEvent.setup();
    a.markAttendance.mockImplementation(async () => ({ success: false, error: 'nope' }));
    wrap(board(), 'e9');
    await user.click(await screen.findByRole('button', { name: 'Attendance' }));
    await mark(user, 'Theo', 'Present');
    await screen.findByText('Unsaved');
    await user.click(screen.getByRole('button', { name: 'Travel briefing' }));
    await user.click(await screen.findByRole('button', { name: 'Attendance' }));
    expect(await screen.findByText('Unsaved')).toBeTruthy();
    a.markAttendance.mockImplementation(ok);
    await user.click(screen.getByRole('button', { name: 'Save attendance · 1' }));
    await screen.findByText('All saved');
  });
});

describe('CAL-C52 a coach edits their own busy time', () => {
  const block = (over: Partial<ChCalEvent> = {}) =>
    ev({ id: 'busy-1', type: 'busy', title: 'Recruiting call', start: 9, end: 10, rsvpRequired: false, busy: { from: '2026-10-14', to: '2026-10-14', rule: null }, ...over });
  const sheet = async (user: ReturnType<typeof userEvent.setup>) => {
    await user.click(await screen.findByRole('button', { name: 'Edit busy time' }));
    return within((await screen.findByRole('heading', { name: 'Edit busy time' })).closest('dialog') as HTMLElement);
  };

  it('Edit opens the block as it stands and saves a new time to the same block', async () => {
    const user = userEvent.setup();
    a.updateCoachBlockedTime.mockImplementation(ok);
    wrap(cal([block()]), 'busy-1');
    const d = await sheet(user);
    expect((d.getByPlaceholderText('Recruiting call') as HTMLInputElement).value).toBe('Recruiting call');
    fireEvent.change(d.getByLabelText('End time'), { target: { value: '11:30' } });
    await user.click(d.getByRole('button', { name: 'Save changes' }));
    await waitFor(() => expect(a.updateCoachBlockedTime).toHaveBeenCalledTimes(1));
    expect(a.updateCoachBlockedTime.mock.calls[0]).toEqual(['busy-1', { endTime: '11:30' }]);
    expect(a.addCoachBlockedTime).not.toHaveBeenCalled();
  });

  it('a failed save keeps the sheet and says so', async () => {
    const user = userEvent.setup();
    a.updateCoachBlockedTime.mockResolvedValue({ success: false, error: 'no' });
    wrap(cal([block()]), 'busy-1');
    const d = await sheet(user);
    fireEvent.change(d.getByLabelText('End time'), { target: { value: '11:30' } });
    await user.click(d.getByRole('button', { name: 'Save changes' }));
    expect((await screen.findByRole('alert')).textContent).toMatch(/Couldn’t save your busy time/);
    expect((d.getByLabelText('End time') as HTMLInputElement).value).toBe('11:30 AM');
  });

  it('a repeating block opens on its first day and says every repeat changes', async () => {
    const user = userEvent.setup();
    a.updateCoachBlockedTime.mockImplementation(ok);
    wrap(cal([block({ recurring: 'Weekly on Wed', busy: { from: '2026-09-02', to: '2026-09-02', rule: 'RRULE:FREQ=WEEKLY;INTERVAL=1;BYDAY=WE;UNTIL=20261209' } })]), 'busy-1');
    const d = await sheet(user);
    expect(d.getByText(/changes every repeat/)).toBeTruthy();
    fireEvent.change(d.getByLabelText('Start time'), { target: { value: '08:00' } });
    await user.click(d.getByRole('button', { name: 'Save changes' }));
    await waitFor(() => expect(a.updateCoachBlockedTime.mock.calls[0]).toEqual(['busy-1', { startTime: '08:00' }]));
  });

  it('a repeat this sheet can’t draw is named and left as it is', async () => {
    const user = userEvent.setup();
    a.updateCoachBlockedTime.mockImplementation(ok);
    wrap(cal([block({ recurring: 'Weekly on Mon, Wed', busy: { from: '2026-09-02', to: '2026-09-02', rule: 'RRULE:FREQ=WEEKLY;INTERVAL=1;BYDAY=MO,WE' } })]), 'busy-1');
    const d = await sheet(user);
    expect(d.getByText('Repeats: Weekly on Mon, Wed')).toBeTruthy();
    expect(d.queryByRole('radio', { name: 'Once' })).toBeNull();
    await user.type(d.getByPlaceholderText('Recruiting call'), 's');
    await user.click(d.getByRole('button', { name: 'Save changes' }));
    await waitFor(() => expect(a.updateCoachBlockedTime.mock.calls[0]).toEqual(['busy-1', { title: 'Recruiting calls' }]));
  });
});
