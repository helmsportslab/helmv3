import { describe, expect, it } from 'vitest';
import type { ChCalEvent, ChCalPerson } from '../model';
import { clearToCome, dayAround, gapWords, howSoon, lengthWords, loadOf, loadWords, missedClasses, otherSteps, roundsOf, seriesNext } from '../panel-model';

const DAY = '2026-10-14';
const ev = (over: Partial<ChCalEvent> = {}): ChCalEvent => ({
  id: 'e', type: 'practice', title: 'Short game', date: DAY, start: 15.5, end: 17, allDay: false, location: null, notes: null, recurring: null, people: ['ava', 'eli'],
  rsvp: {}, rsvpRequired: false, owner: null, busyOnly: false, instructor: null, pattern: null, canEdit: true, cancelled: false, seriesId: null, startIso: `${DAY}T19:30:00Z`, span: null, ...over,
});
const cls = (id: string, owner: string, date: string, start: number, end: number) => ev({ id, type: 'class', title: id.toUpperCase(), owner, date, start, end, people: [owner] });
const people = new Map<string, ChCalPerson>([
  ['ava', { id: 'ava', name: 'Ava Brooks', year: 'Jr' }],
  ['eli', { id: 'eli', name: 'Eli Brandt', year: 'So', availability: 'injured' } as ChCalPerson],
]);
const terms = { ava: ['Fall 2026'], eli: ['Fall 2026'] };
const range = { from: '2026-10-01', to: '2026-10-31' };

describe('how soon', () => {
  const at = (hour: number, date = DAY) => ({ date, hour });
  it('counts down in minutes, hours, then days', () => {
    expect(howSoon(ev(), at(14 + 2 / 3))).toEqual({ lead: 'In 50 min' });
    expect(howSoon(ev(), at(13))).toEqual({ lead: 'In 2 h 30 min' });
    expect(howSoon(ev(), at(20, '2026-10-13'))).toEqual({ lead: 'Tomorrow' });
    expect(howSoon(ev(), at(9, '2026-10-11'))).toEqual({ lead: 'In 3 days' });
  });
  it('says what is left while it is on, and nothing once it is over or cancelled', () => {
    expect(howSoon(ev(), at(16.25))).toEqual({ lead: 'On now', rest: '45 min left', part: 0.5 });
    expect(howSoon(ev(), at(17))).toBeNull();
    expect(howSoon(ev(), at(9, '2026-10-15'))).toBeNull();
    expect(howSoon(ev({ cancelled: true }), at(9))).toBeNull();
  });
  it('never claims how much is left of an event with no end saved', () => {
    expect(howSoon(ev({ noEnd: true }), at(16))).toEqual({ lead: 'On now' });
    expect(howSoon(ev({ noEnd: true }), at(18))).toBeNull();
  });
  it('counts a run of days from its first, whichever day is open', () => {
    const run = ev({ allDay: true, start: null, end: null, span: { from: '2026-10-13', to: '2026-10-15' } });
    expect(howSoon(run, at(9))).toEqual({ lead: 'On now', rest: 'Day 2 of 3', part: 2 / 3 });
    expect(howSoon(run, at(9, '2026-10-12'))).toEqual({ lead: 'Tomorrow' });
  });
  it('an evening past midnight is counted in hours', () => {
    const late = ev({ start: 22, end: 24, span: { from: DAY, to: '2026-10-15', start: 22, end: 1 } });
    expect(howSoon(late, at(23.5))).toEqual({ lead: 'On now', rest: '1 h 30 min left', part: 0.5 });
    expect(howSoon(late, at(0.5, '2026-10-15'))?.rest).toBe('30 min left');
  });
  it('an all-day event today is today', () => expect(howSoon(ev({ allDay: true, start: null, end: null }), at(9))).toEqual({ lead: 'Today' }));
  it('writes lengths', () => expect([0.75, 1.5, 2].map(lengthWords)).toEqual(['45 min', '1 h 30 min', '2 h']));
});

