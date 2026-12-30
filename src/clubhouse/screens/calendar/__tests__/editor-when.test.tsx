import { LazyMotion, domAnimation } from 'motion/react';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// The event form's times and dates: CAL-C49 (typed times stay as typed), CAL-C50 (an end date), CAL-C51 (early and late
// slots) and CAL-C61 (what the calendar link promises).

vi.mock('@/clubhouse/lib/haptics', () => ({ haptic: vi.fn() }));
vi.mock('@/clubhouse/lib/track', () => ({ chReport: vi.fn(), chTrail: vi.fn(), chTagSession: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn() }) }));
const a = vi.hoisted(() => ({ create: vi.fn(), repeat: vi.fn(), update: vi.fn() }));
vi.mock('@/app/golf/actions/calendar-events', () => ({ createGolfEvent: a.create, updateGolfEvent: a.update, deleteGolfEvent: vi.fn(), deleteGolfEventPermanently: vi.fn(), respondToEvent: vi.fn() }));
vi.mock('@/app/golf/actions/tournaments-calendar', () => ({ createTournamentFromCalendar: vi.fn(), updateTournamentRound: vi.fn(), setTournamentCancelled: vi.fn(), untrackTournament: vi.fn() }));
vi.mock('@/app/golf/actions/recurring-events', () => ({ createRecurringEvent: a.repeat, deleteRecurringEvent: vi.fn(), editRecurringEvent: vi.fn() }));
vi.mock('@/app/golf/actions/calendar-feeds', () => ({ getCalendarFeeds: vi.fn(async () => ({ success: true, data: [] })), createCalendarFeed: vi.fn(), regenerateCalendarFeed: vi.fn(), deleteCalendarFeed: vi.fn() }));
vi.mock('@/app/golf/actions/course-library', () => ({ listCoursesStrict: vi.fn(async () => []), getTeamSavedCourses: vi.fn(async () => []), getCourseDetail: vi.fn() }));

import '../../../__tests__/dialog-polyfill';
import { ClubhouseMarker } from '../../../shell/context';
import { ToastProvider } from '../../../ui/Toast';
import { openTimes, type ChCalEvent } from '../model';
import { EventEditor, SubscribeSheet, type EditorSeed } from '../editor';

beforeEach(() => {
  a.create.mockResolvedValue({ success: true, data: { eventId: 'new-1' } });
  a.repeat.mockResolvedValue({ success: true, data: { eventId: 'new-1' } });
  a.update.mockResolvedValue({ success: true });
  window.matchMedia = ((q: string) => ({ matches: false, media: q, addEventListener: () => undefined, removeEventListener: () => undefined, addListener: () => undefined, removeListener: () => undefined })) as unknown as typeof window.matchMedia;
});
afterEach(() => {
  act(() => undefined);
  cleanup();
  vi.clearAllMocks();
  localStorage.clear();
});

const PEOPLE = [{ id: 'p1', name: 'Player One', initials: 'PO', role: 'player' as const }];
const event = (o: Partial<ChCalEvent> = {}) =>
  ({
    id: 'ev-1', type: 'practice', title: 'Range work', date: '2026-11-17', start: 15, end: 17, allDay: false, location: null, notes: null, recurring: null,
    people: ['p1'], rsvp: {}, rsvpRequired: false, owner: null, busyOnly: false, instructor: null, pattern: null, canEdit: true, cancelled: false, seriesId: null, startIso: '2026-11-17T20:00:00Z', span: null, ...o,
  }) as unknown as ChCalEvent;
const wrap = (ui: React.ReactElement) =>
  render(
    <LazyMotion features={domAnimation}>
      <ToastProvider>
        <ClubhouseMarker {...{ role: 'coach' as const }} userId="coach-1">
          {ui}
        </ClubhouseMarker>
      </ToastProvider>
    </LazyMotion>,
  );
