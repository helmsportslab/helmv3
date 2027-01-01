import { render } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { ParChart, type ChParBar } from '../screens/rounds/parts';

const r = (id: string, date: string, score: number): ChParBar => ({ id, date, score, toPar: score - 72, type: 'practice', holes: 18, counted: false });

describe('Rounds season chart', () => {
  it('three rounds on one day are three bars, each with its own score and day (F-57)', () => {
    const { container } = render(<ParChart bars={[r('a', '2026-08-02', 69), r('b', '2026-08-02', 70), r('c', '2026-08-02', 71), r('d', '2026-09-25', 70), r('e', '2026-09-26', 71)]} avg={-1.8} />);
    // The approved chart prints no days under its bars, so none repeats; each bar's title says its own.
    expect(container.querySelectorAll('.ch-rd-par__n em')).toHaveLength(0);
    expect([...container.querySelectorAll('.ch-rd-par__n b')].map((t) => t.textContent)).toEqual(['69', '70', '71', '70', '71']);
    expect([...container.querySelectorAll('.ch-rd-par__s')].map((t) => t.getAttribute('title')!.split(' · ')[0])).toEqual(['Aug 2', 'Aug 2', 'Aug 2', 'Sep 25', 'Sep 26']);
  });

  it('sets its figures in even-width digits (row 113)', () => {
    const { container } = render(<ParChart bars={[r('a', '2026-08-02', 69), r('b', '2026-08-09', 74)]} avg={-0.5} />);
    const figures = [...container.querySelectorAll('.ch-rd-par__n')];
    expect(figures).toHaveLength(2);
    for (const t of figures) expect(t.classList.contains('ch-num'), t.textContent ?? '').toBe(true);
  });

  it('keeps those digits even where a later rule sets its own font shorthand', () => {
    const base = readFileSync(join(__dirname, '../styles/base.css'), 'utf8');
    expect(base).toMatch(/\.ch-num,\s*svg \.ch-num \{\s*font-variant-numeric: tabular-nums( !important)?;/);
  });
});
