// The causes behind the browser motion gate's failures (ALL-C13, ALL-C21), held without a browser: nothing lays out or
// repaints per frame on the stats zones, and nothing on the shared shell runs as a page opens or under Reduce Motion.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import postcss, { type AtRule, type Rule } from 'postcss';
import { describe, expect, it } from 'vitest';

const sheet = (f: string) => postcss.parse(readFileSync(join(process.cwd(), 'src/clubhouse/styles', f), 'utf8'));
const REDUCED = /prefers-reduced-motion:\s*reduce/;
function reduced(rule: Rule): boolean {
  for (let p = rule.parent; p; p = p.parent as Rule['parent']) if (p.type === 'atrule' && REDUCED.test((p as AtRule).params)) return true;
  return false;
}
function declared(file: string, selector: string, prop: string, under: boolean): string[] {
  const out: string[] = [];
  sheet(file).walkRules((r) => {
    if (reduced(r) !== under || !r.selectors.some((s) => s.replace(/\s+/g, ' ') === selector)) return;
    r.each((d) => {
      if (d.type === 'decl' && d.prop === prop) out.push(d.value);
    });
  });
  return out;
}

describe('stats zones (ALL-C21)', () => {
  it('no transition in stats.css re-lays out or repaints on every frame', () => {
    const bad: string[] = [];
    sheet('stats.css').walkDecls(/^transition(-property)?$/, (d) => {
      if (/(^|[\s,])(flex-grow|filter|clip-path|width|height)\b/.test(d.value)) bad.push(d.value);
    });
    expect(bad).toEqual([]);
  });
});

describe('the shell is still as a page opens (ALL-C13)', () => {
  it('the dim under a pushed page is not drawn under Reduce Motion', () => {
    expect(declared('shell.css', '.ch-pscrim', 'display', true)).toEqual(['none']);
    expect(declared('shell.css', '.ch-pscrim', 'display', false)).toEqual(['none', 'block']);
  });
  it("the menu button's group follows the bar at once", () => {
    expect(declared('section-menu.css', '.ch-menubtn', 'transition', false)).toEqual(['none']);
  });
  it('the press well fades over the 180 ms crossfade under Reduce Motion, in and out', () => {
    const beat = 'opacity var(--ch-dur-quick) linear';
    expect(declared('ui.css', '.ch-press-well', 'transition', true)).toEqual([beat]);
    expect(declared('ui.css', ":root:not([data-ch-scrolling]) [data-ch-pressed]:not(:disabled, [aria-disabled='true']) > .ch-press-well", 'transition', true)).toEqual([beat]);
  });
});
