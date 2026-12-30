import { LazyMotion, domAnimation } from 'motion/react';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../lib/haptics', () => ({ haptic: vi.fn() }));
vi.mock('../lib/track', () => ({ chReport: vi.fn(), chTrail: vi.fn(), chTagSession: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn() }) }));
const logServer = vi.hoisted(() => vi.fn());
vi.mock('../lib/track-server', () => ({ chLogServer: logServer }));
const tables = vi.hoisted(() => ({ current: {} as import('./supabase-fake').ChFakeTables }));
vi.mock('@/lib/supabase/server', async () => (await import('./supabase-fake')).fakeServer(tables));
const reads = vi.hoisted(() => ({ documents: vi.fn(), itinerary: vi.fn(), link: vi.fn() }));
vi.mock('@/app/golf/actions/calendar-events', () => ({ createGolfEvent: vi.fn(), updateGolfEvent: vi.fn(), deleteGolfEvent: vi.fn(), respondToEvent: vi.fn() }));
vi.mock('@/app/golf/actions/calendar-blocked-time', () => ({ addCoachBlockedTime: vi.fn(), deleteCoachBlockedTime: vi.fn() }));
vi.mock('@/app/golf/actions/recurring-events', () => ({ createRecurringEvent: vi.fn(), deleteRecurringEvent: vi.fn(), editRecurringEvent: vi.fn() }));
vi.mock('@/app/golf/actions/calendar-feeds', () => ({ getCalendarFeeds: () => Promise.resolve({ success: true, data: [] }), createCalendarFeed: vi.fn() }));
vi.mock('@/app/golf/actions/event-documents', () => ({ getEventDocuments: reads.documents, attachDocumentToEvent: vi.fn(), detachDocumentFromEvent: vi.fn() }));
vi.mock('@/app/golf/actions/documents', () => ({ getDocuments: vi.fn() }));
vi.mock('@/app/golf/actions/attendance', () => ({ getAttendanceReport: vi.fn(), markAttendance: vi.fn() }));
vi.mock('@/app/golf/actions/travel', () => ({ getItineraryForEvent: reads.itinerary, updateGolfTravelItinerary: reads.link }));

import { loadCalendar } from '../data/calendar';
import { calendarTripRows, tripFits } from '../data/calendar-trips';
import type { ChHomeTripRow } from '../data/home-trips';
import { Calendar } from '../screens/calendar/Calendar';
import { ToastProvider } from '../ui/Toast';
import { PREVIEW_CALENDAR } from '../preview/fixtures-calendar';
import './dialog-polyfill';

/**
 * Prod audit 2026-11-15, P1-20 / N13P-24 (contract 60104): the team trip (Team Hub's Plan trip, with no calendar event) was missing from every
 * Calendar view, and the rail said nothing was on the team calendar on the travel day, while the Week legend listed Travel.
 */
const trip = (over: Partial<ChHomeTripRow> = {}): ChHomeTripRow => ({
  id: 'tr1',
  event_id: null,
  event_name: 'Fall Invitational',
  destination: 'Pinehurst',
  departure_date: '2026-10-16',
  departure_time: '06:30:00',
  return_date: '2026-10-18',
  return_time: '19:00:00',
  is_test: false,
  ...over,
});
const RANGE = { from: '2026-09-27', to: '2026-11-25' };

describe('a trip on the calendar', () => {
  it('is an all-day Travel row on each day it covers, with its span, read-only, its departure and return times kept', () => {
    const rows = calendarTripRows([trip()], new Map(), RANGE);
    expect(rows.map((r) => r.date)).toEqual(['2026-10-16', '2026-10-17', '2026-10-18']);
    for (const r of rows) {
      expect(r).toMatchObject({ id: 'trip-tr1', type: 'travel', title: 'Fall Invitational', location: 'Pinehurst', allDay: true, canEdit: false, rsvpRequired: false, people: [] });
      expect(r.span).toEqual({ from: '2026-10-16', to: '2026-10-18' });
      expect(r.trip).toEqual({ id: 'tr1', leaves: 6.5, returns: 19 });
    }
  });

  it('is named as Team Hub names it, and a day trip is one day with no span', () => {
    const [row, ...more] = calendarTripRows([trip({ event_name: null, return_date: null, return_time: null })], new Map(), RANGE);
    expect(more).toEqual([]);
    expect(row).toMatchObject({ title: 'Pinehurst', location: null, span: null, date: '2026-10-16' });
    expect(row!.trip!.returns).toBeNull();
  });

  it('a trip whose event is on the calendar is drawn once, as that event; a test trip and one outside the window never show', () => {
    expect(calendarTripRows([trip({ event_id: 'e1' })], new Map([['e1', { days: { from: '2026-10-16', to: '2026-10-18' } }]]), RANGE)).toEqual([]);
    expect(calendarTripRows([trip({ event_id: 'gone' })], new Map([['e1', { days: { from: '2026-10-16', to: '2026-10-18' } }]]), RANGE)).toHaveLength(3);
    expect(calendarTripRows([trip({ is_test: true })], new Map(), RANGE)).toEqual([]);
    expect(calendarTripRows([trip({ departure_date: '2026-12-01', return_date: '2026-12-03' })], new Map(), RANGE)).toEqual([]);
    const clipped = calendarTripRows([trip({ departure_date: '2026-09-25', return_date: '2026-09-28' })], new Map(), RANGE);
    expect(clipped.map((r) => r.date)).toEqual(['2026-09-27', '2026-09-28']);
    expect(clipped[0]!.span).toEqual({ from: '2026-09-25', to: '2026-09-28' });
  });
});

