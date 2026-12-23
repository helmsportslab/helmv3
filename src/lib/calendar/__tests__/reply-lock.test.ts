import { describe, expect, it } from 'vitest';

import { repliesCloseAt } from '../reply-lock';

const day = (start: string, end: string | null = null) => ({ start_time: `${start}T00:00:00+00:00`, end_time: end && `${end}T00:00:00+00:00`, all_day: true });

describe('when an event stops taking replies', () => {
  it('an all-day event closes at midnight after its day, in the team’s zone', () => {
    expect(repliesCloseAt(day('2026-12-23'), 'America/New_York')).toBe(Date.parse('2026-12-24T05:00:00Z'));
    expect(repliesCloseAt(day('2026-12-23', '2026-12-23'), 'America/Los_Angeles')).toBe(Date.parse('2026-12-24T08:00:00Z'));
    // East of UTC the day ends sooner than 24 hours after its stored start.
    expect(repliesCloseAt(day('2026-12-23'), 'Europe/Madrid')).toBe(Date.parse('2026-12-23T23:00:00Z'));
  });

  it('one that runs for days closes after the last of them, across a clock change too', () => {
    expect(repliesCloseAt(day('2026-10-30', '2026-11-01'), 'America/New_York')).toBe(Date.parse('2026-11-02T05:00:00Z'));
  });

  it('a timed event closes as it starts, whenever it ends', () => {
    const e = { start_time: '2026-12-23T20:00:00Z', end_time: '2026-12-23T22:00:00Z', all_day: false };
    expect(repliesCloseAt(e, 'America/New_York')).toBe(Date.parse('2026-12-23T20:00:00Z'));
    expect(repliesCloseAt({ ...e, all_day: null }, 'America/New_York')).toBe(Date.parse('2026-12-23T20:00:00Z'));
  });

  it('an end before its start is no end, a team with no zone is read as the app reads it, and no start is no close', () => {
    expect(repliesCloseAt(day('2026-12-23', '2026-12-20'), 'America/New_York')).toBe(Date.parse('2026-12-24T05:00:00Z'));
    expect(repliesCloseAt(day('2026-12-23'), null)).toBe(Date.parse('2026-12-24T05:00:00Z'));
    expect(repliesCloseAt({ start_time: null, all_day: true }, 'America/New_York')).toBeNull();
    expect(repliesCloseAt({ start_time: 'soon', all_day: true }, 'America/New_York')).toBeNull();
  });
});
