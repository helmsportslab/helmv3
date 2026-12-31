import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import postcss from 'postcss';
import { describe, expect, it } from 'vitest';

// P-7 4.1.6 and 4.5.6, as the 2026-10-25 changelog has them: the course page uses the phone page tokens, and no rule draws
// a left accent (a transparent spacer draws nothing, so it is allowed).
const css = readFileSync(join(process.cwd(), 'src/clubhouse/styles/rounds.css'), 'utf8');
const rule = (selector: string) => {
  const at = css.indexOf(`\n${selector} {`);
  return at < 0 ? null : css.slice(at, css.indexOf('}', at));
};

describe('course page styles', () => {
  it('pads .ch-ch with the phone page tokens, no literal side padding and no 428 px query', () => {
    const ch = rule('.ch-ch')!;
    expect(ch).toContain('padding: var(--ch-page-top-phone) var(--ch-page-x-phone) var(--ch-page-bottom-phone)');
    expect(css).not.toMatch(/@media \(min-width: 428px\)\s*{\s*\.ch-ch\s*{/);
    // Its cards sit in columns with one gap (design A, 31 Dec 2026).
    expect(rule('.ch-ch-cols')).toContain('gap: var(--ch-space-4)');
  });

  it('the course page draws no left border, and the review’s Tot column keeps its transparent spacer', () => {
    const course = css.slice(css.indexOf('/* The course page (design A'));
    const lefts = [...course.matchAll(/border-left:\s*([^;]+);/g)].map((m) => m[1]!.trim());
    for (const v of lefts) expect(v === '0' || v === 'none' || /transparent/.test(v)).toBe(true);
    expect(css).toMatch(/\.ch-rv-nine td:last-child\s*{\s*border-left: 2px solid transparent;/);
  });

  // The six-across map and its fits gave way to one row of bars on the masthead (design A, 31 Dec 2026).
  it('the bars share one row at every width, a finger can scroll the page through them, and their numbers shrink to fit', () => {
    const grid = rule('.ch-hmap__grid')!;
    expect(grid).toContain('grid-template-columns: repeat(var(--ch-hmap-n, 18), minmax(0, 1fr))');
    expect(rule('.ch-hmap')).toContain('touch-action: pan-y');
    expect(rule('.ch-hmap-t__n')).toMatch(/font-size: min\(calc\(12 \* var\(--ch-type-k\)\), [\d.]+cqi\)/);
    expect(css).not.toMatch(/container ch-hmap \(/);
  });

  it('the course page writes no raw colour and animates only opacity, transform and colour', () => {
    const course = postcss.parse(css.slice(css.indexOf('/* The course page (design A'), css.lastIndexOf('/* Touch, hover and focus for the course page')));
    course.walkDecls((d) => {
      expect(d.value, d.toString()).not.toMatch(/#[0-9a-f]{3,8}\b|rgba?\(/i);
      if (d.prop === 'transition') expect(d.value).not.toMatch(/\b(width|height|margin|padding|top|left|gap|all)\b/);
    });
  });
});
