import { LazyMotion, domAnimation } from 'motion/react';
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../../lib/haptics', () => ({ haptic: vi.fn() }));
vi.mock('../../../lib/track', () => ({ chReport: vi.fn(), chTrail: vi.fn(), chTagSession: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn() }), redirect: vi.fn() }));
vi.mock('../../../lib/track-server', () => ({ chLogServer: vi.fn() }));
vi.mock('@/lib/auth/session', () => ({ getGolfSessionProfile: vi.fn() }));
vi.mock('../../../routes/team', () => ({ resolveClubhouseTeam: vi.fn() }));
const ok = vi.hoisted(() => vi.fn(() => Promise.resolve({ success: true, data: [] })));
vi.mock('@/app/golf/actions/calendar-events', () => ({ createGolfEvent: ok, updateGolfEvent: ok, deleteGolfEvent: ok, respondToEvent: ok }));
vi.mock('@/app/golf/actions/calendar-blocked-time', () => ({ addCoachBlockedTime: ok, deleteCoachBlockedTime: ok }));
vi.mock('@/app/golf/actions/recurring-events', () => ({ createRecurringEvent: ok, deleteRecurringEvent: ok, editRecurringEvent: ok }));
vi.mock('@/app/golf/actions/calendar-feeds', () => ({ getCalendarFeeds: ok, createCalendarFeed: ok, regenerateCalendarFeed: ok, deleteCalendarFeed: ok }));
vi.mock('@/app/golf/actions/event-documents', () => ({ getEventDocuments: ok, attachDocumentToEvent: ok, detachDocumentFromEvent: ok }));
vi.mock('@/app/golf/actions/documents', () => ({ getDocuments: ok }));
vi.mock('@/app/golf/actions/attendance', () => ({ getAttendanceReport: ok, markAttendance: ok }));
vi.mock('@/app/golf/actions/travel', () => ({ getItineraryForEvent: () => Promise.resolve({ success: true, data: null }) }));
vi.mock('../../../lib/use-phone', async (orig) => ({ ...(await orig<object>()), useChPhone: () => true }));

import type { ChCalendarData } from '../../../data/calendar';
import { inBand, runDay, type ChCalEvent } from '../model';
import { Calendar } from '../Calendar';
import { ToastProvider } from '../../../ui/Toast';
import { PREVIEW_CALENDAR } from '../../../preview/fixtures-calendar';
import '../../../__tests__/dialog-polyfill';

afterEach(cleanup);

const DAY = '2026-12-04';
const ev = (id: string, title: string, over: Partial<ChCalEvent> = {}): ChCalEvent => ({
  id,
  type: 'meeting',
  title,
  date: DAY,
  start: 18.5,
  end: 19.5,
  allDay: false,
  location: null,
  notes: null,
  recurring: null,
  people: ['jonah'],
  rsvp: {},
  rsvpRequired: false,
  owner: null,
  busyOnly: false,
  instructor: null,
  pattern: null,
  canEdit: true,
  cancelled: false,
  seriesId: null,
  startIso: '2026-12-04T23:30:00Z',
  span: null,
  ...over,
});
const invitational = ev('inv', 'Fall Invitational', { type: 'tournament', allDay: true, start: null, end: null, span: { from: '2026-12-03', to: '2026-12-05' } });
const trip = ev('trip', 'Team trip: Pinehurst', { type: 'travel', start: 0, end: 24, span: { from: '2026-12-03', to: '2026-12-06', start: 7, end: 18 } });
const dinner = ev('din', 'Team dinner');

describe('CAL-9: what sits in the band, and which day of the run it is', () => {
  it('all-day items and a timed run’s middle days; the run’s first and last days keep their times', () => {
    expect(inBand(invitational)).toBe(true);
    expect(inBand(trip)).toBe(true);
    expect(inBand({ ...trip, date: '2026-12-03' })).toBe(false);
    expect(inBand({ ...trip, date: '2026-12-06' })).toBe(false);
    expect(inBand(dinner)).toBe(false);
  });

  it('“Day 2 of 3” in team days; nothing for one day', () => {
    expect(runDay(invitational)).toEqual({ n: 2, of: 3 });
    expect(runDay(trip)).toEqual({ n: 2, of: 4 });
    expect(runDay(dinner)).toBeNull();
  });
});

function mount(events: ChCalEvent[]) {
  const data: ChCalendarData = { ...PREVIEW_CALENDAR, today: DAY, nowHour: 12, anchor: DAY, view: 'day', range: { from: '2026-11-29', to: '2026-12-12' }, events };
  return render(
    <LazyMotion features={domAnimation}>
      <ToastProvider>
        <div className="ch-root" data-ui="clubhouse">
          <Calendar frozen data={data} />
        </div>
      </ToastProvider>
    </LazyMotion>,
  );
}

describe('CAL-9 on the phone Day', () => {
  it('a band above the times holds the all-day items with “Day N of M”; the list below starts at the first time', () => {
    const { container } = mount([dinner, trip, invitational]);
    const band = container.querySelector('.ch-calm-band')!;
    expect([...band.querySelectorAll('.ch-calm-band__row b')].map((b) => b.textContent)).toEqual(['Fall Invitational', 'Team trip: Pinehurst']);
    expect([...band.querySelectorAll('.ch-calm-band__day')].map((d) => d.textContent)).toEqual(['Day 2 of 3', 'Day 2 of 4']);
    const agenda = container.querySelector('.ch-calm-agenda')!;
    expect(band.compareDocumentPosition(agenda) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect([...agenda.querySelectorAll('.ch-calm-ev b')].map((b) => b.textContent)).toEqual(['Team dinner']);
    // The heading's count is unchanged: every team event on the day.
    expect(container.querySelector('.ch-calm-dayk .ch-num')!.textContent).toMatch(/^3 events/);
  });

  it('a band row opens its event, as any row does', async () => {
    const { container } = mount([invitational]);
    (container.querySelector('.ch-calm-band__row') as HTMLButtonElement).click();
    expect(await screen.findByRole('dialog', { name: 'Fall Invitational' })).toBeTruthy();
    // No timed list when the day has only all-day items.
    expect(container.querySelector('.ch-calm-agenda')).toBeNull();
  });
});
