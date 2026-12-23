import { describe, expect, it } from 'vitest';
import type { PlanBodyV2 } from '../model';
import { addToPlan, drillDrift, driftLine, freezeDrills, rosterGaps, rosterOut, sameDrills, shortenedOverrun, trimToFit, versionDrills, versionEventEnd, type DrillCard } from '../lifecycle';

const MIN = 60_000;
const body = (over: Partial<PlanBodyV2> = {}): PlanBodyV2 => ({
  v: 2,
  focus: '',
  notes: '',
  place: 'Lakeside',
  arrivalBufferMin: 15,
  bring: [],
  players: ['p1', 'p2', 'p3', 'p4'],
  groups: [
    { id: 'A', name: 'A', players: ['p1', 'p2'], savedGroupId: null },
    { id: 'B', name: 'B', players: ['p3'], savedGroupId: null },
  ],
  variants: {
    rain: null,
    main: {
      blocks: [
        { id: 'w', kind: 'team', title: 'Warm-up', len: 30, coach: null, note: '', place: 'Range', drill: { src: 'team', id: 'd1' } },
        { id: 'r', kind: 'stations', title: 'Rotation', len: 40, coach: null, note: '', stations: [{ id: 's1', place: 'Green', coach: null, drill: { src: 'lib', id: 'l1' }, note: '' }, { id: 's2', place: 'Chip', coach: null, drill: null, note: '' }], groupIds: ['A', 'B'], turnMin: 20, moveMin: 0, turns: 2, grid: null },
        { id: 'f', kind: 'team', title: 'Finish', len: 15, coach: null, note: '', place: 'Green', drill: null },
        { id: 'x', kind: 'team', title: 'Wrap', len: 10, coach: null, note: '', place: 'Green', drill: null },
      ],
    },
  },
  ...over,
});

const card: DrillCard = { src: 'team', name: 'Ladder', goal: 'Three in a row', setup: 'Five tees', scoring: [{ label: 'Holed', points: 2 }], levels: { par: '6' }, diagram: 'ladder' };

describe('R12, frozen at publish', () => {
  it('reads the drills a version froze, keyed src:id', () => {
    const frozen = versionDrills({ v: 2, blocks: [], drills: { 'team:d1': card, 'lib:l1': { src: 'lib', name: 'Up and down', setup: 'Nine balls' } } });
    expect(frozen?.['team:d1']?.goal).toBe('Three in a row');
    expect(frozen?.['lib:l1']?.src).toBe('lib');
  });
  it('a version written before the freeze has no snapshot (null), so readers fall back; an empty one is a plan with no drills', () => {
    expect(versionDrills({ v: 2, blocks: [] })).toBeNull();
    expect(versionDrills({ v: 2, blocks: [], drills: {} })).toEqual({});
  });
  it('reads the practice end the version was published against', () => {
    expect(versionEventEnd({ eventEnd: '2026-11-05T22:00:00+00:00' })?.toISOString()).toBe('2026-11-05T22:00:00.000Z');
    expect(versionEventEnd({})).toBeNull();
  });
  it('a drill edited in the bank since publish is "updated"; a retag or new minutes is not', () => {
    const live = new Map<string, DrillCard | null>([['team:d1', { ...card, minutes: 25, goal: 'Three in a row' }]]);
    expect(drillDrift({ 'team:d1': card }, live)).toEqual([]);
    const edited = new Map<string, DrillCard | null>([['team:d1', { ...card, goal: 'Five in a row' }]]);
    expect(drillDrift({ 'team:d1': card }, edited)).toEqual([{ key: 'team:d1', name: 'Ladder', why: 'changed' }]);
  });
  it('new scoring in the bank is "updated", once the version froze its scoring; a version from before that claims nothing', () => {
    const ten = { type: 'makes', attempts: 10 };
    const live = new Map<string, DrillCard | null>([['team:d1', { ...card, scoreFormat: { attempts: 20, type: 'makes' } }]]);
    expect(drillDrift({ 'team:d1': { ...card, scoreFormat: ten } }, live)).toEqual([{ key: 'team:d1', name: 'Ladder', why: 'changed' }]);
    expect(drillDrift({ 'team:d1': { ...card, scoreFormat: null } }, live)).toEqual([{ key: 'team:d1', name: 'Ladder', why: 'changed' }]);
    expect(drillDrift({ 'team:d1': { ...card, scoreFormat: { type: 'makes', attempts: 20 } } }, live)).toEqual([]);
    expect(drillDrift({ 'team:d1': card }, live)).toEqual([]);
  });
  it('a drill archived or deleted since is "archived"; one the read never answered for claims nothing', () => {
    expect(drillDrift({ 'team:d1': card }, new Map([['team:d1', null]]))).toEqual([{ key: 'team:d1', name: 'Ladder', why: 'archived' }]);
    expect(drillDrift({ 'team:d1': card }, new Map())).toEqual([]);
  });
  it('says it in a line', () => {
    expect(driftLine([{ key: 'a', name: 'Ladder', why: 'changed' }])).toBe('Drill updated since publish: Ladder');
    expect(driftLine([])).toBeNull();
  });
});

