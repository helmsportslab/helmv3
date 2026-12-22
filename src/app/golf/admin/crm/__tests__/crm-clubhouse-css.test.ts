// The CRM copies Clubhouse's colours, because code outside src/clubhouse may not import from it. This fails when Clubhouse
// changes one and the CRM still has the old value.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const read = (path: string) => readFileSync(path, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
const crm = read('src/app/golf/admin/crm/crm-clubhouse.css');
const clubhouse = read('src/clubhouse/styles/tokens.css');

/** The first value a file gives a token (the light one), with var() followed. */
function value(css: string, token: string): string {
  const found = new RegExp(`${token}:\\s*([^;]+);`).exec(css)?.[1]?.trim();
  if (!found) throw new Error(`${token} is gone`);
  const other = /^var\((--[\w-]+)\)$/.exec(found)?.[1];
  return other ? value(css, other) : found;
}

describe('the CRM’s Clubhouse colours', () => {
  it.each([
    ['--fw-color-canvas', '--ch-bg-page'],
    ['--fw-color-surface', '--ch-bg-surface'],
    ['--fw-color-elevated', '--ch-bg-elevated'],
    ['--fw-color-surface-sunken', '--ch-bg-subtle'],
    ['--fw-color-accent-50', '--ch-bg-selected'],
    ['--fw-color-text-primary', '--ch-text-primary'],
    ['--fw-color-text-secondary', '--ch-text-secondary'],
    ['--fw-color-accent-500', '--ch-green-500'],
    ['--fw-color-accent-700', '--ch-accent'],
    ['--fw-color-accent-fill', '--ch-green-800'],
    ['--fw-color-warning-bg', '--ch-champagne-100'],
    ['--fw-color-ink-on-deep', '--ch-stage-ink'],
    ['--fw-color-nav-bg', '--ch-frame'],
    ['--fw-color-nav-accent', '--ch-hero-mint'],
  ])('%s is %s', (ours, theirs) => {
    expect(value(crm, ours)).toBe(value(clubhouse, theirs));
  });
});
