import { LazyMotion, domAnimation } from 'motion/react';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// CAL-C12: a coach picks the days a practice repeats on, and a series edit changes its type and its players.

vi.mock('@/clubhouse/lib/haptics', () => ({ haptic: vi.fn() }));
vi.mock('@/clubhouse/lib/track', () => ({ chReport: vi.fn(), chTrail: vi.fn(), chTagSession: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn() }) }));
const a = vi.hoisted(() => ({ create: vi.fn(), edit: vi.fn(), update: vi.fn() }));
vi.mock('@/app/golf/actions/calendar-events', () => ({ createGolfEvent: vi.fn(), updateGolfEvent: a.update, deleteGolfEvent: vi.fn(), deleteGolfEventPermanently: vi.fn(), respondToEvent: vi.fn() }));
vi.mock('@/app/golf/actions/tournaments-calendar', () => ({ createTournamentFromCalendar: vi.fn(), updateTournamentRound: vi.fn(), setTournamentCancelled: vi.fn(), untrackTournament: vi.fn() }));
vi.mock('@/app/golf/actions/recurring-events', () => ({ createRecurringEvent: a.create, deleteRecurringEvent: vi.fn(), editRecurringEvent: a.edit }));
vi.mock('@/app/golf/actions/calendar-feeds', () => ({ getCalendarFeeds: vi.fn(async () => ({ success: true, data: [] })), createCalendarFeed: vi.fn(), regenerateCalendarFeed: vi.fn(), deleteCalendarFeed: vi.fn() }));
vi.mock('@/app/golf/actions/course-library', () => ({ listCoursesStrict: vi.fn(async () => []), getTeamSavedCourses: vi.fn(async () => []), getCourseDetail: vi.fn() }));

import '../../../__tests__/dialog-polyfill';
import { generateOccurrences, parseRecurrenceRule } from '@/lib/golf/recurrence';
import { ClubhouseMarker } from '../../../shell/context';
import { ToastProvider } from '../../../ui/Toast';
import type { ChCalEvent } from '../model';
import { EventEditor, type EditorSeed } from '../editor';

beforeEach(() => {
  a.create.mockResolvedValue({ success: true, data: { eventId: 'new-1' } });
  a.edit.mockResolvedValue({ success: true });
  window.matchMedia = ((q: string) => ({ matches: false, media: q, addEventListener: () => undefined, removeEventListener: () => undefined, addListener: () => undefined, removeListener: () => undefined })) as unknown as typeof window.matchMedia;
});
afterEach(() => {
  act(() => undefined);
  cleanup();
  vi.clearAllMocks();
  localStorage.clear();
});

const PEOPLE = [
  { id: 'p1', name: 'Player One', initials: 'PO', role: 'player' as const },
  { id: 'p2', name: 'Player Two', initials: 'PT', role: 'player' as const },
];
const EVENT = {
  id: 'ev-1', type: 'practice', title: 'Range work', date: '2026-11-17', start: 15, end: 17, allDay: false, location: 'Range', notes: null, recurring: 'Weekly on Tue',
  people: ['p1'], rsvp: {}, rsvpRequired: false, owner: null, busyOnly: false, instructor: null, pattern: null, canEdit: true, cancelled: false, seriesId: 'ev-root', startIso: '2026-11-17T15:00:00', span: null,
} as unknown as ChCalEvent;

// 2026-11-17 is a Tuesday.
function show(seed: EditorSeed = { event: null }) {
  const view = render(
    <LazyMotion features={domAnimation}>
      <ToastProvider>
        <ClubhouseMarker {...{ role: 'coach' as const }} userId="coach-1">
          <EventEditor seed={seed} onClose={vi.fn()} onSaved={vi.fn()} events={seed.event ? [seed.event] : []} people={PEOPLE as never} teamId="team-1" timezone="America/New_York" today="2026-11-17" nowHour={9} />
        </ClubhouseMarker>
      </ToastProvider>
    </LazyMotion>,
  );
  const dialog = screen.getAllByRole('dialog').find((d) => d.hasAttribute('open')) as HTMLElement;
  return { view, form: within(dialog) };
}
const days = (form: ReturnType<typeof within>) => within(form.getByRole('group', { name: 'Repeats on' }));
const pressed = (form: ReturnType<typeof within>) =>
  days(form).getAllByRole('button').filter((b) => b.getAttribute('aria-pressed') === 'true').map((b) => b.textContent);

