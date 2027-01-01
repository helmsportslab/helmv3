import { describe, expect, it } from 'vitest';
import { PREVIEW_HOURS, PREVIEW_HOURS_PLAYER } from '../../../../preview/fixtures-hours';
import type { ChHoursData } from '../../../../data/hours';
import { dayBars, daysOffOf, leadOf, madeOf, seasonLine, sumWeek, weekStarts } from '../insights';
import { draftHours } from '../model';
import { limitsFor } from '../rules';

/** Practice hours at a glance: every figure is added up from the draft the table shows, so the two can never disagree. */
const draft = (d: ChHoursData, over: Partial<Parameters<typeof draftHours>[0]> = {}) =>
  draftHours({ days: d.days, events: d.events, people: d.people, marks: d.marks, adjustments: d.adjustments, untimedHours: d.untimedHours, viewer: d.role, now: { date: d.today, hour: d.nowHour }, limits: limitsFor(d.settings, d.days[0]!), ...over });
const week = draft(PREVIEW_HOURS);

describe('the lead figure', () => {
  it('is the player with the most hours, and how far over they are', () => {
    const lead = leadOf(week)!;
    expect([lead.row.name, lead.row.total, lead.left, lead.same]).toEqual(['Theo Marchetti', 22.5, -2.5, 0]);
  });
  it('counts players on the same hours, and has nobody in a week with nothing countable', () => {
    const shared = draft(PREVIEW_HOURS, { people: PREVIEW_HOURS.people.filter((p) => p.name !== 'Theo Marchetti' && p.name !== 'Ava Lindqvist' && p.name !== 'Mila Okafor') });
    expect(leadOf(shared)!.same).toBe(1);
    expect(leadOf(draft(PREVIEW_HOURS, { events: [] }))).toBeNull();
  });
  it('says a player’s hours left are short of an event with no times', () => {
    const lead = leadOf(draft(PREVIEW_HOURS_PLAYER))!;
    expect([lead.left, lead.unknown]).toEqual([8.5, true]);
  });
});

it('at the same hours, the one with an event that has no times leads, and is never read as an empty week', () => {
  const bare = { ...week, rows: week.rows.slice(0, 2).map((r, i) => ({ ...r, total: 0, days: r.days.map((d, j) => ({ ...d, unknown: i === 1 && j === 0 })) })) };
  expect(leadOf(bare)).toMatchObject({ unknown: true, same: 1 });
  expect(leadOf(bare)!.row.id).toBe(week.rows[1]!.id);
});

describe('the days', () => {
  it('each show the most any one player has, its warning and who is off, as the table has them', () => {
    const bars = dayBars(week);
    week.days.forEach((date, i) => {
      expect(bars[i]!.date).toBe(date);
      expect(bars[i]!.hours).toBe(Math.max(...week.rows.map((r) => r.days[i]!.hours)));
      expect(bars[i]!.off).toBe(week.rows.filter((r) => r.days[i]!.off).length);
    });
    expect(bars.map((b) => b.warn)).toEqual([true, false, false, false, false, false, false]);
    expect(bars.map((b) => b.competition)).toEqual([false, false, false, false, true, true, false]);
    expect([bars[0]!.done, bars[3]!.done]).toEqual([6, 0]);
  });
  it('off: how many have what the rules ask for, and the days the whole team has', () => {
    expect(daysOffOf(week)).toMatchObject({ needed: 1, have: 5, short: [], teamDays: [week.days[6]] });
    const two = daysOffOf({ ...week, limits: { ...week.limits, daysOff: 2 } });
    expect([two.have, two.short.map((r) => r.name)]).toEqual([2, ['Ava Lindqvist', 'Theo Marchetti', 'Mila Okafor']]);
  });
});

it('what the hours are made of adds up to the average player’s week', () => {
  const { total, parts } = madeOf(week);
  expect(total).toBeCloseTo(week.rows.reduce((n, r) => n + r.total, 0) / week.rows.length, 6);
  expect(parts.every((p) => p.hours > 0)).toBe(true);
});

describe('the weeks either side', () => {
  it('run four back to two ahead, by whole weeks', () => {
    expect(weekStarts('2026-11-09')).toEqual(['2026-10-12', '2026-10-19', '2026-10-26', '2026-11-02', '2026-11-09', '2026-11-16', '2026-11-23']);
  });
  it('stay put around today’s week while the page is near it, and go around the page’s own further off', () => {
    const now = weekStarts('2026-11-09');
    for (const near of ['2026-10-19', '2026-11-02', '2026-11-16']) expect(weekStarts(near, '2026-11-09')).toEqual(now);
    for (const far of ['2026-10-12', '2026-11-23']) expect(weekStarts(far, '2026-11-09')).toEqual(weekStarts(far));
  });
  it('this one reads exactly as the page drafts it, and an empty one is no hours of its own limit', () => {
    const d = PREVIEW_HOURS;
    const input = { events: d.events, people: d.people, marks: d.marks, adjustments: d.adjustments, untimedHours: d.untimedHours, viewer: d.role, now: { date: d.today, hour: d.nowHour }, settings: d.settings };
    expect(sumWeek(d.days[0]!, input)).toMatchObject({ hours: 22.5, done: 9.5, limit: 20, flagged: week.flagged, unknown: true });
    expect(sumWeek('2026-11-23', input)).toMatchObject({ hours: 0, events: 0, limit: 20 });
    const fall = { from: '2026-09-07', to: '2026-11-15' };
    expect(sumWeek('2026-11-23', { ...input, settings: { ...d.settings, fall } }).limit).toBe(8);
  });
});

describe('the season line', () => {
  it('runs August to July, and is not drawn with no dates or another year’s', () => {
    const line = seasonLine({ fall: { from: '2026-08-01', to: '2026-10-31' }, spring: null }, '2026-11-09')!;
    expect(line.from).toBe('2026-08-01');
    expect(line.spans).toHaveLength(1);
    expect(line.spans[0]!.x).toBe(0);
    expect(line.spans[0]!.w).toBeCloseTo(92 / 365, 2);
    expect(line.at).toBeGreaterThan(line.spans[0]!.w);
    expect(seasonLine({ fall: null, spring: null }, '2026-11-09')).toBeNull();
    expect(seasonLine({ fall: { from: '2024-09-01', to: '2024-10-31' }, spring: null }, '2026-11-09')).toBeNull();
  });
});
