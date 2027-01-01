import { describe, expect, it } from 'vitest';
import type { ChTeamEvent, ChTeamRound } from '../team-rounds-shape';
import { behindTheScore, courseScoring, lowestRounds, movers, scoringRounds, seasonLine, weeksOut } from '../team-rounds-insight';
import { previewTeamRounds } from '../../preview/fixtures-team-rounds';

/** The figures the coach's Rounds draws from the rounds it already has: what counts, which way is better, and what stays away. */
const SINCE = '2026-08-01';
let n = 0;
const round = (over: Partial<ChTeamRound> = {}): ChTeamRound => ({
  id: `r${++n}`, date: '2026-10-01', course: 'Oak Hill', tee: null, teeColor: null, type: 'tournament', holes: 18, score: 76, toPar: 4, out: 38, inn: 38,
  fairways: { hit: 7, of: 14 }, greens: { hit: 9, of: 18 }, putts: 32, countable: true, playerId: 'a', player: 'Ann Lee', event: null, ...over,
});
const ev = (id: string, name: string) => ({ id, kind: 'tournament' as const, name, roundNumber: 1, roundsCount: 2, startDate: '', endDate: '', course: null, status: 'ok' as const, wdAfterHole: null });
const event = (id: string, start: string): ChTeamEvent => ({ key: `t:${id}`, kind: 'tournament', id, name: id, course: null, start, end: start, roundsPlanned: 2, roundsPlayed: 2, href: null, tiebreak: null, board: [] });
const practice = { type: 'practice', averaged: false } as const;

describe('what counts', () => {
  it('reads the rounds the masthead’s average reads', () => {
    const kept = round();
    const list = [kept, round(practice), round({ former: true }), round({ holes: 9 }), round({ countable: false }), round({ date: '2026-07-30' })];
    expect(scoringRounds(list, SINCE)).toEqual([kept]);
  });
  it('agrees with the masthead on the preview season', () => {
    const d = previewTeamRounds('full');
    const s = scoringRounds(d.rounds.list, d.seasonStart);
    expect(s.length).toBe(d.season.scored);
    expect(s.reduce((a, r) => a + r.score, 0) / s.length).toBeCloseTo(d.season.avg!, 6);
    const low = lowestRounds(d.rounds.list, d.seasonStart, 1)[0]!;
    expect([low.score, low.toPar, low.player]).toEqual([d.season.best!.score, d.season.best!.toPar, d.season.best!.player]);
  });
});

describe('the season line', () => {
  it('puts the events oldest first, each at its own mean, and leaves out an event with one counted round', () => {
    const list = [
      round({ toPar: 2, event: ev('late', 'late') }), round({ toPar: 4, event: ev('late', 'late') }), round({ event: ev('late', 'late'), ...practice, toPar: 30 }),
      round({ toPar: 6, event: ev('early', 'early') }), round({ toPar: 8, event: ev('early', 'early') }),
      round({ toPar: 0, event: ev('one', 'one') }),
    ];
    const line = seasonLine(list, [event('late', '2026-11-01'), event('one', '2026-10-01'), event('early', '2026-09-01')], SINCE);
    expect(line.points.map((p) => [p.key, p.avg, p.rounds])).toEqual([['t:early', 7, 2], ['t:late', 3, 2]]);
    expect(line.avg).toBe(4);
  });
  it('calls nothing a trend on fewer than three earlier rounds', () => {
    const list = Array.from({ length: 7 }, (_, i) => round({ toPar: i < 2 ? 9 : 1, date: `2026-09-${10 + i}` }));
    expect(movers(list, [{ id: 'a', name: 'A' }], SINCE)[0]!.trend).toBeNull();
  });
  it('has nothing to say with no rounds', () => expect(seasonLine([], [event('a', '2026-09-01')], SINCE)).toEqual({ points: [], avg: null }));
});

describe('who is moving', () => {
  const run = (id: string, pars: number[]) => pars.map((toPar, i) => round({ playerId: id, toPar, date: `2026-09-${String(10 + i)}` }));
  it('sorts by the biggest move, either way, then the players with too few rounds', () => {
    const list = [...run('down', [1, 1, 1, 1, 1, 7, 7, 7, 7, 7]), ...run('up', [5, 5, 5, 5, 5, 1, 1, 1, 1, 1]), ...run('new', [3, 3])];
    const rows = movers(list, [{ id: 'new', name: 'N' }, { id: 'none', name: 'O' }, { id: 'down', name: 'D' }, { id: 'up', name: 'U' }], SINCE);
    expect(rows.map((r) => [r.id, r.now, r.before, r.trend?.direction ?? null])).toEqual([['down', 7, 1, 'worse'], ['up', 1, 5, 'better'], ['new', 3, null, null], ['none', null, null, null]]);
  });
});

describe('behind the score', () => {
  it('has nothing to say of an event compared with itself', () => {
    const own = [round(), round()];
    expect(behindTheScore(own, own)).toEqual([]);
  });
  it('reads more greens as better and more putts as worse, and drops what was not recorded', () => {
    const own = [round({ greens: { hit: 12, of: 18 }, putts: 34, fairways: null, out: null, inn: 36 })];
    const parts = behindTheScore(own, [round()]);
    expect(parts.map((p) => p.key)).toEqual(['score', 'greens', 'putts', 'under']);
    expect(parts[1]!.better).toBeCloseTo(100 / 6);
    expect(parts[2]!.better).toBe(-2);
    expect(parts.map((p) => p.rounds)).toEqual([1, 1, 1, 1]);
  });
  it('leaves a total posted without its holes out of the putts', () => expect(behindTheScore([round({ totalOnly: true, putts: 0 })], [round()]).some((p) => p.key === 'putts')).toBe(false));
});

describe('courses', () => {
  const list = [round({ toPar: 1 }), round({ toPar: 5, playerId: 'b' }), round({ course: 'Pine', courseRaw: 'Pine', toPar: 9 }), round({ course: 'Pine', courseRaw: 'Pine', ...practice, toPar: -9 })];
  it('puts the hardest first, with the range, over counted rounds only', () => {
    expect(courseScoring(list, SINCE, null).map((c) => [c.name, c.avg, c.low, c.high, c.rounds, c.href])).toEqual([['Pine', 9, 9, 9, 1, null], ['Oak Hill', 3, 1, 5, 2, null]]);
  });
  it('opens one player’s own history', () => {
    const own = courseScoring(list, SINCE, 'a');
    expect(own.map((c) => c.rounds)).toEqual([1, 1]);
    expect(own[1]!.href).toMatch(/\/rounds\/course\/.+\?player=a$/);
  });
});

describe('who has been out', () => {
  it('counts each Monday week, keeps practice apart and puts the longest away first', () => {
    const list = [round({ date: '2026-11-09' }), round({ date: '2026-11-15', ...practice }), round({ date: '2026-11-08' }), round({ playerId: 'b', date: '2026-10-01' }), round({ playerId: 'gone', date: '2026-11-10' })];
    const out = weeksOut(list, [{ id: 'a', name: 'A' }, { id: 'b', name: 'B' }, { id: 'c', name: 'C' }], '2026-11-12', 2);
    expect(out.weeks).toEqual(['2026-11-02', '2026-11-09']);
    expect(out.players.map((p) => [p.id, p.last])).toEqual([['c', null], ['b', '2026-10-01'], ['a', '2026-11-15']]);
    expect(out.players[2]!.weeks).toEqual([{ counted: 1, practice: 0 }, { counted: 1, practice: 1 }]);
  });
});
