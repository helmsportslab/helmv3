// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { cleanup, fireEvent, render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ChReviewHole } from '../../../data/round-review-shape';
import { ScoreFlow } from '../RoundZones';

afterEach(cleanup);

const css = readFileSync(join(process.cwd(), 'src/clubhouse/styles/rounds.css'), 'utf8');
/** Par 4s with these strokes to par; null is a hole with no score. */
const holes = (deltas: (number | null)[]): ChReviewHole[] =>
  deltas.map((d, i) => ({ n: i + 1, par: 4, yards: null, score: d == null ? null : 4 + d, putts: null, fairway: null, gir: null, penalties: 0, shots: [] }));
const draw = (deltas: (number | null)[], over: Partial<Parameters<typeof ScoreFlow>[0]> = {}) => {
  const { container } = render(<ScoreFlow holes={holes(deltas)} outScore={36} outToPar={0} inScore={36} inToPar={0} selected={2} {...over} />);
  return container;
};
const NINE = [0, 1, 0, -1, 0, 0, 1, 0, 0];

/** The running line of the approved design (design A, 31 Dec 2026): one line on green, par named, no axis and no labels on it. */
describe('the running line', () => {
  it('names par once and dots only the holes that moved the score', () => {
    const c = draw(NINE);
    expect(c.querySelector('.ch-rzl__parl')!.textContent).toBe('Par');
    expect([...c.querySelectorAll('.ch-rzl__dot')].map((d) => d.className.replace('ch-rzl__dot ', ''))).toEqual(['is-over', 'is-under', 'is-over']);
    expect(c.querySelector('svg text')).toBeNull();
  });

  it('rises when the player gains on par', () => {
    const top = (i: number) => parseFloat(dots[i]!.style.top);
    const dots = draw([1, -1, -1]).querySelectorAll<HTMLElement>('.ch-rzl__dot');
    expect(top(1)).toBeLessThan(top(0));
    expect(top(2)).toBeLessThan(top(1));
  });

  it('rings the chosen hole, and strengthens its number and those that moved the score', () => {
    const c = draw(NINE, { selected: 3 });
    expect(c.querySelector('.ch-rzl__ring')!.className).toContain('is-par');
    expect([...c.querySelectorAll('.ch-rzl__ns .is-strong')].map((s) => s.textContent)).toEqual(['2', '3', '4', '7']);
  });

  it('leaves a gap where a hole has no score, and says so when there is too little to draw', () => {
    const d = draw([0, 1, null, 0, 0]).querySelector('.ch-rzl__line')!.getAttribute('d')!;
    expect(d.match(/M/g)).toHaveLength(2);
    expect(draw([0, null, null]).textContent).toContain('needs two holes');
  });

  it('reads a hole out under a pointer, and takes the card away when it leaves', () => {
    const c = draw(NINE);
    const plot = c.querySelector<HTMLElement>('.ch-rzl__plot')!;
    plot.getBoundingClientRect = () => ({ left: 0, width: 80, top: 0, height: 80, right: 80, bottom: 80, x: 0, y: 0, toJSON: () => '' });
    const hit = c.querySelector('.ch-rzl__hit')!;
    fireEvent.pointerMove(hit, { clientX: 31, pointerType: 'mouse' });
    expect(c.querySelector('.ch-rzl__tip')!.className).toContain('is-shown');
    expect(c.querySelector('.ch-rzl__tip b')!.textContent).toMatch(/^Hole \d · Par 4$/);
    fireEvent.pointerLeave(hit);
    expect(c.querySelector('.ch-rzl__tip')!.className).not.toContain('is-shown');
  });

  it('picks the hole nearest a click', () => {
    const onPick = vi.fn();
    const c = draw(NINE, { onPick });
    c.querySelector<HTMLElement>('.ch-rzl__plot')!.getBoundingClientRect = () => ({ left: 0, width: 80, top: 0, height: 80, right: 80, bottom: 80, x: 0, y: 0, toJSON: () => '' });
    fireEvent.click(c.querySelector('.ch-rzl__hit')!, { clientX: 61 });
    expect(onPick).toHaveBeenCalledExactlyOnceWith(7, 'pointer');
    // The chosen hole can be tapped again: the page takes the reader back to its card.
    fireEvent.click(c.querySelector('.ch-rzl__hit')!, { clientX: 10 });
    expect(onPick).toHaveBeenLastCalledWith(2, 'pointer');
  });

  it('brings a green plate only where the page has none', () => {
    expect(draw(NINE).querySelector('.ch-rzl')!.className).toContain('is-plate');
    expect(draw(NINE, { on: 'green' }).querySelector('.ch-rzl')!.className).not.toContain('is-plate');
  });

  // Eighteen two-figure numbers met at 320 and at the largest text; each now has at most a share of the row.
  it.each(['.ch-rzl__ns span', '.ch-rv .ch-rzpt__c em'])('keeps eighteen hole numbers apart at any text size: %s', (sel) => {
    const rules = css.split(`\n${sel} {`).slice(1).map((r) => r.slice(0, r.indexOf('}'))).join();
    const [, floor, share] = /font-size: max\((\d+)px, min\(calc\(12 \* var\(--ch-type-k\)\), ([\d.]+)cqi\)\)/.exec(rules)!;
    const cqi = Number(share);
    // Two figures are about 1.25 of their size, and the smallest share is a eighteenth of the row.
    expect(cqi * 1.25).toBeLessThan(100 / 18);
    // Never under the 11px a label may be, which still fits eighteen across the 256px row of a 320px phone.
    expect(Number(floor)).toBe(11);
    expect(Number(floor) * 1.25 * 18).toBeLessThan(256);
  });
});
