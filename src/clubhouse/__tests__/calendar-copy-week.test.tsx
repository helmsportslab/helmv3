/** CAL-3 (owner pick, 2026-12-03): More › Copy a week. Bridge IDs 60185 (the sheet) and 60691 (a part that fails). */
import { LazyMotion, domAnimation } from 'motion/react';
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../lib/haptics', () => ({ haptic: vi.fn() }));
vi.mock('../lib/track', () => ({ chReport: vi.fn(), chTrail: vi.fn(), chTagSession: vi.fn(), chSignal: vi.fn() }));
const router = vi.hoisted(() => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => router, redirect: vi.fn() }));
vi.mock('../lib/track-server', () => ({ chLogServer: vi.fn() }));
vi.mock('@/lib/auth/session', () => ({ getGolfSessionProfile: vi.fn() }));
vi.mock('../routes/team', () => ({ resolveClubhouseTeam: vi.fn() }));
const ok = vi.hoisted(() => vi.fn(() => Promise.resolve({ success: true, data: [] })));
const copy = vi.hoisted(() => vi.fn());
vi.mock('@/app/golf/actions/calendar-events', () => ({ createGolfEvent: ok, updateGolfEvent: ok, deleteGolfEvent: ok, respondToEvent: ok, copyGolfEventsToNextWeek: copy }));
vi.mock('@/app/golf/actions/calendar-blocked-time', () => ({ addCoachBlockedTime: ok, deleteCoachBlockedTime: ok }));
vi.mock('@/app/golf/actions/recurring-events', () => ({ createRecurringEvent: ok, deleteRecurringEvent: ok, editRecurringEvent: ok }));
vi.mock('@/app/golf/actions/calendar-feeds', () => ({ getCalendarFeeds: ok, createCalendarFeed: ok, regenerateCalendarFeed: ok, deleteCalendarFeed: ok }));
vi.mock('@/app/golf/actions/event-documents', () => ({ getEventDocuments: ok, attachDocumentToEvent: ok, detachDocumentFromEvent: ok }));
vi.mock('@/app/golf/actions/documents', () => ({ getDocuments: ok }));
vi.mock('@/app/golf/actions/attendance', () => ({ getAttendanceReport: ok, markAttendance: ok }));
vi.mock('@/app/golf/actions/travel', () => ({ getItineraryForEvent: () => Promise.resolve({ success: true, data: null }) }));

import type { ChCalendarData } from '../data/calendar';
import type { ChCalEvent, ChCalPerson } from '../screens/calendar/model';
import { copyClashes, copyRows, copyWeeksLine } from '../screens/calendar/copy-week-model';
import { Calendar } from '../screens/calendar/Calendar';
import { ToastProvider } from '../ui/Toast';
import { PREVIEW_CALENDAR } from '../preview/fixtures-calendar';
import './dialog-polyfill';

afterEach(cleanup);
beforeEach(() => {
  copy.mockReset();
  router.push.mockClear();
  router.replace.mockClear();
  router.refresh.mockClear();
});

const ev = (over: Partial<ChCalEvent>): ChCalEvent => ({
  id: 'x',
  type: 'practice',
  title: 'Short game',
  date: '2026-12-01',
  start: 13.5,
  end: 14.75,
  allDay: false,
  location: 'Range',
  notes: '',
  recurring: null,
  people: ['priya', 'jonah'],
  rsvp: {},
  rsvpRequired: false,
  owner: null,
  busyOnly: false,
  instructor: null,
  pattern: null,
  canEdit: true,
  cancelled: false,
  seriesId: null,
  startIso: '2026-12-01T18:30:00Z',
  span: null,
  ...over,
});
const WEEK: ChCalEvent[] = [
  ev({ id: 'sg', title: 'Short game' }),
  ev({ id: 'mtg', type: 'meeting', title: 'Team meeting', date: '2026-12-02', start: 18.25, end: 19 }),
  ev({ id: 'r1', type: 'tournament', title: 'Invitational R1', date: '2026-12-04', start: 8, end: 13 }),
  ev({ id: 'trip', type: 'travel', title: 'Bus to Pinehurst', date: '2026-12-03', start: 14, end: 18 }),
  ev({ id: 'lift', title: 'Lift', date: '2026-12-02', start: 6.5, end: 7.5, seriesId: 'series-1' }),
  ev({ id: 'gone', title: 'Rained out', date: '2026-12-03', cancelled: true }),
  ev({ id: 'cls-now', type: 'class', title: 'STAT 201', owner: 'priya', people: [], canEdit: false }),
  // Next week: Priya's class on Tue 8 Dec at the copy's time.
  ev({ id: 'cls-next', type: 'class', title: 'STAT 201', date: '2026-12-08', start: 13.5, end: 14.75, owner: 'priya', people: [], canEdit: false }),
];
const people = new Map<string, ChCalPerson>(PREVIEW_CALENDAR.people.map((p) => [p.id, p]));

