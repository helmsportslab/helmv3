import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { PI_DATA, PI_EMPTY, PI_SG_FAILED } from '../../../preview/fixtures-practice-insights';
import type { ChMyDrillCard } from '../../../data/practice-widgets-shape';
import { DrillBoard } from '../DrillBoard';
import { GroupBoard } from '../GroupBoard';
import { PracticeBoard } from '../InsightsWidgets';
import { MyScores, MyTime } from '../PlayerWidgets';
import type { ChGameMix } from '../../../data/practice-widgets-shape';
import { gameLine, HoursWidget, LastWidget, TimeWidget } from '../PracticeWidgets';

vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }), usePathname: () => '/' }));
afterEach(cleanup);

/** Practice's widgets: each has a figure, something it is read against and a page it opens, and says so when it can't. */
describe('a coach’s widgets', () => {
  it('the time opens Insights and the hours open week by week', () => {
    render(<TimeWidget data={PI_DATA} />);
    render(<HoursWidget data={PI_DATA} />);
    expect(screen.getByRole('link', { name: /Insights/ }).getAttribute('href')).toBe('/golf/dashboard/practice/insights?weeks=6');
    expect(screen.getByRole('link', { name: /Week by week/ }).getAttribute('href')).toBe('/golf/dashboard/practice/insights?view=hours&weeks=6');
  });
  it('strokes gained that didn’t load are said, and the minutes still stand', () => {
    const { container } = render(<TimeWidget data={{ ...PI_SG_FAILED, recent: { team: { status: 'failed' } } }} />);
    expect(container.textContent).toContain('Strokes gained didn’t load');
    expect(container.querySelectorAll('.ch-prw-game.is-time .ch-prw-game__r')).toHaveLength(4);
  });
  it('a team with no practice yet reads a sentence, not a chart of zeros', () => {
    const { container } = render(<TimeWidget data={PI_EMPTY} />);
    expect(container.querySelector('.ch-prw-game')).toBeNull();
    expect(container.textContent!.length).toBeGreaterThan(40);
  });
  it('the last practice opens its plan, and a failed read of its scores is said', () => {
    render(<LastWidget last={{ planId: 'p2', title: 'Wedges', day: '2026-12-08', minutes: 130, players: 9, ownWork: { done: 2, of: 9 }, scores: 'failed' }} />);
    expect(screen.getByRole('link', { name: /Wedges/ }).getAttribute('href')).toBe('/golf/dashboard/practice/plan/p2');
    expect(screen.getByText(/didn’t load/)).toBeTruthy();
    expect(screen.getByText(/2 of 9 done/)).toBeTruthy();
  });
  it('the board writes every cell’s minutes and opens each practice', () => {
    render(<PracticeBoard data={PI_DATA} weeks={4} />);
    const rows = within(screen.getByRole('table')).getAllByRole('row').slice(1);
    expect(rows.length).toBeGreaterThan(0);
    for (const r of rows) {
      expect(within(r).getByRole('link').getAttribute('href')).toMatch(/^\/golf\/dashboard\/practice\/plan\//);
      expect(within(r).getAllByRole('cell').map((c) => c.textContent)).toEqual(expect.arrayContaining([expect.stringMatching(/^\d+$/)]));
    }
  });
  it('a drill’s board rings each player’s best and says a missed day', () => {
    const { container } = render(<DrillBoard board={{ format: 'makes', attempts: 9, days: [{ planId: 'a', at: '', when: 'Dec 1', average: 5, players: 2 }, { planId: 'b', at: '', when: 'Dec 8', average: 6, players: 1 }], rows: [{ playerId: '1', name: 'Test One', scores: [4, 6], best: 6 }, { playerId: '2', name: 'Test Two', scores: [6, null], best: 6 }] }} />);
    expect([...container.querySelectorAll('.is-best')].map((e) => e.textContent)).toEqual(['6, their best', '6, their best']);
    expect(screen.getByText('No score')).toBeTruthy();
    expect(container.textContent).toContain('1.0 up on Dec 1. 1 player scored.');
  });
});

describe('the sentence above the bars is true', () => {
  const mix = (m: [number, number, number, number], rest: ChGameMix['rest'] = [], costly: number | null = null): ChGameMix => {
    const rows = (['tee', 'approach', 'around', 'putting'] as const).map((part, i) => ({ part, minutes: m[i]!, pct: 0, sg: null }));
    return { practices: 1, total: m.reduce((a, b) => a + b, 0) + rest.reduce((a, r) => a + r.minutes, 0), rows, rest, costly: costly == null ? null : rows[costly]! };
  };
  it('says "of the four parts" when the course had more, and names a tie whole', () => {
    expect(gameLine(mix([0, 0, 0, 30], [{ key: 'course', minutes: 120, pct: 80 }]))).toBe('Putting gets the most of the four parts, 30 min of 2 h 30.');
    expect(gameLine(mix([0, 50, 0, 50]))).toBe('Approach and putting get the most of the four parts, 50 min each.');
  });
  it('a part with no minutes had "no practice time" only when every block names a drill', () => {
    expect(gameLine(mix([0, 0, 0, 30], [], 0))).toContain('has had no practice time');
    expect(gameLine(mix([0, 0, 0, 30], [{ key: 'unassigned', minutes: 90, pct: 75 }], 0))).toContain('has had no drill set for it');
  });
});

describe('a player’s widgets', () => {
  const drill = (over: Partial<ChMyDrillCard> = {}): ChMyDrillCard => ({ drillId: 'd1', name: 'Gate putting', format: 'makes', attempts: 20, points: [{ planId: 'a', value: 18, at: '2026-12-01T20:00:00Z' }, { planId: 'b', value: 16, at: '2026-12-08T20:00:00Z' }], best: 18, times: 2, href: '/golf/dashboard/practice/plan/b', ...over });
  it('a score is read against the time before and the best, and opens the plan it was taken in', () => {
    render(<MyScores drills={[drill()]} />);
    const row = screen.getByRole('link', { name: /Gate putting/ });
    expect(row.getAttribute('href')).toBe('/golf/dashboard/practice/plan/b');
    expect(row.textContent).toContain('2 fewer than Dec 1');
    expect(row.textContent).toContain('16/20');
    expect(row.textContent).toContain('Best 18/20');
  });
  it('a plan they can’t open is not a link; a failed read is said; none yet says how to start', () => {
    render(<MyScores drills={[drill({ href: null })]} />);
    expect(screen.queryByRole('link')).toBeNull();
    cleanup();
    render(<MyScores drills="failed" />);
    expect(screen.getByText('Your scores didn’t load')).toBeTruthy();
    cleanup();
    render(<MyScores drills={[]} />);
    expect(screen.getByText(/enter yours at practice/)).toBeTruthy();
  });
  it('their time names no limit and no strokes gained', () => {
    const { container } = render(<MyTime time={{ weeks: [{ monday: '2026-11-30', done: 90, planned: 30, current: true }], practices: 1, total: 90, parts: [{ bucket: 'putting', minutes: 90 }] }} />);
    expect(container.textContent).not.toMatch(/limit|allowed|strokes gained/i);
    expect(container.textContent).toContain('1 h 30');
  });
});

describe('the groups side by side', () => {
  const scores = { planId: 'p', at: '2026-12-08T20:00:00Z', when: 'Tue, Dec 8', groups: [{ id: 'g1', name: 'Early' }, { id: 'g2', name: 'Late' }], rows: [{ drillId: 'd1', name: 'Gate putting', format: 'makes' as const, attempts: 20, averages: [16.4, 17], best: 1 }, { drillId: 'd2', name: 'Ladder', format: 'points' as const, attempts: null, averages: [25, null], best: null }] };
  it('says who led, opens each drill, and says a missing score', () => {
    render(<GroupBoard scores={scores} />);
    expect(screen.getByText('Late led 1 of 2 scored drills.')).toBeTruthy();
    expect(screen.getByRole('link', { name: /Gate putting/ }).getAttribute('href')).toBe('/golf/dashboard/practice/drills/d1');
    expect(screen.getByText('No score')).toBeTruthy();
    expect(screen.getByText(', ahead')).toBeTruthy();
  });
  it('a failed read is said, and no scores yet says how to start', () => {
    render(<GroupBoard scores="failed" />);
    expect(screen.getByText(/scores didn’t load/)).toBeTruthy();
    cleanup();
    render(<GroupBoard scores={null} />);
    expect(screen.getByText(/Score a drill at practice/)).toBeTruthy();
  });
});
