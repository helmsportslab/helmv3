import { LazyMotion, domAnimation } from 'motion/react';
import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/supabase/server', () => ({ createClient: vi.fn() }));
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

import { viewFromAddress, type ChCalendarData } from '../../../data/calendar';
import { homeView, type ChCalEvent } from '../model';
import { Calendar } from '../Calendar';
import { ToastProvider } from '../../../ui/Toast';
import { PhoneChromeProvider, usePhoneChromeState } from '../../../shell/phone-chrome';
import { PREVIEW_CALENDAR_PLAYER } from '../../../preview/fixtures-calendar';
import '../../../__tests__/dialog-polyfill';

afterEach(cleanup);

describe('CAL-2: a player’s Calendar opens on Up next; any address still wins', () => {
  it('with no view, date or event, a player lands on the List and a coach on the week (Day on the phone)', () => {
    expect(homeView('player')).toBe('agenda');
    expect(homeView('coach')).toBe('week');
    expect(viewFromAddress('player', {})).toBe('agenda');
    expect(viewFromAddress('coach', {})).toBe('week');
  });

  it('?view, ?date or ?event decides as before (60102)', () => {
    expect(viewFromAddress('player', { view: 'day' })).toBe('day');
    expect(viewFromAddress('player', { view: 'week' })).toBe('week');
    expect(viewFromAddress('player', { date: '2026-12-04' })).toBe('week');
    expect(viewFromAddress('player', { event: 'e9' })).toBe('week');
    expect(viewFromAddress('player', { view: 'nonsense' })).toBe('week');
  });
});

const DAY = '2026-12-03';
const ev = (id: string, over: Partial<ChCalEvent> = {}): ChCalEvent => ({
  id,
  type: 'meeting',
  title: `Meeting ${id}`,
  date: '2026-12-04',
  start: 18.25,
  end: 18.75,
  allDay: false,
  location: 'Clubhouse',
  notes: null,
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
  startIso: '2026-12-04T23:15:00Z',
  span: null,
  ...over,
});

function mount(over: Partial<ChCalendarData>) {
  const data: ChCalendarData = { ...PREVIEW_CALENDAR_PLAYER, timezone: 'America/New_York', today: DAY, nowHour: 9, anchor: DAY, view: 'agenda', range: { from: '2026-11-29', to: '2026-12-12' }, ...over };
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

describe('CAL-2 with the owner’s accept: To accept heads a player’s List, quietly', () => {
  it('each event still to accept, soonest first, with no deadline line; accepted and cancelled ones are left out', () => {
    const { container } = mount({
      events: [
        ev('late', { date: '2026-12-08', startIso: '2026-12-08T23:15:00Z' }),
        ev('soon', { rsvpDeadline: '2026-12-04T17:00:00Z' }),
        // On its own day, so it clashes with nothing.
        ev('done', { date: '2026-12-05', startIso: '2026-12-05T23:15:00Z', rsvp: { jonah: 'accepted' } }),
        ev('off', { cancelled: true }),
      ],
    });
    const sec = container.querySelector('.ch-mt') as HTMLElement;
    expect(within(sec).getByRole('heading').textContent).toBe('To accept');
    expect(sec.querySelector('.ch-mt__h .ch-num')!.textContent).toMatch(/2.* to accept$/);
    expect([...sec.querySelectorAll('b')].map((b) => b.textContent)).toEqual(['Meeting soon', 'Meeting late']);
    expect(sec.textContent).not.toMatch(/Reply by|Replies close/);
    expect(within(sec).getAllByText('Accept')).toHaveLength(2);
    // It sits above the coming days.
    expect(sec.compareDocumentPosition(container.querySelector('.ch-ag, .ch-ag__row')!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('a tap opens the event with Accept first', async () => {
    const { container } = mount({ events: [ev('soon')] });
    (container.querySelector('.ch-mt__open') as HTMLButtonElement).click();
    const dialog = await screen.findByRole('dialog', { name: 'Meeting soon' });
    expect(dialog.querySelector('.ch-in__reply')!.compareDocumentPosition(dialog.querySelector('.ch-in__facts')!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('one quiet line when none is owed, and nothing when replies didn’t load (never “nothing owed”)', () => {
    // The page reads about six weeks past today; a window that stops sooner says nothing about what is ahead.
    const quiet = mount({ events: [ev('done', { rsvp: { jonah: 'accepted' } })], range: { from: '2026-11-29', to: '2027-01-16' } });
    expect(quiet.container.querySelector('.ch-mt')!.textContent).toBe('Nothing to accept');
    quiet.unmount();
    const failed = mount({ events: [ev('soon')], rsvpError: true });
    // The card says the replies didn’t load; it lists nothing and claims nothing.
    expect(failed.container.querySelector('.ch-mt:not(.ch-mt--note)')).toBeNull();
    expect(screen.queryByText('Nothing to accept')).toBeNull();
  });

  it('replies that didn’t load leave the overlaps, which come from the events', () => {
    const { container } = mount({ ...PREVIEW_CALENDAR_PLAYER, rsvpError: true });
    expect(container.querySelector('.ch-mt--note')).not.toBeNull();
    expect(container.querySelector('.ch-mt__clash')).not.toBeNull();
    expect(container.querySelector('.ch-mt__do')).toBeNull();
  });

  it('Month keeps its arrows when the events didn’t load, and gives no count', () => {
    const { container } = mount({ ...PREVIEW_CALENDAR_PLAYER, view: 'month', eventsError: true });
    expect(screen.getByRole('button', { name: 'Previous month' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Next month' })).toBeTruthy();
    expect(container.querySelector('.ch-calm-mcard')!.textContent).not.toMatch(/team event/i);
  });
});

describe('A player’s Subscribe sits in More, not in the top bar (Calendar’s approved design)', () => {
  // The shell's top bar hands its slot to the page, which draws its title and key into it.
  function Bar() {
    return <header ref={usePhoneChromeState().setSlot} data-testid="bar" />;
  }
  const page = (data: ChCalendarData) =>
    render(
      <LazyMotion features={domAnimation}>
        <PhoneChromeProvider>
          <ToastProvider>
            <Bar />
            <div className="ch-root" data-ui="clubhouse">
              <Calendar frozen data={data} />
            </div>
          </ToastProvider>
        </PhoneChromeProvider>
      </LazyMotion>,
    );

  it('the bar holds no Subscribe key for a player, and a coach keeps New event there', () => {
    page(PREVIEW_CALENDAR_PLAYER);
    expect(screen.getByTestId('bar').textContent).toContain('Calendar');
    expect(within(screen.getByTestId('bar')).queryByRole('button', { name: /Subscribe/ })).toBeNull();
    cleanup();
    page({ ...PREVIEW_CALENDAR_PLAYER, role: 'coach', viewerPlayerId: null });
    expect(within(screen.getByTestId('bar')).getByRole('button', { name: 'New event' })).toBeTruthy();
  });
});
