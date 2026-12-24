import { describe, expect, it } from 'vitest';
import { endLabel, fmtHour, rangeLabel, rowTimes, startLabel, type ChCalEvent } from '../model';

/**
 * Calendar tab scout (2026-12-03): an event crossing midnight showed its end as noon ("10:00 – 12:00 PM") in the range,
 * the List row, the desk block and the phone's Day row (a bare "12:00"); a later day of the run repeated its end under
 * "Until 2:00 AM" or "All day".
 */
type Row = Pick<ChCalEvent, 'allDay' | 'start' | 'end' | 'date' | 'span'>;
const toMidnight: Row = { allDay: false, start: 22, end: 24, date: '2026-12-05', span: null };
const span = { from: '2026-12-05', to: '2026-12-06', start: 22, end: 2 };
const night1: Row = { allDay: false, start: 22, end: 24, date: '2026-12-05', span };
const night2: Row = { allDay: false, start: 0, end: 2, date: '2026-12-06', span };

describe('an event that ends at midnight', () => {
  it('its range reads 10:00 PM – 12:00 AM (both halves said), or 22:00 – 00:00', () => {
    expect(rangeLabel(toMidnight)).toBe('10:00 PM – 12:00 AM');
    expect(rangeLabel(toMidnight, '24')).toBe('22:00 – 00:00');
    // A morning start to midnight names both halves too: midnight is the next day's, never the start's.
    expect(rangeLabel({ allDay: false, start: 8, end: 24 })).toBe('8:00 AM – 12:00 AM');
    // A range within one half still drops the start's.
    expect(rangeLabel({ allDay: false, start: 13, end: 14.5 })).toBe('1:00 – 2:30 PM');
  });

  it('fmtHour never writes a bare midnight', () => {
    expect(fmtHour(24, false)).toBe('12:00 AM');
    expect(fmtHour(12, false)).toBe('12:00');
  });

  it('a list row ends at 12:00 AM, and the phone’s bare times say 12 AM', () => {
    expect(startLabel(toMidnight)).toBe('10:00 PM');
    expect(endLabel(toMidnight)).toBe('12:00 AM');
    expect(startLabel(toMidnight, false)).toBe('10:00');
    expect(endLabel(toMidnight, false)).toBe('12 AM');
    expect(endLabel(toMidnight, false, '24')).toBe('00:00');
  });
});

describe('an overnight event reads sensibly on both days', () => {
  it('the first day: its start, then midnight', () => {
    expect(startLabel(night1)).toBe('10:00 PM');
    expect(endLabel(night1)).toBe('12:00 AM');
    expect(rangeLabel(night1)).toBe('From 10:00 PM');
  });

  it('the last day: one phrase, "Until 2:00 AM", with no second end under it', () => {
    expect(startLabel(night2)).toBe('Until 2:00 AM');
    expect(endLabel(night2)).toBeNull();
    expect(endLabel(night2, false)).toBeNull();
  });

  it('an all-day row has no end line', () => {
    expect(endLabel({ allDay: true, start: null, end: null, date: '2026-12-05', span: null })).toBeNull();
  });
});

describe('an event with no end time (CAL-C56)', () => {
  const open = { allDay: false, start: 14, end: 15, noEnd: true as const, date: '2026-11-17', span: null };
  it('says its start and nothing after it, in every label', () => {
    expect(rangeLabel(open)).toBe('2:00 PM');
    expect(rangeLabel(open, '24')).toBe('14:00');
    expect(endLabel(open)).toBeNull();
    expect(rowTimes(open)).toEqual({ top: '2:00 PM', end: null, through: false });
    // The phone's bare start keeps its half when no end follows to say it.
    expect(rowTimes(open, false)).toEqual({ top: '2:00 PM', end: null, through: false });
  });
});
