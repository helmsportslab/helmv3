import { describe, expect, it } from 'vitest';
import type { ChHubDay } from '../../../../data/hub';
import type { ChHubRound } from '../../../../data/hub-rounds-shape';
import { PREVIEW_HUB_COACH, PREVIEW_HUB_PLAYER } from '../../../../preview/fixtures-hub';
import {
  ackLine,
  fileBadge,
  filesNewestFirst,
  filesWord,
  meterShare,
  meterWord,
  monthDay,
  nextEvent,
  nextEventWhere,
  noticeTitle,
  roundsHead,
  roundsMore,
  sgShare,
  slipView,
  splitTime,
  taskSub,
  tasksAside,
  weekStrip,
} from '../board-model';

const round = (over: Partial<ChHubRound> = {}): ChHubRound => ({
  id: 'r1',
  playerId: 'p1',
  player: 'Jonah Okafor',
  date: '2026-10-13',
  course: 'Pine Needles',
  tee: 'Blue tees',
  teeColor: null,
  holes: 18,
  score: 74,
  toPar: 2,
  greensStrip: [true, false, null],
  greens: { hit: 14, of: 18 },
  putts: 31,
  sg: -0.8,
  posted: 1,
  ...over,
});

describe('board model: the slip', () => {
  it('writes the date month first, as the app does everywhere (#3134)', () => {
    expect(monthDay('2026-10-13')).toBe('Oct 13');
  });

  it('a coach’s slip is titled by the player, a player’s by the course', () => {
    const c = slipView(round(), true);
    expect(c.title).toBe('Jonah Okafor');
    expect(c.sub).toBe('Pine Needles · Blue tees');
    const p = slipView(round(), false);
    expect(p.title).toBe('Pine Needles');
    expect(p.sub).toBe('Blue tees');
  });

  it('prints the figures it has and a dash for the ones it has not', () => {
    const v = slipView(round({ putts: null, sg: null, posted: undefined, score: null, toPar: null }), true);
    expect(v.putts).toBe('—');
    expect(v.sg).toBe('—');
    expect(v.posted).toBe('—');
    expect(v.strokes).toBeNull();
    expect(v.toPar).toBe('—');
  });

  it('under par is the accent; par and over are ink; strokes gained keeps its sign', () => {
    expect(slipView(round({ toPar: -2 }), true).under).toBe(true);
    expect(slipView(round({ toPar: 0 }), true).under).toBe(false);
    expect(slipView(round({ toPar: 2 }), true).under).toBe(false);
    expect(slipView(round({ sg: 0.6 }), true).sgSign).toBe(1);
    expect(slipView(round({ sg: -0.8 }), true).sgSign).toBe(-1);
    expect(slipView(round({ sg: 0.01 }), true).sgSign).toBe(0);
    expect(slipView(round({ sg: -0.8 }), true).sg).toMatch(/0\.8$/);
  });

  it('a round with neither a strip nor a greens count says it was posted as a total', () => {
    expect(slipView(round({ greensStrip: null, greens: null }), true).asTotal).toBe(true);
    expect(slipView(round(), true).asTotal).toBe(false);
    expect(slipView(round(), true).greens).toBe('14 of 18 greens');
  });

  it('counts the rounds in words and says how many are further on', () => {
    expect(roundsHead(14, true)).toBe('14 rounds posted by the team. Newest first.');
    expect(roundsHead(1, true)).toBe('1 round posted by the team. Newest first.');
    expect(roundsMore(31, 20)).toBe('11 more in Team rounds');
    expect(roundsMore(31, 20, false)).toBe('11 more in Rounds');
    expect(roundsMore(20, 20)).toBeNull();
  });

  it('the strokes-gained bar fills from its centre and is full at a swing of four', () => {
    expect(sgShare(null)).toBe(0);
    expect(sgShare(2)).toBe(0.5);
    expect(sgShare(-9)).toBe(-1);
  });
});

