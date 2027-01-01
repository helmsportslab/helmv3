import { describe, expect, it } from 'vitest';
import type { DrillResult } from '@/lib/golf/practice-scores';
import { PI_DATA } from '../../preview/fixtures-practice-insights';
import type { ChInsightPractice, ChSgRead } from '../practice-insights-shape';
import { bankCover, BOARD_DAYS, drillAverages, drillBoard, gameMix, groupScores, hoursBars, hoursScale, MY_POINTS, myDrills, planMix, playerTime, practiceRows } from '../practice-widgets-shape';

/** The sums behind Practice's widgets: what goes in which part, what is compared with what, and what is left unsaid. Synthetic ids only. */
const practice = (day: string, buckets: ChInsightPractice['buckets'], more: Partial<ChInsightPractice> = {}): ChInsightPractice => {
  const minutes = Object.values(buckets).reduce((n, m) => n + (m ?? 0), 0);
  return { planId: `p-${day}`, title: 'Practice', day, allDay: false, at: Date.parse(`${day}T19:00:00Z`), start: '2:00 PM', end: '4:00 PM', endsNextDay: false, minutes, ownMinutes: buckets.own ?? 0, breakMinutes: buckets.break ?? 0, buckets, players: [], upcoming: false, ...more };
};
const sg = (level: { tee: number | null; approach: number | null; around: number | null; putting: number | null }) => ({ status: 'ready', level, change: level, se: level }) as unknown as ChSgRead;
const score = (planId: string, playerId: string, value: number, at: string, more: Partial<DrillResult> = {}): DrillResult => ({ id: `${planId}-${playerId}-${at}`, planId, blockId: 'b', drillId: 'd1', playerId, format: 'makes', attempts: 10, value, enteredAt: at, practiceAt: at, ...more });

describe('gameMix', () => {
  const list = [practice('2026-12-01', { tee: 30, short_game: 20, bunker: 10, own: 20, break: 15, course: 20 }), practice('2026-12-08', { putting: 60 }, { upcoming: true })];
  it('puts short game and bunker together, leaves breaks and coming practices out, and adds up to 100', () => {
    const mix = gameMix(list, '2026-11-30', '2026-12-13', undefined);
    expect(mix.rows.map((r) => [r.part, r.minutes])).toEqual([['tee', 30], ['approach', 0], ['around', 30], ['putting', 0]]);
    expect(mix.rest.map((r) => [r.key, r.minutes])).toEqual([['course', 20], ['own', 20]]);
    expect(mix.total).toBe(100);
    expect([...mix.rows, ...mix.rest].reduce((n, r) => n + r.pct, 0)).toBe(100);
    expect(mix.practices).toBe(1);
  });
  it('names the part that costs the most only when all four have a figure and one is below zero', () => {
    expect(gameMix(list, '2026-11-30', '2026-12-13', sg({ tee: -0.2, approach: -1.1, around: 0.3, putting: -0.4 })).costly?.part).toBe('approach');
    expect(gameMix(list, '2026-11-30', '2026-12-13', sg({ tee: -0.2, approach: -1.1, around: null, putting: -0.4 })).costly).toBeNull();
    expect(gameMix(list, '2026-11-30', '2026-12-13', sg({ tee: 0.2, approach: -0.04, around: 0.3, putting: 0.4 })).costly).toBeNull();
  });
  it('has no strokes gained, never a zero, when they didn’t load', () => {
    expect(gameMix(list, '2026-11-30', '2026-12-13', { status: 'failed' }).rows.map((r) => r.sg)).toEqual([null, null, null, null]);
  });
  it('reads one plan the same way, before it is run', () => {
    expect(planMix({ putting: 45, break: 10 }).rows.find((r) => r.part === 'putting')).toMatchObject({ minutes: 45, pct: 100 });
  });
});

it('practiceRows: played practices in the window, newest first', () => {
  const rows = practiceRows([practice('2026-12-01', { tee: 30 }), practice('2026-12-04', { bunker: 10, short_game: 5 }), practice('2026-12-08', { tee: 9 }, { upcoming: true }), practice('2026-10-01', { tee: 9 })], '2026-11-30', '2026-12-31');
  expect(rows.map((r) => [r.day, r.parts.tee, r.parts.around])).toEqual([['2026-12-04', 0, 15], ['2026-12-01', 30, 0]]);
});

it('bankCover: the five areas always, the others once the bank has one, and no use count when one didn’t read', () => {
  const rows = bankCover([{ area: 'putting', usedIn: 2 }, { area: 'putting', usedIn: 3 }, { area: 'tee', usedIn: null }, { area: 'mental', usedIn: 0 }]);
  expect(rows.map((r) => [r.area, r.drills, r.used])).toEqual([['tee', 1, null], ['approach', 0, 0], ['short_game', 0, 0], ['bunker', 0, 0], ['putting', 2, 5], ['mental', 1, 0]]);
});

describe('hours', () => {
  it('a bar a week, oldest first, this week split into done and planned, and the same totals as the page', () => {
    const bars = hoursBars(PI_DATA.practices, PI_DATA.limits, PI_DATA.today, 6);
    expect(bars).toHaveLength(6);
    expect(bars.map((b) => b.monday)).toEqual([...bars.map((b) => b.monday)].sort());
    expect(bars.at(-1)!.current).toBe(true);
    expect(bars.filter((b) => b.current)).toHaveLength(1);
  });
  it('a scale from zero that holds every bar, with the limit drawn only when it is near', () => {
    const bar = (done: number, cap: number | null) => ({ monday: '', sunday: '', done, planned: 0, cap, current: false });
    expect(hoursScale([bar(270, 1200)])).toEqual({ top: 360, ticks: [0, 120, 240, 360], limit: null });
    expect(hoursScale([bar(900, 1200)])).toMatchObject({ top: 1200, limit: 1200 });
    expect(hoursScale([bar(900, 1200), bar(900, 480)]).limit).toBeNull();
    expect(hoursScale([bar(0, null)]).top).toBe(60);
  });
});