describe('a trip longer than its event (CAL-C14)', () => {
  const long = trip({ event_id: 'e1', departure_date: '2026-10-09', return_date: '2026-10-12' });
  const linked = (over = {}) => new Map([['e1', { days: { from: '2026-10-10', to: '2026-10-11' }, ...over }]]);

  it('is drawn on the travel days its event does not cover, each run with its own id, knowing the whole trip’s dates', () => {
    const rows = calendarTripRows([long], linked(), RANGE);
    expect(rows.map((r) => r.date)).toEqual(['2026-10-09', '2026-10-12']);
    expect(new Set(rows.map((r) => r.id)).size).toBe(2);
    for (const r of rows) {
      expect(r).toMatchObject({ type: 'travel', allDay: true, span: null });
      expect(r.trip).toEqual({ id: 'tr1', leaves: 6.5, returns: 19, dates: { from: '2026-10-09', to: '2026-10-12' } });
    }
  });

  it('two days out before the event are one run with its span', () => {
    const rows = calendarTripRows([{ ...long, departure_date: '2026-10-08', return_date: '2026-10-11' }], linked(), RANGE);
    expect(rows.map((r) => r.date)).toEqual(['2026-10-08', '2026-10-09']);
    expect(rows[0]!.id).toBe(rows[1]!.id);
    expect(rows[0]!.span).toEqual({ from: '2026-10-08', to: '2026-10-09' });
  });

  it('a cancelled event keeps its trip off the calendar on every day, as before', () => {
    expect(calendarTripRows([long], linked({ days: null }), RANGE)).toEqual([]);
  });

  it('gives no times to a player who isn’t on the trip, and marks it not theirs', () => {
    const rows = calendarTripRows([long], linked({ leftOff: true }), RANGE, () => false);
    expect(rows).toHaveLength(2);
    for (const r of rows) {
      expect(r.notInvited).toBe(true);
      expect(r.trip).toMatchObject({ leaves: null, returns: null });
    }
  });
});

describe('the calendar loader reads the team’s trips', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-10-14T18:40:00Z'));
    logServer.mockReset();
  });
  afterEach(() => vi.useRealTimers());
  const base = () => ({
    golf_team_settings: { data: { timezone: 'America/New_York' } },
    golf_teams: { data: { name: 'Varsity' } },
    golf_team_members: { data: [] },
    golf_player_classes: { data: [] },
    golf_event_attendance: { data: [] },
    golf_coach_blocked_time: { data: [] },
    golf_events: { data: [], count: 1 },
  });

  it('for a player, by team and without test trips, as Travel rows on its days', async () => {
    const asked: Array<Array<[string, unknown[]]>> = [];
    tables.current = {
      ...base(),
      golf_travel_itineraries: (filters) => {
        asked.push(filters);
        return { data: [trip()] };
      },
    };
    const d = await loadCalendar({ role: 'player', teamId: 't1', viewerPlayerId: 'p1', view: 'week', date: '2026-10-14' });
    expect(d.events.filter((e) => e.id === 'trip-tr1').map((e) => e.date)).toEqual(['2026-10-16', '2026-10-17', '2026-10-18']);
    const f = asked[0]!;
    expect(f).toContainEqual(['eq', ['team_id', 't1']]);
    expect(f).toContainEqual(['eq', ['is_test', false]]);
    expect(f).toContainEqual(['lte', ['departure_date', d.range.to]]);
  });

  it('a failed trip read is reported and draws no trip; failed events draw no trip either', async () => {
    tables.current = { ...base(), golf_travel_itineraries: { error: { message: 'boom' } } };
    const d = await loadCalendar({ role: 'player', teamId: 't1', viewerPlayerId: 'p1', view: 'week', date: '2026-10-14' });
    expect(d.events.some((e) => e.trip)).toBe(false);
    expect(logServer).toHaveBeenCalledWith('calendar', 'trips', expect.anything(), 'calendar');
    tables.current = { ...base(), golf_events: { error: { message: 'down' } }, golf_travel_itineraries: { data: [trip()] } };
    const e = await loadCalendar({ role: 'player', teamId: 't1', viewerPlayerId: 'p1', view: 'week', date: '2026-10-14' });
    expect(e.eventsError).toBe(true);
    expect(e.events.some((x) => x.trip)).toBe(false);
  });
});

