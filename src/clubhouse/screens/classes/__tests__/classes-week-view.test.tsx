import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ChClass, ChTeamEvent, ChTerm } from '../../../data/classes-shape';
import { comingUp, daysAhead, tripClasses, tripsFrom, weekGrid } from '../../../data/classes-week';
import type { ChExam } from '../class-status-writes';
import { ExamsTile, LeftLine, NextUp, OpenTile, TripsTile, WeekTile } from '../ClassesWeek';

/** Classes' newer cards (P012): what each says, where each row opens, and what it does when its read fails or it has nothing. */

vi.mock('../../../lib/haptics', () => ({ haptic: vi.fn() }));
vi.mock('../../../lib/track', () => ({ chReport: vi.fn(), chTrail: vi.fn(), chTagSession: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }), usePathname: () => '/golf/dashboard/classes' }));
afterEach(cleanup);

const TERM: ChTerm = { label: 'Fall 2026', start: '2026-08-24', end: '2026-12-11', week: 11, weeks: 16, startsIn: null, progress: 0.65, forNew: 'Fall 2026' };
const WEEK = ['2026-11-02', '2026-11-03', '2026-11-04', '2026-11-05', '2026-11-06', '2026-11-07', '2026-11-08'];
const TODAY = '2026-11-02';
const STAT = { id: 's', code: 'STAT 201', name: 'Probability', instructor: null, days: ['M', 'W', 'F'], start: '09:00', end: '09:50', building: null, room: null, location: 'Hanes Hall 120', credits: null, semester: 'Fall 2026', color: null, notes: null, tone: 'green', createdAt: null } as unknown as ChClass;
const ev = (id: string, type: string, from: [string, number], to: [string, number]): ChTeamEvent => ({ id, title: id, type, startDate: from[0], startMin: from[1], endDate: to[0], endMin: to[1], allDay: false, where: null });
const grid = (events: ChTeamEvent[] = []) => weekGrid({ classes: [STAT], events, dates: WEEK, term: TERM });
const away = (list: ChTeamEvent[]) => tripClasses(tripsFrom(list, [], TODAY), [STAT], TERM, TODAY);
const plain = (el: Element) => el.textContent!.replace(/\s+/g, ' ').trim();

describe('Next up', () => {
  const shown = (minute: number, events: ChTeamEvent[] = []) => {
    const [next, ...then] = comingUp({ classes: [STAT], events, term: TERM, todayIso: TODAY, minute }, 3);
    const onOpen = vi.fn();
    render(<NextUp next={next!} then={then} todayIso={TODAY} minute={minute} onOpen={onOpen} />);
    return onOpen;
  };
  it('names the time, how long until it, and the room, and opens the class', async () => {
    const onOpen = shown(500);
    const lead = screen.getByRole('button', { name: /^Next up/ });
    expect(plain(lead)).toBe('Next up 9:00 AM in 40 min Probability STAT 201 Hanes Hall 120');
    await userEvent.click(lead);
    expect(onOpen).toHaveBeenCalledWith(STAT);
  });
  it('while it is on, counts down to its end; what follows has its day once', () => {
    shown(560, [ev('Range', 'practice', [TODAY, 840], [TODAY, 960])]);
    expect(plain(screen.getByRole('button', { name: /^On now, until/ }))).toMatch(/^On now, until 9:50 AM 30 min left/);
    const then = within(screen.getByRole('list', { name: 'After that' })).getAllByRole('listitem');
    expect(then.map(plain)).toEqual(['2:00 PM Range', 'Wed 9:00 AM Probability']);
    expect(within(then[0]!).getByRole('link').getAttribute('href')).toBe(`/golf/dashboard/calendar?date=${TODAY}&event=Range`);
  });
});

describe('Your week', () => {
  it('says the day and hours of each class before its name, and marks the one a practice meets', async () => {
    const onOpen = vi.fn();
    render(<WeekTile grid={grid([ev('Range', 'practice', [TODAY, 570], [TODAY, 700])])} todayIso={TODAY} minute={545} partial={false} onOpen={onOpen} />);
    expect(screen.getAllByRole('button').map(plain)).toEqual([
      expect.stringMatching(/^Monday 9:00–9:50 AM, overlaps a team event, STAT 201/),
      expect.stringMatching(/^Wednesday 9:00–9:50 AM, STAT 201/),
      expect.stringMatching(/^Friday 9:00–9:50 AM, STAT 201/),
    ]);
    expect(screen.getByText('2 h 30 min in class')).toBeTruthy();
    expect(screen.getByRole('link', { name: /^Range/ }).getAttribute('href')).toContain('event=Range');
    await userEvent.click(screen.getAllByRole('button')[0]!);
    expect(onOpen).toHaveBeenCalledWith(STAT);
  });
  it('says so when the team’s events are missing', () => {
    render(<WeekTile grid={grid()} todayIso={TODAY} minute={null} partial onOpen={() => {}} />);
    expect(screen.getByText('Some of the team’s events didn’t load, so they are missing here.')).toBeTruthy();
  });
});

