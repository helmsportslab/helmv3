import { describe, expect, it } from 'vitest';
import type { ChClass, ChTeamEvent, ChTerm } from '../classes-shape';
import { comingUp, longestOpen, meetingsLeft, nextUp, spanWords, termWeeks, tripClasses, tripsFrom, weekGrid } from '../classes-week';
import type { ChHomeTripRow } from '../home-trips';

/** The figures on Classes' timetable, next up, golf during class and open time, worked out by hand. */

// Monday 2 November 2026 opens the week; the term runs to Friday 11 December.
const TERM: ChTerm = { label: 'Fall 2026', start: '2026-08-24', end: '2026-12-11', week: 11, weeks: 16, startsIn: null, progress: 0.65, forNew: 'Fall 2026' };
const WEEK = ['2026-11-02', '2026-11-03', '2026-11-04', '2026-11-05', '2026-11-06', '2026-11-07', '2026-11-08'];
const cls = (id: string, days: string[], start: string | null, end: string | null, over: Partial<ChClass> = {}): ChClass =>
  ({ id, code: id.toUpperCase(), name: id, instructor: null, days, start, end, building: null, room: null, location: null, credits: null, semester: 'Fall 2026', color: null, notes: null, tone: 'green', createdAt: null, ...over }) as ChClass;
const ev = (id: string, type: string, from: [string, number], to: [string, number], over: Partial<ChTeamEvent> = {}): ChTeamEvent => ({ id, title: id, type, startDate: from[0], startMin: from[1], endDate: to[0], endMin: to[1], allDay: false, where: null, ...over });
const row = (over: Partial<ChHomeTripRow>): ChHomeTripRow => ({ id: 'r1', event_id: null, event_name: null, destination: 'Pinehurst, NC', departure_date: '2026-11-12', departure_time: '12:00', return_date: '2026-11-15', return_time: '19:30', ...over });

const STAT = cls('stat', ['M', 'W', 'F'], '09:00', '09:50');
const HIST = cls('hist', ['T', 'Th'], '13:00', '14:15');

describe('tripsFrom', () => {
  const cup = ev('cup', 'tournament', ['2026-11-13', 480], ['2026-11-15', 1020]);
  it('a trip linked to an event is that event once, over the days the team is gone, and opens the event', () => {
    const [t, ...rest] = tripsFrom([cup], [row({ event_id: 'cup' })], '2026-11-02');
    expect(rest).toEqual([]);
    expect(t).toMatchObject({ id: 'cup', startDate: '2026-11-12', startMin: 720, endDate: '2026-11-15', endMin: 1020, href: '/golf/dashboard/calendar?date=2026-11-13&event=cup' });
  });
  it('a trip with no event opens in Team Hub; one whose event is not on the page is left out with it', () => {
    const list = tripsFrom([], [row({ id: 'own' }), row({ id: 'hidden', event_id: 'gone' }), row({ id: 'test', is_test: true }), row({ id: 'undated', departure_date: null })], '2026-11-02');
    expect(list.map((t) => [t.id, t.title, t.href])).toEqual([['trip:own', 'Pinehurst, NC', '/golf/dashboard/team-hub?tab=travel&trip=own']]);
  });
  it('a trip that is over is gone; one still on stays', () => {
    expect(tripsFrom([cup], [], '2026-11-16')).toEqual([]);
    expect(tripsFrom([cup], [], '2026-11-15')).toHaveLength(1);
  });
});

describe('tripClasses', () => {
  it('counts each meeting under a trip, and a bus and its tournament are one stretch named for the tournament', () => {
    const trips = tripsFrom([ev('bus', 'travel', ['2026-11-12', 720], ['2026-11-12', 1080]), ev('cup', 'tournament', ['2026-11-12', 1100], ['2026-11-13', 1020])], [], '2026-11-02');
    const [s, ...rest] = tripClasses(trips, [STAT, HIST], TERM, '2026-11-02');
    expect(rest).toEqual([]);
    // Thursday's history falls under the bus; Friday's statistics under the tournament.
    expect(s).toMatchObject({ key: 'cup', from: '2026-11-12', to: '2026-11-13', meetings: 2 });
    expect(s!.hits.map((h) => [h.c.id, h.dates])).toEqual([
      ['stat', ['2026-11-13']],
      ['hist', ['2026-11-12']],
    ]);
  });
  it('a class that ends before the bus leaves is not missed, nor one on a no-class day or after the term', () => {
    const trips = (from: [string, number], to: [string, number]) => tripsFrom([ev('bus', 'travel', from, to)], [], '2026-11-02');
    expect(tripClasses(trips(['2026-11-13', 600], ['2026-11-13', 1020]), [STAT], TERM, '2026-11-02')[0]!.meetings).toBe(0);
    const off = { ...TERM, breaks: [{ startsOn: '2026-11-13', endsOn: '2026-11-13', label: null }] };
    expect(tripClasses(trips(['2026-11-13', 480], ['2026-11-13', 1020]), [STAT], off, '2026-11-02')[0]!.meetings).toBe(0);
    expect(tripClasses(trips(['2026-12-14', 0], ['2026-12-16', 1020]), [STAT], TERM, '2026-11-02')[0]!.meetings).toBe(0);
  });
});

