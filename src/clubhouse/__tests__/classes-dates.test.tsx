import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/** A class is on the page only on days it meets: inside its term and outside the team's no-class days, as on the calendar (RD-024 I-4, I-17, I-20). */

vi.mock('../lib/track', () => ({ chReport: vi.fn(), chTrail: vi.fn(), chTagSession: vi.fn() }));
vi.mock('../lib/track-server', () => ({ chLogServer: vi.fn() }));
vi.mock('../lib/use-clock', () => ({ useChClock: () => '12' }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }), usePathname: () => '/golf/dashboard/classes' }));
const tables = vi.hoisted(() => ({ current: {} as import('./supabase-fake').ChFakeTables }));
vi.mock('@/lib/supabase/server', async () => (await import('./supabase-fake')).fakeServer(tables));

import { loadClasses } from '../data/classes';
import { classesOffCalendar, conflictsOf, meetsOn, termOn, weekDates, type ChClass, type ChTeamEvent, type ChWeek } from '../data/classes-shape';
import { PREVIEW_CLASS_ROWS } from '../preview/fixtures-classes';
import { meetingsOn, TodayCard } from '../screens/classes/ClassesCrh';

afterEach(cleanup);
const cls = (over: Partial<ChClass> = {}): ChClass => ({ id: 'a', code: 'BIOL 101', name: 'Biology', days: ['M', 'W'], start: '09:05', end: '09:55', location: 'Science Hall', instructor: null, credits: 3, semester: 'Fall 2026', tone: 'mist', building: null, room: null, color: null, notes: null, createdAt: null, ...over });
const FALL = [{ label: 'Fall 2026', start: '2026-08-24', end: '2026-12-09', timeZone: null }];
const BREAK = [{ startsOn: '2026-10-12', endsOn: '2026-10-13', label: 'Fall break' }];
const week = (day: string, events: ChTeamEvent[] = [], error = false): ChWeek => ({ dates: weekDates(day), events, error });
const practice = (date: string): ChTeamEvent => ({ id: `p${date}`, title: 'Practice', type: 'practice', startDate: date, startMin: 540, endDate: date, endMin: 660, allDay: false, where: 'Range' });

describe('which term is on (I-5)', () => {
  const saved = (label: string, start: string, end: string) => [{ label, start, end, timeZone: null }];
  it('is the coach’s saved term that covers today, past the usual last day', () => {
    expect(termOn('2027-06-02', ['Spring 2027'], saved('Spring 2027', '2027-01-11', '2027-06-11'))).toMatchObject({ label: 'Spring 2027', end: '2027-06-11' });
    expect(termOn('2026-12-17', [], saved('Autumn semester', '2026-08-24', '2026-12-18'))).toMatchObject({ label: 'Fall 2026', end: '2026-12-18' });
    expect(termOn('2027-02-10', ['Winter 2027'], saved('Winter 2027', '2027-01-04', '2027-03-19'))).toMatchObject({ label: 'Winter 2027', forNew: 'Winter 2027' });
  });
  it('is the usual one when no saved term covers today, and new classes leave a term about to end', () => {
    expect(termOn('2026-10-12', [])!.label).toBe('Fall 2026');
    expect(termOn('2026-12-17', [], FALL)!.label).toBe('Spring 2027');
    expect(termOn('2027-06-02', [], saved('Spring 2027', '2027-01-11', '2027-06-11'))!.forNew).not.toBe('Spring 2027');
  });
});

describe('the days a class meets', () => {
  const term = termOn('2026-10-12', [], FALL, BREAK)!;
  it('are its weekdays inside its term, with no no-class day', () => {
    expect(meetsOn(cls(), '2026-10-14', term, FALL)).toBe(true);
    expect(meetsOn(cls(), '2026-10-12', term, FALL)).toBe(false);
    expect(meetsOn(cls(), '2026-10-15', term, FALL)).toBe(false);
    expect(meetsOn(cls(), '2026-12-14', term, FALL)).toBe(false);
    expect(meetsOn(cls(), '2026-08-19', term, FALL)).toBe(false);
  });
  it('of a class from another term are that term’s', () => {
    expect(meetsOn(cls({ semester: 'Spring 2026' }), '2026-10-14', term, FALL)).toBe(false);
    expect(meetsOn(cls({ semester: 'Spring 2027' }), '2027-02-01', term, FALL)).toBe(true);
  });
  it('decide Today and the overlaps', () => {
    expect(meetingsOn([cls()], term, '2026-10-12')).toEqual([]);
    const on = (c: Pick<ChClass, 'days'>, d: string) => meetsOn({ ...cls(), ...c }, d, term, FALL);
    expect(conflictsOf([cls()], [practice('2026-10-12'), practice('2026-10-14')], weekDates('2026-10-12'), on).map((x) => x.date)).toEqual(['2026-10-14']);
  });
  it('a class whose last days are all in a break is not missing from the calendar', () => {
    const late = termOn('2026-12-01', [], FALL, [{ startsOn: '2026-12-01', endsOn: '2026-12-09', label: null }])!;
    expect(classesOffCalendar([cls()], new Set(), late, '2026-12-01')).toEqual([]);
    expect(classesOffCalendar([cls()], new Set(), term, '2026-10-12')).toEqual(['a']);
  });
});

