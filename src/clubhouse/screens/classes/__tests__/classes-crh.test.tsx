import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ChClass, ChTerm, ChWeek } from '../../../data/classes-shape';
import { groupConflicts, conflictsOf, type ChTeamEvent } from '../../../data/classes-shape';
import { meetingsOn, OverlapsCardCrh, soonItems, TermCard, TodayCard } from '../ClassesCrh';

vi.mock('../../../lib/use-clock', () => ({ useChClock: () => '12' }));
afterEach(cleanup);

const TERM: ChTerm = { label: 'Fall 2026', forNew: 'Fall 2026', start: '2026-08-20', end: '2026-12-15', week: 11, weeks: 17, startsIn: null, progress: 0.612 };
const WEEK: ChWeek = { dates: ['2026-11-02', '2026-11-03', '2026-11-04', '2026-11-05', '2026-11-06', '2026-11-07', '2026-11-08'], events: [], error: false };
const cls = (id: string, over: Partial<ChClass> = {}): ChClass =>
  ({ id, code: 'BIOL 1010', name: 'Biology', days: ['M', 'W'], start: '09:05', end: '09:55', location: 'Science Hall', instructor: null, credits: 3, semester: 'Fall 2026', tone: 'mist', ...over }) as ChClass;

describe('meetingsOn', () => {
  it('renders two rows with the same code and start once, and sorts by start', () => {
    const list = meetingsOn([cls('a'), cls('b'), cls('c', { code: 'HIST 200', start: '08:00' })], TERM, '2026-11-02');
    expect(list.map((c) => c.id)).toEqual(['c', 'a']);
  });
});

describe('soonItems', () => {
  it('holds this week’s events and the term end, nothing else', () => {
    const week = { ...WEEK, events: [{ id: 'e', title: 'Fall Invitational', type: 'travel', startDate: '2026-11-06', startMin: 510, endDate: '2026-11-06', endMin: 1000, allDay: false, where: null }] };
    expect(soonItems(TERM, week, '2026-11-03').map((s) => s.what)).toEqual(['Fall Invitational', 'Term ends']);
    expect(soonItems(TERM, { ...WEEK, error: true }, '2026-11-03').map((s) => s.what)).toEqual(['Term ends']);
  });
});

describe('TermCard', () => {
  it('reads the week, weeks left and term end, with no finals', () => {
    const { container } = render(<TermCard term={TERM} classes={[cls('a')]} week={WEEK} todayIso="2026-11-03" overlaps={1} overlapsError={false} onOverlaps={() => {}} />);
    expect(screen.getByRole('heading', { level: 2 }).textContent).toBe('Fall 2026, Week 11 of 17');
    expect(screen.getByText('6 weeks left, term ends Dec 15')).toBeTruthy();
    expect(screen.getByText('1 overlap')).toBeTruthy();
    expect(container.textContent).not.toMatch(/finals|holiday/i);
  });
  it('totals the credits only when every class has them', () => {
    const card = (classes: ChClass[]) => render(<TermCard term={TERM} classes={classes} week={WEEK} todayIso="2026-11-03" overlaps={0} overlapsError={false} onOverlaps={() => {}} />);
    card([cls('a'), cls('b', { code: 'HIST 200' })]);
    expect(screen.getByText('6 credits')).toBeTruthy();
    cleanup();
    card([cls('a'), cls('b', { code: 'HIST 200', credits: null })]);
    expect(screen.queryByText(/credit/)).toBeNull();
  });
  it('hides the chip with no overlaps', () => {
    render(<TermCard term={TERM} classes={[cls('a')]} week={WEEK} todayIso="2026-11-03" overlaps={0} overlapsError={false} onOverlaps={() => {}} />);
    expect(screen.queryByText(/overlap/)).toBeNull();
  });
});

describe('Overlaps', () => {
  it('an overlap opens its event, and names each class it meets with its start', () => {
    const event: ChTeamEvent = { id: 'p', title: 'Range', type: 'practice', startDate: '2026-11-02', startMin: 540, endDate: '2026-11-02', endMin: 660, allDay: false, where: null };
    const classes = [cls('a'), cls('b', { code: 'HIST 200', start: '10:00', end: '10:50' })];
    render(<OverlapsCardCrh groups={groupConflicts(conflictsOf(classes, [event], WEEK.dates), classes)} error={false} when="next week" />);
    const link = screen.getByRole('link');
    expect(link.getAttribute('href')).toBe('/golf/dashboard/calendar?date=2026-11-02&event=p');
    expect(link.textContent!.replace(/\s+/g, ' ')).toMatch(/Range Mon, Nov 2, 9:00–11:00 AM Overlaps BIOL 1010 9:05 AM ?HIST 200 10:00 AM/);
    expect(document.querySelector('.ch-cl-chip')!.textContent).toBe('1 next week');
  });
});

