import { describe, expect, it } from 'vitest';
import { correctionWaitsForCoach } from '../types';

/** RND-C18: the same answer as request_golf_round_correction (20261223170000), whose own cases are in golf_round_corrections.sql. */
describe('correctionWaitsForCoach', () => {
  const practice = { teamId: 't1', roundType: 'practice', qualifierId: null, tournamentLink: false };

  it('a practice round changes at once, with a team or without one', () => {
    expect(correctionWaitsForCoach(practice)).toBe(false);
    expect(correctionWaitsForCoach({ ...practice, teamId: null })).toBe(false);
  });

  it('a round that counts in a qualifier or a tournament waits, even with no team on the round itself', () => {
    for (const teamId of ['t1', null]) {
      expect(correctionWaitsForCoach({ ...practice, teamId, qualifierId: 'q1' })).toBe(true);
      expect(correctionWaitsForCoach({ ...practice, teamId, tournamentLink: true })).toBe(true);
    }
  });

  it('an event type with nothing behind it waits only when the round has a team, whose coach can answer', () => {
    for (const roundType of ['qualifier', 'qualifying', 'tournament']) {
      expect(correctionWaitsForCoach({ ...practice, roundType })).toBe(true);
      expect(correctionWaitsForCoach({ ...practice, roundType, teamId: null })).toBe(false);
    }
  });
});
