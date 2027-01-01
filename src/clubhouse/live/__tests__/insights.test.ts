import { describe, expect, it } from 'vitest';
import { PREVIEW_LIVE, PREVIEW_LIVE_NOW } from '../../preview/fixtures-live';
import { boardSummary, courseNow, holeScores, lastScores, paceOf, qualifiersNow, roundSoFar, worthALook } from '../insights';
import type { LiveHole, LiveLane } from '../model';

const NOW = Date.parse('2026-10-14T18:40:00Z');
const ago = (min: number) => new Date(NOW - min * 60_000).toISOString();
const base = PREVIEW_LIVE.lanes[0]!;

/** A lane on par fours: `scores[i]` is hole i + 1, each `every` minutes after the one before, the last one `last` minutes ago. */
function lane(id: string, scores: number[], over: Partial<LiveLane> & { every?: number; last?: number } = {}): LiveLane {
  const { every = 12, last = 4, ...rest } = over;
  const holes: LiveHole[] = Array.from({ length: 18 }, (_, i) => ({ n: i + 1, par: 4, yds: 400, score: scores[i] ?? null, at: scores[i] == null ? null : ago(last + (scores.length - 1 - i) * every) }));
  return {
    ...base, roundId: `r-${id}`, playerId: `p-${id}`, name: id, initials: id.slice(0, 2), holes, thru: scores.length, phase: 'on_course', startPosition: 1, holesPlanned: 18,
    currentHole: scores.length + 1, toPar: scores.reduce((a, s) => a + s - 4, 0), strokes: scores.reduce((a, s) => a + s, 0),
    startedAt: ago(last + scores.length * every), lastHoleAt: ago(last), heardAt: ago(1), endedAt: null, ...rest,
  };
}

describe('pace', () => {
  it('reads minutes a hole from the start and the last score, and when the card should be in', () => {
    const p = paceOf(lane('Ada', [4, 4, 4, 4, 4, 4]), NOW)!;
    expect(p.minutes).toBe(12);
    expect(new Date(p.inAt!).toISOString()).toBe(new Date(NOW - 4 * 60_000 + 12 * 12 * 60_000).toISOString());
  });
  it('is not guessed: too few holes, no start, or holes typed in after the round', () => {
    expect(paceOf(lane('Ada', [4, 4]), NOW)).toBeNull();
    expect(paceOf(lane('Ada', [4, 4, 4, 4], { startedAt: null }), NOW)).toBeNull();
    expect(paceOf(lane('Ada', [4, 4, 4, 4], { every: 1 }), NOW)).toBeNull();
    expect(paceOf(lane('Ada', [4, 4, 4, 4], { phase: 'posted' }), NOW)).toBeNull();
  });
  it('drops a finish time that has already gone by', () => {
    expect(paceOf(lane('Ada', Array(17).fill(4), { last: 60 }), NOW)!.inAt).toBeNull();
  });
});

describe('the board’s line', () => {
  it('adds up the players on it, and says when the last card should be in', () => {
    const s = boardSummary([lane('Ada', [3, 4, 5, 5]), lane('Ben', [3, 3, 4, 4, 4, 4])], NOW)!;
    expect(s).toMatchObject({ players: 2, toPar: -1, birdies: 3 });
    expect(s.lastIn).toBe(NOW - 4 * 60_000 + 14 * 12 * 60_000);
  });
  it('leaves the time out while any player’s pace is unknown, and says nothing for one player or before a score', () => {
    expect(boardSummary([lane('Ada', [3, 4, 5, 5]), lane('Ben', [4])], NOW)!.lastIn).toBeNull();
    expect(boardSummary([lane('Ada', [3, 4, 5, 5])], NOW)).toBeNull();
    expect(boardSummary([lane('Ada', []), lane('Ben', [])].map((l) => ({ ...l, toPar: null })), NOW)).toBeNull();
  });
});

