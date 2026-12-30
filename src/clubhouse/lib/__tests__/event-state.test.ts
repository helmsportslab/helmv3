import { describe, expect, it } from 'vitest';
import { eventStateTone, eventStateWord, type ChEventState } from '../event-state';

const STATES: ChEventState[] = ['upcoming', 'today', 'live', 'past', 'finished'];

describe('one word per state for qualifiers and tournaments', () => {
  it('says the same word to both roles, but tells the coach the job on a past one', () => {
    expect(STATES.map((s) => eventStateWord(s, 'coach'))).toEqual(['Upcoming', 'Today', 'Live', 'Needs closing', 'Finished']);
    expect(STATES.map((s) => eventStateWord(s, 'player'))).toEqual(['Upcoming', 'Today', 'Live', 'Past last day', 'Finished']);
  });

  it('is green only in play, and amber only for the coach who has to close it', () => {
    expect(STATES.map((s) => eventStateTone(s, 'coach'))).toEqual(['neutral', 'accent', 'accent', 'warning', 'neutral']);
    expect(STATES.map((s) => eventStateTone(s, 'player'))).toEqual(['neutral', 'accent', 'accent', 'neutral', 'neutral']);
  });
});
