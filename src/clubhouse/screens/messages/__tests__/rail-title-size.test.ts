import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

// One page style for every screen: the desktop page title is 34. Messages' title sits at the head of its rail and was
// still stepped down to 28 by two later rules, and its loading bar was drawn for the smaller size.
const dir = join(process.cwd(), 'src/clubhouse/styles');
const sheets = readdirSync(dir).filter((f) => /^messages.*\.css$/.test(f));
const rules = sheets.flatMap((f) => [
  ...readFileSync(join(dir, f), 'utf8')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .matchAll(/([^{}]+)\{([^{}]*)\}/g),
]);

describe('desktop Messages title', () => {
  it('is the page title size, with no rule stepping it down', () => {
    const fonts = rules
      .filter((m) => m[1]!.includes('.ch-ms-rail__title h1'))
      .flatMap((m) => [...m[2]!.matchAll(/(?:^|;)\s*(?:font|font-size)\s*:\s*([^;]+)/g)].map((d) => d[1]!.trim()));
    expect(fonts).toEqual(['var(--ch-type-34-strong)']);
  });

  it('has a loading bar as tall as the title it stands for', () => {
    const bar = rules.filter((m) => m[1]!.trim() === '.ch-inb-sk__title').map((m) => m[2]!).join(';');
    // 34 at the tight line height (1.1) is 37.4.
    expect(bar).toMatch(/height:\s*38px/);
  });
});
