import { describe, expect, it } from 'vitest';
import { formatters, tripToGo } from '../hub';

/**
 * HUB-C13: a trip leaving Friday at 7:00 read "1 day to go" late on Wednesday, because the hours were counted. People count
 * the days on a calendar, so Team Hub does too: Wednesday to Friday is two, whatever the time.
 */
describe('Team Hub trip countdown', () => {
  const now = new Date('2026-11-19T03:50:00Z'); // 22:50 on 18 Nov in New York
  const f = formatters('America/New_York', now);
  const today = '2026-11-18';

  it('counts calendar days, whatever the time of day', () => {
    expect(tripToGo({ departure_date: '2026-11-20', departure_time: '07:00:00' }, f, today)).toBe(2);
  });
  it('counts calendar days when no time is saved', () => {
    expect(tripToGo({ departure_date: '2026-11-20', departure_time: null }, f, today)).toBe(2);
  });
  it('is gone once the trip has left or with no date', () => {
    expect(tripToGo({ departure_date: '2026-11-18', departure_time: '07:00:00' }, f, today)).toBeNull();
    expect(tripToGo({ departure_date: null, departure_time: null }, f, today)).toBeNull();
  });
});