describe('A practice on more than one day a week (CAL-C12)', () => {
  it('Tuesday and Thursday practice until May makes one series on both days', async () => {
    const u = userEvent.setup();
    const { form } = show();
    await u.type(form.getByRole('textbox', { name: 'Event title' }), 'Practice');
    await u.click(form.getByRole('radio', { name: 'Weekly' }));
    expect(pressed(form)).toEqual(['Tue']);
    await u.click(days(form).getByRole('button', { name: 'Thursday' }));
    fireEvent.change(form.getByLabelText('Until'), { target: { value: '2027-05-06' } });
    expect(form.getByText('Weekly on Tue and Thu until May 6')).toBeTruthy();
    await u.click(form.getByRole('button', { name: 'Add event' }));
    await waitFor(() => expect(a.create).toHaveBeenCalledTimes(1));
    const sent = a.create.mock.calls[0]![0] as { startDate: string; recurrenceRule: string };
    const rule = parseRecurrenceRule(sent.recurrenceRule)!;
    expect(rule.weekdays).toEqual([2, 4]);
    const dates = generateOccurrences(sent.startDate, rule);
    expect(dates.slice(0, 3)).toEqual(['2026-11-17', '2026-11-19', '2026-11-24']);
    expect(dates.at(-1)).toBe('2027-05-06');
  });

  it('the first date’s own day stays on, and follows the date', async () => {
    const u = userEvent.setup();
    const { form } = show();
    await u.click(form.getByRole('radio', { name: 'Weekly' }));
    await u.click(days(form).getByRole('button', { name: /^Tuesday/ }));
    expect(pressed(form)).toEqual(['Tue']);
    fireEvent.change(form.getByLabelText('Date'), { target: { value: '2026-11-18' } });
    expect(pressed(form)).toEqual(['Wed']);
  });

  it('a kept draft brings the days back', async () => {
    const u = userEvent.setup();
    const first = show();
    await u.type(first.form.getByRole('textbox', { name: 'Event title' }), 'Practice');
    await u.click(first.form.getByRole('radio', { name: 'Weekly' }));
    await u.click(days(first.form).getByRole('button', { name: 'Thursday' }));
    first.view.unmount();
    const again = show();
    await u.click(within(again.form.getByRole('region', { name: 'Pick up your draft?' })).getAllByRole('button').at(-1)!);
    expect(pressed(again.form)).toEqual(['Tue', 'Thu']);
  });
});

describe('Editing a series: its type and its players (CAL-C12)', () => {
  const save = async (u: ReturnType<typeof userEvent.setup>, form: ReturnType<typeof within>) => {
    await u.click(form.getByRole('button', { name: /^Save( changes)?$/ }));
    await waitFor(() => expect(a.edit).toHaveBeenCalledTimes(1));
    return (a.edit.mock.calls[0]![0] as { updates: Record<string, unknown> }).updates;
  };

  it('sends the new type and who was added or taken off', async () => {
    const u = userEvent.setup();
    const { form } = show({ event: EVENT });
    await u.click(form.getByRole('radio', { name: 'All upcoming' }));
    await u.click(form.getByRole('radio', { name: 'Meeting' }));
    await u.click(form.getByRole('checkbox', { name: /Player Two/ }));
    await u.click(form.getByRole('checkbox', { name: /Player One/ }));
    expect(await save(u, form)).toMatchObject({ eventType: 'meeting', addAttendeeIds: ['p2'], removeAttendeeIds: ['p1'] });
  });

  it('from a played date, "This and following" says what still goes on it and what doesn’t', async () => {
    const u = userEvent.setup();
    const { form } = show({ event: { ...EVENT, date: '2026-11-10', startIso: '2026-11-10T15:00:00' } });
    await u.click(form.getByRole('radio', { name: 'This and following' }));
    expect(form.getByText(/goes on this one\. Its players and attendance don’t change\./)).toBeTruthy();
    await u.click(form.getByRole('radio', { name: 'All upcoming' }));
    expect(form.queryByText(/goes on this one/)).toBeNull();
  });

  it('from a date still to come it only says the played dates stay', async () => {
    const u = userEvent.setup();
    const { form } = show({ event: EVENT });
    await u.click(form.getByRole('radio', { name: 'This and following' }));
    expect(form.getByText(/Dates already played stay as they were\. All day/)).toBeTruthy();
  });

  it('sends none of them when they were left alone', async () => {
    const u = userEvent.setup();
    const { form } = show({ event: EVENT });
    await u.click(form.getByRole('radio', { name: 'All upcoming' }));
    await u.type(form.getByRole('textbox', { name: 'Event title' }), ' and wedges');
    const updates = await save(u, form);
    for (const key of ['eventType', 'addAttendeeIds', 'removeAttendeeIds']) expect(key in updates).toBe(false);
  });
});

