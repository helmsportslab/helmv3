import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const css = (f: string) => readFileSync(join(process.cwd(), 'src/clubhouse/styles', f), 'utf8');

/**
 * The page title's look lives in the sheet every page loads. header.css comes only with PageHeader, so a page that draws its
 * own head (Qualifiers, a player's reads) kept the old narrow title beside eleven screens in the new one (31 Dec 2026).
 */
describe('the home title', () => {
  it('is drawn from shell.css, never only from header.css', () => {
    expect(css('shell.css')).toMatch(/main \.ch-head--home :is\(h1, \[data-ch-large-title\]\) \{/);
    expect(css('header.css')).not.toContain('.ch-head--home');
  });
});
