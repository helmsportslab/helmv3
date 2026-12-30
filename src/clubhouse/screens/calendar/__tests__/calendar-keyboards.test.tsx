import { LazyMotion, domAnimation } from 'motion/react';
import { act, cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// Layer 3 of the input-keyboards test method (2026-12-03): the event editor, rendered. Title and location are prose
// fields whose Return moves on; the notes keep Return as a new line; the date's Done publishes, once.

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
import { ToastProvider } from '../../../ui/Toast';
import { expectDeclaredKeyboards, expectKeyboard, onTouchKeyboard } from '../../../ui/__tests__/keyboard-fields';
import { EventEditor } from '../editor';

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  window.matchMedia = ((q: string) => ({ matches: false, media: q, addEventListener: () => undefined, removeEventListener: () => undefined, addListener: () => undefined, removeListener: () => undefined })) as unknown as typeof window.matchMedia;
});
afterEach(() => {
  act(() => vi.runOnlyPendingTimers());
  vi.useRealTimers();
  cleanup();
  vi.clearAllMocks();
});

function show() {
  render(
    <LazyMotion features={domAnimation}>
      <ToastProvider>
        <EventEditor seed={{ event: null }} onClose={vi.fn()} onSaved={vi.fn()} events={[]} people={[]} timezone="America/New_York" today="2026-11-16" nowHour={9} />
      </ToastProvider>
    </LazyMotion>,
  );
  const dialog = screen.getByRole('dialog', { name: 'New event' });
  return {
    form: dialog.querySelector('form')!,
    title: within(dialog).getByRole('textbox', { name: 'Event title' }) as HTMLInputElement,
    location: within(dialog).getByRole('textbox', { name: 'Location' }) as HTMLInputElement,
    notes: within(dialog).getByRole('textbox', { name: 'Notes (optional)' }) as HTMLTextAreaElement,
  };
}

// These forms are typed on a phone: Return's labelled behaviour is a touch keyboard's (a desk's Enter is the browser's).
onTouchKeyboard();

describe('the event editor', () => {
  it('declares every keyboard: title and location are prose, the notes a notes box', () => {
    const { form, title, location, notes } = show();
    expectDeclaredKeyboards(form);
    expectKeyboard(title, { type: 'text', inputMode: 'text', autoComplete: 'off', autoCapitalize: 'sentences' });
    expectKeyboard(location, { type: 'text', inputMode: 'text', autoComplete: 'off', autoCapitalize: 'sentences' });
    expectKeyboard(notes, { inputMode: 'text', enterKeyHint: 'enter', autoCapitalize: 'sentences' });
  });

  it('the title reads Done: Return there publishes once, as the hidden submit always did', async () => {
    ce.create.mockReturnValue(new Promise(() => {}));
    const { title } = show();
    const u = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    await u.click(title);
    expect(title.getAttribute('enterkeyhint')).toBe('done');
    await u.keyboard('Short game{Enter}');
    expect(ce.create).toHaveBeenCalledTimes(1);
    await u.keyboard('{Enter}');
    expect(ce.create).toHaveBeenCalledTimes(1);
  });

  it('the location reads Done; the notes keep a new line and publish nothing', async () => {
    const { location, notes } = show();
    const u = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    expect(location.getAttribute('enterkeyhint')).toBe('done');
    await u.click(notes);
    await u.keyboard('Wedges{Enter}Putter');
    expect(notes.value).toBe('Wedges\nPutter');
    expect(ce.create).not.toHaveBeenCalled();
  });
});
