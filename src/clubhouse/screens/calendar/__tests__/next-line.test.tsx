import { cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/app/golf/actions/calendar-events', () => ({ respondToEvent: vi.fn() }));
vi.mock('@/app/golf/actions/attendance', () => ({ getAttendanceReport: vi.fn(), markAttendance: vi.fn() }));
vi.mock('@/app/golf/actions/travel', () => ({ updateGolfTravelItinerary: vi.fn(), getItineraryForEvent: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }), redirect: vi.fn() }));

import type { ChCalEvent } from '../model';
import { NextLine } from '../my-tasks';

afterEach(cleanup);

const now = { date: '2026-12-10', hour: 9 };
const ev = (over: Partial<ChCalEvent>): ChCalEvent => ({
  id: 'a', type: 'tournament', title: 'State Championship', date: '2026-12-10', start: 7, end: 16.5, allDay: false, location: null, notes: null,
  recurring: null, people: ['jonah'], rsvp: {}, rsvpRequired: false, owner: null, busyOnly: false, instructor: null, pattern: null, canEdit: false,
  cancelled: false, seriesId: null, startIso: '2026-12-10T12:00:00Z', span: null, ...over,
});
const line = (events: ChCalEvent[]) => {
  cleanup();
  return render(<NextLine events={events} now={now} onOpen={() => {}} />).container.textContent;
};
const run = (over: Partial<ChCalEvent>, span: NonNullable<ChCalEvent['span']>) => ['2026-12-10', '2026-12-11', '2026-12-12'].map((date) => ev({ date, span, ...over }));

describe('the player’s next event', () => {
  it('names an all-day event on the day it is on', () => {
    expect(line([ev({ allDay: true, start: null, end: null })])).toBe('State Championship Today, all day');
    expect(line(run({ allDay: true, start: null, end: null }, { from: '2026-12-10', to: '2026-12-12' }))).toBe('State Championship Today, day 1 of 3');
  });

  it('puts a timed event still to come today before the all-day one, and the all-day one before tomorrow', () => {
    const allDay = ev({ allDay: true, start: null, end: null });
    expect(line([allDay, ev({ id: 'b', title: 'Team dinner', start: 18, end: 19 })])).toBe('Team dinner Next, in 9 h');
    expect(line([allDay, ev({ id: 'b', title: 'Practice', date: '2026-12-11' })])).toBe('State Championship Today, all day');
  });

  it('gives the end only when it is known', () => {
    expect(line([ev({})])).toBe('State Championship Now, until 4:30 PM');
    expect(line([ev({ noEnd: true })])).toBe('State Championship Now');
    expect(line(run({ start: 0, end: 24 }, { from: '2026-12-09', to: '2026-12-12', start: 7, end: 16.5 }))).toBe('State Championship Now, until Sat, Dec 12');
  });

  it('never calls a later day of a run already under way the next event', () => {
    const later = [ev({ date: '2026-12-11', start: 0, end: 12, span: { from: '2026-12-09', to: '2026-12-11', start: 7, end: 12 } })];
    expect(line(later)).toBe('Nothing coming up');
  });
});
