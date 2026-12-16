import { describe, expect, it } from 'vitest';
import { calendarDraftFor } from '../event-draft';

/** The app's Add to Calendar reads the same event the calendar file gives, the way the file reads it (ical.ts). */
const ID = '6f1c2a90-aaaa-4bbb-8ccc-000000000001';

describe('calendarDraftFor', () => {
  it('a timed event: UTC instants and a link back to the event', () => {
    expect(calendarDraftFor({ id: ID, title: 'Practice', location: 'Range', start: new Date('2026-12-05T15:00:00Z'), end: new Date('2026-12-05T17:30:00Z'), allDay: false })).toEqual({
      title: 'Practice',
      location: 'Range',
      allDay: false,
      start: '2026-12-05T15:00:00.000Z',
      end: '2026-12-05T17:30:00.000Z',
      url: `/golf/dashboard/calendar?event=${ID}`,
    });
  });

  it('a timed event with no end, or an end before its start, leaves the end to the phone', () => {
    const start = new Date('2026-12-05T15:00:00Z');
    expect(calendarDraftFor({ id: ID, title: 'x', start, end: null, allDay: false })).toMatchObject({ end: null });
    expect(calendarDraftFor({ id: ID, title: 'x', start, end: new Date('2026-12-05T14:00:00Z'), allDay: false })).toMatchObject({ end: null });
  });

  it('an all-day event: its UTC days, the last one inclusive (the file’s DTEND is the day after)', () => {
    expect(calendarDraftFor({ id: ID, title: 'Invitational', start: new Date('2026-12-05T00:00:00Z'), end: new Date('2026-12-07T00:00:00Z'), allDay: true })).toMatchObject({
      allDay: true,
      startDay: '2026-12-05',
      endDay: '2026-12-07',
    });
    expect(calendarDraftFor({ id: ID, title: 'Day off', start: new Date('2026-12-05T00:00:00Z'), allDay: true })).toMatchObject({ startDay: '2026-12-05', endDay: '2026-12-05' });
  });

  it('a blank place is no place', () => {
    expect(calendarDraftFor({ id: ID, title: 'x', location: '  ', start: new Date('2026-12-05T15:00:00Z'), allDay: false }).location).toBeNull();
  });
});
