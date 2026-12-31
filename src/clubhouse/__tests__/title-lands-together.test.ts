import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const css = (file: string) => readFileSync(path.join(process.cwd(), 'src/clubhouse/styles', file), 'utf8');

/** Desktop titles land at one height: a page with a line over its title holds less room above it than one without. */
describe('page titles land at the same height on desktop', () => {
  it("gives Team stats' team line the room a line over the title takes", () => {
    expect(css('stats.css')).toMatch(/\.ch-st\[data-canopy\]:has\(\.ch-shs-dhead__k\)\s*\{\s*padding-top: var\(--ch-page-top-eyebrow-low-2\)/);
  });
  it("gives a coach's Qualifiers list, which has no such line, the full room", () => {
    expect(css('qualifiers.css')).toMatch(/\[data-ch-role='coach'\] \.ch-qf--list\s*\{\s*padding-top: var\(--ch-page-top-no-eyebrow\)/);
  });
  it('gives the phone bar title room for its descenders without growing the bar', () => {
    expect(css('shell.css')).toMatch(/\.ch-pbar__tt\s*\{[^}]*padding-block: 0\.15em;\s*margin-block: -0\.15em;/);
  });
});
