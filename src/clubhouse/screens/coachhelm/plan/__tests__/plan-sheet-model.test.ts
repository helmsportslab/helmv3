import { describe, expect, it } from 'vitest';
import { PP_COACHES, PP_NAMES, PP_PLAN_PART } from '../../../../preview/fixtures-practice-plan';
import type { PlanBodyV2 } from '@/lib/coachhelm/v3/practice-plan/model';
import { toSheetModel } from '../sheet/plan-sheet-model';

const input = { body: PP_PLAN_PART.draft.body, why: PP_PLAN_PART.draft.why, title: PP_PLAN_PART.title, team: 'Demo University Golf', start: new Date('2026-11-05T19:00:00Z'), end: new Date('2026-11-05T22:00:00Z'), zone: 'America/New_York', coaches: PP_COACHES, names: PP_NAMES, state: 'Draft' };

describe('plan sheet model', () => {
  it('a player model holds no why, aim or read figure', () => {
    const text = JSON.stringify(toSheetModel(input, 'player'));
    expect(text).not.toMatch(/"why"|aim|because|0\.9/i);
  });
  it('a coach model carries the Because, and none for a routine or lean block', () => {
    const rows = toSheetModel(input, 'coach').rows;
    expect(rows.find((r) => r.id === 'rot')?.why).toContain('0.9');
    expect(rows.find((r) => r.id === 'warm')?.why).toBeUndefined();
    expect(rows.find((r) => r.id === 'holes')?.why).toBeUndefined();
  });
  it('starts blocks on the clock in the team zone', () => {
    const rows = toSheetModel(input, 'coach').rows;
    expect(rows[0]!.start).toBe('2:00');
    expect(rows[1]!.start).toBe('2:30');
  });
  it('draws the rotation as the design does', () => {
    const rot = toSheetModel(input, 'coach').rows[1]!.rotation!;
    expect(rot.rows.map((r) => r.cells)).toEqual([['A', 'C', 'B'], ['B', 'A', 'C'], ['C', 'B', 'A']]);
  });

  const stations = { id: 's', kind: 'stations', title: 'Rotation', len: 45, coach: null, note: '', groupIds: ['A', 'B'], turnMin: 20, moveMin: 5, turns: 2, grid: null, stations: [
    { id: 's1', place: 'Green', coach: 'Avery Reed', drill: { src: 'team', id: 'd1' }, note: '' },
    { id: 's2', place: 'Bunker', coach: null, drill: { src: 'lib', id: 'gone' }, note: 'Splash' },
  ] };
  const plan = (blocks: unknown[]): PlanBodyV2 => ({ ...input.body, players: ['p1', 'p2'], groups: [{ id: 'A', name: 'A', players: ['p1'], savedGroupId: null }, { id: 'B', name: 'B', players: ['p2'], savedGroupId: null }], variants: { rain: null, main: { blocks: blocks as never } } });
  const sheet = (blocks: unknown[]) => toSheetModel({ ...input, why: {}, body: plan(blocks), names: new Map([['p1', 'Player One'], ['p2', 'Player Two']]), drills: new Map([['team:d1', 'Lag ladder']]) }, 'coach');

  it('names each station’s coach and drill, and leaves off a drill it couldn’t read (PRAC-C23)', () => {
    const [green, bunker] = sheet([stations]).rows[0]!.rotation!.rows;
    expect(green).toMatchObject({ place: 'Green', coach: 'AR', drill: 'Lag ladder' });
    expect(bunker).toEqual({ place: 'Bunker', note: 'Splash', cells: ['B', 'A'] });
  });
  it('carries the rotation’s own minutes, and whether the coach set it by hand (PRAC-C24)', () => {
    expect(sheet([stations]).rows[0]!.rotation).toMatchObject({ turnMin: 20, moveMin: 5, byHand: false });
    expect(sheet([{ ...stations, grid: [['A', 'B'], ['B', 'A']] }]).rows[0]!.rotation!.byHand).toBe(false);
    expect(sheet([{ ...stations, grid: [['A', 'B'], ['A', 'B']] }]).rows[0]!.rotation!.byHand).toBe(true);
  });
  it('has a team block’s coach and drill, and every player’s own work', () => {
    const rows = sheet([
      { id: 't', kind: 'team', title: 'Putting', len: 20, coach: 'Avery Reed', note: '', place: 'Green', drill: { src: 'team', id: 'd1' } },
      { id: 'o', kind: 'own', title: 'Own work', len: 20, coach: null, note: '', place: 'Range', lines: { p2: 'Wedges', p1: 'Driver' } },
    ]).rows;
    expect(rows[0]).toMatchObject({ coach: 'AR', drill: 'Lag ladder' });
    expect(rows[1]!.lines).toEqual([{ name: 'Player One', line: 'Driver' }, { name: 'Player Two', line: 'Wedges' }]);
  });
});
