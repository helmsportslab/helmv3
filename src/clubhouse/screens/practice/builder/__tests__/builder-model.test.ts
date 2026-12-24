import { describe, expect, it } from 'vitest';
import { parsePlanBody, stationsLen, validatePlan, type PlanBodyV2, type PlanDraft, type StationsBlock } from '@/lib/coachhelm/v3/practice-plan/model';
import { addBlock, addGroup, blocksOf, copyBody, drillSlots, emptyBody, fmtMinutes, ghostsFrom, keepGhost, makeBlock, moveBlock, movePlayer, moveStationTo, removeBlock, removeGroup, restoreGroup, ribbon, setSlotDrill, setStationsLen, setTurnMin, splitGroups, stepLength, totalOf, turnsGap, turnsWords } from '../builder-model';

const ROSTER = ['p1', 'p2', 'p3', 'p4', 'p5', 'p6', 'p7'];
const body = (): PlanBodyV2 => emptyBody('Lakeside', ROSTER, false);

describe('the builder’s plan edits', () => {
  it('a blank plan parses, and a plan with no helper starts with a Warm-up', () => {
    expect(parsePlanBody(body())).toBeTruthy();
    expect(blocksOf(body())).toEqual([]);
    expect(blocksOf(emptyBody('Lakeside', ROSTER, true)).map((b) => b.title)).toEqual(['Warm-up']);
  });

  it('every new block is what the save takes: a length in 5s from 5 to 360', () => {
    for (const kind of ['team', 'stations', 'course', 'own', 'break'] as const) {
      const b = makeBlock(kind, body());
      expect(b.len % 5, kind).toBe(0);
      expect(b.len).toBeGreaterThanOrEqual(5);
      expect(b.title.length).toBeGreaterThan(0);
    }
  });

  it('a new Stations block has a station for every group, in about an hour (PRAC-C36)', () => {
    const five = splitGroups(body(), 5);
    const b = makeBlock('stations', five, 's') as StationsBlock;
    expect(b.stations.map((s) => s.place)).toEqual(['Putting green', 'Short game area', 'Range', 'Bunker', 'Course']);
    expect(b.groupIds).toHaveLength(5);
    expect(b).toMatchObject({ turns: 5, turnMin: 10, len: 50 });
    expect(validatePlan(addBlock(five, b)).errors).toEqual([]);
    expect((makeBlock('stations', splitGroups(body(), 2), 's') as StationsBlock)).toMatchObject({ turnMin: 20, turns: 3, len: 60 });
  });

  it('a Stations block’s length always matches its turns and stays in 5s when its turn changes', () => {
    let b = makeBlock('stations', body()) as StationsBlock;
    expect(b.len).toBe(stationsLen(b));
    b = stepLength(b, 5) as StationsBlock;
    expect(b.turnMin).toBe(25);
    expect(b.len).toBe(stationsLen(b));
    expect(b.len % 5).toBe(0);
  });

  it('a Stations length decides its turns: as many as fit, and the length always matches them (CH-17109)', () => {
    const b = { ...(makeBlock('stations', body()) as StationsBlock), turnMin: 20, moveMin: 0 };
    const hour = setStationsLen(b, 60);
    expect(hour).toMatchObject({ turns: 3, len: 60 });
    expect(turnsWords(hour)).toBe('3 turns fill the hour');
    const ninety = setStationsLen(b, 90);
    expect(ninety).toMatchObject({ turns: 4, len: 80 });
    expect(ninety.len).toBe(stationsLen(ninety));
    expect(turnsGap(ninety, 90)).toBe('20 min turns don’t fill 1 h 30. 4 turns make 1 h 20.');
    expect(turnsGap(hour, 60)).toBeNull();
    expect(setStationsLen(b, 5)).toMatchObject({ turns: 1, len: 20 });
    const moving = setStationsLen({ ...b, moveMin: 5 }, 70);
    expect(moving).toMatchObject({ turns: 3, len: 70 });
  });

  it('a new turn length keeps the block’s length and the turns follow; a coach’s grid stays only while the turns do', () => {
    const b = setStationsLen({ ...(makeBlock('stations', body()) as StationsBlock), turnMin: 20, moveMin: 0 }, 60);
    const thirty = setTurnMin(b, 30);
    expect(thirty).toMatchObject({ turnMin: 30, turns: 2, len: 60 });
    expect(turnsWords(thirty)).toBe('2 turns fill the hour');
    expect(turnsWords(setTurnMin(b, 15))).toBe('4 turns fill the hour');
    const own = { ...b, grid: [['A'], ['B'], ['C']] };
    expect(setStationsLen(own, 60).grid).toEqual(own.grid);
    expect(setStationsLen(own, 45).grid).toBeNull();
    expect(turnsWords(setStationsLen(b, 20))).toBe('1 turn fills 20 min');
  });

  it('length stops at 5 and 360', () => {
    const b = { ...makeBlock('team', body()), len: 5 };
    expect(stepLength(b, -5).len).toBe(5);
    expect(stepLength({ ...b, len: 360 }, 5).len).toBe(360);
  });

  it('moves and removes by id, and an impossible move changes nothing', () => {
    const a = makeBlock('team', body(), 'a');
    const c = makeBlock('break', body(), 'c');
    const plan = addBlock(addBlock(body(), a), c);
    expect(blocksOf(moveBlock(plan, 'c', -1)).map((b) => b.id)).toEqual(['c', 'a']);
    expect(moveBlock(plan, 'a', -1)).toBe(plan);
    expect(blocksOf(removeBlock(plan, 'a')).map((b) => b.id)).toEqual(['c']);
  });

  it('splits every player into lettered groups, and stations follow them', () => {
    const plan = splitGroups(addBlock(body(), makeBlock('stations', body(), 's')), 3);
    expect(plan.groups.map((g) => g.name)).toEqual(['A', 'B', 'C']);
    expect(plan.groups.flatMap((g) => g.players).sort()).toEqual(ROSTER);
    const st = blocksOf(plan)[0] as StationsBlock;
    expect(st.groupIds).toEqual(plan.groups.map((g) => g.id));
    expect(validatePlan(plan).errors).toEqual([]);
  });

  it('a player is in one group at most; taking one out of the practice leaves every group', () => {
    const plan = splitGroups(body(), 2);
    const moved = movePlayer(plan, 'p1', plan.groups[1]!.id);
    expect(moved.groups.filter((g) => g.players.includes('p1')).map((g) => g.id)).toEqual([plan.groups[1]!.id]);
    const out = movePlayer(moved, 'p1', null, true);
    expect(out.players).not.toContain('p1');
    expect(out.groups.some((g) => g.players.includes('p1'))).toBe(false);
  });

  it('Undo on a removed group brings it back exactly: id, name, place and players, and stations follow again', () => {
    const plan = splitGroups(addBlock(body(), makeBlock('stations', body(), 's')), 3);
    const before = plan.groups;
    const gone = removeGroup(plan, 'g2');
    // Removing B letters the rest again, so C is called B until Undo.
    expect(gone.groups.map((g) => g.name)).toEqual(['A', 'B']);
    const back = restoreGroup(gone, before, 'g2');
    expect(back.groups).toEqual(plan.groups);
    expect((blocksOf(back)[0] as StationsBlock).groupIds).toEqual(plan.groups.map((g) => g.id));
    expect(back.players).toEqual(plan.players);
  });

  it('Undo on a removed group takes back its players moved meanwhile, and letters groups again when others changed', () => {
    const plan = splitGroups(body(), 3);
    const before = plan.groups;
    const p = before[1]!.players[0]!;
    const moved = movePlayer(removeGroup(plan, 'g2'), p, 'g1');
    const back = restoreGroup(moved, before, 'g2');
    expect(back.groups).toEqual(plan.groups);
    // Two removes, then Undo of the first: A and C, never a gap or a repeat.
    const twice = removeGroup(removeGroup(plan, 'g3'), 'g2');
    expect(restoreGroup(twice, before, 'g3').groups.map((g) => [g.id, g.name])).toEqual([['g1', 'A'], ['g3', 'B']]);
    // A player taken out of the practice meanwhile stays out.
    const out = movePlayer(removeGroup(plan, 'g2'), p, null, true);
    expect(restoreGroup(out, before, 'g2').groups[1]!.players).not.toContain(p);
  });

  it('adding groups stops at F', () => {
    let plan = body();
    for (let i = 0; i < 9; i += 1) plan = addGroup(plan);
    expect(plan.groups.map((g) => g.name).join('')).toBe('ABCDEF');
  });

  it('a slot is a Team block or a station; a drill lands on just that one', () => {
    const st = makeBlock('stations', body(), 's') as StationsBlock;
    const plan = addBlock(addBlock(body(), makeBlock('team', body(), 't')), st);
    expect(drillSlots(plan)).toHaveLength(1 + st.stations.length);
    const next = setSlotDrill(plan, st.stations[1]!.id, { src: 'lib', id: 'x' });
    expect((blocksOf(next)[1] as StationsBlock).stations.map((s) => s.drill?.id ?? null)).toEqual([null, 'x', null]);
  });

  // RULES R6 (1 Dec 2026) replaced "own-work lines stay behind": a copy keeps the lines of players still on the team and drops the rest.
  it('a copy keeps own-work lines for players still on the team, leaves pairings behind, and drops players who left', () => {
    const own = { ...makeBlock('own', body(), 'o'), lines: { p1: 'Wedges', gone: 'Driver' } } as PlanBodyV2['variants']['main']['blocks'][number];
    const course = { ...makeBlock('course', body(), 'c'), pairings: [{ teeMin: 0, players: ['p1'] }] } as PlanBodyV2['variants']['main']['blocks'][number];
    const source = { ...splitGroups(addBlock(addBlock(body(), own), course), 2) };
    const copy = copyBody(source, ['p1', 'p2']);
    const [o, c] = blocksOf(copy);
    expect(o!.kind === 'own' && o!.lines).toEqual({ p1: 'Wedges' });
    expect(c!.kind === 'course' && c!.pairings).toEqual([]);
    expect(copy.players).toEqual(['p1', 'p2']);
    expect(copy.groups.flatMap((g) => g.players).sort()).toEqual(['p1', 'p2']);
  });

  it('the ribbon says what’s planned against the practice', () => {
    expect(ribbon(0, 180)).toEqual({ used: '0 of 3 h', rest: '3 h open', over: false });
    expect(ribbon(165, 180)).toEqual({ used: '2 h 45 of 3 h', rest: '15 min left', over: false });
    expect(ribbon(180, 180).rest).toBe('On time');
    expect(ribbon(150, 180).rest).toBe('30 min left');
    expect(ribbon(195, 180)).toEqual({ used: '3 h 15 of 3 h', rest: '15 min over', over: true });
    expect(fmtMinutes(45)).toBe('45 min');
  });
});

