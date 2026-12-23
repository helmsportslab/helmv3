import { LazyMotion, domAnimation } from 'motion/react';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// CAL-C07 to CAL-C09: the line under the time says who was really checked, on which dates, and never calls a player free it knows nothing about.

vi.mock('@/clubhouse/lib/haptics', () => ({ haptic: vi.fn() }));
vi.mock('@/clubhouse/lib/track', () => ({ chReport: vi.fn(), chTrail: vi.fn(), chTagSession: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn() }) }));
const ce = vi.hoisted(() => ({ create: vi.fn(), update: vi.fn() }));
vi.mock('@/app/golf/actions/calendar-events', () => ({ createGolfEvent: ce.create, updateGolfEvent: ce.update, deleteGolfEvent: vi.fn(), deleteGolfEventPermanently: vi.fn(), respondToEvent: vi.fn() }));
vi.mock('@/app/golf/actions/tournaments-calendar', () => ({ createTournamentFromCalendar: vi.fn(), updateTournamentRound: vi.fn(), setTournamentCancelled: vi.fn(), untrackTournament: vi.fn() }));
vi.mock('@/app/golf/actions/recurring-events', () => ({ createRecurringEvent: vi.fn(), deleteRecurringEvent: vi.fn(), editRecurringEvent: vi.fn() }));
vi.mock('@/app/golf/actions/calendar-feeds', () => ({ getCalendarFeeds: vi.fn(async () => ({ success: true, data: [] })), createCalendarFeed: vi.fn(), regenerateCalendarFeed: vi.fn(), deleteCalendarFeed: vi.fn() }));
vi.mock('@/app/golf/actions/course-library', () => ({ listCoursesStrict: vi.fn(async () => []), getTeamSavedCourses: vi.fn(async () => []), getCourseDetail: vi.fn() }));

import '../../../__tests__/dialog-polyfill';
import { ClubhouseMarker } from '../../../shell/context';
import { ToastProvider } from '../../../ui/Toast';
import { busyFor, findOverlaps, openTimes, type ChCalEvent, type ChCalPerson } from '../model';
import { freeCheck, freeWords, noScheduleOn, seriesWords, type ChClassTerms } from '../free-check';
import { EventEditor, type EditorSeed } from '../editor';

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  window.matchMedia = ((q: string) => ({ matches: false, media: q, addEventListener: () => undefined, removeEventListener: () => undefined, addListener: () => undefined, removeListener: () => undefined })) as unknown as typeof window.matchMedia;
});
afterEach(() => {
  act(() => vi.runOnlyPendingTimers());
  vi.useRealTimers();
  cleanup();
  vi.clearAllMocks();
  localStorage.clear();
});

const ev = (over: Partial<ChCalEvent> & { id: string }): ChCalEvent =>
  ({ title: 'Event', type: 'practice', date: '2026-11-17', start: 14, end: 16, allDay: false, people: [], rsvp: {}, owner: null, cancelled: false, canEdit: true, ...over }) as ChCalEvent;
const PEOPLE: ChCalPerson[] = [
  { id: 'p1', name: 'Eli Navarro', year: null },
  { id: 'p2', name: 'Jonah Park', year: null },
];
const byId = new Map(PEOPLE.map((p) => [p.id, p]));
const FALL: ChClassTerms = { p1: ['Fall 2026'], p2: ['Fall 2026'] };
const away = ev({ id: 't', title: 'Fall Invitational', type: 'tournament', allDay: true, start: null, end: null, people: ['p1'], rsvp: { p1: 'attending' } });
const day = '2026-11-17';
const check = (events: ChCalEvent[], terms: ChClassTerms | null = FALL, date = day) => freeCheck({ events, terms, invited: ['p1', 'p2'], date, win: [15, 16] });

describe('who is free on a date', () => {
  it('counts a player on an all-day event as away for the whole day', () => {
    expect(busyFor([away], 'p1', day).map((b) => [b.id, b.start, b.end])).toEqual([['t', 0, 24]]);
    expect(freeWords(check([away]), 2, byId, true)).toEqual({ tone: 'warn', text: 'Eli is away: Fall Invitational.' });
  });

  it('leaves out an all-day event that is cancelled or declined', () => {
    expect(busyFor([{ ...away, cancelled: true }], 'p1', day)).toEqual([]);
    expect(busyFor([{ ...away, rsvp: { p1: 'declined' } }], 'p1', day)).toEqual([]);
  });

  it('keeps suggesting times and marking overlaps from timed events only', () => {
    const practice = ev({ id: 'x', people: ['p1'], rsvp: { p1: 'attending' } });
    expect(findOverlaps([away, practice])).toEqual([]);
    expect(openTimes([away], ['p1'], day, 1, undefined, 15).length).toBeGreaterThan(0);
  });

  it('never calls a player with no classes saved free', () => {
    expect(freeWords(check([], { p1: ['Fall 2026'] }), 2, byId, true)).toEqual({ tone: 'quiet', text: '1 free. No class schedule for 1.' });
    expect(freeWords(check([], {}), 2, byId, true).text).toBe('No class schedules saved, so only team events were checked.');
    expect(freeWords(check([], null), 2, byId, false).text).toBe('No clash with team events. Class schedules didn’t load, so classes weren’t checked.');
  });

  it('counts last term’s classes as no schedule for this term, and flags nobody between terms', () => {
    expect(noScheduleOn(['Spring 2026'], day)).toBe(true);
    expect(noScheduleOn(['Fall 2026'], day)).toBe(false);
    expect(noScheduleOn([null], day)).toBe(false);
    expect(noScheduleOn(['Fall 2026'], '2026-12-28')).toBe(false);
    expect(noScheduleOn(['Fall 2026'], '2027-02-02')).toBe(true);
  });

  it('says a trip’s travellers are not known instead of calling them free', () => {
    const trip = ev({ id: 'trip', title: 'Pinehurst', type: 'travel', allDay: true, start: null, end: null, trip: { id: 'trip', leaves: null, returns: null } as never });
    expect(freeWords(check([trip]), 2, byId, true).text).toBe('Pinehurst is on this day. Who travels isn’t saved, so it wasn’t checked.');
  });

  it('says everyone is free only when everyone was checked', () => {
    expect(freeWords(check([]), 2, byId, true)).toEqual({ tone: 'ok', text: 'Everyone invited is free. Checked against classes and team events.' });
  });
});

