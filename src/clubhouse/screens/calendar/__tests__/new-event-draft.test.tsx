import { LazyMotion, domAnimation } from 'motion/react';
import { act, cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// KB-4 (owner pick, 3 Dec 2026): a new event's draft keeps itself on this device, and offers itself back.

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
import { CH_DRAFT_PREFIX } from '../../../lib/use-local-draft';
import { ClubhouseMarker } from '../../../shell/context';
import { ToastProvider } from '../../../ui/Toast';
import type { ChCalEvent } from '../model';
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

const PEOPLE = [
  { id: 'p1', name: 'Eli Navarro', initials: 'EN', role: 'player' as const },
  { id: 'p2', name: 'Jonah Park', initials: 'JP', role: 'player' as const },
];

function show(seed: EditorSeed = { event: null }, userId: string | null = 'coach-1') {
  const view = render(
    <LazyMotion features={domAnimation}>
      <ToastProvider>
        <ClubhouseMarker {...{ role: "coach" as const }} userId={userId}>
          <EventEditor seed={seed} onClose={vi.fn()} onSaved={vi.fn()} events={[]} people={PEOPLE as never} teamId="team-1" timezone="America/New_York" today="2026-11-16" nowHour={9} />
        </ClubhouseMarker>
      </ToastProvider>
    </LazyMotion>,
  );
  const dialog = screen.getAllByRole('dialog').find((d) => d.hasAttribute('open')) as HTMLElement;
  return {
    view,
    dialog,
    title: within(dialog).getByRole('textbox', { name: 'Event title' }) as HTMLInputElement,
    notes: within(dialog).getByRole('textbox', { name: 'Notes · optional' }) as HTMLTextAreaElement,
  };
}
const user = () => userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
const drafts = () => Object.keys(localStorage).filter((k) => k.startsWith(CH_DRAFT_PREFIX));

describe('New event · drafts (KB-4)', () => {
  it('keeps what is typed, says it was sent to no one, and offers it back on the next New event', async () => {
    const u = user();
    const first = show();
    await u.type(first.title, 'Short game');
    await u.type(first.notes, 'Wedges 50 to 100. Bring a towel.');
    expect(drafts()).toEqual([`${CH_DRAFT_PREFIX}coach-1:calendar.new-event:team-1`]);
    expect(within(first.dialog).getByText('Draft kept · not sent to anyone until you publish')).toBeTruthy();
    first.view.unmount();

    const again = show();
    const offer = within(again.dialog).getByRole('region', { name: 'Pick up your draft?' });
    expect(offer.textContent).toContain('Short game, Mon, Nov 16.');
    expect(offer.textContent).toContain('nothing has been sent to anyone');
    expect(again.title.value).toBe('');
    await u.click(within(offer).getByRole('button', { name: 'Use draft' }));
    expect(again.title.value).toBe('Short game');
    expect(again.notes.value).toBe('Wedges 50 to 100. Bring a towel.');
  });

  it('Start fresh forgets it', async () => {
    const u = user();
    const first = show();
    await u.type(first.title, 'Short game');
    first.view.unmount();
    const again = show();
    await u.click(within(again.dialog).getByRole('button', { name: 'Start fresh' }));
    expect(drafts()).toHaveLength(0);
    expect(within(again.dialog).queryByRole('region', { name: 'Pick up your draft?' })).toBeNull();
  });

  it('publishing forgets it', async () => {
    ce.create.mockResolvedValue({ success: true, data: { id: 'e1' } });
    const u = user();
    const first = show();
    await u.type(first.title, 'Short game');
    expect(drafts()).toHaveLength(1);
    await u.click(within(first.dialog).getByRole('button', { name: 'Publish event' }));
    await vi.waitFor(() => expect(ce.create).toHaveBeenCalledTimes(1));
    await vi.waitFor(() => expect(drafts()).toHaveLength(0));
  });

  it('typing while a draft is offered answers it: the new typing is the draft', async () => {
    const u = user();
    const first = show();
    await u.type(first.title, 'Short game');
    first.view.unmount();
    const again = show();
    await u.type(again.title, 'Travel day');
    expect(within(again.dialog).queryByRole('region', { name: 'Pick up your draft?' })).toBeNull();
    expect(JSON.parse(localStorage.getItem(drafts()[0]!)!).value.title).toBe('Travel day');
  });

  it('the Calendar keeps the editor mounted: closing and reopening New event offers the draft and keeps it intact', async () => {
    const u = user();
    const tree = (seed: EditorSeed | null) => (
      <LazyMotion features={domAnimation}>
        <ToastProvider>
          <ClubhouseMarker {...{ role: 'coach' as const }} userId="coach-1">
            <EventEditor seed={seed} onClose={vi.fn()} onSaved={vi.fn()} events={[]} people={PEOPLE as never} teamId="team-1" timezone="America/New_York" today="2026-11-16" nowHour={9} />
          </ClubhouseMarker>
        </ToastProvider>
      </LazyMotion>
    );
    const view = render(tree({ event: null }));
    const dialog = () => screen.getAllByRole('dialog').find((d) => d.hasAttribute('open')) as HTMLElement;
    await u.type(within(dialog()).getByRole('textbox', { name: 'Event title' }), 'Short game');
    const stored = () => JSON.parse(localStorage.getItem(drafts()[0]!)!).value.title;
    expect(stored()).toBe('Short game');
    view.rerender(tree(null));
    await act(async () => vi.runOnlyPendingTimers());
    view.rerender(tree({ event: null }));
    await act(async () => vi.runOnlyPendingTimers());
    expect(within(dialog()).getByRole('region', { name: 'Pick up your draft?' })).toBeTruthy();
    expect(stored()).toBe('Short game');
    await u.click(within(dialog()).getByRole('button', { name: 'Use draft' }));
    expect((within(dialog()).getByRole('textbox', { name: 'Event title' }) as HTMLInputElement).value).toBe('Short game');
  });

  it('is never kept for an edit of a saved event, nor offered to another coach', async () => {
    const u = user();
    const first = show();
    await u.type(first.title, 'Short game');
    first.view.unmount();
    const other = show({ event: null }, 'coach-2');
    expect(within(other.dialog).queryByRole('region', { name: 'Pick up your draft?' })).toBeNull();
    other.view.unmount();
    localStorage.clear();
    const saved = { id: 'e9', type: 'practice', title: 'Range', date: '2026-11-17', start: 15, end: 17, allDay: false, location: null, notes: null, recurring: null, people: [], rsvp: {}, rsvpRequired: false, owner: null, busyOnly: false, instructor: null, pattern: null, canEdit: true, cancelled: false, seriesId: null, startIso: '2026-11-17T15:00:00', span: null } as unknown as ChCalEvent;
    const edit = show({ event: saved });
    await u.type(edit.title, ' session');
    expect(drafts()).toHaveLength(0);
  });
});
