import { describe, expect, it } from 'vitest';
import { byLastName, lastNameOf } from '../lib/name-order';
import { fullName } from '../data/season';
import { sortTeammates } from '../screens/roster/team';
import { sortRoster } from '../screens/roster/sort';
import type { ChTeammate } from '../data/roster-player';
import type { ChRosterPlayer } from '../data/roster';

/** REC-C24. Made-up names. */
const NAMES = [
  { name: 'Zed Miller ', lastName: 'Miller ' },
  { name: 'Bo Carter Jr.', lastName: 'Carter Jr.' },
  { name: 'Ann De La Cruz', lastName: 'De La Cruz' },
  { name: 'Cy Adams', lastName: 'Adams' },
];
const ORDER = ['Cy Adams', 'Bo Carter Jr.', 'Ann De La Cruz', 'Zed Miller '];

describe('one last-name order for every list', () => {
  it('a stray space and a Jr. land under their last name', () => {
    expect([...NAMES].sort(byLastName).map((p) => p.name)).toEqual(ORDER);
  });

  it('reads the name alone when no last name came with the row', () => {
    expect(lastNameOf({ name: 'Zed Miller ' })).toBe('Miller');
    expect(lastNameOf({ name: 'Bo Carter Jr.' })).toBe('Carter');
    expect(lastNameOf({ name: 'Bo Carter, III' })).toBe('Carter');
    expect(lastNameOf({ name: 'Bo Carter', lastName: 'Jr.' })).toBe('Carter');
    expect(lastNameOf({ name: 'Ivy' })).toBe('Ivy');
    expect(lastNameOf({ name: 'V' })).toBe('V');
  });

  it('holds on the player’s list and the coach’s', () => {
    expect(sortTeammates(NAMES as ChTeammate[], 'name').map((p) => p.name)).toEqual(ORDER);
    expect(sortRoster(NAMES as ChRosterPlayer[], 'name').map((p) => p.name)).toEqual(ORDER);
  });

  it('draws a saved name without its stray spaces', () => {
    expect(fullName({ first_name: ' Zed ', last_name: 'Miller ' })).toBe('Zed Miller');
    expect(fullName({ first_name: ' ', last_name: null })).toBe('Unnamed player');
  });
});
