// @vitest-environment jsdom
import { cleanup, render } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { MONTH_SPARK_MIN_SPAN, MonthSpark, monthSparkBars, ParChart, parBars, type ChParBar } from '../parts';
import { seasonFrom, toLibraryRound, type ChLibraryRound, type ChRoundListRow } from '../../../data/rounds-shape';

afterEach(cleanup);

const row = (id: string, putts: number | null, extra: Partial<ChRoundListRow> = {}): ChRoundListRow => ({
  id,
  course_name: 'C',
  tees_played: null,
  round_date: '2026-09-10',
  round_type: 'qualifier',
  total_score: 74,
  score_to_par: 2,
  front_nine: 37,
  back_nine: 37,
  holes_played: 18,
  total_putts: putts,
  total_gir: null,
  total_gir_possible: null,
  total_fairways_hit: null,
  total_fairways: null,
  ...extra,
});

/** Stats visuals Q1 and 7.2: the Rounds library draws scores better-is-up, with the real values kept on the ticks. */
describe('the season chart reads better as up', () => {
  const r = (id: string, date: string, toPar: number, counted = true): ChParBar => ({ id, date, score: 72 + toPar, toPar, type: 'practice', holes: 18, counted });
  const rounds = [r('a', '2026-08-02', -2), r('b', '2026-08-09', 3), r('c', '2026-08-16', 0, false)];
  const css = readFileSync(join(__dirname, '../../../styles/rounds.css'), 'utf8');
  const rule = (selector: string) => css.slice(css.indexOf(`\n${selector} {`)).split('}')[0]!;

  it('a round under par rises from the par line and one over hangs below it, a stroke as long either way', () => {
    const { container } = render(<ParChart bars={rounds} avg={0.3} />);
    const bars = [...container.querySelectorAll<HTMLElement>('.ch-rd-par__s')];
    expect(bars.map((b) => b.className)).toEqual(['ch-rd-par__s is-under', 'ch-rd-par__s is-over', 'ch-rd-par__s is-even is-out is-cut']);
    expect(bars.map((b) => b.style.getPropertyValue('--ch-rd-v'))).toEqual(['2', '3', '0']);
    // The room above par is the best round's, the room below the worst's, on one scale.
    const chart = container.querySelector<HTMLElement>('.ch-rd-par')!;
    expect(['--ch-rd-under-w', '--ch-rd-over-w', '--ch-rd-span-w'].map((v) => chart.style.getPropertyValue(v))).toEqual(['2', '3', '5']);
    expect(rule('.is-under > .ch-rd-par__b')).toMatch(/bottom:/);
    expect(rule('.is-over > .ch-rd-par__b')).toMatch(/top:/);
  });

  it('every bar carries its own score, and the picture says each one against par in words', () => {
    const { container } = render(<ParChart bars={rounds} avg={0.3} />);
    expect([...container.querySelectorAll('.ch-rd-par__n b')].map((n) => n.textContent)).toEqual(['70', '75', '72']);
    expect(container.querySelector('[role="img"]')!.getAttribute('aria-label')).toBe(
      'Every round this season against par, oldest to newest: Aug 2 70, two under; Aug 9 75, three over; Aug 16 72, even par, not counted. Average +0.3',
    );
  });

  it('with two rounds or fewer the line waits with a dot for each to come, and draws no average', () => {
    const { container, rerender } = render(<ParChart bars={rounds.slice(0, 2)} avg={0.5} />);
    expect(container.querySelectorAll('.ch-rd-par__s.is-dot')).toHaveLength(7);
    expect(container.querySelectorAll('.ch-rd-par__s.is-next')).toHaveLength(1);
    expect(container.querySelector('.is-avg')).toBeNull();
    expect([...container.querySelectorAll('.ch-rd-par__n em')].map((d) => d.textContent)).toEqual(['Aug 2', 'Aug 9']);
    rerender(<ParChart bars={[]} avg={null} slots={18} />);
    expect(container.querySelectorAll('.ch-rd-par__s.is-dot')).toHaveLength(18);
    expect(container.querySelector('[role="img"]')!.getAttribute('aria-label')).toBe('Every round against par: no rounds yet');
  });

  it('takes the season’s rounds only, oldest first, leaving out one with no score to par', () => {
    const list = [row('new', 30), row('nopar', 30, { score_to_par: null, total_score: null, front_nine: null, back_nine: null }), row('nine', 15, { holes_played: 9, total_score: 38, front_nine: 38, back_nine: null }), row('july', 30, { round_date: '2026-07-20' })]
      .map(toLibraryRound)
      .filter((x): x is ChLibraryRound => !!x);
    const season = seasonFrom(list, '2026-08-01');
    expect(parBars(list, season).map((b) => [b.id, b.counted])).toEqual([
      ['nine', false],
      ['new', true],
    ]);
  });
});

describe('the month spark reads better as up', () => {
  const lib = (id: string, toPar: number): ChLibraryRound => ({ id, date: '2026-09-01', course: 'C', tee: null, teeColor: null, type: null, holes: 18, score: 72 + toPar, toPar, out: null, inn: null, fairways: null, greens: null, putts: null, countable: true });

  it('runs each bar from the par line, under par up and over par down, oldest first (CH-09)', () => {
    // Newest first, as the library lists them.
    const { container } = render(<MonthSpark rounds={[lib('c', 4), lib('b', -1), lib('a', 1)]} />);
    const zero = parseFloat((container.querySelector('b') as HTMLElement).style.top);
    const bars = [...container.querySelectorAll('i')].map((i) => ({ top: parseFloat((i as HTMLElement).style.top), h: parseFloat((i as HTMLElement).style.height) }));
    // +1, −1, +4: the over-par bars start at par and hang below it, the under-par bar ends at par from above.
    expect(bars[0]!.top).toBeCloseTo(zero, 5);
    expect(bars[1]!.top + bars[1]!.h).toBeCloseTo(zero, 5);
    expect(bars[2]!.top).toBeCloseTo(zero, 5);
    // Lengths are the strokes from par on one scale: +4 is four times +1 and −1.
    expect(bars[2]!.h / bars[0]!.h).toBeCloseTo(4, 1);
    expect(bars[1]!.h).toBeCloseTo(bars[0]!.h, 1);
    expect(container.querySelectorAll('i.is-under')).toHaveLength(1);
  });

  it('a +1 and a +2 month draw a stroke apart on a range at least ten strokes wide, not as 100% and 24% (CH-09)', () => {
    const { bars } = monthSparkBars([1, 2]);
    expect(bars[1]!.height - bars[0]!.height).toBeLessThanOrEqual(100 / MONTH_SPARK_MIN_SPAN + 0.1);
    expect(bars[1]!.height / bars[0]!.height).toBeCloseTo(2, 1);
  });
});

describe('putts on the Rounds library read as Stats counts them', () => {
  it('a round written 0 putts has none recorded, and the season mean leaves it out', () => {
    const list = [row('a', 30), row('b', 0), row('c', 32)].map((x) => toLibraryRound(x)!);
    expect(list.map((x) => x.putts)).toEqual([30, null, 32]);
    expect(seasonFrom(list, '2026-08-01').putts).toBe(31);
  });
});
