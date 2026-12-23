import { describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));
import { askWhen } from '../player-home';

/** HOME-C3: a reply due weeks out names its date, not a weekday that could be this one. */
describe('a player’s reply row names the day', () => {
  const now = new Date('2026-12-22T17:00:00Z');
  it('the weekday alone for the next six days, the date past that', () => {
    expect(askWhen('2026-12-25T15:00:00Z', false, 'America/New_York', now)).toBe('Fri · 10:00 AM');
    expect(askWhen('2027-01-15T15:00:00Z', false, 'America/New_York', now)).toBe('Fri, Jan 15 · 10:00 AM');
    expect(askWhen('2027-01-16T00:00:00Z', true, 'America/New_York', now)).toBe('Sat, Jan 16 · all day');
  });
});