describe('the day around it', () => {
  const before = ev({ id: 'a', title: 'Strength', start: 6.5, end: 7.5 });
  const after = ev({ id: 'z', title: 'Parent call', start: 18, end: 18.5 });
  it('names what is before and after, and the time between', () => {
    const d = dayAround([ev(), before, after], ev(), 'coach')!;
    expect([d.before?.e.id, gapWords(d.before!.gap), d.after?.e.id, gapWords(d.after!.gap)]).toEqual(['a', '8 h gap', 'z', '1 h gap']);
    expect([d.from, d.to]).toEqual([6, 19]);
  });
  it('a coach’s day leaves out players’ classes; a class’s day is its own player’s', () => {
    const all = [ev(), cls('stat', 'ava', DAY, 9, 10), cls('biol', 'eli', DAY, 11, 12), after];
    expect(dayAround(all, all[0]!, 'coach')!.before).toBeNull();
    const c = dayAround(all, all[1]!, 'coach')!;
    expect(c.blocks.map((b) => b.id)).toEqual(['stat', 'e', 'z']);
  });
  it('a player’s day leaves out what they aren’t on, and cancelled events', () => {
    const d = dayAround([ev(), { ...before, notInvited: true }, { ...after, cancelled: true }], ev(), 'player')!;
    expect([d.before, d.after]).toEqual([null, null]);
  });
  it('an overlap and an unsaved end are said as they are', () => {
    expect(gapWords(dayAround([ev(), ev({ id: 'o', start: 16.5, end: 18 })], ev(), 'coach')!.after!.gap)).toBe('Overlaps');
    expect(gapWords(dayAround([ev(), { ...before, noEnd: true }], ev(), 'coach')!.before!.gap)).toBe('');
  });
  it('an all-day event has no day to draw', () => expect(dayAround([], ev({ allDay: true, start: null, end: null }), 'coach')).toBeNull());
});

describe('free to come', () => {
  it('counts only who is known, and keeps an injury apart from being busy', () => {
    const c = clearToCome({ events: [ev(), cls('stat', 'ava', DAY, 16, 17)], e: ev(), people, terms })!;
    expect(c).toMatchObject({ of: 2, clear: 1, busy: ['ava'], unknown: [], out: ['eli'] });
  });
  it('a player with no classes saved is not known to be free', () => {
    expect(clearToCome({ events: [ev()], e: ev(), people, terms: { ava: ['Fall 2026'] } })).toMatchObject({ clear: 1, unknown: ['eli'] });
  });
});

describe('classes under whole days', () => {
  const trip = ev({ id: 't', type: 'tournament', allDay: true, start: null, end: null, span: { from: DAY, to: '2026-10-15' } });
  const classes = [cls('stat', 'ava', DAY, 9, 10), cls('biol', 'eli', '2026-10-15', 11, 12), cls('chem', 'eli', DAY, 15, 16), cls('hist', 'eli', '2026-10-16', 9, 10)];
  it('groups them by player, most first, and only on its days', () => {
    const m = missedClasses(classes, trip, ['ava', 'eli'], range)!;
    expect([m.total, m.rows.map((r) => [r.id, r.classes.map((c) => c.id)])]).toEqual([3, [['eli', ['chem', 'biol']], ['ava', ['stat']]]]);
  });
  it('leaves out players who aren’t on it', () => expect(missedClasses(classes, trip, ['ava'], range)!.total).toBe(1));
  it('a linked trip counts from when it leaves to when it is back', () => {
    const away = { from: DAY, to: '2026-10-15', leaves: 12, returns: 21 };
    expect(missedClasses(classes, ev({ date: '2026-10-15' }), null, range, away)!.rows.map((r) => r.classes.map((c) => c.id))).toEqual([['chem', 'biol']]);
  });
  it('says nothing when a day wasn’t read, or for an event with hours', () => {
    expect(missedClasses(classes, trip, null, { from: DAY, to: DAY })).toBeNull();
    expect(missedClasses(classes, ev(), null, range)).toBeNull();
  });
});

it('rounds: every one of the same tournament, in order, and none for one alone', () => {
  const r = (id: string, roundNo: number, tournamentId = 't') => ev({ id, round: { tournamentId, roundNo } as ChCalEvent['round'] });
  expect(roundsOf([r('b', 2), r('a', 1), r('x', 1, 'other')], r('a', 1)).map((x) => x.id)).toEqual(['a', 'b']);
  expect(roundsOf([r('a', 1)], r('a', 1))).toEqual([]);
});

