import { describe, expect, it } from 'vitest';
import type { ChHomeEvent } from '../../../data/home';
import { nextLine, whenLabel } from '../event-links';
import { upNextLine } from '../UpNext';

/** HOME-C3 and HOME-C10: a day past this week carries its date, a longer event says which day it is on, and one that is on says so. */
const ev = (over: Partial<ChHomeEvent> = {}): ChHomeEvent => ({
  id: 'e1',
  title: 'Practice',
  type: 'practice',
  date: '2027-01-15',
  lastDate: '2027-01-15',
  timezone: 'America/New_York',
  // 10:00 AM in New York.
  startIso: '2027-01-15T15:00:00.000Z',
  endIso: '2027-01-15T17:00:00.000Z',
  allDay: false,
  startLabel: '10:00 AM',
  rangeLabel: '10:00 AM – 12:00 PM',
  location: 'Range',
  invitees: null,
  going: null,
  conflict: false,
  ...over,
});
const at = (iso: string) => new Date(iso);
const same = (s: string) => s;
const invitational = ev({
  type: 'tournament',
  allDay: true,
  startLabel: 'All day',
  rangeLabel: 'All day',
  lastDate: '2027-01-17',
  startIso: '2027-01-15T00:00:00.000Z',
  endIso: '2027-01-17T00:00:00.000Z',
});

describe('Home’s day words (HOME-C3)', () => {
  it('names the date once the event is past the next six days', () => {
    expect(whenLabel(ev(), at('2026-12-22T17:00:00Z')).text).toBe('Fri, Jan 15 · 10:00 AM');
    expect(whenLabel(ev(), at('2027-01-08T17:00:00Z')).text).toBe('Fri, Jan 15 · 10:00 AM');
    expect(whenLabel(ev(), at('2027-01-09T17:00:00Z')).text).toBe('Fri · 10:00 AM');
    expect(whenLabel(ev(), at('2027-01-14T17:00:00Z')).text).toBe('Tomorrow · 10:00 AM');
    expect(upNextLine(ev(), at('2026-12-22T17:00:00Z'), same)).toBe('Practice · Fri, Jan 15 · 10:00 AM – 12:00 PM');
    expect(nextLine(ev(), at('2026-12-22T17:00:00Z'), 'Practice')).toBe('Practice Fri, Jan 15 at 10:00 AM · Range');
  });

  it('still names the day before the clock is known', () => {
    expect(whenLabel(ev(), null).text).toBe('Fri, Jan 15 · 10:00 AM');
    expect(upNextLine(ev(), null, same)).toBe('Practice · Fri, Jan 15 · 10:00 AM – 12:00 PM');
    expect(whenLabel(invitational, null).text).toBe('Fri, Jan 15 · all day');
  });

  it('says which day of a longer event today is', () => {
    expect(whenLabel(invitational, at('2027-01-16T17:00:00Z')).text).toBe('Day 2 of 3');
    expect(upNextLine(invitational, at('2027-01-16T17:00:00Z'), same)).toBe('Tournament · Day 2 of 3');
    expect(whenLabel(invitational, at('2027-01-14T17:00:00Z')).text).toBe('Tomorrow · all day');
  });

  it('a trip that leaves or comes back past this week carries the date too', () => {
    const trip = { ...invitational, type: 'travel' as const, trip: { id: 't1', leaves: null, back: '2027-01-17' } };
    expect(whenLabel(trip, at('2026-12-22T17:00:00Z')).text).toBe('Leaves Fri, Jan 15');
    const long = { ...trip, trip: { id: 't1', leaves: null, back: '2027-01-30' } };
    expect(whenLabel(long, at('2027-01-16T17:00:00Z')).text).toBe('On the road · back Sat, Jan 30');
  });
});

describe('Up next while the event is on (HOME-C10)', () => {
  it('says it is on and when it ends', () => {
    expect(upNextLine(ev(), at('2027-01-15T16:00:00Z'), same)).toBe('Practice · Now, ends 12:00 PM');
    expect(upNextLine(ev({ endIso: null }), at('2027-01-15T15:20:00Z'), same)).toBe('Practice · Now');
    expect(upNextLine(ev(), at('2027-01-15T14:00:00Z'), same)).toBe('Practice · 10:00 AM – 12:00 PM');
  });
});