describe('CAL-3 the sheet’s rows and clashes (60185)', () => {
  it('lists the week’s team events: practices ticked, meetings not, rounds, trips and a series’ days not tickable', () => {
    const rows = copyRows(WEEK, '2026-11-29');
    expect(rows.map((r) => [r.e.id, r.can, r.on, r.why])).toEqual([
      ['sg', true, true, undefined],
      ['lift', false, false, 'Part of a series, which already repeats'],
      ['mtg', true, false, undefined],
      ['trip', false, false, 'Trips aren’t copied'],
      ['r1', false, false, 'Rounds stay with Tournaments'],
    ]);
  });

  it('says a clash in words where the copy lands, against that week’s classes', () => {
    const clashes = copyClashes(WEEK, [WEEK[0]!, WEEK[1]!], people);
    expect(clashes.get('sg')).toBe('Overlaps Priya · STAT 201 on Tue, Dec 8');
    expect(clashes.has('mtg')).toBe(false);
    expect(copyWeeksLine('2026-11-29')).toBe('Sun, Nov 29 – Sat, Dec 5 to Sun, Dec 6 – Sat 12');
  });
});

function mount() {
  const data: ChCalendarData = { ...PREVIEW_CALENDAR, today: '2026-11-30', nowHour: 9, anchor: '2026-12-01', view: 'week', range: { from: '2026-11-15', to: '2027-01-12' }, events: WEEK };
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
async function openSheet() {
  const user = userEvent.setup();
  mount();
  await user.click(screen.getAllByRole('button', { name: /More/ })[0]!);
  await user.click(await screen.findByRole('menuitem', { name: 'Copy a week' }));
  const dialog = (await screen.findByRole('heading', { name: 'Copy a week' })).closest('dialog')!;
  return { user, d: within(dialog as HTMLElement) };
}

describe('CAL-3 More › Copy a week (60185)', () => {
  it('publishes the ticked events in one call, telling no one unless asked, and goes to the new week', async () => {
    copy.mockResolvedValue({ success: true, data: { items: [{ sourceId: 'sg', status: 'published', eventId: 'n1' }, { sourceId: 'mtg', status: 'published', eventId: 'n2' }] } });
    const { user, d } = await openSheet();
    expect(d.getByText('Sun, Nov 29 – Sat, Dec 5 to Sun, Dec 6 – Sat 12')).toBeTruthy();
    expect(d.getByText('Overlaps Priya · STAT 201 on Tue, Dec 8')).toBeTruthy();
    expect((d.getByRole('checkbox', { name: /Invitational R1/ }) as HTMLInputElement).disabled).toBe(true);
    await user.click(d.getByRole('checkbox', { name: /Team meeting/ }));
    expect((d.getByRole('switch', { name: 'Tell invited players' }) as HTMLInputElement).getAttribute('aria-checked') ?? 'false').toBe('false');
    await user.click(d.getByRole('button', { name: 'Publish 2 events' }));
    expect(copy).toHaveBeenCalledWith({ fromWeek: '2026-11-29', sourceIds: ['sg', 'mtg'], notify: false });
    expect(await screen.findByText('2 events published')).toBeTruthy();
    // The new week is on show, and the page reads again so the copies appear.
    expect(window.location.search).toContain('date=2026-12-06');
    expect(router.refresh).toHaveBeenCalled();
  });

  it('CH-8509: ticks changed and not published are asked about; unchanged, it closes at once', async () => {
    const { user, d } = await openSheet();
    await user.click(d.getByRole('switch', { name: 'Tell invited players' }));
    await user.click(d.getByRole('button', { name: 'Cancel' }));
    await user.click(await screen.findByRole('button', { name: 'Keep editing' }));
    expect((screen.getByRole('switch', { name: 'Tell invited players' }) as HTMLInputElement).checked).toBe(true);
    await user.click(screen.getByRole('switch', { name: 'Tell invited players' }));
    await user.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByRole('button', { name: 'Keep editing' })).toBeNull();
    await waitFor(() => expect(document.querySelector('dialog[open]')).toBeNull());
  });

  it('60691 CH-6025: a part that fails names what didn’t publish and offers Try again; the rest are kept', async () => {
    copy.mockResolvedValue({ success: false, error: 'Team meeting didn’t publish. The rest did.', data: { items: [{ sourceId: 'sg', status: 'published', eventId: 'n1' }, { sourceId: 'mtg', status: 'failed', title: 'Team meeting', error: 'x' }] } });
    const { user, d } = await openSheet();
    await user.click(d.getByRole('checkbox', { name: /Team meeting/ }));
    await user.click(d.getByRole('button', { name: 'Publish 2 events' }));
    expect(await screen.findByText('1 event published')).toBeTruthy();
    expect(screen.getByText('Team meeting didn’t publish. The rest did. Try again for the rest.')).toBeTruthy();
    // Said in the sheet, whose own button sends what is missing (approved design, 30 Dec 2026).
    expect(screen.getByRole('alert').closest('dialog')).not.toBeNull();
    await user.click(d.getByRole('button', { name: 'Publish 2 events' }));
    expect(copy).toHaveBeenCalledTimes(2);
    expect(copy.mock.calls[1]).toEqual(copy.mock.calls[0]);
  });
});
