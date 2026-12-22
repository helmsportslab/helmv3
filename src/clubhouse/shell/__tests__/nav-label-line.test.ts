import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import postcss from 'postcss';
import { describe, expect, it } from 'vitest';

/**
 * ALL-C23: the side menu's label hides what falls outside its line, and its line was the font size (14/14), so the tail of
 * the g in Settings and Messages was cut. The line is the type token's 14/19, and the row keeps its set height.
 */
describe("the side menu's label line", () => {
  const css = postcss.parse(readFileSync(join(process.cwd(), 'src/clubhouse/styles/shell.css'), 'utf8'));
  const row: Record<string, string> = {};
  css.walkRules('.ch-navitem', (r) => {
    if (r.parent?.type === 'root') r.walkDecls((d) => void (row[d.prop] ??= d.value));
  });

  it('is the 14/19 type token, on a row whose height is set', () => {
    expect(row.font).toBe('var(--ch-type-14-medium)');
    expect(row.height).toBe('32px');
  });

  it('no rule sets the label a shorter line of its own', () => {
    css.walkRules(/\.ch-navitem(__label)?\b/, (r) => {
      r.walkDecls(/^(line-height|font)$/, (d) => {
        if (/__label|\.ch-navitem$/.test(r.selector)) expect(d.value, r.selector).toMatch(/^var\(--ch-type-/);
      });
    });
  });
});