describe('worth a look', () => {
  it('names each player once, with the first reason that fits, and the most pressing first', () => {
    const rows = worthALook([
      lane('Run', [4, 4, 3, 4, 3]),
      lane('In', Array(18).fill(4), { phase: 'finished' }),
      lane('Quiet', [4, 4, 4], { heardAt: ago(120), lastHoleAt: ago(120) }),
      lane('Slow', [4, 4, 4], { last: 41 }),
      lane('Drop', [4, 6, 5, 5]),
      lane('Fine', [4, 4, 5, 4]),
    ], NOW);
    expect(rows.map((r) => [r.lane.name, r.kind])).toEqual([['Drop', 'dropping'], ['Slow', 'slow'], ['Quiet', 'quiet'], ['In', 'unposted'], ['Run', 'run']]);
    expect(rows[0]).toMatchObject({ shots: 4, over: 3 });
    expect(rows[1]).toMatchObject({ minutes: 41, hole: 4 });
    expect(rows[4]).toMatchObject({ shots: 2, over: 3 });
  });
  it('ignores rounds that are over', () => {
    expect(worthALook([lane('Ada', [6, 6, 6], { phase: 'posted' }), lane('Ben', [6, 6, 6], { phase: 'stopped' })], NOW)).toEqual([]);
  });
  it('reads the last holes in the order they were played, past eighteen', () => {
    const l = lane('Ada', []);
    const holes = l.holes.map((h) => (h.n >= 16 ? { ...h, score: 4, at: ago(60) } : h.n <= 2 ? { ...h, score: 6, at: ago(10) } : h));
    expect(worthALook([{ ...l, holes, startPosition: 16, thru: 5, currentHole: 3, lastHoleAt: ago(10) }], NOW)[0]).toMatchObject({ kind: 'dropping', shots: 4 });
  });
});

describe('last scores', () => {
  it('lists the newest holes of every player with the running score after each', () => {
    const rows = lastScores([lane('Ada', [3, 5, 3], { last: 2 }), lane('Ben', [4, 4], { last: 5 })], 4);
    expect(rows.map((r) => [r.lane.name, r.hole, r.toPar])).toEqual([['Ada', 3, -1], ['Ben', 2, 0], ['Ada', 2, 0], ['Ben', 1, 0]]);
  });
  it('folds holes that arrived together into one row', () => {
    const l = lane('Ada', [3, 5, 3, 4]);
    const rows = lastScores([{ ...l, holes: l.holes.map((h) => (h.score == null ? h : { ...h, at: ago(3) })) }], 6);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ batch: 4, hole: 4, toPar: -1 });
  });
  it('leaves out a hole whose time is not known', () => {
    const l = lane('Ada', [3, 5]);
    expect(lastScores([{ ...l, holes: l.holes.map((h) => ({ ...h, at: null })) }], 6)).toEqual([]);
  });
});

describe('the course right now', () => {
  const two = [lane('Ada', [4, 6, 3]), lane('Ben', [4, 5, 4])];
  it('averages each hole two or more have played, and names the hardest and the easiest', () => {
    const c = courseNow(two)!;
    expect(c.holes.slice(0, 4).map((h) => h.avg)).toEqual([0, 1.5, -0.5, null]);
    expect(c.hardest).toMatchObject({ n: 2, avg: 1.5, played: 2 });
    expect(c.easiest).toMatchObject({ n: 3, avg: -0.5 });
  });
  it('keeps to one course and counts the players on another', () => {
    const c = courseNow([...two, lane('Cal', [9, 9, 9], { courseId: 'c-other', courseName: 'Oak Ridge' })])!;
    expect(c.holes[1]!.avg).toBe(1.5);
    expect(c.elsewhere.map((l) => l.name)).toEqual(['Cal']);
  });
  it('has no hardest hole while nothing is over par, and no holes to compare for one player', () => {
    expect(courseNow([lane('Ada', [4, 4]), lane('Ben', [4, 4])])).toMatchObject({ hardest: null, easiest: null });
    expect(courseNow([lane('Ada', [6, 4])])!.holes.every((h) => h.avg == null)).toBe(true);
    expect(courseNow([])).toBeNull();
  });
  it('lists everyone’s score on a hole, best first, with who has yet to play it', () => {
    expect(holeScores([...two, lane('Cal', [4])], 3).map((r) => [r.lane.name, r.score])).toEqual([['Ada', 3], ['Ben', 4], ['Cal', null]]);
  });
});