function show(seed: EditorSeed = { event: null }, events: ChCalEvent[] = []) {
  wrap(<EventEditor seed={seed} onClose={vi.fn()} onSaved={vi.fn()} events={seed.event ? [seed.event, ...events] : events} people={PEOPLE as never} teamId="team-1" timezone="America/New_York" today="2026-11-17" nowHour={9} />);
  return within(screen.getAllByRole('dialog').find((d) => d.hasAttribute('open')) as HTMLElement);
}

describe('A typed time is saved as it was typed (CAL-C49)', () => {
  it('3:40 PM saves 15:40, and the end keeps the length', async () => {
    const u = userEvent.setup();
    const form = show({ event: event({ start: 15, end: 16 + 1 / 3 }) });
    fireEvent.change(form.getByLabelText('Start time'), { target: { value: '15:40' } });
    await u.click(form.getByRole('button', { name: 'Save changes' }));
    await waitFor(() => expect(a.update).toHaveBeenCalledTimes(1));
    expect(a.update.mock.calls[0]![1]).toMatchObject({ startTime: '15:40', endTime: '17:00' });
  });

  it('a typed end stays too', async () => {
    const u = userEvent.setup();
    const form = show({ event: event() });
    fireEvent.change(form.getByLabelText('End time'), { target: { value: '16:50' } });
    await u.click(form.getByRole('button', { name: 'Save changes' }));
    await waitFor(() => expect(a.update).toHaveBeenCalledTimes(1));
    expect(a.update.mock.calls[0]![1]).toMatchObject({ startTime: '15:00', endTime: '16:50' });
  });
});

describe('An all-day event can end on a later day (CAL-C50)', () => {
  it('Friday to Sunday saves one event over three days, and the summary says both', async () => {
    const u = userEvent.setup();
    const form = show();
    await u.type(form.getByRole('textbox', { name: 'Event title' }), 'Trip');
    expect(form.queryByLabelText('Ends')).toBeNull();
    await u.click(form.getByRole('checkbox', { name: 'All day' }));
    fireEvent.change(form.getByLabelText('Date'), { target: { value: '2026-11-20' } });
    fireEvent.change(form.getByLabelText('Ends'), { target: { value: '2026-11-22' } });
    expect(form.getByText('Fri, Nov 20 – Sun, Nov 22 · All day')).toBeTruthy();
    await u.click(form.getByRole('button', { name: 'Add event' }));
    await waitFor(() => expect(a.create).toHaveBeenCalledTimes(1));
    expect(a.create.mock.calls[0]![0]).toMatchObject({ allDay: true, startDate: '2026-11-20', endDate: '2026-11-22' });
  });

  it('an end before the start is not taken, and a new start keeps the length', () => {
    const form = show({ event: event({ allDay: true, start: null, end: null, date: '2026-11-20', span: { from: '2026-11-20', to: '2026-11-22' } }) });
    fireEvent.change(form.getByLabelText('Ends'), { target: { value: '2026-11-18' } });
    expect(form.getByText('Fri, Nov 20 – Sun, Nov 22 · All day')).toBeTruthy();
    fireEvent.change(form.getByLabelText('Date'), { target: { value: '2026-11-27' } });
    expect(form.getByText('Fri, Nov 27 – Sun, Nov 29 · All day')).toBeTruthy();
  });

  it('a changed end alone is a change: closing asks first', async () => {
    const u = userEvent.setup();
    const form = show({ event: event({ allDay: true, start: null, end: null, date: '2026-11-20' }) });
    fireEvent.change(form.getByLabelText('Ends'), { target: { value: '2026-11-22' } });
    await u.click(form.getByRole('button', { name: 'Close' }));
    expect(screen.getByRole('heading', { name: 'Discard your changes?' })).toBeTruthy();
  });

  it('a repeating event is one day at a time, so it asks for no end date', async () => {
    const u = userEvent.setup();
    const form = show();
    await u.type(form.getByRole('textbox', { name: 'Event title' }), 'Trip');
    await u.click(form.getByRole('checkbox', { name: 'All day' }));
    fireEvent.change(form.getByLabelText('Ends'), { target: { value: '2026-11-19' } });
    await u.click(form.getByRole('radio', { name: 'Weekly' }));
    expect(form.queryByLabelText('Ends')).toBeNull();
    expect(form.getByText('Tue, Nov 17 · All day')).toBeTruthy();
  });
});