describe('R15, the practice shortened under the plan', () => {
  const start = new Date('2026-11-05T19:00:00Z');
  const b = body(); // 95 min
  it('names how far past and the end that would hold it', () => {
    const o = shortenedOverrun(b, start, new Date(start.getTime() + 60 * MIN), new Date(start.getTime() + 120 * MIN));
    expect(o?.over).toBe(35);
    expect(o?.extendTo.toISOString()).toBe(new Date(start.getTime() + 95 * MIN).toISOString());
  });
  it('says nothing when the plan fits, or when the coach published over time on purpose (the end did not move earlier)', () => {
    expect(shortenedOverrun(b, start, new Date(start.getTime() + 120 * MIN), null)).toBeNull();
    const end = new Date(start.getTime() + 60 * MIN);
    expect(shortenedOverrun(b, start, end, end)).toBeNull();
  });
  it('a version that did not record its end says so whenever the plan runs over', () => {
    expect(shortenedOverrun(b, start, new Date(start.getTime() + 90 * MIN), null)?.over).toBe(5);
  });
  it('Trim shortens the last blocks first, never under 5 minutes, and says what it could not take', () => {
    // 12 over rounds to 15: Wrap gives 5 (down to its floor), then Finish gives 10.
    const t = trimToFit(b, 12);
    expect(t.trimmed).toEqual([
      { id: 'f', title: 'Finish', from: 15, to: 5 },
      { id: 'x', title: 'Wrap', from: 10, to: 5 },
    ]);
    expect(t.left).toBe(0);
    const all = trimToFit(b, 200);
    expect(all.body.variants.main.blocks.every((x) => x.len >= 5)).toBe(true);
    expect(all.left).toBeGreaterThan(0);
    // A Stations block shortens its turns, so its length still matches them.
    const r = all.body.variants.main.blocks.find((x) => x.id === 'r');
    expect(r?.kind === 'stations' && r.len === r.turns * r.turnMin).toBe(true);
  });
});

describe('R18, roster changes after publishing', () => {
  const names = new Map([
    ['p5', 'Ava Ruiz'],
    ['p6', 'Jade Kim'],
    ['p7', 'Nora Abel'],
  ]);
  it('counts joiners, and plan players in no group while the plan has Stations', () => {
    const gaps = rosterGaps(body(), ['p1', 'p2', 'p3', 'p4', 'p5']);
    expect(gaps).toEqual({ missing: ['p5'], ungrouped: ['p4'] });
    expect(rosterOut(gaps)).toEqual(['p5', 'p4']);
  });
  it('without Stations, a player outside the groups is not counted', () => {
    const noStations = body({ variants: { rain: null, main: { blocks: [body().variants.main.blocks[0]!] } } });
    expect(rosterGaps(noStations, ['p1', 'p2', 'p3', 'p4'])).toEqual({ missing: [], ungrouped: [] });
  });
  it('Add fills the smallest group first, the earlier group on a tie, newcomers by last name', () => {
    const next = addToPlan(body(), ['p5', 'p6', 'p7', 'p4'], new Map([...names, ['p4', 'Owen Zane']]));
    // B (1) takes the first by last name (Abel), then A and B are 2 each: A takes Kim, B takes Ruiz, A takes Zane.
    expect(next.groups.map((g) => g.players)).toEqual([
      ['p1', 'p2', 'p6', 'p4'],
      ['p3', 'p7', 'p5'],
    ]);
    expect(next.players).toEqual(['p1', 'p2', 'p3', 'p4', 'p7', 'p6', 'p5']);
  });
  it('the same roster lands the same way every time, and a plan with no groups only gains players', () => {
    const a = addToPlan(body(), ['p6', 'p5'], names);
    const b2 = addToPlan(body(), ['p5', 'p6'], names);
    expect(a).toEqual(b2);
    expect(addToPlan(body({ groups: [] }), ['p5'], names).groups).toEqual([]);
  });
});

describe('freezeDrills and sameDrills (R13, Codex review of PR #2714)', () => {
  const team = { id: 'd1', name: 'Ladder', area: 'putting', kind: 'skill', minutes: 15, players: 'any', equipment: null, setup: 'Tees', goal: 'Hole 9', scoring: null, levels: null, tags: null, media_url: null, diagram: 'auto' };
  const lib = { id: 'l1', title: 'Clock', category: 'putting', duration_min: null, description: null, tags: ['lag'], video_url: null };
  it('builds every key migration 010600 writes, null kept, so an unchanged bank compares equal to the snapshot', () => {
    const now = freezeDrills([team], [lib]);
    expect(Object.keys(now['team:d1'] as object).sort()).toEqual(['area', 'diagram', 'equipment', 'goal', 'kind', 'levels', 'mediaUrl', 'minutes', 'name', 'players', 'scoring', 'setup', 'src', 'tags']);
    expect(now['lib:l1']).toEqual({ src: 'lib', name: 'Clock', category: 'putting', minutes: null, setup: null, tags: ['lag'], mediaUrl: null, diagram: 'auto' });
    expect(sameDrills(JSON.parse(JSON.stringify(now)), now)).toBe(true);
  });
  it('carries the scoring only where it is asked for, so a version from before it was frozen still compares equal', () => {
    expect(freezeDrills([{ ...team, score_format: null }], [])['team:d1']).toMatchObject({ scoreFormat: null });
    expect(freezeDrills([team], [])['team:d1']).not.toHaveProperty('scoreFormat');
  });
  it('any field changed, or a drill gone from the bank, is not the same', () => {
    const frozen = freezeDrills([team], [lib]);
    expect(sameDrills(frozen, freezeDrills([{ ...team, minutes: 20 }], [lib]))).toBe(false);
    expect(sameDrills(frozen, freezeDrills([], [lib]))).toBe(false);
  });
});