describe('qualifiers being played', () => {
  it('counts who is out and in by qualifier and round, and names the leader', () => {
    const q = qualifiersNow(PREVIEW_LIVE.lanes, PREVIEW_LIVE_NOW);
    expect(q).toHaveLength(1);
    expect(q[0]).toMatchObject({ round: 2, out: 5, done: 1 });
    expect(q[0]!.leaders.map((l) => l.name)).toEqual(['Priya Shah']);
  });
});

describe('a round so far', () => {
  it('runs in the order played and keeps each hole’s number', () => {
    const l = lane('Ada', []);
    const holes = l.holes.map((h) => (h.n === 18 ? { ...h, score: 5, at: ago(20) } : h.n === 1 ? { ...h, score: 3, at: ago(8) } : h));
    expect(roundSoFar({ ...l, holes, startPosition: 18 })).toEqual([{ n: 18, toPar: 1 }, { n: 1, toPar: 0 }]);
  });
});

describe('what the 1 Jan review found', () => {
  it('a player held up keeps their place on the list past the quiet line while their phone still saves', () => {
    expect(worthALook([lane('Ada', [4, 4, 4, 4], { last: 95 })], NOW)).toMatchObject([{ kind: 'slow', minutes: 95, hole: 5 }]);
  });
  it('a corrected hole says where the whole round stands now', () => {
    const l = lane('Ada', [5, 5, 5, 5, 5, 5, 4, 4]);
    const fixed = { ...l, holes: l.holes.map((h) => (h.n === 3 ? { ...h, score: 6, at: ago(1) } : h)) };
    expect(lastScores([fixed], 2)).toMatchObject([{ hole: 3, toPar: 7 }, { hole: 8, toPar: 5 }]);
  });
  it('the course is the one players are still on, whatever order they come in', () => {
    const pine = (id: string) => lane(id, Array(18).fill(4), { phase: 'posted', courseId: 'pine', courseName: 'Pine' });
    const oak = lane('Cy', [4, 4], { courseId: 'oak', courseName: 'Oak' });
    expect(courseNow([pine('Ada'), pine('Ben'), oak])).toMatchObject({ name: 'Oak', elsewhere: [] });
    const elm = lane('Di', [4, 4], { courseId: 'elm', courseName: 'Elm' });
    expect(courseNow([oak, elm])!.name).toBe(courseNow([elm, oak])!.name);
    expect(courseNow([pine('Ada')])).toBeNull();
  });
  it('averages no hole until half of them have played it', () => {
    const c = courseNow([lane('A', [4, 6]), lane('B', [5, 6]), lane('C', [4]), lane('D', [5]), lane('E', [4])])!;
    expect(c.holes[1]).toMatchObject({ played: 2, avg: null });
    expect(c.hardest!.n).toBe(1);
  });
  it('a qualifier round with every card in is not being played', () => {
    expect(qualifiersNow([lane('Ada', Array(18).fill(4), { phase: 'posted', qualifierId: 'q', endedAt: ago(5) })], NOW)).toEqual([]);
  });
  it('gives no finish time while someone out has not been heard from', () => {
    const on = [lane('Ada', [3, 4, 5, 5]), lane('Ben', [3, 3, 4, 4])];
    expect(boardSummary(on, NOW)!.lastIn).not.toBeNull();
    expect(boardSummary(on, NOW, 1)!.lastIn).toBeNull();
  });
});
