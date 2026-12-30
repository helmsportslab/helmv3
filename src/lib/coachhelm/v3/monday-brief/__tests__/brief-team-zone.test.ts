import { describe, expect, it } from 'vitest';
import { computeMondayBrief } from '../brief';

// DF-P-10, CH-C24: the brief covers the last whole week, Monday to Sunday, on the team's clock. 05:00 UTC on Monday 19 October is
// still Sunday evening in Los Angeles, so a coach opening it there reads the week before; the email passes the Monday it is sent for.
const NOW = new Date('2026-10-19T05:00:00Z');
const roster = [{ id: 'p0', name: 'Player 0' }];
const rounds = [
  { player_id: 'p0', day: '2026-10-11' },
  { player_id: 'p0', day: '2026-10-14' },
  { player_id: 'p0', day: '2026-10-18' },
];
const brief = (tz?: string, monday?: string, now = NOW) => computeMondayBrief({ teamId: 't', roster, reads: [], rounds, teamPattern: null, withEnoughRounds: 1, now, tz, monday });

describe('computeMondayBrief on the team clock', () => {
  it('dates the week and counts last week’s rounds in the team’s zone', () => {
    const b = brief('America/Los_Angeles');
    expect([b.week_start, b.week_end]).toEqual(['2026-10-05', '2026-10-11']);
    expect(b.rounds_last_week).toBe(1);
  });

  it('keeps UTC dates when no zone is given', () => {
    const b = brief();
    expect([b.week_start, b.week_end]).toEqual(['2026-10-12', '2026-10-18']);
    expect(b.rounds_last_week).toBe(2);
  });

  it('covers the week just ending for the Monday it is given, in every zone', () => {
    const b = brief('America/Los_Angeles', '2026-10-19');
    expect([b.week_start, b.week_end]).toEqual(['2026-10-12', '2026-10-18']);
    expect(b.rounds_last_week).toBe(2);
  });

  it('says the same week whichever day of the week it is opened', () => {
    for (const day of ['2026-10-19T16:00:00Z', '2026-10-20T16:00:00Z', '2026-10-25T16:00:00Z']) {
      const b = brief('America/New_York', undefined, new Date(day));
      expect([b.week_start, b.week_end, b.rounds_last_week]).toEqual(['2026-10-12', '2026-10-18', 2]);
    }
  });

  it('spans seven calendar days across a daylight-saving change', () => {
    // Monday 9 March 2026, 00:30 in New York: clocks went forward on the 8th, so 168 hours back is Sunday 1 March, 23:30.
    const b = computeMondayBrief({ teamId: 't', roster, reads: [], rounds, teamPattern: null, withEnoughRounds: 1, now: new Date('2026-03-09T04:30:00Z'), tz: 'America/New_York' });
    expect(b.week_end).toBe('2026-03-08');
    expect(b.week_start).toBe('2026-03-02');
  });
});