describe('Golf during class', () => {
  const show = (events: ChTeamEvent[], error = false) => render(<TripsTile list={away(events)} term={TERM} error={error} covered={false} />);
  it('lists the trips that meet a class with each class and day, and only counts the ones that meet none', () => {
    show([ev('Cup', 'tournament', ['2026-11-12', 480], ['2026-11-13', 1020]), ev('Qualifier', 'qualifier', ['2026-11-17', 600], ['2026-11-17', 900])]);
    expect(screen.getByText('1 class meeting affected')).toBeTruthy();
    expect(screen.getAllByRole('link').map(plain)).toEqual([expect.stringMatching(/Cup Thu, Nov 12 to Fri 13 STAT 201 Fri$/)]);
    expect(screen.getByText('If you’re going, tell these professors early. Qualifier meets no class.')).toBeTruthy();
  });
  it('with nothing met, lists them all and asks for nothing', () => {
    show([ev('Qualifier', 'qualifier', ['2026-11-17', 600], ['2026-11-17', 900])]);
    expect(screen.getByText('No class meets')).toBeTruthy();
    expect(screen.queryByText(/tell these professors/)).toBeNull();
  });
  it('shows three and opens to the rest', async () => {
    show(['06', '13', '20', '27'].map((d) => ev(`Cup ${d}`, 'tournament', [`2026-11-${d}`, 480], [`2026-11-${d}`, 1020])));
    expect(screen.getAllByRole('link')).toHaveLength(3);
    await userEvent.click(screen.getByRole('button', { name: 'Show all 4' }));
    expect(screen.getAllByRole('link')).toHaveLength(4);
    expect(screen.getByRole('button', { name: 'Show fewer' }).getAttribute('aria-expanded')).toBe('true');
  });
  it('a failed read is never "no trips"', () => {
    show([], true);
    expect(document.querySelector('[data-ch-code="CH-12207"]')).not.toBeNull();
    expect(screen.queryByText('No trips or competition yet')).toBeNull();
    cleanup();
    show([]);
    expect(screen.getByText('No trips or competition yet')).toBeTruthy();
  });
});

describe('Exams', () => {
  const exam = (on: string): ChExam => ({ id: on, on, start: '18:00', end: '20:00', label: 'STAT 201' });
  const show = (exams: ChExam[], failed = false, ready = true) => {
    const fns = { onOpen: vi.fn(), onRetry: vi.fn(), onAdd: vi.fn() };
    render(<ExamsTile exams={exams} ready={ready} failed={failed} loading={false} classes={[STAT]} trips={tripsFrom([ev('Cup', 'tournament', ['2026-11-12', 480], ['2026-11-13', 1020])], [], TODAY)} term={TERM} todayIso={TODAY} {...fns} />);
    return fns;
  };
  it('counts down the ones to come, soonest first, and warns of one during a trip', () => {
    show([exam('2026-11-12'), exam('2026-11-03'), exam('2026-10-20')]);
    const rows = screen.getAllByRole('button', { name: /^\d+ days?/ }).map(plain);
    expect(rows).toEqual([expect.stringMatching(/^1 day STAT 201 Tue, Nov 3/), expect.stringMatching(/^10 days STAT 201 Thu, Nov 12.*During Cup$/)]);
  });
  it('Add exam names each class of the term and starts that class’s exam, with exams there or not', async () => {
    for (const list of [[], [exam('2026-11-03')]]) {
      const { onAdd, onOpen } = show(list);
      await userEvent.click(screen.getByRole('button', { name: 'Add exam' }));
      await userEvent.click(await screen.findByRole('menuitem', { name: /^STAT 201/ }));
      expect(onAdd).toHaveBeenCalledWith(STAT);
      expect(onOpen).not.toHaveBeenCalled();
      cleanup();
    }
  });
  it('before the read has answered it waits, and never says there are none', () => {
    show([], false, false);
    expect(screen.queryByText(/No exams added/)).toBeNull();
    expect(screen.queryByRole('button', { name: 'Add exam' })).toBeNull();
  });
  it('a failed read says so and tries again', async () => {
    const { onRetry } = show([], true);
    expect(screen.queryByText(/No exams added/)).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });
});

describe('Open time and what is left', () => {
  it('gives each of the next five weekdays its longest stretch and opens that day; a failed read gives none', () => {
    render(<OpenTile days={daysAhead({ classes: [STAT], events: [], term: TERM }, '2026-11-05')} todayIso="2026-11-05" minute={900} error={false} covered={false} />);
    expect(screen.getAllByRole('link').map((a) => [plain(a), a.getAttribute('href')])).toEqual([
      ['Today 4 h from 3:00 PM', '/golf/dashboard/calendar?date=2026-11-05'],
      ['Fri 9 h 10 min from 9:50 AM', '/golf/dashboard/calendar?date=2026-11-06'],
      ['Mon 9 h 10 min from 9:50 AM', '/golf/dashboard/calendar?date=2026-11-09'],
      ['Tue 12 h from 7:00 AM', '/golf/dashboard/calendar?date=2026-11-10'],
      ['Wed 9 h 10 min from 9:50 AM', '/golf/dashboard/calendar?date=2026-11-11'],
    ]);
    cleanup();
    render(<OpenTile days={grid().days} todayIso={TODAY} minute={0} error covered={false} />);
    expect(screen.queryAllByRole('link')).toHaveLength(0);
  });
  it('says when exams are missing from it', () => {
    render(<OpenTile days={grid().days} todayIso={TODAY} minute={0} error={false} covered={false} examsMissing />);
    expect(screen.getByText(/^Your exams didn’t load, so they aren’t counted\./)).toBeTruthy();
  });
  it('says the meetings left, and that a class is on', () => {
    const { container, rerender } = render(<LeftLine c={STAT} left={12} next={TODAY} todayIso={TODAY} minute={500} />);
    expect(plain(container)).toBe('12 meetings left Next today, 9:00 AM');
    rerender(<LeftLine c={STAT} left={12} next={TODAY} todayIso={TODAY} minute={560} />);
    expect(plain(container)).toBe('12 meetings left On now, until 9:50 AM');
    rerender(<LeftLine c={STAT} left={0} next={null} todayIso={TODAY} minute={560} />);
    expect(plain(container)).toBe('No meetings left this term');
  });
});
