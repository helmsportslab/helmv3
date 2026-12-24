import { LazyMotion, domAnimation } from 'motion/react';
import { render, screen, within } from '@testing-library/react';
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
import { prospectStepRows } from '../data/calendar-prospects';
import { coachBlocksOn } from '../screens/calendar/model';
import { Calendar } from '../screens/calendar/Calendar';
import { ToastProvider } from '../ui/Toast';
import { PREVIEW_CALENDAR } from '../preview/fixtures-calendar';
import './dialog-polyfill';

/** REC-C3: a visit day written on a prospect appeared nowhere else. It is the coach's alone: a player's data never holds it. */
const step = (over: object = {}) => ({ id: 'r1', first_name: 'Mara', last_name: 'Ellison', next_step_label: 'Campus visit', next_step_date: '2026-10-16', ...over });

describe('prospects’ dated next steps on the coach’s calendar', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-10-14T18:40:00Z'));
    logServer.mockReset();
  });
  afterEach(() => vi.useRealTimers());
  const asked: Array<Array<[string, unknown[]]>> = [];
  const base = () => ({
    golf_team_settings: { data: { timezone: 'America/New_York' } },
    golf_teams: { data: { name: 'Varsity' } },
    golf_team_members: { data: [] },
    golf_player_classes: { data: [] },
    golf_event_attendance: { data: [] },
    golf_coach_blocked_time: { data: [] },
    golf_travel_itineraries: { data: [] },
    golf_events: { data: [], count: 1 },
    golf_recruits: (filters: Array<[string, unknown[]]>) => (asked.push(filters), { data: [step()] }),
  });
  const load = (role: 'coach' | 'player') => loadCalendar({ role, teamId: 't1', viewerPlayerId: role === 'player' ? 'p1' : null, coachId: role === 'coach' ? 'c1' : undefined, view: 'week', date: '2026-10-14' } as Parameters<typeof loadCalendar>[0]);

  it('a coach sees the visit on its day, read by team and window', async () => {
    asked.length = 0;
    tables.current = base();
    const d = await load('coach');
    expect(d.events.filter((e) => e.prospect)).toEqual([expect.objectContaining({ id: 'prospect-r1', date: '2026-10-16', title: 'Mara Ellison · Campus visit', allDay: true, canEdit: false, prospect: { id: 'r1', name: 'Mara Ellison', step: 'Campus visit' } })]);
    expect(asked).toHaveLength(1);
    expect(asked[0]).toContainEqual(['eq', ['team_id', 't1']]);
    expect(asked[0]).toContainEqual(['gte', ['next_step_date', d.range.from]]);
    expect(asked[0]).toContainEqual(['lte', ['next_step_date', d.range.to]]);
  });

  it('a player’s calendar never asks for prospects, and never holds one', async () => {
    asked.length = 0;
    tables.current = base();
    const d = await load('player');
    expect(asked).toEqual([]);
    expect(JSON.stringify(d)).not.toContain('Ellison');
  });

  it('a failed read leaves the layer out, is logged, and the calendar still loads', async () => {
    tables.current = { ...base(), golf_recruits: { error: { message: 'boom' } } };
    const d = await load('coach');
    expect(d.eventsError).toBe(false);
    expect(d.events).toEqual([]);
    expect(logServer).toHaveBeenCalledWith('calendar', 'prospectSteps', expect.anything(), 'calendar');
  });

  it('a step with no date or outside the window draws nothing, one with no label says Next step, and none blocks the coach’s day', () => {
    const range = { from: '2026-10-01', to: '2026-10-31' };
    expect(prospectStepRows([step({ next_step_date: null }), step({ next_step_date: '2026-11-02' })], range)).toEqual([]);
    const [row] = prospectStepRows([step({ next_step_label: ' ' })], range);
    expect(row!.title).toBe('Mara Ellison · Next step');
    expect(coachBlocksOn([row!], '2026-10-16')).toEqual([]);
  });
});

describe('a prospect’s step opened on the calendar', () => {
  // The page keeps its own clock, and the agenda folds earlier days: the fixture's today is the day.
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(`${PREVIEW_CALENDAR.today}T16:00:00Z`));
  });
  afterEach(() => vi.useRealTimers());

  it.each(['week', 'month', 'agenda'] as const)('shows on %s, and opens to the prospect in Recruiting with nothing to edit or remove', async (view) => {
    const date = PREVIEW_CALENDAR.today;
    const events = [...PREVIEW_CALENDAR.events, ...prospectStepRows([step({ next_step_date: date })], PREVIEW_CALENDAR.range)];
    render(
      <LazyMotion features={domAnimation}>
        <ToastProvider>
          <div className="ch-root" data-ui="clubhouse">
            <Calendar data={{ ...PREVIEW_CALENDAR, view, anchor: date, events }} initialEvent="prospect-r1" />
          </div>
        </ToastProvider>
      </LazyMotion>,
    );
    const link = await screen.findByRole('link', { name: /Open in Recruiting/ });
    expect(link.getAttribute('href')).toBe('/golf/dashboard/recruiting?prospect=r1');
    const panel = link.closest('.ch-in') as HTMLElement;
    expect(within(panel).getByRole('heading', { name: 'Mara Ellison' })).toBeTruthy();
    expect(within(panel).getByText(/Only coaches see this/)).toBeTruthy();
    expect(within(panel).queryByRole('button', { name: /Remove|Edit|More actions/ })).toBeNull();
    const rows = [...document.querySelectorAll('[data-ch-sheet-title], .ch-ev, .ch-ag__a, button')].filter((n) => !panel.contains(n) && /Mara Ellison/.test(n.textContent ?? ''));
    expect(rows.length).toBeGreaterThan(0);
    expect(rows.some((n) => /busy/i.test(n.textContent ?? ''))).toBe(false);
  });
});
