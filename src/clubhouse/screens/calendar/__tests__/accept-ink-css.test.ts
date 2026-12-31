import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import postcss from 'postcss';
import { describe, expect, it } from 'vitest';

/**
 * The event panel's Accept drew dark words on its green (12-31): a rule for the reply count's figures also named the
 * button and beat the button's own ink. No calendar rule may set the words of a primary button.
 */
const css = readFileSync(join(process.cwd(), 'src/clubhouse/styles/calendar.css'), 'utf8');

describe('the event panel’s Accept', () => {
  it('keeps the primary button’s own ink', () => {
    const inked: string[] = [];
    postcss.parse(css).walkRules((r) => {
      const hits = r.selectors.filter((s) => /\.ch-btn--primary$/.test(s) && s.includes('.ch-in'));
      if (hits.length) r.walkDecls('color', () => void inked.push(...hits));
    });
    expect(inked).toEqual([]);
  });

  it('leaves the reply figures dark', () => {
    let color = '';
    postcss.parse(css).walkRules('.ch-in__resp dd', (r) => r.walkDecls('color', (d) => void (color ||= d.value)));
    expect(color).toBe('var(--ch-text-primary)');
  });
});