describe('Find a time covers the team’s day (CAL-C51)', () => {
  it('offers a free 6 AM slot when the rest of the day is full', () => {
    const full = event({ id: 'full', start: 8, end: 21 });
    expect(openTimes([full], ['p1'], '2026-11-17', 2, undefined, 7)).toEqual([[6, 8]]);
  });
  it('and one that ends at 9 PM', () => {
    const full = event({ id: 'full', start: 6, end: 19 });
    expect(openTimes([full], ['p1'], '2026-11-17', 2, undefined, 19)).toEqual([[19, 21]]);
  });
  it('goes as early as the team’s own events do', () => {
    const early = event({ id: 'early', date: '2026-11-10', start: 5.5, end: 7 });
    const full = event({ id: 'full', start: 7, end: 21 });
    expect(openTimes([early, full], ['p1'], '2026-11-17', 2, undefined, 7)).toEqual([[5, 7]]);
  });
  it('the band in the form can sit at 6 AM', () => {
    const form = show({ event: event({ start: 7, end: 8 }) });
    const band = form.getByRole('slider', { name: 'Event time' });
    fireEvent.keyDown(band, { key: 'ArrowLeft', shiftKey: true });
    expect(band.getAttribute('aria-valuetext')).toBe('6:00 AM to 7:00 AM');
    fireEvent.keyDown(band, { key: 'ArrowLeft', shiftKey: true });
    expect(band.getAttribute('aria-valuetext')).toBe('6:00 AM to 7:00 AM');
  });
});

describe('What the calendar link promises (CAL-C61)', () => {
  it('never says an hour, and points to Helm for changes on the day', () => {
    wrap(<SubscribeSheet open onClose={vi.fn()} {...{ role: 'player' as const }} />);
    const words = screen.getByRole('dialog').textContent ?? '';
    expect(words).not.toMatch(/within an hour/);
    expect(words).toMatch(/usually shows within a few hours, and Google can take up to a day/);
    expect(words).toMatch(/check here/i);
  });
});

describe('An event with no end time keeps none until the coach picks one (CAL-C56)', () => {
  const open = event({ start: 15, end: 16, noEnd: true });
  it('a new title sends no end', async () => {
    const u = userEvent.setup();
    const form = show({ event: open });
    expect(form.getByText('No end time yet. Pick one if you know it.')).toBeTruthy();
    await u.type(form.getByLabelText('Event title'), ' 2');
    await u.click(form.getByRole('button', { name: 'Save changes' }));
    await waitFor(() => expect(a.update).toHaveBeenCalledTimes(1));
    const sent = a.update.mock.calls[0]![1] as Record<string, unknown>;
    expect(sent.startTime).toBe('15:00');
    expect(sent.endTime).toBeUndefined();
    expect(sent.endDate).toBeUndefined();
  });
  it('a picked end is sent, also when it is the hour it was drawn as', async () => {
    const u = userEvent.setup();
    const form = show({ event: open });
    fireEvent.change(form.getByLabelText('End time'), { target: { value: '17:00' } });
    fireEvent.change(form.getByLabelText('End time'), { target: { value: '16:00' } });
    await u.click(form.getByRole('button', { name: 'Save changes' }));
    await waitFor(() => expect(a.update).toHaveBeenCalledTimes(1));
    expect(a.update.mock.calls[0]![1]).toMatchObject({ endTime: '16:00' });
  });
});
