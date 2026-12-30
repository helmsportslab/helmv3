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
const phone = vi.hoisted(() => ({ on: true }));
vi.mock('../../../lib/use-phone', async (orig) => ({ ...(await orig<object>()), useChPhone: () => phone.on }));
const zone = vi.hoisted(() => ({ tz: 'America/Phoenix' as string | null }));
vi.mock('../device-zone', () => ({ useDeviceZone: () => zone.tz, readDeviceZone: () => zone.tz }));

import type { ChCalendarData } from '../../../data/calendar';
import { yourTimeLine, zoneGapMin, zoneGapWords, type ChCalEvent } from '../model';
import { Calendar } from '../Calendar';
import { ToastProvider } from '../../../ui/Toast';
import { PREVIEW_CALENDAR_PLAYER } from '../../../preview/fixtures-calendar';
import '../../../__tests__/dialog-polyfill';

afterEach(() => {
  cleanup();
  zone.tz = 'America/Phoenix';
  phone.on = true;
});

const ET = 'America/New_York';
const DAY = '2026-12-04';
const ev = (over: Partial<ChCalEvent> = {}): ChCalEvent => ({
  id: 'r1',
  type: 'tournament',
  title: 'Desert Classic R1',
  date: DAY,
  start: 8 + 10 / 60,
  end: 13.5,
  allDay: false,
  location: 'Grayhawk Raptor',
  notes: null,
  recurring: null,
  people: ['jonah'],
  rsvp: {},
  rsvpRequired: false,
  owner: null,
  busyOnly: false,
  instructor: null,
  pattern: null,
  canEdit: false,
  cancelled: false,
  seriesId: null,
  // 8:10 AM Eastern = 13:10 UTC in December.
  startIso: '2026-12-04T13:10:00Z',
  span: null,
  ...over,
});

describe('CAL-11: the gap between the team’s zone and the device’s, worked out per instant', () => {
  it('Eastern is 2 hours ahead of Phoenix in winter and 3 in summer (Phoenix keeps no DST)', () => {
    expect(zoneGapMin(Date.parse('2026-12-04T13:10:00Z'), ET, 'America/Phoenix')).toBe(120);
    expect(zoneGapMin(Date.parse('2026-07-04T13:10:00Z'), ET, 'America/Phoenix')).toBe(180);
    // Across the 1 November change: the day before it is 3 hours, the day after 2.
    expect(zoneGapMin(Date.parse('2026-10-31T16:00:00Z'), ET, 'America/Phoenix')).toBe(180);
    expect(zoneGapMin(Date.parse('2026-11-02T16:00:00Z'), ET, 'America/Phoenix')).toBe(120);
  });

  it('says it in words, and is silent when the zones agree or the device’s is unknown', () => {
    expect(zoneGapWords(120)).toBe('2 hours ahead of you');
    expect(zoneGapWords(-60)).toBe('1 hour behind you');
    expect(zoneGapWords(-330)).toBe('5 hours 30 minutes behind you');
    expect(zoneGapWords(zoneGapMin(Date.now(), ET, ET))).toBeNull();
    expect(zoneGapWords(zoneGapMin(Date.now(), ET, null))).toBeNull();
  });

  it('a row’s local reading: “6:10 AM your time”, the day named when it falls on another, nothing for all day', () => {
    expect(yourTimeLine(ev(), ET, 'America/Phoenix')).toBe('6:10 AM your time');
    expect(yourTimeLine(ev(), ET, ET)).toBeNull();
    expect(yourTimeLine(ev({ allDay: true, start: null, end: null }), ET, 'America/Phoenix')).toBeNull();
    // 12:30 AM Eastern on Fri is 9:30 PM Thu in Los Angeles.
    expect(yourTimeLine(ev({ start: 0.5, startIso: '2026-12-04T05:30:00Z' }), ET, 'America/Los_Angeles')).toBe('9:30 PM Thu your time');
    expect(yourTimeLine(ev(), ET, 'America/Phoenix', '24')).toBe('06:10 your time');
  });
});

function mount(data: ChCalendarData, initialEvent?: string) {
  return render(
    <LazyMotion features={domAnimation}>
      <ToastProvider>
        <div className="ch-root" data-ui="clubhouse">
          <Calendar frozen data={data} initialEvent={initialEvent} />
        </div>
      </ToastProvider>
    </LazyMotion>,
  );
}
const data: ChCalendarData = { ...PREVIEW_CALENDAR_PLAYER, timezone: ET, zoneLabel: 'Eastern time', today: DAY, nowHour: 5, anchor: DAY, view: 'day', range: { from: '2026-11-29', to: '2026-12-12' }, events: [ev()] };

describe('CAL-11 on the page', () => {
  it('the line under the phone’s date reads “2026, Eastern (2 hours ahead of you)”, and the row adds “6:10 AM your time”', () => {
    const { container } = mount(data);
    expect(container.querySelector('.ch-calm-mast__t p')!.textContent).toBe('2026, Eastern (2 hours ahead of you)');
    expect(container.querySelector('.ch-zone-gap')).not.toBeNull();
    const row = screen.getAllByText('Desert Classic R1').map((t) => t.closest<HTMLButtonElement>('button.ch-calm-ev')).find(Boolean)!;
    expect(row.querySelector('.ch-calm-ev__yours')!.textContent).toBe('6:10 AM your time');
    expect(row.querySelector('.ch-sr-only')!.textContent).toMatch(/ to 1:30 PM, 6:10 AM your time/);
  });

  it('the sheet’s time fact adds it under the team’s time', () => {
    mount(data, 'r1');
    expect(document.querySelector('.ch-in__yours')!.textContent).toBe('6:10 AM your time');
  });

  it('silent when the phone is in the team’s zone', () => {
    zone.tz = ET;
    const { container } = mount(data);
    expect(container.querySelector('.ch-calm-mast__t p')!.textContent).toBe('2026, Eastern');
    expect(container.querySelector('.ch-calm-ev__yours')).toBeNull();
  });

  it('the desk masthead says it too', () => {
    phone.on = false;
    const { container } = mount(data);
    expect(container.querySelector('.ch-cal-sub .ch-zone-gap')!.textContent).toBe(' · 2 hours ahead of you');
  });
});
