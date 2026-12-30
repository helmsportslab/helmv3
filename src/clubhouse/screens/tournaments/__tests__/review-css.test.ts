import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const css = readFileSync(join(process.cwd(), 'src/clubhouse/styles/tournaments-review.css'), 'utf8');
const rule = (selector: string) => {
  const at = css.indexOf(`${selector} {`);
  return at < 0 ? '' : css.slice(at, css.indexOf('}', at));
};

/** Approved look (coach Home, docs/clubhouse/SCREEN-RECIPE.md): the section is the card, at both sizes, and nothing in it is a second card. */
describe('the review’s notes and Link rounds sit in their section’s card', () => {
  const lists = ['.ch-tour-rev-notes', '.ch-tour-links-list,\n.ch-tour-links-miss'];
  it.each(lists)('%s: no card, corners or inset of its own', (list) => {
    const own = rule(list);
    expect(own).toMatch(/padding:\s*0/);
    expect(own).not.toMatch(/box-shadow|border-radius|background/);
  });

  it('a row stands on the card’s inset, with a hairline between two rows', () => {
    expect(rule('.ch-tour-rev-note')).toMatch(/padding:\s*12px 0/);
    expect(rule('.ch-tour-links-row')).toMatch(/padding:\s*12px 0/);
    expect(rule('.ch-tour-rev-note + .ch-tour-rev-note')).toMatch(/inset 0 var\(--ch-hairline-w\) 0 var\(--ch-border-hairline\)/);
  });

  it('the line about missing reflections is the last row: the rows’ rule over it', () => {
    expect(rule('.ch-tour-rev .ch-tour-rev-missing')).toMatch(/border-top:\s*var\(--ch-hairline-w\) solid var\(--ch-border-hairline\)/);
  });
});
