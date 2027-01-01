// @vitest-environment jsdom
import { cleanup, fireEvent, render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { arcValueText, CourseArc } from '../CourseArc';
import { HowItPlays } from '../HowItPlays';
import { toCourseHistory, type ChCourseListRow } from '../../../data/course-page-shape';
import type { ChPlayHole } from '../../../data/stats-extra';

afterEach(cleanup);

const mean = Array.from({ length: 18 }, (_, i) => (i + 1) * 0.1);

describe('the average arc (P-7 4.2.6)', () => {
  it('is a slider synced with the map, says the average and, with it on, the best', () => {
    const onSelect = vi.fn();
    const { getByRole } = render(<CourseArc arc={{ mean, sd: null, rounds: 3 }} lines={{ best: { cum: mean.map(() => 0), score: 70 }, last: null }} selected={14} onSelect={onSelect} />);
    const s = getByRole('slider', { name: 'Average running score to par' });
    expect(s.getAttribute('aria-valuetext')).toBe('Hole 14, average plus 1.4 through 14');
    // Best and Last are one choice with Average now, never both at once (design A, 31 Dec 2026).
    fireEvent.click(getByRole('radio', { name: 'Best, 70' }));
    expect(getByRole('radio', { name: 'Best, 70' }).getAttribute('aria-checked')).toBe('true');
    expect(s.getAttribute('aria-valuetext')).toBe('Hole 14, average plus 1.4 through 14, best here level through 14');
    fireEvent.keyDown(s, { key: 'PageDown' });
    expect(onSelect).toHaveBeenCalledWith(11);
    expect(arcValueText(3, -0.32, null)).toBe('Hole 3, average minus 0.3 through 3');
  });

  it('draws the spread only from five rounds and says so', () => {
    const { container, rerender } = render(<CourseArc arc={{ mean, sd: null, rounds: 3 }} lines={{ best: null, last: null }} selected={1} onSelect={() => {}} />);
    expect(container.querySelector('.ch-carc__band')).toBeNull();
    expect(container.textContent).toContain('Spread shows from 5 rounds.');
    rerender(<CourseArc arc={{ mean, sd: mean.map(() => 1), rounds: 5 }} lines={{ best: null, last: null }} selected={1} onSelect={() => {}} />);
    expect(container.querySelector('.ch-carc__band')).not.toBeNull();
    expect(container.querySelector('[role="radiogroup"]')).toBeNull();
  });
});

describe('the average arc tells the truth (stats and charts audit 2026-11-15)', () => {
  it('draws straight segments hole to hole, never a curve between holes (CH-15)', () => {
    const { container } = render(<CourseArc arc={{ mean: mean.map((m, i) => (i % 3 ? m : -m)), sd: null, rounds: 3 }} lines={{ best: null, last: null }} selected={1} onSelect={() => {}} />);
    const d = container.querySelector('.ch-carc__mean')!.getAttribute('d')!;
    expect(d).toMatch(/^M/);
    expect(d).not.toMatch(/C/);
    expect(d.match(/L/g)).toHaveLength(17);
  });

  // The levels beside the chart gave way to Par and where the line ends (design A, 31 Dec 2026).
  it('names par and where the average ends', () => {
    const { container } = render(<CourseArc arc={{ mean, sd: null, rounds: 3 }} lines={{ best: null, last: null }} selected={1} onSelect={() => {}} />);
    expect([...container.querySelectorAll('.ch-carc__lab')].map((t) => t.textContent)).toEqual(['Par', '+1.8']);
  });
});

describe('how it plays (P-7 4.2.5)', () => {
  let seq = 0;
  const row = (total: number, over: Partial<ChCourseListRow> = {}): ChCourseListRow => ({
    id: `r${seq++}`, course_id: null, course_name: 'Finley', course_city: null, course_state: null, tee_id: null, tees_played: null, round_date: `2026-09-${String(10 + seq).padStart(2, '0')}`,
    round_type: 'practice', holes_played: 18, total_score: total, score_to_par: total - 72, front_nine: 36, back_nine: total - 36, total_putts: null, total_gir: null, total_gir_possible: null, total_fairways_hit: null, total_fairways: null, notes: null, ...over,
  });
  const card = (extra: number): ChPlayHole[] => Array.from({ length: 18 }, (_, i) => ({ n: i + 1, par: 4, score: 4 + (i >= 12 && i < 12 + extra ? 1 : 0), putts: null, gir: null, fairway: null }));

  it('says the course plays harder past its noise, with the rows past their floors', () => {
    // Six rounds here (a stretch needs five), costly on 13 to 15 every time.
    const here = [row(76), row(76), row(77), row(76), row(75), row(76)];
    const away = [row(72, { course_name: 'Marsh' }), row(72, { course_name: 'Marsh' }), row(71, { course_name: 'Marsh' }), row(73, { course_name: 'Marsh' })];
    const holes = new Map(here.map((r) => [r.id, card(r.total_score! - 72)] as const));
    const res = toCourseHistory({ rawKey: 'n-finley', list: [...here, ...away], holes, library: null, coachNote: null, window: 'all', seasonStart: '2026-08-01', who: null });
    const h = res.kind === 'ok' ? res.data.howItPlays : null!;
    expect(h.sentence).toBe('Finley plays 4.0 shots harder for you than your other courses.');
    expect(h.sample).toBe('+4.0 here · E elsewhere · 6 rounds here, 4 elsewhere');
    // Against the player's own usual, the level opening holes are a best stretch too.
    expect(h.rows.map((r) => r.label)).toEqual(['Front nine', 'Back nine', 'Par 4s', 'Most to gain', 'Best stretch']);
    expect(h.rows.find((r) => r.label === 'Best stretch')).toMatchObject({ value: 'Holes 1 to 3 · 0.7 a round under your usual', hole: 1 });
    expect(h.rows.find((r) => r.label === 'Most to gain')).toMatchObject({ value: 'Holes 13 to 15 · 2.3 a round over your usual', hole: 13 });
  });

  it('a stretch row picks its hole; the coach reads the player', () => {
    const onHole = vi.fn();
    const { getByRole } = render(<HowItPlays who="Lena" onHole={onHole} data={{ sentence: 'Needs 3 rounds here to compare.', sample: null, rows: [{ label: 'Most to gain', value: 'Holes 13 to 15 · +2.1 a round', hole: 13 }] }} />);
    expect(getByRole('heading', { name: 'How it plays for Lena' })).toBeTruthy();
    fireEvent.click(getByRole('button', { name: /Most to gain/ }));
    expect(onHole).toHaveBeenCalledWith(13);
  });

  it('draws no card when nothing passes a floor (design A, 31 Dec 2026)', () => {
    const { container } = render(<HowItPlays who={null} onHole={() => {}} data={{ sentence: 'Needs 3 rounds here to compare.', sample: null, rows: [] }} />);
    expect(container.innerHTML).toBe('');
  });
});
