import { describe, expect, it } from 'vitest';
import { eventStateTone, eventStateWord, qualifierState, tournamentState, type ChEventState } from '../event-state';

const STATES: ChEventState[] = ['upcoming', 'today', 'live', 'past', 'finished'];

describe('one word per state for qualifiers and tournaments', () => {
  it('says the same word to both roles, but tells the coach the job on a past one', () => {
    expect(STATES.map((s) => eventStateWord(s, 'coach'))).toEqual(['Upcoming', 'Today', 'Live', 'Needs closing', 'Finished']);
    expect(STATES.map((s) => eventStateWord(s, 'player'))).toEqual(['Upcoming', 'Today', 'Live', 'Not final yet', 'Finished']);
  });

  it('maps a qualifier: past its last day it is never live, and one that began is live before its first score', () => {
    const q = { status: 'in_progress', ended: false, startsToday: false } as const;
    expect(qualifierState(q)).toBe('live');
    expect(qualifierState({ ...q, ended: true })).toBe('past');
    expect(qualifierState({ ...q, status: 'upcoming', ended: true })).toBe('past');
    expect(qualifierState({ ...q, status: 'upcoming', startsToday: true })).toBe('today');
    expect(qualifierState({ ...q, status: 'upcoming' })).toBe('upcoming');
    expect(qualifierState({ ...q, status: 'completed', ended: true })).toBe('finished');
  });

  it('maps a tournament from what eventShow decides', () => {
    expect((['upcoming', 'today', 'live', 'needs_closing', 'final'] as const).map(tournamentState)).toEqual(['upcoming', 'today', 'live', 'past', 'finished']);
  });

  it('is green only in play, and amber only for the coach who has to close it', () => {
    expect(STATES.map((s) => eventStateTone(s, 'coach'))).toEqual(['neutral', 'accent', 'accent', 'warning', 'neutral']);
    expect(STATES.map((s) => eventStateTone(s, 'player'))).toEqual(['neutral', 'accent', 'accent', 'neutral', 'neutral']);
  });
});
