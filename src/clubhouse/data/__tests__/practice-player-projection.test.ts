import { describe, expect, it } from 'vitest';
import { arriveAt, parseVersionBody, toPlayerPlan, type PlanBodyV2 } from '@/lib/coachhelm/v3/practice-plan/model';
import { toSheetModel } from '../../screens/coachhelm/plan/sheet/plan-sheet-model';

/**
 * Practice audit 2026-12-01, finding 2: a player's plan now comes from golf_practice_plan_player_view, which cuts the
 * body to the caller's group (20261201090000). The bodies below are a stored version and what
 * golf_practice_plan_player_body returned for each player on the local stack. A player's stops and sheet drawn from
 * the cut body must be the ones drawn from the whole body: the cut never moves a stop, changes a station or a letter.
 */
const full = {
  v: 2,
  focus: 'Lag',
  notes: 'Water',
  place: 'Lakeside',
  arrivalBufferMin: 15,
  bring: [],
  players: ['me', 'mate', 'other', 'far'],
  groups: [
    { id: 'gA', name: 'A', players: ['other'], savedGroupId: null },
    { id: 'gB', name: 'B', players: ['me', 'mate'], savedGroupId: null },
    { id: 'gC', name: 'C', players: ['far'], savedGroupId: null },
  ],
  variant: 'main',
  blocks: [
    { id: 'w', kind: 'team', title: 'Warm-up', len: 30, coach: null, note: '', place: 'Range', drill: null },
    { id: 's', kind: 'stations', title: 'Rotation', len: 40, coach: null, note: '', stations: [{ id: 's1', place: 'Back', coach: null, drill: null, note: '' }, { id: 's2', place: 'Front', coach: null, drill: null, note: '' }, { id: 's3', place: 'Chip', coach: null, drill: null, note: '' }], groupIds: ['gA', 'gB'], turnMin: 15, moveMin: 5, turns: 2, grid: null },
    { id: 'x', kind: 'stations', title: 'Set', len: 30, coach: null, note: '', stations: [{ id: 'x1', place: 'Tee', coach: null, drill: null, note: '' }, { id: 'x2', place: 'Fairway', coach: null, drill: null, note: '' }], groupIds: ['gA', 'gC'], turnMin: 15, moveMin: 0, turns: 2, grid: [['gA', 'gC'], ['gC', 'gA']] },
    { id: 'c', kind: 'course', title: 'Nine', len: 90, coach: null, note: '', holeFrom: 1, holeTo: 9, format: 'stroke', pairings: [{ teeMin: 0, players: ['other', 'far'] }, { teeMin: 10, players: ['me', 'mate'] }], qualifierId: null },
    { id: 'o', kind: 'own', title: 'Own work', len: 20, coach: null, note: '', place: 'Range' },
  ],
  title: 'Thursday practice',
  drills: {},
};

/** golf_practice_plan_player_body(full, me), from the local stack (ids put back to the short names). */
const forMe = {
  ...full,
  players: ['me'],
  groups: [
    { id: '_1', name: '', players: [], savedGroupId: null },
    { id: 'gB', name: 'B', players: ['me', 'mate'], savedGroupId: null },
    { id: '_3', name: '', players: [], savedGroupId: null },
  ],
  blocks: [
    full.blocks[0],
    { ...full.blocks[1], stations: [full.blocks[1]!.stations![1], full.blocks[1]!.stations![2]], groupIds: ['gB'], grid: [['gB', ''], ['', 'gB']] },
    { ...full.blocks[2], stations: [], groupIds: [], grid: [[], []] },
    { ...full.blocks[3], pairings: [{ teeMin: 0, players: [] }, { teeMin: 10, players: ['me', 'mate'] }] },
    { ...full.blocks[4], lines: {} },
  ],
};

/** golf_practice_plan_player_body(full, far): group C, the third letter, sits out the first rotation. */
const forFar = {
  ...full,
  players: ['far'],
  groups: [
    { id: '_1', name: '', players: [], savedGroupId: null },
    { id: '_2', name: '', players: [], savedGroupId: null },
    { id: 'gC', name: 'C', players: ['far'], savedGroupId: null },
  ],
  blocks: [
    full.blocks[0],
    { ...full.blocks[1], stations: [], groupIds: [], grid: [[], []] },
    { ...full.blocks[2], groupIds: ['gC'], grid: [['', 'gC'], ['gC', '']] },
    { ...full.blocks[3], pairings: [{ teeMin: 0, players: ['other', 'far'] }, { teeMin: 10, players: [] }] },
    { ...full.blocks[4], lines: {} },
  ],
};

const start = new Date('2026-11-05T19:00:00Z');
const names = new Map([['me', 'Maya Reed'], ['mate', 'Jonah Bell'], ['other', 'Theo Quinn'], ['far', 'Ava Long']]);
const sheet = (body: PlanBodyV2, viewer: string) => toSheetModel({ body, title: 'Thursday practice', team: 'Demo', start, end: null, zone: 'America/New_York', coaches: [], names, state: 'Published', format: null }, 'player', viewer);
const parsed = (b: unknown) => {
  const p = parseVersionBody(b);
  if (!p) throw new Error('unparsed');
  return p;
};

describe('the player view’s cut body draws what the whole body drew', () => {
  for (const [viewer, cut] of [['me', forMe], ['far', forFar]] as const) {
    it(`${viewer}: the same stops, at the same times and places`, () => {
      expect(toPlayerPlan(parsed(cut), viewer, start)).toEqual(toPlayerPlan(parsed(full), viewer, start));
    });
    it(`${viewer}: the same sheet, but for the player count`, () => {
      const { playersLine: _cutCount, ...fromCut } = sheet(parsed(cut), viewer);
      const { playersLine: _fullCount, ...fromFull } = sheet(parsed(full), viewer);
      expect(fromCut).toEqual(fromFull);
    });
  }
  it('the cut body names nobody outside the viewer’s group', () => {
    expect(JSON.stringify(forMe)).not.toMatch(/other|far/);
    // far plays the course with other (a pairing across groups), so other is named there and nowhere else.
    expect(JSON.stringify(forFar)).not.toMatch(/"me"|mate/);
  });
});

describe('when a player has to be there (PRAC-C5)', () => {
  it('is the start less what the coach asked for, and nothing when that is on time', () => {
    const nine = new Date('2026-11-05T14:00:00Z');
    expect(arriveAt({ arrivalBufferMin: 15 }, nine)?.toISOString()).toBe('2026-11-05T13:45:00.000Z');
    expect(arriveAt({ arrivalBufferMin: 0 }, nine)).toBeNull();
  });
  it('is on the printed sheet with the time, and left off when on time', () => {
    const time = (arrivalBufferMin: 0 | 15) => sheet({ ...parsed(full), arrivalBufferMin }, 'me').meta.find((m) => m.label === 'Time')?.value;
    expect(time(15)).toBe('2:00 PM, be there at 1:45');
    expect(time(0)).toBe('2:00 PM');
  });
});
