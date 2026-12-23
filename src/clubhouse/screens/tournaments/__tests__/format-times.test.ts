import { describe, expect, it } from 'vitest';
import { firstTeeLabel, tourDayTime, tourTime } from '../format';

/** Instants are stored in UTC: every clock time on the page is the team's own, with its zone (TRN-C31, TRN-C25). */
const NY = 'America/New_York';

describe('times on the team’s clock', () => {
  it('reads a UTC instant in the team’s zone, with the zone named', () => {
    expect(tourTime('2026-07-07T22:00:00Z', NY)).toBe('6:00 PM ET');
    expect(tourDayTime('2026-07-07T22:00:00Z', NY)).toBe('Tue, Jul 7, 6:00 PM ET');
  });

  it('an evening on the team’s clock keeps the team’s day, not the UTC one', () => {
    expect(tourDayTime('2026-07-08T01:30:00+00:00', NY)).toBe('Tue, Jul 7, 9:30 PM ET');
  });

  it('says how the round starts, and nothing when no time is set', () => {
    expect(firstTeeLabel('tee_times', '2026-10-20T13:10:00Z', NY)).toBe('First group 9:10 AM ET');
    expect(firstTeeLabel('shotgun', '2026-10-20T13:10:00Z', NY)).toBe('Shotgun 9:10 AM ET');
    expect(firstTeeLabel('shotgun', null, NY)).toBeNull();
    expect(firstTeeLabel('tee_times', '2026-10-20T00:00:00+00:00', NY)).toBeNull();
  });
});
