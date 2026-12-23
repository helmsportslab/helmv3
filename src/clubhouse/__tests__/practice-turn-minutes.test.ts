import { describe, expect, it } from 'vitest';
import { trimToFit } from '@/lib/coachhelm/v3/practice-plan/lifecycle';
import { evenTurn, evenTurns, stationsLen, turnLens, turnStart, type StationsBlock } from '@/lib/coachhelm/v3/practice-plan/model';
import { copyBody, setStationCount, setTurnMin, stepLength } from '../screens/practice/builder/builder-model';

describe('turns with their own minutes (PRAC-C19)', () => {
  const rot: StationsBlock = {
    id: 'r', kind: 'stations', title: 'Rotation', len: 75, coach: null, note: '',
    stations: ['Green', 'Range', 'Bunker'].map((place, i) => ({ id: `s${i}`, place, coach: null, drill: null, note: '' })),
    groupIds: [], turnMin: 20, turnMins: [20, 20, 35], moveMin: 0, turns: 3, grid: null,
  };
  it('reads each turn at its own time, and says no single length', () => {
    expect(stationsLen(rot)).toBe(75);
    expect([0, 1, 2].map((t) => turnStart(rot, t))).toEqual([0, 20, 40]);
    expect(turnStart({ ...rot, turnMins: [24, 23, 23], moveMin: 5 }, 2)).toBe(57);
    expect(evenTurn(rot)).toBeNull();
    expect(evenTurn({ ...rot, turnMins: undefined })).toBe(20);
  });
  it('ignores a list that does not match the turns', () => {
    expect(turnLens({ ...rot, turns: 2 })).toEqual([20, 20]);
    expect(turnLens({ ...rot, turnMins: [20, 0, 35] })).toEqual([20, 20, 20]);
  });
  it('goes back to one length when the turns are set again, or the plan is used for another day', () => {
    const even = { turnMin: 20, len: 60 };
    expect(evenTurns(rot)).toMatchObject(even);
    expect(setTurnMin(rot, 15)).toMatchObject({ turnMin: 15, turns: 5, len: 75 });
    const body = { v: 2 as const, focus: '', notes: '', place: '', arrivalBufferMin: 15 as const, bring: [], players: [], groups: [], variants: { main: { blocks: [rot] }, rain: null } };
    const copies = [evenTurns(rot), setTurnMin(rot, 15), stepLength(rot, 5), setStationCount(rot, 2, body), copyBody(body, []).variants.main.blocks[0]!, trimToFit(body, 15).body.variants.main.blocks[0]!];
    for (const b of copies) {
      expect(b).not.toHaveProperty('turnMins');
      expect(b.len).toBe(stationsLen(b as StationsBlock));
    }
  });
});