describe('Taking a player off: tell them or not (CAL-C44)', () => {
  const ONE = { ...EVENT, id: 'ev-9', seriesId: null, recurring: null } as unknown as ChCalEvent;
  const sent = (mock: typeof a.update) => mock.mock.calls[0]![1] as Record<string, unknown>;
  beforeEach(() => {
    a.edit.mockClear();
    a.update.mockClear().mockResolvedValue({ success: true, data: {} });
  });

  it('offers both saves once someone is off, and Save and tell asks for the notice', async () => {
    const u = userEvent.setup();
    const { form } = show({ event: ONE });
    expect(form.queryByRole('button', { name: 'Save and tell' })).toBeNull();
    await u.click(form.getByRole('checkbox', { name: /Player One/ }));
    expect(form.getByText('1 player comes off. Save and tell lets them know.')).toBeTruthy();
    expect(form.getByRole('button', { name: 'Save' })).toBeTruthy();
    await u.click(form.getByRole('button', { name: 'Save and tell' }));
    await waitFor(() => expect(sent(a.update)).toMatchObject({ removeAttendeeIds: ['p1'], tellRemoved: true }));
    expect(await screen.findByText('Saved · Range work · 1 player told')).toBeTruthy();
  });

  it('a plain Save tells no one', async () => {
    const u = userEvent.setup();
    const { form } = show({ event: ONE });
    await u.click(form.getByRole('checkbox', { name: /Player One/ }));
    await u.click(form.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(a.update).toHaveBeenCalledTimes(1));
    expect(sent(a.update).tellRemoved).toBeUndefined();
  });

  it('a series asks the same for every date in scope', async () => {
    const u = userEvent.setup();
    const { form } = show({ event: EVENT });
    await u.click(form.getByRole('radio', { name: 'All upcoming' }));
    await u.click(form.getByRole('checkbox', { name: /Player One/ }));
    await u.click(form.getByRole('button', { name: 'Save and tell' }));
    await waitFor(() => expect(a.edit).toHaveBeenCalledTimes(1));
    expect((a.edit.mock.calls[0]![0] as { updates: unknown }).updates).toMatchObject({ removeAttendeeIds: ['p1'], tellRemoved: true });
  });

  it('an event that is over has the one Save', async () => {
    const u = userEvent.setup();
    const { form } = show({ event: { ...ONE, date: '2026-11-10', startIso: '2026-11-10T15:00:00' } });
    await u.click(form.getByRole('checkbox', { name: /Player One/ }));
    expect(form.queryByRole('button', { name: 'Save and tell' })).toBeNull();
    expect(form.getByRole('button', { name: 'Save changes' })).toBeTruthy();
  });

  it('says when the save landed and the player wasn’t told', async () => {
    a.update.mockResolvedValue({ success: true, data: { tellError: 'The changes were saved, but the player you took off wasn’t told.' } });
    const u = userEvent.setup();
    const { form } = show({ event: ONE });
    await u.click(form.getByRole('checkbox', { name: /Player One/ }));
    await u.click(form.getByRole('button', { name: 'Save and tell' }));
    expect(await screen.findByText('Saved · Range work · not everyone was told')).toBeTruthy();
    expect(screen.getByText('The changes were saved, but the player you took off wasn’t told.')).toBeTruthy();
    expect(screen.queryByText(/invitations didn’t go out/)).toBeNull();
  });
});
