import { describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

import { bestLeftOut } from '../tournaments';

/** "Gap to the drop" compares a counting score with the best score the team left out (it was always empty). */
describe('bestLeftOut', () => {
  const row = (playerId: string, total: number | null, status: 'ok' | 'wd' = 'ok', roundNumber = 1) => ({ playerId, total, status, roundNumber });

  it('is the lowest total among those left out of that round', () => {
    const rows = [row('a', 70), row('b', 71), row('c', 72), row('d', 73), row('e', 77)];
    expect(bestLeftOut(rows, 1, ['e'])).toBe(77);
    expect(bestLeftOut([...rows, row('f', 75)], 1, ['e', 'f'])).toBe(75);
  });

  it('leaves out a withdrawal, a missing card and another round, and is null with nobody left out', () => {
    expect(bestLeftOut([row('a', 70), row('b', 60, 'wd'), row('c', null), row('d', 61, 'ok', 2)], 1, ['b', 'c', 'd'])).toBeNull();
    expect(bestLeftOut([row('a', 70)], 1, [])).toBeNull();
  });
});
