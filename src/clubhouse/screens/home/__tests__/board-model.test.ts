import { describe, expect, it } from 'vitest';
import type { ChCoachQueue, ChHomeDay, ChLatestRound } from '../../../data/home';
import type { ChScoringPoint } from '../../../data/player-home';
import { DOT_MAX, coachQueueTile, commonPar, playerScoring, queueDots, roundsTile, scoreNote, weekDots, weekIsEmpty, weekLine } from '../board-model';

/** RD-002: the Tile board's derived copy, pure, so it is tested without a render. */

const day = (over: Partial<ChHomeDay> & { weekday: string; date: string }): ChHomeDay => ({
  dayOfMonth: Number(over.date.slice(-2)),
  isToday: false,
  eventCount: 0,
  hasCompetition: false,
  competitionType: null,
  trip: null,
  ...over,
});
const WEEK: ChHomeDay[] = [
  day({ weekday: 'Mon', date: '2026-10-12' }),
  day({ weekday: 'Tue', date: '2026-10-13', eventCount: 2 }),
  day({ weekday: 'Wed', date: '2026-10-14', eventCount: 5, isToday: true }),
  day({ weekday: 'Thu', date: '2026-10-15', eventCount: 1, hasCompetition: true, competitionType: 'qualifier' }),
  day({ weekday: 'Fri', date: '2026-10-16', trip: 'Fall Invitational' }),
  day({ weekday: 'Sat', date: '2026-10-17' }),
  day({ weekday: 'Sun', date: '2026-10-18' }),
];

describe('board-model: This week', () => {
  it('weekDots gives each day its letter, its name in words, its dots (at most three) and its ring', () => {
    const dots = weekDots(WEEK);
    expect(dots.map((d) => d.letter)).toEqual(['M', 'T', 'W', 'T', 'F', 'S', 'S']);
    expect(dots.map((d) => d.name)).toEqual(['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday']);
    // One dot per event, never more than three; a trip with no event is one ringed dot; a quiet day has none.
    expect(dots.map((d) => d.dots)).toEqual([0, 2, 3, 1, 1, 0, 0]);
    expect(dots.map((d) => d.events)).toEqual([0, 2, 5, 1, 0, 0, 0]);
    // A qualifier or a trip rings the day; a plain event does not.
    expect(dots.map((d) => d.ring)).toEqual([false, false, false, true, true, false, false]);
    expect(dots.filter((d) => d.today).map((d) => d.name)).toEqual(['Wednesday']);
  });

  it('weekDots keeps the loader’s dates and counts a trip on top of the day’s events', () => {
    const [d] = weekDots([day({ weekday: 'Thu', date: '2026-10-15', eventCount: 3, trip: 'Fall Invitational' })]);
    expect(d).toMatchObject({ date: '2026-10-15', dots: 3, ring: true, events: 3 });
    expect(weekDots([day({ weekday: 'Thu', date: '2026-10-15', eventCount: 1, trip: 'Fall Invitational' })])[0]!.dots).toBe(2);
  });

  it('weekIsEmpty is true only with no event and no day on the road', () => {
    expect(weekIsEmpty(WEEK)).toBe(false);
    expect(weekIsEmpty(WEEK.map((d) => ({ ...d, eventCount: 0, hasCompetition: false, trip: null })))).toBe(true);
    // A trip is not an event, but it is not an empty week either.
    expect(weekIsEmpty(WEEK.map((d) => ({ ...d, eventCount: 0, hasCompetition: false })))).toBe(false);
    expect(weekIsEmpty([])).toBe(true);
  });

  it('weekLine is the next notable event as "Fri Qualifier", or nothing', () => {
    expect(weekLine({ weekday: 'Friday', title: 'Qualifier' })).toBe('Fri Qualifier');
    expect(weekLine({ weekday: 'Fri', title: 'Pinehurst qualifier' })).toBe('Fri Pinehurst qualifier');
    expect(weekLine(null)).toBeNull();
    expect(weekLine(undefined)).toBeNull();
  });
});

