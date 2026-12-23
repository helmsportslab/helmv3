import { describe, expect, it } from 'vitest';
import { clashOf, clockWords, keepLength, lengthWords, minutesOf, rangeWords } from '../time-sheet';
import { clockRange, stampWords } from '../facts';

describe('the time sheet arithmetic (option A, BUILD step 9)', () => {
  it('says a time and a length in the card’s words', () => {
    expect(clockWords(minutesOf('17:30'))).toBe('5:30 PM');
    expect(clockWords(minutesOf('18:00'))).toBe('6 PM');
    expect(clockWords(minutesOf('00:15'))).toBe('12:15 AM');
    expect(lengthWords(180)).toBe('3 hours');
    expect(lengthWords(150)).toBe('2 hours 30 min');
    expect(lengthWords(45)).toBe('45 min');
    expect(rangeWords(minutesOf('14:00'), minutesOf('17:00'))).toBe('2 to 5 PM');
    expect(rangeWords(minutesOf('11:00'), minutesOf('13:00'))).toBe('11 AM to 1 PM');
  });

  it('says it in 24 hours to a person who chose them (settings-33)', () => {
    expect(clockWords(minutesOf('17:30'), '24')).toBe('17:30');
    expect(rangeWords(minutesOf('14:00'), minutesOf('17:00'), '24')).toBe('14:00 to 17:00');
    expect(clockRange('15:00', '17:30', '24')).toBe('15:00 to 17:30');
    expect(clockRange('15:00', '17:30')).toBe('3 to 5:30 PM');
    expect(stampWords('2026-10-30 15:00', '24')).toMatch(/, 15:00$/);
  });

  it('keeps the length when the start moves, and refuses to run past midnight', () => {
    expect(keepLength('14:00', '17:00', '15:00')).toEqual({ start: '15:00', end: '18:00' });
    expect(keepLength('14:00', '17:00', '22:30')).toBeNull();
    expect(keepLength('17:00', '14:00', '15:00')).toBeNull();
  });

  it('finds the first event the time runs into and how long the overlap is', () => {
    const film = { title: 'Film', from: 17 * 60 + 30, to: 18 * 60 + 30 };
    const lift = { title: 'Lift', from: 19 * 60, to: 20 * 60 };
    expect(clashOf([lift, film], 15 * 60, 18 * 60)).toEqual({ slot: film, overlap: 30 });
    expect(clashOf([film], 14 * 60, 17 * 60 + 30)).toBeNull();
    expect(clashOf([film], 18 * 60, 19 * 60)).toEqual({ slot: film, overlap: 30 });
    expect(clashOf([film], 18 * 60 + 30, 19 * 60)).toBeNull();
  });
});
