import { LazyMotion, domAnimation } from 'motion/react';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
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

function mount(data: ChCalendarData, initialEvent: string) {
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

const data = (e: ChCalEvent): ChCalendarData => ({ ...PREVIEW_CALENDAR_PLAYER, today: DAY, nowHour: 9, anchor: DAY, view: 'day', range: { from: '2026-11-29', to: '2026-12-12' }, timezone: TZ, events: [e] });

/** A server answer the test settles by hand, so the moment before it lands can be read. */
function deferred<T>() {
  let settle!: (v: T) => void;
  let fail!: (e: unknown) => void;
  const promise = new Promise<T>((res, rej) => ((settle = res), (fail = rej)));
  return { promise, settle, fail };
}
const reply = (c: HTMLElement) => c.querySelector('.ch-in__reply') as HTMLElement;

/**
 * Continuity pass (2026-12-16): Accept is instant. The tap reads Accepted before the server answers; a refusal or a
 * dropped connection puts Accept back with the error toast and the error haptic; one tap writes once.
 */
describe('an RSVP accept shows at once and goes back if refused', () => {
  it('reads Accepted before the server answers, and stays once it confirms (one write)', async () => {
    const answer = deferred<{ success: boolean }>();
    respond.mockReturnValue(answer.promise);
    const { container } = mount(data(ev()), 'meet');
    fireEvent.click(within(reply(container)).getByRole('button', { name: 'Accept' }));
    expect(reply(container).textContent).toBe('Accepted');
    await act(async () => answer.settle({ success: true }));
    expect(reply(container).textContent).toBe('Accepted');
    expect(respond).toHaveBeenCalledTimes(1);
    expect(respond).toHaveBeenCalledWith('meet', 'accepted');
    expect(haptic).not.toHaveBeenCalledWith('error');
  });

  it('a refusal puts Accept back, with the error toast and the error haptic', async () => {
    const answer = deferred<{ success: boolean; error?: string }>();
    respond.mockReturnValue(answer.promise);
    const { container } = mount(data(ev()), 'meet');
    fireEvent.click(within(reply(container)).getByRole('button', { name: 'Accept' }));
    expect(reply(container).textContent).toBe('Accepted');
    await act(async () => answer.settle({ success: false, error: 'It can’t be accepted now.' }));
    expect(within(reply(container)).getByRole('button', { name: 'Accept' })).toBeTruthy();
    expect(haptic).toHaveBeenCalledWith('error');
    expect(await screen.findByText(/Couldn’t accept Team meeting/)).toBeTruthy();
    expect(respond).toHaveBeenCalledTimes(1);
  });

  it('a write that never reached the server goes back too, never left showing as sent', async () => {
    const answer = deferred<{ success: boolean }>();
    respond.mockReturnValue(answer.promise);
    const { container } = mount(data(ev()), 'meet');
    fireEvent.click(within(reply(container)).getByRole('button', { name: 'Accept' }));
    await act(async () => answer.fail(new Error('Failed to fetch')));
    expect(within(reply(container)).getByRole('button', { name: 'Accept' })).toBeTruthy();
    expect(haptic).toHaveBeenCalledWith('error');
    expect(respond).toHaveBeenCalledTimes(1);
  });
});