describe('scores', () => {
  const list = [
    score('a', 'p1', 4, '2026-12-01T19:00:00Z'),
    score('a', 'p2', 6, '2026-12-01T19:00:00Z'),
    score('b', 'p1', 7, '2026-12-08T19:00:00Z'),
    score('b', 'p2', 5, '2026-12-08T19:00:00Z'),
    score('old', 'p1', 30, '2026-11-01T19:00:00Z', { format: 'points', attempts: null }),
  ];
  const days = new Map([['old', '2026-11-01'], ['a', '2026-12-01'], ['b', '2026-12-08']]);
  it('the last practice’s average stands beside the time before, scored the same way', () => {
    expect(drillAverages(list, 'b', days, new Map([['d1', 'Six-footers']]))).toEqual([{ drillId: 'd1', name: 'Six-footers', format: 'makes', attempts: 10, average: 6, players: 2, before: { average: 5, players: 2, day: '2026-12-01' } }]);
  });
  it('a first time has nothing before it, and a later practice is never "before"', () => {
    expect(drillAverages(list, 'a', days, new Map())[0]).toMatchObject({ name: 'Drill', before: null });
  });
  it('the board keeps one scale, lines scores up with their days, and puts the newest best first', () => {
    const board = drillBoard(list)!;
    expect(board.days.map((d) => [d.planId, d.average])).toEqual([['a', 5], ['b', 6]]);
    expect(board.rows.map((r) => [r.playerId, r.scores, r.best])).toEqual([['p1', [4, 7], 7], ['p2', [6, 5], 6]]);
    expect(drillBoard([])).toBeNull();
    expect(drillBoard([score('a', 'p1', 4, '2026-12-01T19:00:00Z'), score('b', 'p2', 5, '2026-12-08T19:00:00Z')])!.rows[1]!.scores).toEqual([4, null]);
    expect(drillBoard(Array.from({ length: 9 }, (_, i) => score(`p${i}`, 'p1', i, `2026-12-0${i + 1}T19:00:00Z`)))!.days).toHaveLength(BOARD_DAYS);
  });
  it('a player’s drills: the last played first, oldest point first, the best of all of them', () => {
    const mine = myDrills([...list.filter((r) => r.playerId === 'p1'), score('a', 'p1', 9, '2026-12-01T19:00:00Z', { drillId: 'd2' })], new Map([['d1', 'Six-footers']]));
    expect(mine.map((d) => [d.name, d.points.map((p) => p.value), d.best, d.times])).toEqual([['Six-footers', [4, 7], 7, 2], ['Drill', [9], 9, 1]]);
    const many = myDrills(Array.from({ length: 9 }, (_, i) => score(`p${i}`, 'p1', 9 - i, `2026-12-0${i + 1}T19:00:00Z`)), new Map())[0]!;
    expect([many.points.length, many.best, many.times]).toEqual([MY_POINTS, 9, 9]);
  });
});

it('playerTime: the plans they were in, planned apart from done', () => {
  const t = playerTime([practice('2026-12-01', { putting: 60, break: 10 }), practice('2026-12-04', { tee: 30 }, { upcoming: true })], '2026-12-02');
  expect(t.weeks.at(-1)).toMatchObject({ done: 70, planned: 30, current: true });
  expect(t.practices).toBe(1);
  // The parts, breaks with them, add up to the figure, and the figure to the weeks' bars.
  expect(t.parts.map((p) => [p.bucket, p.minutes])).toEqual([['putting', 60], ['break', 10]]);
  expect(t.total).toBe(t.weeks.reduce((n, w) => n + w.done, 0));
});

describe('groupScores', () => {
  const groups = [{ id: 'g1', name: 'Early', playerIds: ['a', 'b'] }, { id: 'g2', name: 'Late', playerIds: ['c'] }, { id: 'g3', name: 'Travel', playerIds: ['z'] }];
  const names = new Map([['d1', 'Gate putting'], ['d2', 'Ladder']]);
  const at = '2026-12-08T20:00:00Z';
  it('averages each group over the newest scored practice, and names the one ahead', () => {
    const got = groupScores([score('p1', 'a', 1, '2026-12-01T20:00:00Z'), score('p2', 'a', 6, at), score('p2', 'b', 7, at), score('p2', 'c', 8, at), score('p2', 'nobody', 10, at)], groups, names);
    expect(got).toMatchObject({ planId: 'p2', groups: [{ id: 'g1' }, { id: 'g2' }], rows: [{ name: 'Gate putting', averages: [6.5, 8], best: 1 }] });
  });
  it('level groups, and a drill only one group scored, have nobody ahead', () => {
    expect(groupScores([score('p2', 'a', 8, at), score('p2', 'c', 8, at), score('p2', 'a', 3, at, { drillId: 'd2' })], groups, names)?.rows).toMatchObject([{ averages: [8, 8], best: null }, { averages: [3, null], best: null }]);
  });
  it('is nothing when nobody in a saved group has a score', () => {
    expect(groupScores([score('p2', 'nobody', 8, at)], groups, names)).toBeNull();
  });
});
