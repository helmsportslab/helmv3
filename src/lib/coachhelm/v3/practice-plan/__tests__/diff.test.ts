import { describe, expect, it } from 'vitest';
import { diffVersions, fillOwnLines, republishLine, type OwnBlock, type PlanBodyV2, type StationsBlock, type TeamBlock } from '../model';

/** PRAC-C1 (Dec 2026): a change alert names only what changed, only to the players it changed for. */
const ZONE = 'America/New_York';
const start = new Date('2026-11-05T19:00:00Z'); // 2:00 PM
const station = (id: string, place = 'Green') => ({ id, place, coach: null, drill: null, note: '' });
const warm: TeamBlock = { id: 'w', kind: 'team', title: 'Warm-up', len: 30, coach: null, note: '', place: 'Range', drill: null };
const turns: StationsBlock = { id: 's', kind: 'stations', title: 'Rotation', len: 60, coach: null, note: '', stations: [station('s1'), station('s2'), station('s3')], groupIds: ['A', 'B', 'C'], turnMin: 20, moveMin: 0, turns: 3, grid: null };
const own: OwnBlock = { id: 'o', kind: 'own', title: 'Own work', len: 30, coach: null, note: '', place: 'Range', lines: { p1: 'Wedges to 80', p2: 'Lag putts' } };
const body = (over: Partial<PlanBodyV2> = {}, blocks = [warm, turns, own] as PlanBodyV2['variants']['main']['blocks']): PlanBodyV2 => ({
  v: 2, focus: 'Lag', notes: '', place: 'Lakeside', arrivalBufferMin: 15, bring: [], players: ['p1', 'p2', 'p3'],
  groups: ['A', 'B', 'C'].map((id, i) => ({ id, name: id, players: [`p${i + 1}`], savedGroupId: null })),
  variants: { rain: null, main: { blocks } }, ...over,
});
const diff = (next: PlanBodyV2, prev = body()) => diffVersions(prev, next, start, ZONE);
const linesOf = (d: ReturnType<typeof diffVersions>, p: string) => d.changes.filter((c) => c.player === p).map((c) => c.line);

describe('what changed for each player', () => {
  it('a wording fix changes nothing, even when every station is at the same place', () => {
    const next = body({ focus: 'Lag putting', notes: 'Bring water.' }, [{ ...warm, title: 'Warm up', note: 'Easy swings.' }, turns, own]);
    expect(diff(next)).toEqual({ wordingOnly: true, affected: [], changes: [] });
  });

  it('a longer last block is one line for everyone', () => {
    const d = diff(body({}, [warm, turns, { ...own, len: 60 }]));
    expect(d.affected).toEqual(['p1', 'p2', 'p3']);
    for (const p of d.affected) expect(linesOf(d, p)).toEqual(['Range now ends at 4:30 PM']);
  });

  it('a longer first block says where it ends, then each stop that moved', () => {
    expect(linesOf(diff(body({}, [{ ...warm, len: 45 }, own]), body({}, [warm, own])), 'p1')).toEqual(['Range now ends at 2:45 PM', 'Range moved to 2:45 PM']);
  });

  it('a new own work line reaches only that player, and never repeats the line', () => {
    const d = diff(body({}, [warm, turns, { ...own, lines: { ...own.lines, p1: 'Bunker shots' } }]));
    expect(d.changes).toEqual([{ player: 'p1', line: 'You have new own work' }]);
    expect(d.affected).toEqual(['p1']);
  });

  it('own work taken away says so', () => {
    expect(diff(body({}, [warm, turns, { ...own, lines: { p1: 'Wedges to 80' } }])).changes).toEqual([{ player: 'p2', line: 'Your own work was taken off the plan' }]);
  });

  it('an earlier arrival is one line for everyone', () => {
    const d = diff(body({ arrivalBufferMin: 30 }));
    for (const p of ['p1', 'p2', 'p3']) expect(linesOf(d, p)).toEqual(['Be there at 1:30 PM']);
  });

  it('what to bring is one line; the same list in another order is not a change', () => {
    const bring = [{ item: 'Rangefinder', qty: 1 }, { item: 'Tees', qty: 10 }];
    expect(linesOf(diff(body({ bring })), 'p1')).toEqual(['Bring Rangefinder, 10 Tees']);
    expect(diff(body({ bring: [...bring].reverse() }), body({ bring })).wordingOnly).toBe(true);
    expect(linesOf(diff(body(), body({ bring })), 'p1')).toEqual(['Nothing to bring now']);
  });

  it('a new drill reaches the players who do it', () => {
    const d = diff(body({}, [{ ...warm, drill: { src: 'lib', id: 'ladder' } }, turns, own]));
    expect(linesOf(d, 'p2')).toEqual(['New drill at Range, 2:00 PM']);
  });

  it('a stop at another place says where to go instead', () => {
    expect(linesOf(diff(body({}, [{ ...warm, place: 'Back green' }, turns, own])), 'p3')).toEqual(['Go to Back green at 2:00 PM, not Range']);
  });

  it('two players who swap groups hear it, and the third does not', () => {
    const groups = [{ id: 'A', name: 'A', players: ['p2'], savedGroupId: null }, { id: 'B', name: 'B', players: ['p1'], savedGroupId: null }, { id: 'C', name: 'C', players: ['p3'], savedGroupId: null }];
    const d = diff(body({ groups }));
    expect(d.affected).toEqual(['p1', 'p2']);
    expect(linesOf(d, 'p1')[0]).toBe('You’re in Group B now');
  });

  it('a renamed group with the same players is wording', () => {
    expect(diff(body({ groups: body().groups.map((g) => ({ ...g, name: `Group ${g.name}!` })) })).wordingOnly).toBe(true);
  });

  it('a player added to the plan gets where they start; one taken off is not counted as told', () => {
    const added = diff(body({ players: ['p1', 'p2', 'p3', 'p4'] }));
    expect(added.changes).toEqual([{ player: 'p4', line: 'You’re on the plan now. You start at Range at 2:00 PM' }]);
    const gone = diff(body({ players: ['p1', 'p2'] }));
    expect(gone.affected).toEqual([]);
    expect(gone.wordingOnly).toBe(false);
  });
});

describe('the alert a republish sends', () => {
  it('is the player’s own first change and how many more they have', () => {
    const d = diff(body({ arrivalBufferMin: 30 }, [warm, turns, { ...own, lines: { ...own.lines, p1: 'Bunker shots' } }]));
    expect(republishLine(d, 'p1')).toBe('Be there at 1:30 PM · 1 more change');
    expect(republishLine(d, 'p2')).toBe('Be there at 1:30 PM');
  });
  it('is nothing for a player whose plan is the same, and a count for a coach', () => {
    const d = diff(body({}, [warm, turns, { ...own, lines: { ...own.lines, p1: 'Bunker shots' } }]));
    expect(republishLine(d, 'p2')).toBeNull();
    expect(republishLine(d, null)).toBe('The plan changed for 1 player');
  });
});

describe('own work of the version players have', () => {
  it('goes back on its blocks, so an unchanged plan compares as unchanged', () => {
    const live = body({}, [warm, turns, { ...own, lines: {} }]);
    const rows = [{ block_id: 'o', player_id: 'p1', line: 'Wedges to 80' }, { block_id: 'o', player_id: 'p2', line: 'Lag putts' }];
    expect(diff(body(), fillOwnLines(live, rows)).wordingOnly).toBe(true);
  });
});
