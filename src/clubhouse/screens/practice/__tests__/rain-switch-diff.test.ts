import { describe, expect, it } from 'vitest';
import { changeLines, diffVersions, republishLine, type PlanBlock, type PlanBodyV2 } from '@/lib/coachhelm/v3/practice-plan/model';
import { copyDryToRain } from '../builder/call-sheet-model';

/** PRAC-C12: turning a plan over to its rain layout tells only the players whose stops change, about those stops. */
const drill = (id: string) => ({ src: 'team' as const, id });
const team = (id: string, title: string, place: string, len = 20, d: ReturnType<typeof drill> | null = null): PlanBlock => ({ id, kind: 'team', title, len, coach: null, note: '', place, drill: d }) as PlanBlock;
const station = (id: string, place: string, d: string) => ({ id, place, note: '', coach: null, drill: drill(d) });
const stations = { id: 'st', kind: 'stations', title: 'Stations', len: 40, turnMin: 20, turns: 2, moveMin: 0, note: '', groupIds: ['a', 'b'], grid: null, stations: [station('s1', 'Range', 'irons'), station('s2', 'Putting green', 'lag')] } as unknown as PlanBlock;
const own = { id: 'own', kind: 'own', title: 'Own work', len: 20, coach: null, note: '', place: 'Range', lines: { p1: 'Wedges to 80 yards' } } as unknown as PlanBlock;

const dry: PlanBodyV2 = {
  v: 2,
  focus: '',
  notes: '',
  place: 'Lakeside',
  arrivalBufferMin: 0,
  bring: [],
  players: ['p1', 'p2'],
  groups: [{ id: 'a', name: 'A', players: ['p1'] }, { id: 'b', name: 'B', players: ['p2'] }],
  variants: { main: { blocks: [team('w', 'Warm-up', 'Range'), stations, team('c', 'Chipping', 'Short game area', 20, drill('chip')), own] }, rain: null },
} as unknown as PlanBodyV2;
const start = new Date('2026-11-05T19:00:00Z');
const on = (blocks: PlanBlock[]): PlanBodyV2 => ({ ...dry, variants: { main: { blocks }, rain: null } });
const copied = () => copyDryToRain(dry.variants.main).blocks;
const diff = (a: PlanBodyV2, b: PlanBodyV2) => diffVersions(a, b, start, 'America/New_York');
const lines = (a: PlanBodyV2, b: PlanBodyV2, player: string) => diff(a, b).changes.filter((c) => c.player === player).map((c) => c.line);

describe('What a rain switch tells each player', () => {
  it('tells nobody when the rain plan is the same as the dry one, and nobody again on the way back', () => {
    const rain = on(copied());
    for (const [a, b] of [[dry, rain], [rain, dry]] as const) {
      expect(diff(a, b)).toEqual({ wordingOnly: true, affected: [], changes: [] });
      expect(republishLine(diff(a, b), 'p1')).toBeNull();
    }
  });

  it('tells everyone about one changed place, and nothing else, both ways', () => {
    const blocks = copied();
    const rain = on(blocks.map((b, i) => (i === 0 ? ({ ...b, place: 'Indoor bays' } as PlanBlock) : b)));
    for (const p of dry.players) {
      expect(lines(dry, rain, p)).toEqual(['Go to Indoor bays at 2:00 PM, not Range']);
      expect(lines(rain, dry, p)).toEqual(['Go to Range at 2:00 PM, not Indoor bays']);
    }
    expect(changeLines(diff(dry, rain))).toEqual(['Go to Indoor bays at 2:00 PM, not Range']);
  });

  it('tells only the player whose own stop changed', () => {
    const rain = on(copied().map((b) => (b.kind === 'own' ? { ...b, lines: { ...b.lines, p2: 'Stretch' } } : b)));
    expect(diff(dry, rain).affected).toEqual(['p2']);
    expect(lines(dry, rain, 'p2')).toEqual(['You have new own work']);
  });

  it('names a new drill at a stop that is otherwise the same', () => {
    const rain = on(copied().map((b) => (b.kind === 'stations' ? { ...b, stations: b.stations.map((s, i) => (i === 0 ? { ...s, drill: drill('net') } : s)) } : b)));
    expect(lines(dry, rain, 'p1')).toEqual(['New drill at Range, 2:20 PM']);
    expect(lines(dry, rain, 'p2')).toEqual(['New drill at Range, 2:40 PM']);
  });

  it('says a stop moved, not that it is gone and new, when the rain plan leaves out the one before it', () => {
    const rain = on(copied().slice(1));
    expect(lines(dry, rain, 'p1')).toEqual(['Range moved to 2:00 PM', 'Putting green moved to 2:20 PM', 'Short game area moved to 2:40 PM', 'Range moved to 3:00 PM', 'Range is off the plan']);
  });

  it('calls different work in the same place new, when no drill says so', () => {
    const rain = on(copied().map((b, i) => (i === 0 ? { ...b, title: 'Video review' } : b)));
    expect(lines(dry, rain, 'p1')).toEqual(['Video review at Range, 2:00 PM']);
  });

  it('keeps matching by block inside one layout, so a new title there is still only wording', () => {
    const next = on(dry.variants.main.blocks.map((b, i) => (i === 0 ? { ...b, title: 'Loosen up' } : b)));
    expect(diff(dry, next).wordingOnly).toBe(true);
  });

  it('never repeats a player’s own work in the words kept for the team', () => {
    const rain = on(copied().map((b) => (b.kind === 'own' ? { ...b, lines: { p1: 'Bunkers' } } : b)));
    expect(lines(dry, rain, 'p1')).toEqual(['You have new own work']);
  });
});
