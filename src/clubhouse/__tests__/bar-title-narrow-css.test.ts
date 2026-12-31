import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';

// At 360 wide with the largest text the coach's bar said "Calen…": the menu, the mark and three keys leave the name 82px.
it('a top level page name keeps the bar size on a narrow phone', () => {
  const css = readFileSync(join(process.cwd(), 'src/clubhouse/styles/shell.css'), 'utf8');
  expect(css).toMatch(/@media \(max-width: 379px\) \{\s*\.ch-pbar__title\.is-start \{\s*font-size: var\(--ch-type-bar-narrow-size\);/);
  expect(readFileSync(join(process.cwd(), 'src/clubhouse/styles/tokens.css'), 'utf8')).toContain('--ch-type-bar-narrow-size: min(17px, calc(17 * var(--ch-type-k)));');
});