describe('board-model: Waiting on you', () => {
  const kind = (key: string, count: number) => ({ key, count });

  it('queueDots is one dot per item, grouped by kind, while the total fits', () => {
    expect(queueDots([kind('replies', 3), kind('tasks', 2), kind('joins', 1)])).toEqual(['replies', 'replies', 'replies', 'tasks', 'tasks', 'joins']);
    expect(queueDots([])).toEqual([]);
    expect(queueDots([kind('replies', DOT_MAX)])).toHaveLength(DOT_MAX);
  });

  it('queueDots past the cap shares the dots by count, each kind keeping at least one, and never draws more than the cap', () => {
    const dots = queueDots([kind('replies', 30), kind('tasks', 6), kind('joins', 1), kind('posts', 1)]);
    expect(dots.length).toBeLessThanOrEqual(DOT_MAX);
    for (const k of ['replies', 'tasks', 'joins', 'posts']) expect(dots).toContain(k);
    expect(dots.filter((k) => k === 'replies').length).toBeGreaterThan(dots.filter((k) => k === 'tasks').length);
  });

  const QUEUE: ChCoachQueue = {
    joinRequests: 1,
    replies: { missing: 3, events: [{ id: 'e1', date: '2026-10-15', title: 'Qualifier', missing: 1 }, { id: 'e2', date: '2026-10-16', title: 'Practice', missing: 2 }] },
    overdueTasks: 2,
    unackedPosts: 1,
  };

  it('coachQueueTile counts every part, largest kind first, with the largest kind’s words as the line', () => {
    const m = coachQueueTile(QUEUE);
    expect(m.total).toBe(7);
    expect(m.kinds.map((k) => [k.key, k.count])).toEqual([
      ['replies', 3],
      ['tasks', 2],
      ['joins', 1],
      ['posts', 1],
    ]);
    expect(m.line).toBe('3 not accepted');
    expect(m.dots).toHaveLength(7);
    expect(m.dots.slice(0, 3)).toEqual(['replies', 'replies', 'replies']);
    expect(m).toMatchObject({ partial: false, failed: false });
    expect(m.kinds[0]!.href).toMatch(/calendar/);
  });

  it('coachQueueTile with nothing waiting is zero, with no line, and not a failure', () => {
    expect(coachQueueTile({ joinRequests: 0, replies: { missing: 0, events: [] }, overdueTasks: 0, unackedPosts: 0 })).toEqual({ total: 0, kinds: [], dots: [], line: null, partial: false, failed: false });
    expect(coachQueueTile(null)).toEqual({ total: 0, kinds: [], dots: [], line: null, partial: false, failed: false });
  });

  it('coachQueueTile with one part not loaded counts the rest and says so; with none loaded it fails, never 0', () => {
    const partial = coachQueueTile({ ...QUEUE, unackedPosts: null });
    expect(partial).toMatchObject({ total: 6, partial: true, failed: false });
    expect(partial.kinds.map((k) => k.key)).not.toContain('posts');
    const none = coachQueueTile({ joinRequests: null, replies: null, overdueTasks: null, unackedPosts: null });
    expect(none).toMatchObject({ total: 0, partial: false, failed: true });
  });

  it('QUAL-C13: an ended qualifier is an item of its own, "Close Fall Qualifier", opening its page', () => {
    const m = coachQueueTile({ ...QUEUE, endedQualifiers: [{ id: '4c1f0a52-7d3e-4b90-9a61-2e8d5f7c1a01', name: 'Fall Qualifier' }, { id: '4c1f0a52-7d3e-4b90-9a61-2e8d5f7c1a02', name: 'Pinehurst No. 2' }] });
    expect(m.total).toBe(9);
    expect(m.kinds.filter((k) => k.text.startsWith('Close ')).map((k) => [k.text, k.count, k.href])).toEqual([
      ['Close Fall Qualifier', 1, '/golf/dashboard/qualifiers/4c1f0a52-7d3e-4b90-9a61-2e8d5f7c1a01'],
      ['Close Pinehurst No. 2', 1, '/golf/dashboard/qualifiers/4c1f0a52-7d3e-4b90-9a61-2e8d5f7c1a02'],
    ]);
    expect(new Set(m.kinds.map((k) => k.key)).size).toBe(m.kinds.length);
    expect(coachQueueTile({ ...QUEUE, endedQualifiers: null })).toMatchObject({ total: 7, partial: true, failed: false });
    expect(coachQueueTile({ joinRequests: null, replies: null, overdueTasks: null, unackedPosts: null, endedQualifiers: null })).toMatchObject({ failed: true });
  });
});

