import { describe, expect, it } from 'vitest';
import { endOfLocalDay, isPracticeDayOver, localDay, ownWorkRollUp } from '../practice-followup';

const NY = 'America/New_York';

describe('end of the practice day, in the team zone (RULES F3)', () => {
  it('ends at the next local midnight, not 24 hours after the start', () => {
    expect(endOfLocalDay('2026-12-01', NY).toISOString()).toBe('2026-12-02T05:00:00.000Z');
    expect(endOfLocalDay('2026-12-01', 'Pacific/Honolulu').toISOString()).toBe('2026-12-02T10:00:00.000Z');
    expect(endOfLocalDay('2026-07-15', 'America/Los_Angeles').toISOString()).toBe('2026-07-16T07:00:00.000Z');
  });

  it('is 25 hours long on the fall-back day and 23 on the spring-forward day', () => {
    expect(endOfLocalDay('2026-10-31', NY).toISOString()).toBe('2026-11-01T04:00:00.000Z');
    expect(endOfLocalDay('2026-11-01', NY).toISOString()).toBe('2026-11-02T05:00:00.000Z');
    expect(+endOfLocalDay('2026-11-01', NY) - +endOfLocalDay('2026-10-31', NY)).toBe(25 * 3_600_000);
    expect(endOfLocalDay('2026-03-07', NY).toISOString()).toBe('2026-03-08T05:00:00.000Z');
    expect(endOfLocalDay('2026-03-08', NY).toISOString()).toBe('2026-03-09T04:00:00.000Z');
    expect(+endOfLocalDay('2026-03-08', NY) - +endOfLocalDay('2026-03-07', NY)).toBe(23 * 3_600_000);
  });

  it('a practice is overdue from the first instant after its local day, on the fall-back day too', () => {
    const start = new Date('2026-11-01T19:00:00Z'); // 2 PM EST, the day the clocks went back
    expect(isPracticeDayOver(start, NY, new Date('2026-11-02T04:59:59Z'))).toBe(false);
    expect(isPracticeDayOver(start, NY, new Date('2026-11-02T05:00:00Z'))).toBe(true);
  });

  it('reads the day in the team zone, not UTC: a 9 PM practice is still that day', () => {
    const start = new Date('2026-12-01T02:00:00Z'); // 9 PM on 30 Nov in New York, already 1 Dec in UTC
    expect(localDay(start, NY)).toBe('2026-11-30');
    expect(isPracticeDayOver(start, NY, new Date('2026-12-01T04:30:00Z'))).toBe(false);
    expect(isPracticeDayOver(start, NY, new Date('2026-12-01T05:00:00Z'))).toBe(true);
  });
});

describe('own-work roll-up (RULES F3)', () => {
  const lines = [
    { player_id: 'a', block_id: 'o1' },
    { player_id: 'a', block_id: 'o2' },
    { player_id: 'b', block_id: 'o1' },
    { player_id: 'c', block_id: 'o1' },
  ];

  it('counts a player done only when every live line is done', () => {
    const r = ownWorkRollUp(lines, [{ player_id: 'a', block_id: 'o1' }, { player_id: 'b', block_id: 'o1' }], false);
    expect([r.done, r.of]).toEqual([1, 3]);
    expect(r.notDone.map((p) => [p.playerId, p.state, p.done, p.of])).toEqual([
      ['a', 'started', 1, 2],
      ['c', 'not_started', 0, 1],
    ]);
  });

  it('ignores a mark on a block no longer in the live version', () => {
    const r = ownWorkRollUp(lines, [{ player_id: 'c', block_id: 'gone' }], false);
    expect(r.done).toBe(0);
  });

  it('marks everyone not done as overdue once the day is over', () => {
    const r = ownWorkRollUp(lines, [{ player_id: 'b', block_id: 'o1' }], true);
    expect(r.notDone.every((p) => p.state === 'overdue')).toBe(true);
    expect(r.players.find((p) => p.playerId === 'b')?.state).toBe('done');
  });

  it('is 0 of 0 with no own work', () => {
    expect(ownWorkRollUp([], [], true)).toMatchObject({ done: 0, of: 0, notDone: [] });
  });
});