describe('TodayCard', () => {
  it('names the next class day when today has none, with its ribbon', () => {
    const { container } = render(<TodayCard classes={[cls('a', { days: ['M'] })]} term={TERM} todayIso="2026-11-07" week={WEEK} onOpen={() => {}} />);
    expect(screen.getByText('No classes today')).toBeTruthy();
    expect(screen.getByText('Next: Monday, Nov 9')).toBeTruthy();
    expect(container.querySelector('.ch-cl-ribbon')).not.toBeNull();
  });
  it('a class day draws the day strip too (how many, when the first starts, where they fall from 7 to 5), then the rows, the time one node', () => {
    const { container } = render(<TodayCard classes={[cls('a')]} term={TERM} todayIso="2026-11-02" week={WEEK} onOpen={() => {}} />);
    const strip = container.querySelector('.ch-cl-today2')!;
    // L-071: the card's title says Today, so the strip's line is one caption, not a second header.
    expect(strip.querySelector('.ch-cl-today2__h b')).toBeNull();
    expect(strip.querySelector('.ch-cl-today2__h span')?.textContent).toMatch(/^1 class, first at /);
    // Today's own day on the ribbon, one block for the one class; it is not the "no classes" state.
    expect(strip.querySelectorAll('.ch-cl-ribbon > i')).toHaveLength(1);
    expect(strip.getAttribute('data-ch-code')).toBeNull();
    expect(container.textContent).not.toMatch(/No classes today/);
    expect(container.querySelectorAll('.ch-cl-tr__t b.ch-num')).toHaveLength(1);
  });
});

describe('CAL-C73 the day bar and the overlap rows say what is there', () => {
  const bar = (over: Partial<ChClass>[]) => {
    const { container } = render(<TodayCard classes={over.map((o, i) => cls(`c${i}`, { code: `C ${i}`, ...o }))} term={TERM} todayIso="2026-11-02" week={WEEK} onOpen={() => {}} />);
    return { ribbon: screen.getByRole('img', { name: /^Monday from/ }), axis: [...container.querySelectorAll('.ch-cl-ribbon__axis span')].map((x) => x.textContent!.trim()) };
  };
  it('a class at 6 PM is on the bar, whole, and the bar says it runs to the end of it', () => {
    const { ribbon, axis } = bar([{ start: '09:00', end: '10:00' }, { start: '18:00', end: '19:15' }]);
    expect(ribbon.getAttribute('aria-label')).toBe('Monday from 7 AM to 8 PM');
    expect(axis[0]).toBe('7 AM');
    expect(axis.at(-1)).toBe('8 PM');
    const late = ribbon.querySelectorAll('i')[1] as HTMLElement;
    expect(parseFloat(late.style.left)).toBeCloseTo((11 / 13) * 100, 3);
    expect(parseFloat(late.style.width)).toBeCloseTo((1.25 / 13) * 100, 3);
  });
  it('a class before 7 AM opens the bar early', () => {
    expect(bar([{ start: '06:15', end: '07:30' }]).ribbon.getAttribute('aria-label')).toBe('Monday from 6 AM to 5 PM');
  });
  it('an ordinary day keeps 7 AM to 5 PM', () => {
    expect(bar([{ start: '09:00', end: '10:00' }]).axis).toEqual(['7 AM', '10', '1 PM', '5 PM']);
  });
  it('an overlap wears its event’s own icon: a practice is a flag, travel is a bus', () => {
    const ev = (id: string, type: string): ChTeamEvent => ({ id, title: type, type, startDate: '2026-11-02', startMin: 540, endDate: '2026-11-02', endMin: 600, allDay: false, where: null });
    const classes = [cls('a')];
    const { container } = render(<OverlapsCardCrh groups={groupConflicts(conflictsOf(classes, [ev('p', 'practice'), ev('t', 'travel')], WEEK.dates), classes)} error={false} />);
    expect([...container.querySelectorAll('.ch-cl-ov__ic svg')].map((x) => x.getAttribute('class'))).toEqual([expect.stringContaining('lucide-flag'), expect.stringContaining('lucide-bus')]);
  });
});