it('series: the dates after this one', () => {
  const s = (id: string, date: string) => ev({ id, date, seriesId: 's' });
  expect(seriesNext([s('3', '2026-10-28'), s('1', DAY), s('2', '2026-10-21'), ev({ id: 'n', date: '2026-10-20' })], s('1', DAY), DAY).map((x) => x.id)).toEqual(['2', '3']);
});

it('other next steps: two weeks, prospects only', () => {
  const p = (id: string, date: string) => ev({ id, date, prospect: { name: id } as ChCalEvent['prospect'] });
  expect(otherSteps([p('b', '2026-10-20'), p('late', '2026-11-20'), ev({ id: 'n' })], p('a', DAY)).map((x) => x.id)).toEqual(['b']);
});

it('a day’s load leaves out classes, cancelled events and the event being edited', () => {
  const [d, empty] = loadOf([ev(), ev({ id: 'f', start: 9 }), ev({ id: 'x', cancelled: true }), cls('c', 'ava', DAY, 9, 10), ev({ id: 'me' })], [DAY, '2026-10-15'], 'me');
  expect([d!.events.map((e) => e.id), loadWords(d!), loadWords(empty!)]).toEqual([['f', 'e'], '2 events', 'Nothing on']);
});

describe('what it can’t know, it says', () => {
  const allDay = (o: Partial<ChCalEvent> = {}) => ev({ id: 'inv', type: 'tournament', title: 'Fall Invite', allDay: true, start: null, end: null, ...o });
  const trip = ev({ id: 't', type: 'travel', title: 'Island trip', allDay: true, start: null, end: null, people: [], trip: { id: 't', leaves: null, returns: null } });
  it('a day with something all day is never read as empty', () => {
    expect(dayAround([ev(), allDay()], ev(), 'coach')!.allDay.map((x) => x.id)).toEqual(['inv']);
    expect(dayAround([ev(), allDay({ notInvited: true })], ev(), 'player')!.allDay).toEqual([]);
  });
  it('a class whose player isn’t known takes in nobody else’s', () => {
    const c = { ...cls('stat', 'ava', DAY, 9, 10), owner: null };
    expect(dayAround([c, { ...cls('biol', 'eli', DAY, 11, 12), owner: null }], c, 'coach')!.blocks).toHaveLength(1);
  });
  it('a trip with no travellers saved is named beside who is free', () => expect(clearToCome({ events: [ev(), trip], e: ev(), people, terms })!.trips).toEqual(['Island trip']));
  it('a trip that covers part of an event leaves the event’s other days in', () => {
    const e = allDay({ date: '2026-10-16', span: { from: '2026-10-16', to: '2026-10-18' } });
    const away = { from: '2026-10-17', to: '2026-10-17', leaves: 7, returns: 20 };
    expect(missedClasses([cls('chem', 'ava', '2026-10-16', 9, 10)], e, ['ava'], range, away)!.total).toBe(1);
  });
  it('an all-day event reads its trip’s hours on the day they share', () => {
    const away = { from: DAY, to: DAY, leaves: 13, returns: 20 };
    expect(missedClasses([cls('am', 'ava', DAY, 9, 10), cls('pm', 'ava', DAY, 14, 15)], allDay(), ['ava'], range, away)!.rows[0]!.classes.map((c) => c.id)).toEqual(['pm']);
  });
  it('whole days of busy time count from their first', () => {
    const b = ev({ type: 'busy', allDay: true, start: null, end: null, date: '2026-10-15', busy: { from: '2026-10-13', to: '2026-10-15', rule: null } });
    expect(howSoon(b, { date: DAY, hour: 9 })).toMatchObject({ lead: 'On now', rest: 'Day 2 of 3' });
  });
  it('a past date of a series lists only what is still to come', () => {
    const s = (id: string, date: string) => ev({ id, date, seriesId: 'x' });
    expect(seriesNext([s('1', '2026-10-07'), s('2', DAY), s('3', '2026-10-21')], s('1', '2026-10-07'), '2026-10-15').map((x) => x.id)).toEqual(['3']);
  });
});
