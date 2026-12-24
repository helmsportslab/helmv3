import { describe, expect, it } from 'vitest';
import { PREVIEW_ROSTER } from '../preview/fixtures-roster';
import { earlyNeed, rosterPeek, teamInSentence } from '../screens/roster/format';

describe('the early read (P003 #3)', () => {
  it('under the early floor a row says how many more rounds it needs; at the floor it says nothing', () => {
    expect(earlyNeed(2)).toBe('Needs 1 more');
    expect(earlyNeed(3)).toBeNull();
  });
});

describe('the team inside a sentence (P003 #8)', () => {
  it('is "your team" when the team row did not load', () => {
    expect(teamInSentence({ teamName: 'Your team', teamError: true })).toBe('your team');
    expect(teamInSentence({ teamName: 'Finley Men', teamError: false })).toBe('Finley Men');
  });
});

describe('the roster player peek (P003-C1)', () => {
  it('maps what the roster holds, with the newest round and a warning as the reason', () => {
    const jonah = PREVIEW_ROSTER.players.find((x) => x.id === 'jonah')!;
    const peek = rosterPeek(jonah);
    expect(peek.lastRound?.score).toBe(jonah.recent[0]!.score);
    expect(peek.reason).toBe(jonah.attention?.tone === 'warning' ? jonah.attention.text : null);
  });
});
