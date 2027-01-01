import { describe, expect, it } from 'vitest';
import type { ChCalEvent, ChCalPerson } from '../model';
import { axisTop, dayLineAt, hoursWords, nextEvent, openForAll, roadTo, untilWords, weekLoad } from '../week-figures';

const ev = (o: Partial<ChCalEvent> & { id: string; date: string }): ChCalEvent => ({ title: o.id, type: 'practice', start: 15, end: 17, people: [], allDay: false, location: null, ...o }) as unknown as ChCalEvent;
const now = { date: '2026-10-07', hour: 10 }; // a Wednesday
const range = { from: '2026-09-01', to: '2026-11-30' };

describe('week figures', () => {
  it('finds the next event, never one that is over or a class', () => {
    const list = [ev({ id: 'over', date: '2026-10-07', start: 7, end: 8 }), ev({ id: 'class', date: '2026-10-07', type: 'class', start: 11, end: 12 }), ev({ id: 'later', date: '2026-10-07' }), ev({ id: 'tomorrow', date: '2026-10-08', start: 6, end: 7 })];
    expect(nextEvent(list, now)?.id).toBe('later');
    expect(nextEvent([list[0]!, list[1]!], now)).toBeFalsy();
  });

  it('says hours and the wait in words', () => {
    expect(hoursWords(7)).toBe('7 h');
    expect(hoursWords(1.5)).toBe('1 h 30 min');
    expect(untilWords(10, 10.5)).toBe('in 30 min');
  });

  it('adds a week by day and kind, and sets it against the week before', () => {
    const w = weekLoad([ev({ id: 'a', date: '2026-10-05' }), ev({ id: 'b', date: '2026-10-06', type: 'meeting', start: 9, end: 10 }), ev({ id: 'old', date: '2026-09-29', start: 15, end: 16 }), ev({ id: 'trip', date: '2026-10-09', type: 'tournament', allDay: true, start: null, end: null })], now.date, range);
    expect(w.total).toBe(3);
    expect(w.before).toBe(1);
    expect(w.days).toHaveLength(7);
    expect(w.days.find((d) => d.date === '2026-10-09')!.untimed.map((e) => e.id)).toEqual(['trip']);
    expect(axisTop(w.days)).toBe(4);
  });

  it('does not compare with a week that was not read', () => {
    expect(weekLoad([], now.date, { from: '2026-10-04', to: '2026-11-30' }).before).toBeNull();
  });

  it('counts the practices left and the way there before the next competition', () => {
    const r = roadTo([ev({ id: 'past', date: '2026-10-06' }), ev({ id: 'p1', date: '2026-10-08' }), ev({ id: 'after', date: '2026-10-20' }), ev({ id: 'van', date: '2026-10-11', type: 'travel' }), ev({ id: 'cup', date: '2026-10-12', type: 'tournament', allDay: true, start: null, end: null })], now)!;
    expect([r.event.id, r.days, r.practices.map((p) => p.id), r.leaves?.id]).toEqual(['cup', 5, ['p1'], 'van']);
    expect(roadTo([ev({ id: 'p1', date: '2026-10-08' })], now)).toBeNull();
  });

  it('offers only daylight, skips days with a practice, and says whose classes it never saw', () => {
    const people = new Map([['a', { id: 'a', name: 'A' }]]) as unknown as Map<string, ChCalPerson>;
    const light = () => ({ rise: 7, set: 18, golden: 17 });
    const { times, unknown } = openForAll({ events: [ev({ id: 'p', date: '2026-10-08' })], people: [...people.keys()], terms: {}, now, to: range.to, light });
    expect(times.map((t) => t.date)).toEqual(['2026-10-07', '2026-10-09', '2026-10-10']);
    expect(times.every((t) => t.win[0] >= 7 && t.win[1] <= 18 && t.win[1] - t.win[0] === 2)).toBe(true);
    expect(unknown).toBe(1);
  });

  it('keeps the light in the middle of the day line', () => {
    expect([dayLineAt(0, 7, 18), dayLineAt(7, 7, 18), dayLineAt(12.5, 7, 18), dayLineAt(18, 7, 18), dayLineAt(24, 7, 18)]).toEqual([0, 0.12, 0.5, 0.88, 1]);
  });

  it('has a competition on today, not a later day of it as next', () => {
    const span = { from: '2026-10-06', to: '2026-10-08' };
    const days = ['2026-10-06', '2026-10-07', '2026-10-08'].map((date) => ev({ id: 'cup', date, type: 'tournament', allDay: true, start: null, end: null, span } as never));
    const r = roadTo(days, now)!;
    expect([r.days, r.dayOf]).toEqual([0, { n: 2, of: 3 }]);
    expect(nextEvent(days, now)).toBeUndefined();
  });

  it('does not take the way home from one competition for the way to the next', () => {
    const home = ev({ id: 'home', date: '2026-10-10', type: 'travel', trip: { id: 't', leaves: 6, returns: 20, dates: { from: '2026-10-08', to: '2026-10-10' } } });
    expect(roadTo([home, ev({ id: 'q', date: '2026-10-12', type: 'qualifier' })], now)!.leaves).toBeNull();
  });

  it('finds two hours between now and sunset that do not start on the favourite hour', () => {
    const people = new Map([['a', { id: 'a', name: 'A' }]]) as unknown as Map<string, ChCalPerson>;
    const { times } = openForAll({ events: [], people: [...people.keys()], terms: {}, now: { ...now, hour: 15.5 }, to: now.date, light: () => ({ rise: 7, set: 18.75, golden: 18 }) as never });
    expect(times).toEqual([{ date: now.date, win: [15.5, 17.5] }]);
  });
});
