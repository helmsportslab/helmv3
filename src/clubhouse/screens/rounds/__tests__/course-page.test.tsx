// @vitest-environment jsdom
import { cleanup, fireEvent, render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { toCourseHistory, type ChCourseListRow } from '../../../data/course-page-shape';
import { CourseLoadFailed } from '../CourseLoadFailed';
import { CoursePage } from '../CoursePage';
import { labelMismatches } from '../../../__tests__/label-in-name';
import { PREVIEW_COURSE_HISTORY } from '../../../preview/fixtures-course-history';

const refresh = vi.hoisted(() => vi.fn());
vi.mock('next/navigation', async (real) => ({ ...(await real<object>()), useRouter: () => ({ refresh, push: vi.fn(), replace: vi.fn(), prefetch: vi.fn() }) }));

afterEach(() => {
  cleanup();
  refresh.mockClear();
});

const row = (id: string, total: number, date: string, over: Partial<ChCourseListRow> = {}): ChCourseListRow => ({
  id, course_id: '0b3c6a1e-1111-4222-8333-944455556666', course_name: 'Finley GC', course_city: null, course_state: null, tee_id: null, tees_played: 'Blue', round_date: date, round_type: null,
  holes_played: 18, total_score: total, score_to_par: total - 72, front_nine: 36, back_nine: total - 36, total_putts: 31, total_gir: null, total_gir_possible: null, total_fairways_hit: null, total_fairways: null, notes: null, ...over,
});

const history = () => {
  const res = toCourseHistory({
    rawKey: '0b3c6a1e-1111-4222-8333-944455556666',
    list: [row('a', 76, '2026-10-03', { notes: 'Commit on the 7 tee' }), row('b', 70, '2026-03-14')],
    holes: new Map(),
    library: { name: 'Finley', city: 'Chapel Hill', state: 'NC' },
    coachNote: null,
    window: 'all',
    seasonStart: '2026-08-01',
    who: null,
  });
  if (res.kind !== 'ok') throw new Error('fixture');
  return res.data;
};

describe('CoursePage (P-7 4.2)', () => {
  it('has the one h1, the figures linking to their rounds and the start button for the player', () => {
    const { getAllByRole, getByRole, container } = render(<CoursePage history={history()} playerName={null} playerId={null} initialHole={null} />);
    expect(getAllByRole('heading', { level: 1 }).map((h) => h.textContent)).toEqual(['Finley']);
    // The green masthead (design A, 31 Dec 2026): the kicker's count is the line under the name.
    expect(container.querySelector('.ch-rf__sub')!.textContent).toBe('Chapel Hill, NC, 2 rounds');
    expect(getByRole('link', { name: /^Best\D*70\D*Mar 14, −2/ }).getAttribute('href')).toBe('/golf/dashboard/rounds/b');
    expect(getByRole('link', { name: 'Start a round here' }).getAttribute('href')).toBe('/golf/dashboard/rounds/new?course=0b3c6a1e-1111-4222-8333-944455556666');
    expect(getByRole('heading', { name: 'Last time here' })).toBeTruthy();
    expect(container.textContent).toContain('Commit on the 7 tee');
  });

  it('a coach sees the player named and no start button', () => {
    const { queryByRole, getByRole } = render(<CoursePage history={history()} playerName="Lena" playerId="p1" initialHole={null} />);
    expect(queryByRole('link', { name: 'Start a round here' })).toBeNull();
    expect(getByRole('heading', { name: 'Lena’s rounds here' })).toBeTruthy();
  });

  it('titles the page with the whole name and says the first one in the cards', () => {
    const { getByRole } = render(<CoursePage history={history()} playerName="Lena Park" playerId="p1" initialHole={null} />);
    expect(getByRole('heading', { level: 1 }).textContent).toBe('Lena Park');
    expect(getByRole('link', { name: 'Message Lena Park' })).toBeTruthy();
    expect(getByRole('heading', { name: 'Lena’s rounds here' })).toBeTruthy();
  });

  it('a name that didn’t load is said whole, never cut to its first word', () => {
    const { getByRole, container } = render(<CoursePage history={history()} playerName={null} playerId="p1" initialHole={null} />);
    expect(getByRole('heading', { name: 'This player’s rounds here' })).toBeTruthy();
    expect(container.textContent).not.toMatch(/This’s|for This(?! player)/);
  });

  it('never says a practice round is left out of an average that counts it', () => {
    const h = history();
    h.rounds = h.rounds.map((r) => ({ ...r, type: 'practice' as const, countable: true }));
    const { container, rerender } = render(<CoursePage history={h} playerName={null} playerId={null} initialHole={null} />);
    expect(container.textContent).toContain('Practice');
    expect(container.textContent).not.toMatch(/Not in average|Not counted/);
    rerender(<CoursePage history={{ ...h, rounds: h.rounds.map((r) => ({ ...r, countable: false })) }} playerName={null} playerId={null} initialHole={null} />);
    expect(container.textContent).toContain('Not counted');
  });

  it('every link is spoken with the words it shows (axe label-content-name-mismatch)', () => {
    for (const who of [null, 'Lena']) {
      const { container, unmount } = render(<CoursePage history={PREVIEW_COURSE_HISTORY} playerName={who} playerId={who && 'p1'} initialHole={null} />);
      expect(container.querySelectorAll('a.ch-rf__fig').length).toBeGreaterThan(0);
      expect(container.querySelectorAll('.ch-hmap-d__pill').length).toBeGreaterThan(0);
      // The hole tiles are radios that show a figure for a value, which axe leaves to a person; no link may differ.
      expect(labelMismatches(container).filter((m) => m.startsWith('link'))).toEqual([]);
      unmount();
    }
  });

  // I-20 (W53): the notice said "Try again." with nothing to press.
  it('holes that did not load say so with a Try again that reads the page again', () => {
    const { getByRole, container } = render(<CoursePage history={{ ...PREVIEW_COURSE_HISTORY, holesError: true, holes: [] }} playerName={null} playerId={null} initialHole={null} />);
    expect(container.querySelector('[data-ch-code="CH-11333"]')).toBeTruthy();
    fireEvent.click(getByRole('button', { name: 'Try again' }));
    expect(refresh).toHaveBeenCalled();
  });

  // I-19 (W47): the failed page had neither a title nor a way back on a desktop.
  it('a failed page keeps its title and its way back, and Try again reads it again', () => {
    const { getByRole, getAllByRole, container } = render(<CourseLoadFailed />);
    expect(getByRole('heading', { level: 1 }).textContent).toBe('Course history');
    expect(getAllByRole('link', { name: /Rounds$/ })[0]!.getAttribute('href')).toBe('/golf/dashboard/rounds');
    expect(container.querySelector('[data-ch-code="CH-11421"]')).toBeTruthy();
    fireEvent.click(getByRole('button', { name: 'Try again' }));
    expect(refresh).toHaveBeenCalled();
  });

  it('a history that did not load names the coach’s player, never "your history"', () => {
    const { getByRole, container } = render(<CourseLoadFailed coach playerId="p-1" playerName="Sam Example" courseName="Finley GC" />);
    expect(getByRole('heading', { level: 1 }).textContent).toBe('Sam Example');
    expect(container.textContent).toContain('Finley GC');
    expect(container.textContent).toContain('Sam’s history here didn’t load');
    expect(container.textContent).not.toMatch(/Your history/);
    expect(getByRole('link', { name: 'Message Sam Example' }).getAttribute('href')).toMatch(/messages/);
  });

  it('holes that did not load are said of the coach’s player too', () => {
    const history = { ...PREVIEW_COURSE_HISTORY, holes: [], holesError: true };
    const { container } = render(<CoursePage history={history} playerName="Sam Example" playerId="p-1" initialHole={null} />);
    expect(container.textContent).toContain('The rest of Sam’s history here is still right.');
  });

  it('a hole the course does not have opens its first hole instead', () => {
    const { getByRole } = render(<CoursePage history={{ ...PREVIEW_COURSE_HISTORY, holes: PREVIEW_COURSE_HISTORY.holes.slice(0, 9) }} playerName={null} playerId={null} initialHole={14} />);
    expect(getByRole('heading', { name: 'Hole 1' })).toBeTruthy();
    expect(getByRole('radio', { name: /^Hole 1,/ }).getAttribute('aria-checked')).toBe('true');
  });
});
