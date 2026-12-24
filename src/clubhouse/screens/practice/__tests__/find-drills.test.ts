import { describe, expect, it } from 'vitest';
import type { ChDrillDetail } from '../../../data/practice-library-shape';
import { findDrills, type DrillFind } from '../find-drills';

/** Finding a drill (PRAC-C38): the words also look in the set-up, the area and the tags, and length and score narrow the list. */
const drill = (name: string, over: Partial<ChDrillDetail> = {}): ChDrillDetail => ({ id: name, source: 'team', name, area: 'putting', areaLabel: 'Putting', kind: 'skill', minutes: 20, players: null, levels: null, setup: '', goal: '', equipment: [], scoring: [], tags: [], mediaUrl: null, usedIn: 0, archived: false, ...over });
const names = (list: ChDrillDetail[], over: Partial<DrillFind>) => findDrills(list, { q: '', area: 'all', length: 'any', scored: false, ...over }).map((d) => d.name);

describe('findDrills', () => {
  const ladder = drill('Ladder', { setup: 'Tees at 20, 30 and 40 feet, lag to each.', minutes: 15 });
  const lag = drill('Lag putts', { minutes: 30, scored: true });
  const gate = drill('Gate', { minutes: 45, area: 'short_game', areaLabel: 'Short game', tags: ['Tempo'] });
  const open = drill('Open', { minutes: null });
  const all = [ladder, lag, gate, open];

  it('finds a drill by its set-up, below the ones named for the words', () => {
    expect(names(all, { q: ' LAG ' })).toEqual(['Lag putts', 'Ladder']);
  });
  it('finds a drill by its area and its tags', () => {
    expect(names(all, { q: 'short game' })).toEqual(['Gate']);
    expect(names(all, { q: 'tempo' })).toEqual(['Gate']);
  });
  it('narrows by length, and a drill with no length is only under Any length', () => {
    expect(names(all, { length: 'short' })).toEqual(['Ladder']);
    expect(names(all, { length: 'mid' })).toEqual(['Lag putts']);
    expect(names(all, { length: 'long' })).toEqual(['Gate']);
    expect(names(all, {})).toHaveLength(4);
  });
  it('narrows to the ones that take a score', () => {
    expect(names(all, { scored: true })).toEqual(['Lag putts']);
    expect(names(all, { scored: true, area: 'short_game' })).toEqual([]);
  });
});
