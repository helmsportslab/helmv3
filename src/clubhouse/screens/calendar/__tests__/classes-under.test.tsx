// @vitest-environment jsdom
import { cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../../lib/haptics', () => ({ haptic: vi.fn(), hapticScrub: vi.fn() }));

import { CAL_HH, CAL_PEEK, coverFrom, groupClasses, isClassGroup, laneBox, layerDay, liesUnder, surfaceFrom, type ChCalEvent, type ChCalPerson, type ChCalType } from '../model';
import { TimeGrid } from '../views';
import { PREVIEW_CALENDAR_DENSE } from '../../../preview/fixtures-calendar';

afterEach(cleanup);

/**
 * P1-13 (prod audit CA-029, 15 Nov 2026): in the desk week a full roster's classes took lanes beside the team's events,
 * so an individual meeting beside two class blocks had a third of the column ("Ind…") and a qualifier read
 * "Qualifyin…". The classes now lie under the team's events, which keep the column (less the class's edge, CAL_PEEK).
 */

const MON = '2026-11-09';
const WEEK = ['2026-11-09', '2026-11-10', '2026-11-11', '2026-11-12', '2026-11-13'];

let n = 0;
const ev = (over: Partial<ChCalEvent> & { type: ChCalType }): ChCalEvent =>
  ({ id: `e${(n += 1)}`, title: over.type, date: MON, start: 9, end: 10, allDay: false, location: null, notes: null, recurring: null, people: [], rsvp: {}, rsvpRequired: false, owner: null, busyOnly: false, instructor: null, pattern: null, canEdit: true, cancelled: false, seriesId: null, startIso: `${MON}T14:00:00Z`, span: null, ...over }) as ChCalEvent;

const PLAYERS = ['Ava Lane', 'Ben Cole', 'Cam Diaz', 'Dev Shah', 'Eli Park', 'Finn Roe', 'Gus Hale', 'Hal Ito', 'Ike Moss', 'Jon Tate', 'Kai Webb', 'Leo Yu'];
const people = new Map<string, ChCalPerson>(PLAYERS.map((name, i) => [`p${i}`, { id: `p${i}`, name, year: null }]));

/**
 * Guilford's timetable as production has it (a Monday-Wednesday-Friday and a Tuesday-Thursday pattern, 12 players):
 * classes at 8:30, 10:00, 11:00, 11:30, 12:15 and 13:00 on MWF, at 8:00, 8:30, 10:30, 12:00 and 12:30 on TTh, with
 * back-to-back half-hour individual meetings through the afternoon and a qualifier over the classes on Wednesday.
 */
function denseWeek(): ChCalEvent[] {
  const mwf: Array<[number, number, number]> = [[8.5, 9.75, 3], [10, 11.25, 5], [11, 12.25, 1], [11.5, 12.75, 6], [12.25, 13.5, 1], [13, 14.25, 2]];
  const tth: Array<[number, number, number]> = [[8, 9.25, 1], [8.5, 10.25, 2], [10.5, 12.25, 4], [12, 13.25, 1], [12.5, 14.25, 2]];
  const out: ChCalEvent[] = [];
  WEEK.forEach((date, i) => {
    let who = 0;
    for (const [start, end, count] of i % 2 === 0 ? mwf : tth) {
      for (let k = 0; k < count; k += 1) out.push(ev({ type: 'class', date, start, end, owner: `p${who++ % PLAYERS.length}`, title: 'ECON 101-001: Principles of Economics' }));
    }
  });
  for (let t = 13; t < 16; t += 0.5) out.push(ev({ type: 'meeting', title: 'Individual meeting', start: t, end: t + 0.5, people: ['p0'] }));
  out.push(ev({ type: 'meeting', title: 'Individual meeting', start: 10, end: 10.5, people: ['p4'] }));
  out.push(ev({ type: 'qualifier', title: 'Qualifying round 2', date: WEEK[2]!, start: 11, end: 16 }));
  out.push(ev({ type: 'practice', title: 'Practice @ Cardinal', date: WEEK[1]!, start: 15, end: 17.5 }));
  return out;
}

const week = (events: ChCalEvent[], dates = WEEK, classesUnder = true) =>
  render(<TimeGrid pack classesUnder={classesUnder} dates={dates} events={events} people={people} now={{ date: '2026-11-01', hour: 12 }} selId={null} flagged={new Set()} onSelect={() => {}} onDay={() => {}} />);

const blockOf = (container: HTMLElement, id: string) => container.querySelector<HTMLElement>(`[data-ev-id="${id}"]`)!;

describe('a desk-week day in two layers (layerDay)', () => {
  it('the classes go under, the team events and busy time stay on top in lanes of their own', () => {
    const day = groupClasses(denseWeek().filter((e) => e.date === MON));
    const { back, front } = layerDay(day);
    expect(back.length).toBeGreaterThan(0);
    expect(back.every((l) => liesUnder(l.e))).toBe(true);
    expect(front.every((l) => !liesUnder(l.e))).toBe(true);
    // Back-to-back half-hour meetings never overlap one another: each has the column to itself.
    expect(front.every((l) => l.lanes === 1)).toBe(true);
    // Every meeting lies over a class except the last two (15:00 and 15:30), after the last class ends at 14:15.
    expect(front.filter((l) => l.peek).map((l) => l.e.start)).toEqual([10, 13, 13.5, 14]);
    // Busy time is the coach's, not the roster's: it keeps its lane beside a team event (A26).
    const busy = ev({ type: 'busy', title: 'Staff meeting', start: 13, end: 14 });
    const withBusy = layerDay(groupClasses([...denseWeek().filter((e) => e.date === MON), busy]));
    expect(withBusy.front.find((l) => l.e === busy)!.lanes).toBe(2);
  });

  it('a class covered at its start comes out from under where the events over it end, when a row of it shows', () => {
    const cls = { start: 10, end: 11.25 };
    expect(surfaceFrom(cls, [{ start: 10, end: 10.5 }])).toBe(10.5);
    // A run of events covers it to its end: nothing of it shows, so its words stay where it starts.
    expect(surfaceFrom({ start: 13, end: 14.25 }, [{ start: 13, end: 13.5 }, { start: 13.5, end: 14 }, { start: 14, end: 14.5 }])).toBeUndefined();
    // Under 22px left (a quarter hour is 13px): nothing to show.
    expect(surfaceFrom({ start: 10, end: 10.75 }, [{ start: 10, end: 10.5 }], CAL_HH)).toBeUndefined();
    // Its start shows: it is not covered there.
    expect(surfaceFrom({ start: 11.5, end: 12.75 }, [{ start: 12, end: 12.5 }])).toBeUndefined();
    // Its words keep to the rows above the next event over them.
    expect(coverFrom({ start: 11.5, end: 12.75 }, [{ start: 12, end: 12.5 }])).toBe(12);
    expect(coverFrom(cls, [{ start: 10, end: 10.5 }, { start: 11, end: 11.5 }], 10.5)).toBe(11);
    expect(coverFrom(cls, [{ start: 14, end: 15 }])).toBeUndefined();
  });

  it('a block over a class steps in by the class edge; side by side, the events share what is left', () => {
    expect(laneBox(0, 1, true, true)).toEqual({ left: `calc(0% + ${CAL_PEEK + 3}px)`, width: `calc(100% - ${CAL_PEEK + 6}px)` });
    expect(laneBox(1, 2, true, true)).toEqual({ left: `calc((100% - ${CAL_PEEK}px) * 0.5 + ${CAL_PEEK + 3}px)`, width: `calc((100% - ${CAL_PEEK}px) / 2 - 4px)` });
    // Without a class under it, nothing changes (A26).
    expect(laneBox(1, 2, true)).toEqual({ left: 'calc(50% + 3px)', width: 'calc(50% - 4px)' });
    expect(laneBox(1, 2, false, true)).toEqual(laneBox(1, 2));
  });
});

describe('the desk week with a full roster of classes (TimeGrid classesUnder)', () => {
  it('no team event shares its column with a class: each keeps the column, less the class edge where one lies under it', () => {
    const events = denseWeek();
    const { container } = week(events);
    const team = events.filter((e) => e.type !== 'class');
    for (const e of team) {
      const b = blockOf(container, e.id);
      expect(b, e.title).not.toBeNull();
      expect(b.className, e.title).not.toContain('ch-ev--lane');
      expect([`calc(100% - ${CAL_PEEK + 6}px)`, 'calc(100% - 6px)'], `${e.title} ${e.start}`).toContain(b.style.width);
    }
    // The qualifier over Wednesday's classes keeps its whole title on the block (it was "Qualifyin…" in a third).
    const q = blockOf(container, team.find((e) => e.type === 'qualifier')!.id);
    expect(q.className).toContain('ch-ev--over');
    expect(q.querySelector('.ch-ev__t')!.textContent).toBe('Qualifying round 2');
    expect(q.style.zIndex).toBe('');
  });

  it('the classes lie under at their own hours, by their class, never with a lane z-index over an event', () => {
    const { container } = week(denseWeek());
    const groups = [...container.querySelectorAll<HTMLElement>('.ch-ev--group')];
    expect(groups.length).toBeGreaterThan(0);
    for (const g of groups) {
      expect(g.className).toContain('ch-ev--under');
      expect(g.style.zIndex).toBe('');
    }
    // The classes come before the events in the column, so the events paint over them.
    const col = container.querySelector('.ch-wk__col')!;
    const order = [...col.querySelectorAll<HTMLElement>('.ch-ev')].map((b) => b.classList.contains('ch-ev--class'));
    expect(order.indexOf(false)).toBeGreaterThan(order.lastIndexOf(true));
  });

  it('a class covered at its start keeps its top at its start and drops its words to where it comes out', () => {
    const cls = [0, 1].map((i) => ev({ type: 'class', start: 10, end: 11.75, owner: `p${i}` }));
    const meeting = ev({ type: 'meeting', title: 'Individual meeting', start: 10, end: 10.5 });
    const { container } = week([...cls, meeting], [MON]);
    const group = container.querySelector<HTMLElement>('.ch-ev--group')!;
    const from = Number(container.querySelector('.ch-wk__grid')!.getAttribute('data-from'));
    expect(group.style.top).toBe(`${(10 - from) * CAL_HH}px`);
    expect(group.style.height).toBe(`${1.75 * CAL_HH - 2}px`);
    // Half an hour (32px) under the meeting, then its own 6px of padding; its names count the rows that show.
    expect(group.style.paddingTop).toBe(`${0.5 * CAL_HH + 6}px`);
    expect(group.querySelectorAll('.ch-ev__who').length).toBe(2);
    // Too little shows for two lines (35 minutes, 37px at 64px an hour): one row, centred in what shows.
    cleanup();
    const shortCls = [0, 1].map((i) => ev({ type: 'class', start: 10, end: 10.5 + 35 / 60, owner: `p${i}` }));
    const brief = week([...shortCls, meeting], [MON]).container.querySelector<HTMLElement>('.ch-ev--group')!;
    expect(brief.className).toContain('ch-ev--short');
    expect(brief.style.paddingTop).toBe(`${0.5 * CAL_HH}px`);
    // A class on its own (an event block) does the same.
    cleanup();
    const one = ev({ type: 'class', start: 10, end: 11.75, owner: 'p3' });
    const solo = week([one, meeting], [MON]).container;
    const b = blockOf(solo, one.id);
    expect(b.className).toContain('ch-ev--under');
    expect(b.style.top).toBe(`${(10 - from) * CAL_HH}px`);
    expect(b.style.paddingTop).toBe(`${0.5 * CAL_HH + 6}px`);
    expect(blockOf(solo, meeting.id).className).toContain('ch-ev--over');
  });

  it('busy time keeps its lane beside a team event, as A26 has it', () => {
    const busy = ev({ type: 'busy', title: 'Staff meeting', start: 12, end: 13 });
    const round = ev({ type: 'practice', title: 'Team round', start: 12, end: 14 });
    const { container } = week([busy, round], [MON]);
    expect(blockOf(container, busy.id).className).not.toContain('ch-ev--under');
    expect(blockOf(container, round.id).style.width).toBe('calc(50% - 4px)');
  });

  it('the Day view (one wide column) keeps a class side by side with the event it overlaps (R-5)', () => {
    const cls = [0, 1].map((i) => ev({ type: 'class', start: 13, end: 14.25, owner: `p${i}` }));
    const meeting = ev({ type: 'meeting', title: 'Individual meeting', start: 13, end: 13.5 });
    const { container } = week([...cls, meeting], [MON], false);
    const group = container.querySelector<HTMLElement>('.ch-ev--group')!;
    expect(group.className).not.toContain('ch-ev--under');
    expect(group.className).toContain('ch-ev--lane');
    expect(blockOf(container, meeting.id).style.width).toBe('calc(50% - 4px)');
  });

  it('the grouping is unchanged: Monday folds its 18 classes into blocks, none lost', () => {
    const day = groupClasses(denseWeek().filter((e) => e.date === MON && e.type === 'class'));
    const count = day.reduce((s, x) => s + (isClassGroup(x) ? x.items.length : 1), 0);
    expect(count).toBe(18);
  });

  it('the preview’s dense week (?state=dense) draws every team event the column wide, the qualifier included', () => {
    const { events, people: roster, anchor } = PREVIEW_CALENDAR_DENSE;
    const dates = ['2026-11-09', '2026-11-10', '2026-11-11', '2026-11-12', '2026-11-13'];
    expect(dates).toContain(anchor);
    const { container } = render(
      <TimeGrid pack classesUnder dates={dates} events={events} people={new Map(roster.map((p) => [p.id, p]))} now={{ date: anchor, hour: 9.5 }} selId={null} flagged={new Set()} onSelect={() => {}} onDay={() => {}} />,
    );
    const team = events.filter((e) => e.type !== 'class' && e.type !== 'busy');
    expect(team.length).toBeGreaterThan(8);
    for (const e of team) expect([`calc(100% - ${CAL_PEEK + 6}px)`, 'calc(100% - 6px)'], e.title).toContain(blockOf(container, e.id).style.width);
    expect(blockOf(container, 'dq-2').textContent).toContain('Qualifying round 2');
  });
});