describe('board model: the notice, files and tasks', () => {
  const post = PREVIEW_HUB_COACH.announcements.rows[0]!;

  it('an urgent or high post gives its urgency word as the tile title', () => {
    expect(noticeTitle({ ...post, urgency: 'urgent' })).toBe('Urgent');
    expect(noticeTitle({ ...post, urgency: 'high' })).toBe('High priority');
    expect(noticeTitle({ ...post, urgency: 'normal' })).toBe('Announcements');
    expect(noticeTitle(null)).toBe('Announcements');
  });

  it('says who has acknowledged, counting a player’s own pending tap', () => {
    expect(ackLine({ ackCount: 5, recipients: 6 })).toBe('5 of 6 acknowledged');
    expect(ackLine({ ackCount: 5, recipients: 6 }, true)).toBe('6 of 6 acknowledged');
  });

  it('names a file by its kind and lists the newest first', () => {
    expect(fileBadge({ type: 'application/pdf', title: 'Pairings' })).toBe('PDF');
    expect(fileBadge({ type: 'sheet', title: 'Scores.xlsx' })).toBe('XLS');
    expect(filesWord(1)).toBe('1 file');
    expect(filesWord(7)).toBe('7 files');
    const files = filesNewestFirst(PREVIEW_HUB_COACH.documents.folders);
    const at = files.map((f) => f.at ?? f.date ?? '');
    expect(at).toEqual([...at].sort((a, b) => b.localeCompare(a)));
  });

  it('the Tasks tile says "1 late" to a coach and "3 open" to a player, and nothing when there is nothing', () => {
    expect(tasksAside({ coach: true, late: 1, open: 3 })).toEqual({ word: '1 late', late: true });
    expect(tasksAside({ coach: true, late: 0, open: 3 })).toBeNull();
    expect(tasksAside({ coach: false, late: 1, open: 3 })).toEqual({ word: '3 open', late: false });
    expect(tasksAside({ coach: false, late: 0, open: 0 })).toBeNull();
  });

  it('a coach’s task meter is done over assigned, never past full', () => {
    expect(meterWord({ done: [4, 6] })).toBe('4/6');
    expect(meterWord({ done: null })).toBeNull();
    expect(meterShare({ done: [4, 6] })).toBeCloseTo(4 / 6);
    expect(meterShare({ done: [7, 6] })).toBe(1);
    expect(meterShare({ done: [0, 0] })).toBe(0);
  });

  it('a task’s second line says when it was due or is due', () => {
    expect(taskSub({ due: 'Oct 10', status: 'overdue' })).toBe('Was due Oct 10');
    expect(taskSub({ due: 'Tomorrow', status: 'pending' })).toBe('Due Tomorrow');
    expect(taskSub({ due: null, status: 'pending' })).toBeNull();
  });
});

describe('board model: the week', () => {
  const days = PREVIEW_HUB_PLAYER.week.days;

  it('draws seven days with today first, a dot for events and a flag for a trip', () => {
    const strip = weekStrip(days);
    expect(strip).toHaveLength(Math.min(7, days.length));
    expect(strip[0]!.today).toBe(true);
    expect(strip.slice(1).every((d) => !d.today)).toBe(true);
    expect(strip.find((d) => d.dot)).toBeTruthy();
  });

  it('finds the next event and says where, "Today" for the first day', () => {
    const e = nextEvent(days)!;
    expect(e.title).toBeTruthy();
    expect(nextEventWhere(e.day, days[0], 'Green 2')).toBe(e.day.date === days[0]!.date ? 'Today · Green 2' : `${e.day.weekday} · Green 2`);
    expect(nextEvent([] as ChHubDay[])).toBeNull();
  });

  // HUB-C19: "Up next" kept showing the morning's finished practice.
  it('passes over an event that has finished, and says Now for the one that is on', () => {
    const ev = (id: string, title: string, phase?: 'now' | 'over') => ({ id, title, time: '9:00 AM', place: 'Green 2', kind: 'practice', phase });
    const day = (events: ReturnType<typeof ev>[]) => ({ date: '2026-10-14', weekday: 'Wed', day: 14, trip: null, events }) as unknown as ChHubDay;
    const on = nextEvent([day([ev('a', 'Early range', 'over'), ev('b', 'Short game', 'now'), ev('c', 'Dinner')])])!;
    expect(on.title).toBe('Short game');
    expect(nextEventWhere(on.day, on.day, on.place, on.now)).toBe('Now · Green 2');
    expect(nextEvent([day([ev('a', 'Early range', 'over'), ev('c', 'Dinner')])])!.title).toBe('Dinner');
    expect(nextEvent([day([ev('a', 'Early range', 'over')])])).toBeNull();
  });

  it('splits "3:30 PM" into a figure and a small suffix', () => {
    expect(splitTime('3:30 PM')).toEqual({ figure: '3:30', suffix: 'PM' });
    expect(splitTime('8:42 am')).toEqual({ figure: '8:42', suffix: 'AM' });
    expect(splitTime('Noon')).toEqual({ figure: 'Noon', suffix: null });
  });
});