describe('a trip opened on the calendar', () => {
  beforeEach(() => {
    reads.documents.mockReset().mockResolvedValue({ success: true, data: [] });
    reads.itinerary.mockReset().mockResolvedValue({ success: true, data: null });
  });

  it('shows when it leaves and comes back, where, and the way to its itinerary; it reads no files, replies or linked trip', async () => {
    const events = [...PREVIEW_CALENDAR.events, ...calendarTripRows([trip()], new Map(), PREVIEW_CALENDAR.range)];
    render(
      <LazyMotion features={domAnimation}>
        <ToastProvider>
          <div className="ch-root" data-ui="clubhouse">
            <Calendar data={{ ...PREVIEW_CALENDAR, events }} initialEvent="trip-tr1" />
          </div>
        </ToastProvider>
      </LazyMotion>,
    );
    const link = await screen.findByRole('link', { name: /View itinerary · Pinehurst/ });
    expect(link.getAttribute('href')).toBe('/golf/dashboard/team-hub?tab=travel&trip=tr1');
    const panel = link.closest('.ch-in') as HTMLElement;
    expect(within(panel).getByText(/Leaves 6:30 AM · back 7:00 PM/)).toBeTruthy();
    expect(within(panel).getByRole('heading', { name: 'Fall Invitational' })).toBeTruthy();
    expect(within(panel).queryByText(/No players invited/)).toBeNull();
    expect(within(panel).queryByRole('button', { name: 'More actions' })).toBeNull();
    expect(reads.documents).not.toHaveBeenCalled();
    expect(reads.itinerary).not.toHaveBeenCalled();
  });

  it('CAL-C15 asks a coach once whether a tournament on its days is its event, and links them only on yes', async () => {
    reads.link.mockReset().mockResolvedValue({ success: true, data: {} });
    const fits = new Map([['tr1', { id: 'ev9', title: 'Pinehurst Open' }]]);
    const events = [...PREVIEW_CALENDAR.events, ...calendarTripRows([trip()], new Map(), PREVIEW_CALENDAR.range, undefined, fits)];
    const page = (role: 'coach' | 'player') => (
      <LazyMotion features={domAnimation}>
        <ToastProvider>
          <div className="ch-root" data-ui="clubhouse">
            <Calendar data={{ ...PREVIEW_CALENDAR, role, events }} initialEvent="trip-tr1" />
          </div>
        </ToastProvider>
      </LazyMotion>
    );
    const coach = render(page('coach'));
    expect(await screen.findAllByText('Is this the trip for Pinehurst Open?')).toHaveLength(1);
    expect(reads.link).not.toHaveBeenCalled();
    // Refused: it says why, and the question stays for another try.
    reads.link.mockResolvedValueOnce({ success: false, error: 'Event not found' });
    fireEvent.click(screen.getByRole('button', { name: 'Link them' }));
    await waitFor(() => expect(document.querySelector('[data-ch-code="CH-6062"]')?.textContent).toContain('Couldn’t link the trip'));
    expect(screen.getByText('Is this the trip for Pinehurst Open?')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Link them' }));
    await waitFor(() => expect(reads.link).toHaveBeenCalledTimes(2));
    expect(reads.link).toHaveBeenLastCalledWith({ id: 'tr1', event_id: 'ev9' });
    expect(await screen.findByText('Trip linked to Pinehurst Open')).toBeTruthy();
    coach.unmount();
    render(page('player'));
    await screen.findByRole('link', { name: /View itinerary · Pinehurst/ });
    expect(screen.queryByText(/Is this the trip for/)).toBeNull();
  });
});

describe('the tournament a trip looks like it is for (CAL-C15)', () => {
  const ev = (id: string, date: string, over: object = {}) => ({ id, type: 'tournament' as const, title: id, date, span: null, cancelled: false, ...over });
  it('is the only one on its days, and never a guess between two, another trip’s, a cancelled one or a practice', () => {
    expect(tripFits([trip()], [ev('open', '2026-10-17')]).get('tr1')).toEqual({ id: 'open', title: 'open' });
    // Its days can start before the trip leaves; each drawn day is the same event.
    const span = { from: '2026-10-15', to: '2026-10-16' };
    expect(tripFits([trip()], [ev('open', '2026-10-15', { span }), ev('open', '2026-10-16', { span })]).get('tr1')?.id).toBe('open');
    expect(tripFits([trip()], [ev('a', '2026-10-17'), ev('b', '2026-10-18')]).size).toBe(0);
    expect(tripFits([trip(), trip({ id: 'tr2', event_id: 'open' })], [ev('open', '2026-10-17')]).size).toBe(0);
    expect(tripFits([trip()], [ev('open', '2026-10-17', { cancelled: true }), ev('p', '2026-10-17', { type: 'practice' }), ev('late', '2026-10-19')]).size).toBe(0);
  });
});
