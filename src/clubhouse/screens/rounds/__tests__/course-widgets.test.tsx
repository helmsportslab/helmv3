// @vitest-environment jsdom
import { cleanup, fireEvent, render, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ChCourseHistory } from '../../../data/course-page-shape';
import { PREVIEW_COURSE_HISTORY } from '../../../preview/fixtures-course-history';
import { CourseNext } from '../CourseNext';
import { CoursePage } from '../CoursePage';
import { laneRows } from '../RoundMarks';
import { greenMisses } from '../round-insights';

vi.mock('next/navigation', async (real) => ({ ...(await real<object>()), useRouter: () => ({ refresh: vi.fn(), push: vi.fn(), replace: vi.fn(), prefetch: vi.fn() }) }));
afterEach(cleanup);

const h: ChCourseHistory = {
  ...PREVIEW_COURSE_HISTORY,
  parts: { legs: [{ key: 'tee', here: -2, elsewhere: -1, rounds: 9, early: false, tone: 'is-loss' }, { key: 'approach', here: 0.2, elsewhere: 0.1, rounds: 9, early: false, tone: '' }], missing: [{ key: 'putting', needs: 5 }], here: 9, elsewhere: 12, worst: 'tee', best: null },
  costs: { holes: [{ n: 7, par: 4, yards: 410, avg: 0.9, plays: 6, why: 'Green hit 1 of 6, against 58% on the other par 4s.' }], total: 0.9, rest: { holes: 17, total: 1.2 }, early: null },
};
const draw = (playerId: string | null = null) => render(<CoursePage history={h} playerName={playerId ? 'Lena Park' : null} playerId={playerId} initialHole={3} />);

describe('the course page’s widgets', () => {
  it('a costly hole chooses its hole everywhere', () => {
    const { getByRole } = draw();
    fireEvent.click(getByRole('button', { name: /^Hole 7 \+0\.9/ }));
    expect(getByRole('heading', { name: 'Hole 7' })).toBeTruthy();
    expect(getByRole('button', { name: /^Hole 7 \+0\.9/ }).getAttribute('aria-pressed')).toBe('true');
  });
  it('a coach’s statistics link is the player’s', () => {
    const { getByRole, getByText, rerender } = draw('p1');
    expect(getByRole('link', { name: 'Open statistics' }).getAttribute('href')).toBe('/golf/dashboard/stats?player=p1');
    expect(getByText('Off the tee costs 1.0 a round more here than at other courses.')).toBeTruthy();
    expect(getByText('Putting needs 5 tracked rounds on each side')).toBeTruthy();
    rerender(<CoursePage history={h} playerName={null} playerId={null} initialHole={3} />);
    expect(getByRole('link', { name: 'Open statistics' }).getAttribute('href')).toBe('/golf/dashboard/stats');
  });
  it('how a hole’s scores fell is drawn once, beside the row that chose it', () => {
    const { container, getByRole } = draw();
    expect(container.querySelector('.ch-hmap-d__mix')).not.toBeNull();
    fireEvent.click(getByRole('button', { name: /^Hole 7 \+0\.9/ }));
    expect(container.querySelector('.ch-hmap-d__mix')).toBeNull();
  });
  it('each score over time opens its round, and says it is the best', () => {
    const { getByRole } = draw();
    const best = h.scores!.rounds.find((r) => r.id === h.scores!.bestId)!;
    const card = getByRole('heading', { name: 'Scores here' }).closest('section')!;
    for (const a of within(card).getAllByRole('link')) expect(a.getAttribute('href')).toMatch(/^\/golf\/dashboard\/rounds\/./);
    expect(within(card).getByRole('link', { name: /the best here/ }).getAttribute('href')).toBe(`/golf/dashboard/rounds/${best.id}`);
  });
  it('the next event opens on Calendar and says how far off it is', () => {
    const { getByRole, rerender } = render(<CourseNext next={{ id: 'e1', title: 'Fall Invitational', date: '2026-10-12', end: '2026-10-13', days: 9 }} />);
    expect(getByRole('link').getAttribute('href')).toBe('/golf/dashboard/calendar?event=e1');
    expect(getByRole('link').textContent).toBe('Fall Invitational Next here, Oct 12 to Oct 13 In 9 days');
    rerender(<CourseNext next={{ id: 'e1', title: 'Fall Invitational', date: '2026-10-12', end: '2026-10-13', days: -1 }} />);
    expect(getByRole('link').textContent).toContain('On now');
  });
});

describe('a round’s marks', () => {
  it('stacks balls that would cover each other', () => {
    expect(laneRows([10, 12, 19, 21, 60])).toEqual([0, 1, 0, 1, 0]);
  });
  it('counts each missed green once by its recorded side, and the rest as having none', () => {
    const shot = (kind: string, miss: string | null) => ({ kind, miss }) as never;
    const hole = (n: number, par: number, gir: boolean | null, shots: never[]) => ({ n, par, gir, shots }) as never;
    const m = greenMisses([hole(1, 4, false, [shot('Tee', 'missed left'), shot('Approach', 'missed short right')]), hole(2, 3, false, [shot('Tee', 'missed long')]), hole(3, 4, false, [shot('Tee', 'missed left')]), hole(4, 4, true, [shot('Approach', 'missed left')])]);
    expect(m).toEqual({ at: { 'short right': 1, long: 1 }, other: 1, total: 3 });
  });
});
