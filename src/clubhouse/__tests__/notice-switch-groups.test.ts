import { describe, expect, it } from 'vitest';
import { ROUTING_GROUPS, ROUTING_LABEL } from '@/clubhouse/screens/settings/model';

/** settings-27: a kind of CoachHelm notice that no group lists has no switch, so a player can't turn it off. */
describe('CoachHelm notice switches', () => {
  it('every kind with a name is in exactly one group', () => {
    const listed = ROUTING_GROUPS.flatMap((group) => group.categories);
    expect([...listed].sort()).toEqual(Object.keys(ROUTING_LABEL).sort());
  });
});
