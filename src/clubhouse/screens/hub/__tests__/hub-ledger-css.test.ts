import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const read = (file: string) => readFileSync(join(process.cwd(), 'src/clubhouse', file), 'utf8');
/** Team Hub "Next up" draws its tab bodies from team-hub.css (docs/clubhouse/team-hub SPEC 1). */
const css = read('styles/team-hub.css');
/** The declarations of the first rule whose selector is exactly `selector`. */
const rule = (selector: string): string => {
  const at = css.indexOf(`\n${selector} {`);
  expect(at, selector).toBeGreaterThan(-1);
  return css.slice(at, css.indexOf('}', at));
};

describe('Team Hub’s cards are one raised card recipe (owner, 11 Nov; SPEC 1)', () => {
  it('a card takes the one recipe: its face, its cast and its corner, all tokens', () => {
    const card = rule('.ch-hn-card');
    expect(card).toContain('background: var(--ch-hn-card)');
    expect(card).toContain('box-shadow: var(--ch-hn-shadow)');
    expect(card).toContain('border-radius: var(--ch-radius-card)');
  });

  it('no theme redraws a card: the recipe’s tokens carry the night card', () => {
    expect(css).not.toMatch(/html\[data-fw-theme='dark'\] \.ch-hn-(card|focal)\b/);
  });

  it('the forest focal card keeps its own recipe, after the card’s', () => {
    const focal = rule('.ch-hn-focal');
    expect(focal).toContain('background: var(--ch-feature-bg)');
    expect(focal).toContain('box-shadow: var(--ch-hn-forest-shadow)');
    expect(focal).toContain('border-radius: var(--ch-radius-card)');
    expect(css.indexOf('\n.ch-hn-focal {')).toBeGreaterThan(css.indexOf('\n.ch-hn-card {'));
  });
});
