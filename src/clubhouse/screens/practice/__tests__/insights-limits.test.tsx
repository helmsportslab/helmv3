import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { ChHoursWeek, ChInsightPractice, ChInsightsLimits } from '../../../data/practice-insights-shape';
import { PI_DATA } from '../../../preview/fixtures-practice-insights';
import { DEFAULT_HOURS_SETTINGS } from '../../calendar/hours/rules';
import { limitsAssumed, ruleLine, weekLimit, weekStartNote } from '../insights-limits';

vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }), usePathname: () => '/golf/dashboard/practice/insights', useSearchParams: () => new URLSearchParams() }));
vi.mock('../../../lib/use-phone', () => ({ useChPhone: () => false, CH_PHONE_QUERY: '(max-width: 820px)' }));

import { InsightsPage } from '../InsightsPage';

/** PRAC-3 (owner, 3 Dec 2026): a week is read against the team's own limit (Calendar's limitsFor), never a flat 20 hours. */
const SEASONS = { fall: { from: '2026-09-01', to: '2026-11-08' }, spring: { from: '2027-01-15', to: '2027-05-31' } };
const D1: ChInsightsLimits = { settings: { ...DEFAULT_HOURS_SETTINGS, ...SEASONS }, from: 'saved', failed: false };
const practice = (day: string, minutes: number, upcoming = false): ChInsightPractice => ({ planId: `p-${day}`, title: 'Practice', day, allDay: false, at: Date.parse(`${day}T19:00:00Z`), start: '2:00 PM', end: '4:00 PM', endsNextDay: false, minutes, ownMinutes: 0, breakMinutes: 0, buckets: {}, players: [], upcoming });
const week = (rows: ChInsightPractice[]): ChHoursWeek => ({ monday: '2026-11-30', sunday: '2026-12-06', rows, minutes: rows.reduce((a, p) => a + p.minutes, 0), ownMinutes: 0, plannedMinutes: rows.filter((p) => p.upcoming).reduce((a, p) => a + p.minutes, 0) });
// The design's week: 11 h 10 with Saturday's qualifier prep still planned, on Thursday 3 December.
const DEC = week([practice('2026-11-30', 150), practice('2026-12-01', 135), practice('2026-12-03', 190), practice('2026-12-05', 195, true)]);

describe('a week against its limit', () => {
  it('a Division I team outside its playing season is 3 h 10 over its 8 hours, in December', () => {
    const r = weekLimit(D1, DEC, '2026-12-03');
    expect(r.figure).toBe('of 8 h');
    expect(r.overMin).toBe(190);
    expect(r.warn).toBe('3 h 10 over the week, with Saturday still planned');
    expect(r.rule).toBe('NCAA Division I, outside the playing season: 8 hours a week and two days off (17.1.7.2, 17.1.7.5).');
    expect(r.daysOff).toBe('Days off so far: 1.'); // Wednesday; Thursday has its practice
  });
  it('in the playing season the same week is under its 20, with the daily limit named', () => {
    const spring: ChInsightsLimits = { ...D1, settings: { ...D1.settings, spring: { from: '2026-11-01', to: '2027-05-31' }, fall: null } };
    const r = weekLimit(spring, DEC, '2026-12-03');
    expect(r).toMatchObject({ figure: 'of 20 h', overMin: null, warn: null });
    expect(r.rule).toMatch(/^NCAA Division I, in the playing season: 4 hours a day, 20 hours a week and one day off/);
  });
  it('a team with no weekly limit is never over', () => {
    const custom: ChInsightsLimits = { ...D1, settings: { ...D1.settings, division: 'custom', custom: { day: null, week: null, daysOff: 1 } } };
    const r = weekLimit(custom, DEC, '2026-12-03');
    expect(r).toMatchObject({ figure: 'No weekly limit', overMin: null, warn: null });
    expect(r.rule).toBe('Your limits: one day off.');
  });
  it('a finished week counts all seven days, and says when it was short of its days off', () => {
    const busy = week(['2026-11-30', '2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04', '2026-12-05'].map((d) => practice(d, 60)));
    const r = weekLimit(D1, busy, '2026-12-10');
    expect(r.daysOff).toBe('Days off: 1.');
    expect(r.shortOfDaysOff).toBe(true);
    expect(weekLimit(D1, { ...busy, monday: '2026-12-07', sunday: '2026-12-13' }, '2026-12-03').daysOff).toBeNull();
  });
  it('says what is assumed: the defaults, an unread setting, a season with no dates', () => {
    expect(limitsAssumed(D1, [DEC])).toBeNull();
    expect(limitsAssumed({ settings: DEFAULT_HOURS_SETTINGS, from: 'default', failed: false }, [DEC])).toBe('No division is set, so these weeks are read against NCAA Division I. No season dates are set, so every week counts as in season.');
    expect(limitsAssumed({ ...D1, failed: true }, [DEC])).toMatch(/^Your saved limits didn’t load/);
    expect(weekStartNote(D1)).toBeNull();
    expect(weekStartNote({ ...D1, settings: { ...D1.settings, weekStartsOn: 0 } })).toBe('Calendar’s Practice hours counts weeks from Sunday; these are Monday to Sunday.');
  });
  it('names Division II and NAIA by their own rules, never Practice’s', () => {
    expect(ruleLine({ ...weekLimit(D1, DEC, '2026-12-03').limits, division: 'naia', bylaws: {} })).toMatch(/^NAIA, /);
  });
});

describe('the Hours tab', () => {
  it('prints the team’s limit beside each week, never “of 20 h” for every team', () => {
    render(<InsightsPage data={PI_DATA} view="hours" weeks={2} />);
    const figures = [...document.querySelectorAll('[data-ch="week-limit"]')].map((p) => p.textContent);
    expect(figures.length).toBeGreaterThan(0);
    expect(figures.every((t) => / of 8 h$/.test(t ?? ''))).toBe(true);
    expect(document.querySelector('[data-ch="week-rule"]')?.textContent).toMatch(/^NCAA Division I, outside the playing season/);
    expect(document.querySelector('[data-ch="limits-assumed"]')).toBeNull();
  });
  it('a team on the defaults is told so, with where to set its division and season', () => {
    render(<InsightsPage data={{ ...PI_DATA, limits: { settings: DEFAULT_HOURS_SETTINGS, from: 'default', failed: false } }} view="hours" weeks={2} />);
    expect(document.querySelector('[data-ch="limits-assumed"]')?.textContent).toMatch(/No division is set/);
    expect(screen.getByRole('link', { name: 'Set your division and season in Calendar › Practice hours' }).getAttribute('href')).toBe('/golf/dashboard/calendar/hours');
  });
  it('is called Planned hours: "Practice hours" is Calendar’s page alone (one name, one place)', () => {
    render(<InsightsPage data={PI_DATA} view="hours" weeks={2} />);
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Planned hours');
    expect(screen.getByRole('radio', { name: 'Planned hours' })).toBeTruthy();
  });
});

describe('practice-77: the hours each player attended', () => {
  it('Planned hours always links to Calendar’s Practice hours, limits set or not', () => {
    render(<InsightsPage data={{ ...PI_DATA, limits: D1 }} view="hours" />);
    expect(screen.getByRole('link', { name: 'Hours each player attended' }).getAttribute('href')).toBe('/golf/dashboard/calendar/hours');
  });
});