describe('suggestions', () => {
  const st = makeBlock('stations', { ...body(), groups: [{ id: 'g1', name: 'A', players: ['p1'], savedGroupId: null }] }, 'd2') as StationsBlock;
  const draftBody: PlanBodyV2 = { ...body(), groups: [{ id: 'g1', name: 'A', players: ['p1'], savedGroupId: null }], variants: { main: { blocks: [makeBlock('team', body(), 'd1'), st] }, rain: null } };
  const draft: PlanDraft = { body: draftBody, why: { d1: { aim: 'Warm', because: null, sources: [], lean: false, routine: true } }, version: 1 };

  it('nothing joins the plan until kept, and a suggestion can’t collide with a block the coach made', () => {
    const plan = addBlock(body(), makeBlock('team', body(), 'd1'));
    const ghosts = ghostsFrom(draft);
    // A plan's first Team block is a 15-minute Warm-up (1 Dec 2026; was a 30-minute "Team block").
    expect(totalOf(plan)).toBe(15);
    const kept = keepGhost(plan, {}, ghosts[0]!, draftBody);
    expect(blocksOf(kept.body).map((b) => b.id)).toEqual(['d1', 'g-d1']);
    expect(kept.why['g-d1']?.aim).toBe('Warm');
  });

  it('keeping a rotation brings the draft’s groups, once, only when the plan has none', () => {
    const ghosts = ghostsFrom(draft);
    const kept = keepGhost(body(), {}, ghosts[1]!, draftBody);
    expect(kept.body.groups.map((g) => g.id)).toEqual(['g1']);
    const own = splitGroups(body(), 2);
    expect(keepGhost(own, {}, ghosts[1]!, draftBody).body.groups.map((g) => g.name)).toEqual(['A', 'B']);
  });
});

describe('moveStationTo', () => {
  it('moves a station in the list; a grid the coach set keeps each group at its station, and a place outside the list changes nothing', () => {
    const grouped = splitGroups(body(), 3);
    const b = makeBlock('stations', grouped, 's') as StationsBlock;
    const [a, bb, c] = b.stations.map((s) => s.id);
    const auto = moveStationTo(b, c!, 0);
    expect(auto.stations.map((s) => s.id)).toEqual([c, a, bb]);
    expect(auto.grid).toBeNull();
    const own = { ...b, grid: [['g1', 'g2', 'g3'], ['g3', 'g1', 'g2']] };
    const moved = moveStationTo(own, a!, 2);
    expect(moved.stations.map((s) => s.id)).toEqual([bb, c, a]);
    expect(moved.grid).toEqual([['g2', 'g3', 'g1'], ['g1', 'g2', 'g3']]);
    expect(moveStationTo(b, a!, 5)).toBe(b);
    expect(moveStationTo(b, 'nope', 1)).toBe(b);
  });
});
