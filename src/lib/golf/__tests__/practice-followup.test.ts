import { describe, expect, it } from 'vitest';
import type { PlanBodyV2 } from '@/lib/coachhelm/v3/practice-plan/model';
import { buildMakeupBody, dueWords, endOfLocalDay, isMakeupOverdue, isPracticeDayOver, localDay, makeupTitle, ownWorkRollUp } from '../practice-followup';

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

  it('a make-up is overdue after its due day in the zone, unless it is done', () => {
    expect(isMakeupOverdue({ dueOn: '2026-12-04', completedAt: null }, NY, new Date('2026-12-05T04:59:00Z'))).toBe(false);
    expect(isMakeupOverdue({ dueOn: '2026-12-04', completedAt: null }, NY, new Date('2026-12-05T05:00:00Z'))).toBe(true);
    expect(isMakeupOverdue({ dueOn: '2026-12-04', completedAt: '2026-12-06T00:00:00Z' }, NY, new Date('2026-12-07T00:00:00Z'))).toBe(false);
  });

  it('says when a make-up is due in words', () => {
    const now = new Date('2026-12-01T17:00:00Z'); // Tue 1 Dec, noon in New York
    expect(dueWords('2026-12-01', NY, now)).toBe('due today');
    expect(dueWords('2026-12-02', NY, now)).toBe('due tomorrow');
    expect(dueWords('2026-12-04', NY, now)).toBe('due Fri');
    expect(dueWords('2026-12-20', NY, now)).toBe('due Dec 20');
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

describe('make-up body for one player (RULES F4)', () => {
  const me = 'p-me';
  const mate = 'p-mate';
  const other = 'p-other';
  const live: PlanBodyV2 = {
    v: 2,
    focus: 'Lag putting',
    notes: 'Bring a towel',
    place: 'Lakeside',
    arrivalBufferMin: 15,
    bring: [{ item: 'Balls', qty: 2 }],
    players: [me, mate, other],
    groups: [
      { id: 'g1', name: 'A', players: [me, mate], savedGroupId: null },
      { id: 'g2', name: 'B', players: [other], savedGroupId: null },
    ],
    variants: {
      main: {
        blocks: [
          { id: 'w', kind: 'team', title: 'Warm-up', len: 15, coach: null, note: '', place: 'Range', drill: null },
          { id: 'br', kind: 'break', title: 'Water', len: 5, coach: null, note: '', place: 'Cart barn' },
          { id: 's', kind: 'stations', title: 'Rotation', len: 40, coach: null, note: '', stations: [
            { id: 's1', place: 'Green', coach: 'c1', drill: { src: 'team', id: 'd1' }, note: 'Ladder' },
            { id: 's2', place: 'Bunker', coach: null, drill: null, note: 'Splash' },
          ], groupIds: ['g1', 'g2'], turnMin: 15, moveMin: 5, turns: 2, grid: null },
          { id: 'c', kind: 'course', title: 'Nine', len: 60, coach: null, note: '', holeFrom: 1, holeTo: 9, format: 'stroke', pairings: [{ teeMin: 0, players: [other] }, { teeMin: 10, players: [me, mate] }], qualifierId: null },
          { id: 'c2', kind: 'course', title: 'Back nine', len: 60, coach: null, note: '', holeFrom: 10, holeTo: 18, format: 'stroke', pairings: [{ teeMin: 0, players: [other] }], qualifierId: null },
          { id: 'o', kind: 'own', title: 'Own work', len: 20, coach: null, note: '', place: 'Range', lines: { [me]: 'Wedges 50 to 90', [mate]: 'Driver', [other]: 'Lag putts' } },
        ],
      },
      rain: null,
    },
  };

  it('keeps only this player’s blocks, with their stations in rotation order', () => {
    const b = buildMakeupBody(live, me)!;
    expect(b.variants.main.blocks.map((x) => [x.id, x.kind, x.title])).toEqual([
      ['w', 'team', 'Warm-up'],
      ['s-1', 'team', 'Green'],
      ['s-2', 'team', 'Bunker'],
      ['c', 'course', 'Nine'],
      // In no pairing on this one: the holes are still theirs to make up (PRAC-C21).
      ['c2', 'course', 'Back nine'],
      ['o', 'own', 'Own work'],
    ]);
    const station = b.variants.main.blocks[1]!;
    expect(station).toMatchObject({ len: 15, place: 'Green', coach: 'c1', drill: { src: 'team', id: 'd1' }, note: 'Ladder' });
  });

  it('names no other player anywhere, and has the solo shape the database checks', () => {
    const b = buildMakeupBody(live, me)!;
    const json = JSON.stringify(b);
    expect(json).not.toContain(mate);
    expect(json).not.toContain(other);
    expect(json).not.toContain('Driver');
    expect(json).not.toContain('Lag putts');
    expect(b.players).toEqual([me]);
    expect(b.groups).toEqual([]);
    expect(json).not.toContain('groupIds');
    expect(json).not.toContain('"grid"');
    expect(b.variants.rain).toBeNull();
    const own = b.variants.main.blocks.find((x) => x.kind === 'own');
    expect(own && own.kind === 'own' && own.lines).toEqual({ [me]: 'Wedges 50 to 90' });
  });

  it('a player in no group gets no stations, and keeps the holes even where no pairing names them', () => {
    const b = buildMakeupBody({ ...live, groups: [] }, me)!;
    expect(b.variants.main.blocks.map((x) => x.id)).toEqual(['w', 'c', 'c2', 'o']);
  });

  it('returns null when nothing is left to make up', () => {
    const empty: PlanBodyV2 = { ...live, variants: { main: { blocks: [live.variants.main.blocks[1]!] }, rain: null } };
    expect(buildMakeupBody(empty, me)).toBeNull();
  });

  it('titles a make-up within 80 characters', () => {
    expect(makeupTitle('Tuesday short game')).toBe('Make-up · Tuesday short game');
    expect(makeupTitle('x'.repeat(100)).length).toBe(80);
  });
});
