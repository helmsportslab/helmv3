// @vitest-environment jsdom
import { cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ChReviewHole } from '../../../data/round-review-shape';
import { ScoreFlow } from '../RoundZones';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

/** The five sizes the stylesheet draws the chart's words at. */
const SIZES = [12, 14, 17, 22, 34];
const PARS = [4, 5, 3, 4, 4, 3, 5, 4, 4, 4, 4, 3, 5, 4, 4, 3, 5, 4];

const round = (count: number, over: (n: number) => number): ChReviewHole[] =>
  Array.from({ length: count }, (_, i) => ({ n: i + 1, par: PARS[i]!, yards: null, score: PARS[i]! + over(i + 1), putts: null, fairway: null, gir: null, penalties: 0, shots: [] }));

const drawnAt = (px: number) => {
  const real = window.getComputedStyle.bind(window);
  vi.spyOn(window, 'getComputedStyle').mockImplementation((el: Element, pseudo?: string | null) =>
    el instanceof SVGElement && el.tagName.toLowerCase() === 'text' ? ({ fontSize: `${px}px`, display: 'inline' } as unknown as CSSStyleDeclaration) : real(el, pseudo),
  );
};

/** Draws the chart and fails if two visible words touch or one leaves the picture (a word is 0.6 of its size a character). */
function check(holes: ChReviewHole[], fs: number, turning: { from: number; to: number; sum: number } | null, what: string) {
  drawnAt(fs);
  const sum = (from: number, to: number) => holes.filter((h) => h.n >= from && h.n <= to).reduce((a, h) => a + h.score! - h.par!, 0);
  const { container } = render(
    <ScoreFlow holes={holes} outScore={36} outToPar={holes.length > 9 ? sum(1, 9) : null} inScore={36} inToPar={sum(10, 18)} turning={turning && { ...turning, words: 'A stretch' }} />,
  );
  const svg = container.querySelector('svg')!;
  const [, , width, height] = svg.getAttribute('viewBox')!.split(' ').map(Number);
  const boxes = [...svg.querySelectorAll('text')]
    // A phone's stage hides these (rounds.css), and this page applies no stylesheet.
    .filter((t) => !(fs === 34 && t.classList.contains('ch-rzsvg__alt')))
    .map((t) => {
      const text = (t.textContent ?? '').trim();
      const x = Number(t.getAttribute('x'));
      const y = Number(t.getAttribute('y'));
      const w = text.length * fs * 0.6;
      const anchor = t.getAttribute('text-anchor') ?? t.closest('g[text-anchor]')?.getAttribute('text-anchor') ?? 'start';
      const left = anchor === 'end' ? x - w : anchor === 'middle' ? x - w / 2 : x;
      return { text, left, right: left + w, top: y - 0.72 * fs, bottom: y + 0.22 * fs };
    });
  for (const b of boxes) {
    expect(b.left >= 0 && b.right <= width! && b.top >= 0 && b.bottom <= height!, `${what}, ${fs}: “${b.text}” leaves the picture`).toBe(true);
  }
  for (let i = 0; i < boxes.length; i++) {
    for (let j = i + 1; j < boxes.length; j++) {
      const a = boxes[i]!;
      const b = boxes[j]!;
      const touch = a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
      expect(touch, `${what}, ${fs}: “${a.text}” touches “${b.text}”`).toBe(false);
    }
  }
  cleanup();
  vi.restoreAllMocks();
}

describe('the running score’s words never sit on each other (RD-007 fix 4)', () => {
  it.each(SIZES)('a three-hole stretch starting on any hole, bad or good, at %i', (fs) => {
    for (let from = 1; from <= 16; from++) {
      for (const by of [1, -1]) {
        const other = from < 8 ? 14 : 3;
        const holes = round(18, (n) => (n >= from && n < from + 3 ? by : n === other ? 1 : 0));
        check(holes, fs, { from, to: from + 2, sum: by * 3 }, `stretch ${from} by ${by}`);
      }
    }
  });

  it.each(SIZES)('nine holes at %i', (fs) => {
    check(round(9, (n) => (n === 4 ? 4 : n === 7 ? -1 : 0)), fs, null, 'nine holes');
  });

  it.each(SIZES)('a round of +20 at %i, where the scale skips figures', (fs) => {
    check(round(18, (n) => (n <= 2 ? 2 : 1)), fs, { from: 1, to: 3, sum: 5 }, '+20');
  });

  it.each(SIZES)('ten, eleven and twelve holes at %i', (fs) => {
    for (const count of [10, 11, 12]) check(round(count, (n) => (n === 2 ? 1 : n === count ? 1 : 0)), fs, null, `${count} holes`);
  });
});
