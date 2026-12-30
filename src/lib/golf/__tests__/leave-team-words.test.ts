import { describe, expect, it } from 'vitest';
import { leaveTeamWords } from '../leave-team-words';

describe('what leaving a team keeps and costs (settings-63)', () => {
  it('names the rounds kept, what goes, and that a coach approves the way back', () => {
    const words = leaveTeamWords(29);
    expect(words).toContain('You keep your 29 rounds and your stats.');
    expect(words).toContain('You lose the team chat, calendar and practice plans right away.');
    expect(words).toContain('wait for your coach to approve you');
  });

  it('counts one round and thousands in words that read, and gives no number it doesn’t have', () => {
    expect(leaveTeamWords(1)).toContain('your 1 round and');
    expect(leaveTeamWords(1204)).toContain('your 1,204 rounds and');
    for (const n of [0, null, undefined]) expect(leaveTeamWords(n)).toMatch(/^You keep your rounds and your stats\./);
  });
});
