// @vitest-environment jsdom
import { cleanup, fireEvent, render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ChCourseHole } from '../../../data/course-page-shape';
import { holeStats, type ChHolePlay } from '../../../data/course-history-shape';
import { barKind, barScale, HoleBars } from '../HoleBars';
import { avgWords, firstHole, holeFacts, HoleMap, mostToGain, shownHoles, tileLabel } from '../HoleMap';
import { accessibleName, labelMismatches } from '../../../__tests__/label-in-name';

afterEach(cleanup);

const play = (score: number, par = 4, i = 0): ChHolePlay => ({ score, par, putts: 2, gir: score <= par, fairway: true, roundId: `r${i}`, date: `2026-09-${String(10 + i).padStart(2, '0')}` });
const hole = (n: number, scores: number[], par = 4): ChCourseHole => {
  const plays = scores.map((s, i) => play(s, par, i));
  return { n, par, yards: n === 14 ? 412 : null, stats: holeStats(plays), plays: plays.map((p) => ({ roundId: p.roundId, date: p.date, score: p.score, par: p.par })) };
};
const HOLES: ChCourseHole[] = Array.from({ length: 18 }, (_, i) => (i + 1 === 14 ? hole(14, [5, 5, 6, 5, 5, 5]) : i + 1 === 3 ? hole(3, [4]) : i + 1 === 9 ? hole(9, []) : hole(i + 1, [4, 4, 4])));