describe('weekGrid', () => {
  const grid = (classes: ChClass[], events: ChTeamEvent[] = [], exams: Array<{ id: string; on: string; start: string; end: string; label: string }> = []) => weekGrid({ classes, events, dates: WEEK, term: TERM, exams });
  it('draws Monday to Friday, 8 to 6, and adds the minutes in class', () => {
    const g = grid([STAT, HIST]);
    expect(g.days.map((d) => d.iso)).toEqual(WEEK.slice(0, 5));
    expect([g.from, g.to]).toEqual([480, 1080]);
    expect(g.days.map((d) => d.inClass)).toEqual([50, 75, 50, 75, 50]);
    expect(g.inClass).toBe(300);
  });
  it('shows the weekend when something is on it, and opens its hours to an early lift and a night exam', () => {
    const g = grid([STAT], [ev('lift', 'workout', ['2026-11-03', 390], ['2026-11-03', 450]), ev('round', 'practice', ['2026-11-08', 600], ['2026-11-08', 840])], [{ id: 'x', on: '2026-11-05', start: '19:00', end: '20:30', label: 'STAT' }]);
    expect(g.days).toHaveLength(7);
    expect([g.from, g.to]).toEqual([360, 1260]);
  });
  it('two classes at once stand side by side and count as one stretch; a class a practice meets is marked', () => {
    const other = cls('econ', ['M'], '09:30', '10:20');
    const mon = grid([STAT, other], [ev('range', 'practice', ['2026-11-02', 600], ['2026-11-02', 700])]).days[0]!;
    expect(mon.classes.map((b) => [b.c.id, b.lane, b.lanes, b.clash])).toEqual([
      ['stat', 0, 2, false],
      ['econ', 1, 2, true],
    ]);
    expect(mon.inClass).toBe(80);
  });
  it('a whole day away is a banner, not a block', () => {
    const d = grid([STAT], [ev('cup', 'tournament', ['2026-11-04', 720], ['2026-11-06', 900])]).days;
    expect(d.map((x) => [x.allDay.length, x.events.length])).toEqual([
      [0, 0],
      [0, 0],
      [0, 1],
      [1, 0],
      [0, 1],
    ]);
  });
});

describe('longestOpen', () => {
  const day = (events: ChTeamEvent[] = []) => weekGrid({ classes: [STAT], events, dates: WEEK, term: TERM }).days[0]!;
  it('is the longest gap between 7 AM and 7 PM, from now on a day under way, and never on a day away', () => {
    expect(longestOpen(day())).toEqual({ from: 590, to: 1140 });
    expect(longestOpen(day([ev('p', 'practice', ['2026-11-02', 780], ['2026-11-02', 960])]))).toEqual({ from: 590, to: 780 });
    expect(longestOpen(day(), 1000)).toEqual({ from: 1000, to: 1140 });
    expect(longestOpen(day(), 1120)).toBeNull();
    expect(longestOpen(day([ev('c', 'tournament', ['2026-11-01', 0], ['2026-11-03', 0])]))).toBeNull();
  });
  it('says a span in hours and minutes', () => {
    expect([0, 45, 60, 135].map(spanWords)).toEqual(['0 min', '45 min', '1 h', '2 h 15 min']);
  });
});

describe('what is next', () => {
  const at = (todayIso: string, minute: number, events: ChTeamEvent[] = []) => ({ classes: [STAT, HIST], events, term: TERM, todayIso, minute });
  it('is the class that is on, else the next one, across days and not past the term', () => {
    expect(nextUp(at('2026-11-02', 560))).toMatchObject({ now: true, iso: '2026-11-02', to: 590 });
    expect(nextUp(at('2026-11-02', 590))).toMatchObject({ now: false, iso: '2026-11-03', from: 780 });
    expect(nextUp(at('2026-12-11', 600))).toBeNull();
  });
  it('lists what follows in the order it happens, an event once and never an all-day one', () => {
    const events = [ev('range', 'practice', ['2026-11-02', 840], ['2026-11-02', 960]), ev('cup', 'tournament', ['2026-11-03', 480], ['2026-11-05', 900]), ev('hol', 'other', ['2026-11-04', 0], ['2026-11-04', 1440], { allDay: true })];
    expect(comingUp(at('2026-11-02', 560, events), 5).map((n) => [n.kind === 'class' ? n.c.id : n.e.id, n.iso])).toEqual([
      ['stat', '2026-11-02'],
      ['range', '2026-11-02'],
      ['cup', '2026-11-03'],
      ['hist', '2026-11-03'],
      ['stat', '2026-11-04'],
    ]);
  });
});

describe('the term', () => {
  it('marks each week with its trips, its exams and a whole week off', () => {
    const off = { ...TERM, breaks: [{ startsOn: '2026-11-23', endsOn: '2026-11-27', label: 'Thanksgiving' }, { startsOn: '2026-11-11', endsOn: '2026-11-11', label: null }] };
    const w = termWeeks(off, [ev('cup', 'tournament', ['2026-11-13', 480], ['2026-11-16', 1020])], [{ on: '2026-12-08' }]);
    expect(w).toHaveLength(16);
    expect(w.map((x) => x.state[0]).join('')).toBe('ppppppppppnaaaaa');
    expect(w.filter((x) => x.trip).map((x) => x.n)).toEqual([12, 13]);
    expect(w.filter((x) => x.exam).map((x) => x.n)).toEqual([16]);
    expect(w.filter((x) => x.off).map((x) => x.n)).toEqual([14]);
  });
  it('counts a class’s meetings left, today’s until it ends, without the days off', () => {
    const late = { ...TERM, breaks: [{ startsOn: '2026-12-02', endsOn: '2026-12-02', label: null }] };
    // Mondays, Wednesdays and Fridays from 30 November: 30, (2 off), 4, 7, 9, 11.
    expect(meetingsLeft(STAT, late, '2026-11-30', 589)).toEqual({ left: 5, next: '2026-11-30' });
    expect(meetingsLeft(STAT, late, '2026-11-30', 590)).toEqual({ left: 4, next: '2026-12-04' });
    expect(meetingsLeft(cls('web', [], null, null), late, '2026-11-30', 0)).toEqual({ left: 0, next: null });
  });
});
