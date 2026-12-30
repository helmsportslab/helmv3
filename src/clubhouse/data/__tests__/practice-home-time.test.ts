import { describe, expect, it } from 'vitest';
import { clockBare, clockRange, practiceOver } from '../practice-home-time';

const NY = 'America/New_York';
// 1 Dec 2026 is EST (UTC−5).
const at = (hhmm: string, day = '2026-12-01') => new Date(`${day}T${hhmm}:00-05:00`);

describe('Practice clock words (audit 1 Dec 2026: a range across noon or midnight dropped the start’s AM or PM)', () => {
  it('says AM or PM once when both ends share it', () => {
    expect(clockRange(at('15:00'), at('17:00'), NY)).toBe('3:00 to 5:00 PM');
    expect(clockRange(at('06:30'), at('08:00'), NY)).toBe('6:30 to 8:00 AM');
  });

  it('keeps the start’s when the range crosses noon', () => {
    expect(clockRange(at('11:00'), at('13:00'), NY)).toBe('11:00 AM to 1:00 PM');
  });

  it('keeps the start’s when the range crosses midnight', () => {
    expect(clockRange(at('23:00'), at('01:00', '2026-12-02'), NY)).toBe('11:00 PM to 1:00 AM');
  });

  it('is the start alone with no end, and reads the team’s zone', () => {
    expect(clockRange(at('15:00'), null, NY)).toBe('3:00 PM');
    expect(clockRange(at('15:00'), at('17:00'), 'America/Los_Angeles')).toBe('12:00 to 2:00 PM');
    expect(clockBare(at('15:05'), NY)).toBe('3:05');
  });
});

describe('Whether a practice is over (PRAC-C18: one with no end was over the minute it began)', () => {
  const start = at('09:00');
  it('goes by the calendar’s end when it has one', () => {
    expect(practiceOver(start, at('11:00'), 90, at('10:45'), NY)).toBe(false);
    expect(practiceOver(start, at('11:00'), 90, at('11:01'), NY)).toBe(true);
  });
  it('runs to the end of its plan with no end', () => {
    expect(practiceOver(start, null, 90, at('10:00'), NY)).toBe(false);
    expect(practiceOver(start, null, 90, at('10:31'), NY)).toBe(true);
  });
  it('with no plan either, runs to the end of its day in the team’s zone', () => {
    expect(practiceOver(start, null, null, at('23:30'), NY)).toBe(false);
    expect(practiceOver(start, null, null, at('00:30', '2026-12-02'), NY)).toBe(true);
  });
});