describe('board-model: Recent rounds', () => {
  const round = (n: number): ChLatestRound => ({ id: `r${n}`, playerId: `p${n}`, playerName: `Player ${n}` }) as unknown as ChLatestRound;
  const rounds = (n: number) => Array.from({ length: n }, (_, i) => round(i + 1));

  it('roundsTile is the newest round in full and the next two as compact rows', () => {
    const m = roundsTile(rounds(5));
    expect(m.newest!.id).toBe('r1');
    expect(m.compact.map((r) => r.id)).toEqual(['r2', 'r3']);
    expect(m.dayTotal).toBeNull();
  });

  it('roundsTile with fewer rounds draws what there is, and says nothing more', () => {
    expect(roundsTile(rounds(2))).toMatchObject({ compact: [{ id: 'r2' }], dayTotal: null });
    expect(roundsTile(rounds(1))).toMatchObject({ compact: [], dayTotal: null });
    expect(roundsTile([])).toEqual({ newest: null, compact: [], dayTotal: null });
  });

  it('roundsTile counts the newest day’s rounds only when the rows leave some of them out', () => {
    const on = (n: number, date: string) => ({ ...round(n), date });
    const day = '2026-12-01';
    expect(roundsTile([on(1, day), on(2, day), on(3, day)], { date: day, count: 14 }).dayTotal).toBe('14 on Tue, Dec 1');
    // All three of the day's rounds are drawn: nothing more to say.
    expect(roundsTile([on(1, day), on(2, day), on(3, day)], { date: day, count: 3 }).dayTotal).toBeNull();
    // Two that day and one from the day before: every round of the newest day is on the card.
    expect(roundsTile([on(1, day), on(2, day), on(3, '2026-11-30')], { date: day, count: 2 }).dayTotal).toBeNull();
  });

  it('scoreNote says how many holes a nine rests on, and nothing about par where there is none', () => {
    expect(scoreNote({ toPar: 8, holesPlayed: 9 })).toBe('9 holes, 8 over');
    expect(scoreNote({ toPar: null, holesPlayed: 9 })).toBe('9 holes');
    expect(scoreNote({ toPar: 2 })).toBe('2 over');
    expect(scoreNote({ toPar: null })).toBeNull();
  });
});

describe('board-model: the player’s Scoring', () => {
  const pts = (scores: number[], par: number | null = 72): ChScoringPoint[] => scores.map((score, i) => ({ id: `r${i}`, label: `Oct ${i + 1}`, score, par }));

  it('commonPar is the one par every round was played to, else null', () => {
    expect(commonPar([{ par: 72 }, { par: 72 }])).toBe(72);
    expect(commonPar([{ par: 72 }, { par: 70 }])).toBeNull();
    expect(commonPar([{ par: 72 }, { par: null }])).toBeNull();
    expect(commonPar([])).toBeNull();
  });

  it('playerScoring averages the newest ten, oldest to newest, with the par they share', () => {
    const m = playerScoring(pts([80, 78, 76, 74, 72]));
    expect(m.avg).toBe(76);
    expect(m.points.map((p) => p.value)).toEqual([80, 78, 76, 74, 72]);
    expect(m.points[0]!.label).toBe('Oct 1');
    expect(m.par).toBe(72);
    expect(playerScoring(pts([70, 71], null)).par).toBeNull();
  });

  it('playerScoring reads only the window, and sets it against the ten before', () => {
    const earlier = Array.from({ length: 10 }, (_, i) => 80 + (i % 2));
    const recent = Array.from({ length: 10 }, (_, i) => 72 + (i % 2));
    const m = playerScoring(pts([...earlier, ...recent]));
    expect(m.points).toHaveLength(10);
    expect(m.avg).toBe(72.5);
    // 8 shots better, far past its standard error: signed, and better.
    expect(m.verdict).toBe('−8.0 · Better than previous 10');
    const worse = playerScoring(pts([...recent, ...earlier]));
    expect(worse.verdict).toBe('+8.0 · Worse than previous 10');
  });

  it('playerScoring has no verdict without an earlier window, and an inside-the-noise change is in plain words', () => {
    expect(playerScoring(pts([72, 73, 74])).verdict).toBeNull();
    expect(playerScoring([]).avg).toBeNull();
    const noisy = playerScoring(pts([70, 80, 72, 78, 71, 79, 73, 77, 74, 76, 75, 76, 74, 77, 73, 78, 72, 79, 71, 80]));
    expect(noisy.verdict).toBe('No clear change vs previous 10');
  });

  it('playerScoring never calls a change that prints as 0.0 a gain or a loss (F-54)', () => {
    const flat = (s: number) => Array.from({ length: 10 }, () => s);
    const m = playerScoring(pts([...flat(72), ...flat(72.01)]));
    expect(m.verdict).not.toMatch(/Better|Worse/);
  });
});