describe('Today', () => {
  const today = (day: string, over: { breaks?: typeof BREAK; events?: ChTeamEvent[]; error?: boolean; classes?: ChClass[] } = {}) => {
    const term = termOn(day, [], FALL, over.breaks ?? [])!;
    return render(<TodayCard classes={over.classes ?? [cls()]} term={term} todayIso={day} week={week(day, over.events, over.error)} onOpen={() => {}} />).container;
  };
  it('in a break names it and the next class day', () => {
    today('2026-10-12', { breaks: BREAK });
    expect(screen.getByText('No classes today')).toBeTruthy();
    expect(screen.getByText('Fall break until Tuesday, Oct 13')).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Next: Wednesday, Oct 14' })).toBeTruthy();
  });
  it('before the term says when classes start, and lists none', () => {
    const el = today('2026-08-17');
    expect(screen.getByText('Classes start Aug 24')).toBeTruthy();
    expect(el.textContent).not.toMatch(/1 class/);
  });
  it('after the last day says classes are over', () => {
    const el = today('2026-12-14');
    expect(screen.getByText('Classes ended Dec 9')).toBeTruthy();
    expect(el.querySelectorAll('[data-ch-class-row]')).toHaveLength(0);
  });
  it('keeps today’s practice on a day with no class, and gives the next class day its own heading', () => {
    const el = today('2026-10-13', { events: [practice('2026-10-13'), practice('2026-10-14')] });
    const text = el.textContent!;
    expect(el.querySelectorAll('.ch-cl-tr')).toHaveLength(3);
    expect(text.indexOf('Practice')).toBeLessThan(text.indexOf('Next: Wednesday, Oct 14'));
  });
  it('each class says when it starts and when it ends', () => {
    expect(today('2026-10-14').querySelector('[data-ch-class-row]')!.textContent).toMatch(/9:05 AM to 9:55 AM/);
  });
  it('when the team’s events didn’t load, says so instead of leaving them out', () => {
    const el = today('2026-10-14', { error: true });
    expect(el.querySelector('[data-ch-code="CH-12207"]')!.textContent).toMatch(/practice and travel didn’t load/i);
    expect(screen.getByRole('button', { name: 'Try again' })).toBeTruthy();
    expect(el.querySelectorAll('[data-ch-class-row]')).toHaveLength(1);
  });
});

describe('the loader', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-10-12T16:00:00Z'));
  });
  afterEach(() => vi.useRealTimers());
  const load = (breaks: { data?: unknown; error?: unknown }, terms: { data?: unknown; error?: unknown } = { data: [] }) => {
    tables.current = { golf_team_settings: { data: null }, golf_player_classes: { data: PREVIEW_CLASS_ROWS }, golf_events: { data: [] }, golf_class_exceptions: breaks, golf_team_terms: terms } as never;
    return loadClasses({ playerId: 'p1', teamId: 't1' });
  };
  it('reads the coach’s no-class days with the term', async () => {
    const d = await load({ data: [{ id: 'b', starts_on: '2026-10-12', ends_on: '2026-10-13', label: 'Fall break' }] });
    expect(d.term.breaks).toEqual([{ id: 'b', startsOn: '2026-10-12', endsOn: '2026-10-13', label: 'Fall break' }]);
    expect(d.datesError).toBe(false);
  });
  it('says when the no-class days or the saved terms could not be read', async () => {
    expect((await load({ error: { message: 'boom', code: '500' } })).datesError).toBe(true);
    expect((await load({ data: [] }, { error: { message: 'boom', code: '500' } })).datesError).toBe(true);
  });
  it('a table that is not there yet is no dates, not a failure', async () => {
    expect((await load({ error: { message: 'none', code: '42P01' } }, { error: { message: 'none', code: '42P01' } })).datesError).toBe(false);
  });
});
