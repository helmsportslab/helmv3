import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import postcss from 'postcss';
import { describe, expect, it } from 'vitest';

/** Words on a green card keep a light ink (the joined screens, 31 Dec 2026: two were dark green on dark green, 1.4:1 and 1.1:1). */
const read = (sheet: string, selector: string, prop: string): string | undefined => {
  let found: string | undefined;
  postcss.parse(readFileSync(join(process.cwd(), 'src/clubhouse/styles', sheet), 'utf8')).walkRules((r) => {
    if (r.selectors.includes(selector)) r.walkDecls(prop, (d) => { found = d.value; });
  });
  return found;
};

describe('words on a green card', () => {
  it('the player file\'s top card holds its title\'s ink against the page\'s h2 ink', () => {
    // shell.css: [data-ui] main[data-canopy] h2 { color: var(--ch-section-ink, …) } outranks the card's own colour.
    expect(read('coachhelm-file.css', '.ch-hf .feat', '--ch-section-ink')).toBe('var(--ch-on-green-plate)');
  });
  it('"Set up today" on the week\'s green tournament card is not the green it wears in the list', () => {
    expect(read('tournaments-home.css', '.ch-tour-home-feat .ch-tour-home__today', 'color')).toBe('var(--ch-on-green-ink)');
  });
});