describe('the dates of a repeating event', () => {
  const o = { invited: 2, classesRead: true, pending: false, failed: false };
  it('counts the dates that clash and names the first', () => {
    const cls = ev({ id: 'c', type: 'class', owner: 'p1', title: 'HIST 201', date: '2026-12-01', start: 15, end: 16 });
    const checks = ['2026-11-17', '2026-11-24', '2026-12-01'].map((d) => check([cls], FALL, d));
    expect(seriesWords(checks, 3, o)).toEqual({ tone: 'warn', text: '1 of 3 dates clashes: Tue, Dec 1.' });
  });
  it('never reads as free while a date is unchecked', () => {
    expect(seriesWords([check([])], 3, { ...o, pending: true })).toEqual({ tone: 'quiet', text: 'Checking 2 later dates.' });
    expect(seriesWords([check([])], 3, { ...o, failed: true })).toEqual({ tone: 'quiet', text: '2 later dates couldn’t be checked.' });
    expect(seriesWords([check([])], 1, o).tone).toBe('ok');
  });
});

describe('the editor’s line', () => {
  type Props = Partial<Parameters<typeof EventEditor>[0]>;
  const seed: EditorSeed = { event: null, date: day, invite: ['p1', 'p2'] };
  function show(props: Props) {
    render(
      <LazyMotion features={domAnimation}>
        <ToastProvider>
          <ClubhouseMarker {...{ role: 'coach' as const }} userId="coach-1">
            <EventEditor seed={seed} onClose={vi.fn()} onSaved={vi.fn()} events={[]} people={PEOPLE} teamId="team-1" timezone="America/New_York" today="2026-11-16" nowHour={9} {...props} />
          </ClubhouseMarker>
        </ToastProvider>
      </LazyMotion>,
    );
    return screen.getAllByRole('dialog').find((d) => d.hasAttribute('open')) as HTMLElement;
  }
  const range = { from: '2026-11-01', to: '2026-11-30' };

  it('names the players with no schedule instead of calling everyone free', () => {
    const d = show({ classTerms: { p1: ['Fall 2026'] }, range });
    expect(d.textContent).toContain('1 free. No class schedule for 1.');
    expect(d.textContent).not.toContain('Everyone invited is free');
    expect(within(d).getAllByText('No class schedule')).toHaveLength(1);
  });

  it('says who is away', () => {
    const d = show({ classTerms: FALL, range, events: [away] });
    expect(d.textContent).toContain('Eli is away: Fall Invitational.');
    expect(within(d).getByText('Away: Fall Invitational')).toBeTruthy();
  });

  it('asks the server for the dates that aren’t loaded, and says so until it answers', async () => {
    const checkDates = vi.fn(async (q: { dates: string[] }) => q.dates.map((date, i) => ({ date, busy: i === 0 ? ['p1'] : [], away: [], unscheduled: [], trips: [] })));
    const d = show({ classTerms: FALL, range, checkDates: checkDates as never });
    fireEvent.click(within(d).getByRole('radio', { name: 'Weekly' }));
    expect(d.textContent).toMatch(/Checking \d+ later dates\./);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(600);
    });
    expect(checkDates).toHaveBeenCalledTimes(1);
    expect(checkDates.mock.calls[0]![0].dates[0]).toBe('2026-12-01');
    expect(d.textContent).toMatch(/1 of 9 dates clashes: Tue, Dec 1\./);
  });

  it('says a date outside the loaded weeks couldn’t be checked when the read fails', async () => {
    const d = show({ classTerms: FALL, range: { from: '', to: '' }, checkDates: vi.fn(async () => []) as never });
    expect(d.textContent).toContain('Checking schedules for this date.');
    await act(async () => {
      await vi.advanceTimersByTimeAsync(600);
    });
    expect(d.textContent).toContain('Schedules for this date couldn’t be checked.');
  });
});