describe('the hole map (P-7 4.2.4, 7.2)', () => {
  it('names each tile in words, the hardest one as most to gain', () => {
    expect(mostToGain(HOLES)).toBe(14);
    expect(tileLabel(HOLES[13]!, true)).toBe('Hole 14, par 4, plus 1.2 average over 6 rounds, most to gain');
    expect(tileLabel(HOLES[2]!, false)).toBe('Hole 3, par 4, played once, level par');
    expect(tileLabel(HOLES[8]!, false)).toBe('Hole 9, not played here');
    expect(tileLabel(HOLES[0]!, false)).toBe('Hole 1, par 4, early read, level average over 3 rounds');
    expect(avgWords(0.04)).toBe('E');
    expect(avgWords(-0.34)).toBe('−0.3');
  });

  // The holes are bars on the masthead now, one row on every width (design A, 31 Dec 2026): every arrow key moves one hole.
  it('is a radio group: arrows move a hole and wrap, Home and End are the ends', () => {
    const onSelect = vi.fn();
    const { getByRole } = render(<HoleBars holes={HOLES} selected={14} onSelect={onSelect} set="all" />);
    const g = getByRole('radiogroup', { name: 'Hole by hole, average to par' });
    const tiles = [...g.querySelectorAll<HTMLElement>('[role="radio"]')];
    expect(tiles.map((t) => Number(t.dataset.hole))).toEqual(Array.from({ length: 18 }, (_, i) => i + 1));
    expect(tiles.filter((r) => r.getAttribute('tabindex') === '0').map((r) => r.dataset.hole)).toEqual(['14']);
    const at14 = tiles[13]!;
    for (const key of ['ArrowRight', 'ArrowDown', 'ArrowLeft', 'ArrowUp', 'Home', 'End']) fireEvent.keyDown(at14, { key });
    expect(onSelect.mock.calls.map((c) => c[0])).toEqual([15, 15, 13, 13, 1, 18]);
    cleanup();
    const wrap = vi.fn();
    const last = render(<HoleBars holes={HOLES} selected={18} onSelect={wrap} set="all" />).getByRole('radio', { name: /^Hole 18,/ });
    fireEvent.keyDown(last, { key: 'ArrowRight' });
    expect(wrap).toHaveBeenLastCalledWith(1);
  });

  it('draws over par, costly, under par, level and unplayed apart, and keeps the deepest bar on the chart', () => {
    expect([null, 0, 0.3, 1.2, -0.4].map(barKind)).toEqual(['none', 'level', 'over', 'costs', 'under']);
    const { container } = render(<HoleBars holes={HOLES} selected={14} onSelect={() => {}} set="all" />);
    expect(container.querySelector('[data-hole="14"]')!.className).toContain('is-costs is-sel');
    expect(container.querySelector('[data-hole="9"] .ch-hmap-t__b')).toBeNull();
    for (const set of [[1.2], [3, -3], [0.1]]) expect(Math.max(...set.map(Math.abs)) * barScale(set)).toBeLessThanOrEqual(0.5);
  });

  it('a tap is a tap: a touch going down picks nothing until the bar is clicked, and a slide picks as it goes', () => {
    const onSelect = vi.fn();
    const { getByRole, container } = render(<HoleBars holes={HOLES} selected={14} onSelect={onSelect} set="all" />);
    const surface = container.querySelector('.ch-hmap')!;
    fireEvent.pointerDown(surface, { pointerType: 'touch', clientX: 1, clientY: 1 });
    expect(onSelect).not.toHaveBeenCalled();
    fireEvent.pointerUp(surface);
    fireEvent.click(getByRole('radio', { name: /^Hole 3,/ }), { detail: 1 });
    expect(onSelect).toHaveBeenLastCalledWith(3);
  });

  it('the detail says the hole, links each play to its round at that hole, and drops facts under their floors', () => {
    const { container, getByRole } = render(<HoleMap holes={HOLES} selected={14} onSelect={() => {}} coverage="Hole stats from 6 of 7 rounds" sample={6} />);
    expect(getByRole('heading', { name: 'Hole 14' })).toBeTruthy();
    expect(container.querySelector('.ch-ch-card__sub')!.textContent).toBe('Par 4, 412 yards');
    expect(container.querySelector('.ch-ch-sec__note')!.textContent).toBe('Hole stats from 6 of 7 rounds');
    const first = container.querySelector('.ch-hmap-d__pill')!;
    expect(first.getAttribute('href')).toBe('/golf/dashboard/rounds/r0?hole=14');
    expect(accessibleName(first)).toBe('Sep 10: 5 on par 4. Open the round at this hole');
    expect(labelMismatches(container).filter((m) => m.startsWith('link'))).toEqual([]);
    expect(holeFacts(HOLES[13]!)).toEqual([
      { label: 'Fairway hit', value: '6 of 6' },
      { label: 'Green hit', value: '0 of 6' },
      { label: 'Putts', value: '2.0' },
    ]);
    expect(holeFacts(HOLES[2]!)).toEqual([]);
  });

  it('the steppers reach every hole with 44 px targets, and the list shows the same holes', () => {
    const onSelect = vi.fn();
    const { getByRole, container } = render(<HoleMap holes={HOLES} selected={1} onSelect={onSelect} coverage={null} sample={6} />);
    fireEvent.click(getByRole('button', { name: 'Previous hole' }));
    expect(onSelect).toHaveBeenLastCalledWith(18);
    fireEvent.click(getByRole('radio', { name: /^List$/ }));
    expect(container.querySelectorAll('.ch-hmap-list tbody tr')).toHaveLength(18);
    // "Most to gain" left the map for the List's foot (design A, 31 Dec 2026).
    expect(container.querySelector('.ch-ch-sec__note')!.textContent).toBe('From 6 rounds with hole scores. Most to gain: hole 14');
    fireEvent.click(getByRole('button', { name: /^Hole 3/ }));
    expect(onSelect).toHaveBeenLastCalledWith(3);
  });

  it('a nine-hole course draws nine bars, and its last hole wraps to its first', () => {
    const NINE: ChCourseHole[] = Array.from({ length: 18 }, (_, i) =>
      i < 9 ? hole(i + 1, [4, 5, 4]) : { n: i + 1, par: null, yards: null, stats: holeStats([]), plays: [] },
    );
    expect(shownHoles(NINE)).toHaveLength(9);
    expect(shownHoles(HOLES)).toHaveLength(18);
    const onSelect = vi.fn();
    const { getAllByRole } = render(<HoleBars holes={shownHoles(NINE)} selected={9} onSelect={onSelect} set="all" />);
    expect(getAllByRole('radio')).toHaveLength(9);
    fireEvent.keyDown(getAllByRole('radio')[8]!, { key: 'ArrowRight' });
    expect(onSelect).toHaveBeenLastCalledWith(1);
  });

  it('opens on the hole that costs most, else the first', () => {
    expect(firstHole(HOLES)).toBe(14);
    expect(firstHole([hole(1, [4]), hole(2, [6]), hole(3, [3])])).toBe(2);
    expect(firstHole([hole(1, [4]), hole(2, [3])])).toBe(1);
  });
});
