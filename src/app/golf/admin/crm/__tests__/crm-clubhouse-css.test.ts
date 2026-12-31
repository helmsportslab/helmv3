// The CRM copies Clubhouse's colours, because code outside src/clubhouse may not import from it. This fails when Clubhouse
// changes one and the CRM still has the old value.
import { globSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const read = (path: string) => readFileSync(path, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
const crm = read('src/app/golf/admin/crm/crm-clubhouse.css');
const clubhouse = read('src/clubhouse/styles/tokens.css');

/** The first value a file gives a token (the light one), with var() followed. */
function value(css: string, token: string): string {
  const found = new RegExp(`${token}:\\s*([^;]+);`).exec(css)?.[1]?.trim();
  if (!found) throw new Error(`${token} is gone`);
  const other = /^var\((--[\w-]+)\)$/.exec(found)?.[1];
  return other ? value(css, other) : found;
}

describe('the CRM’s Clubhouse colours', () => {
  it.each([
    ['--fw-color-canvas', '--ch-bg-page'],
    ['--fw-color-surface', '--ch-bg-surface'],
    ['--fw-color-elevated', '--ch-bg-elevated'],
    ['--fw-color-surface-sunken', '--ch-bg-subtle'],
    ['--fw-color-surface-tint', '--ch-bg-subtle'],
    ['--fw-color-surface-tile', '--ch-bg-subtle'],
    ['--fw-color-accent-50', '--ch-bg-selected'],
    ['--fw-color-accent-wash', '--ch-bg-selected'],
    ['--fw-color-success-bg', '--ch-bg-selected'],
    ['--fw-color-text-primary', '--ch-text-primary'],
    ['--fw-color-text-secondary', '--ch-text-secondary'],
    ['--fw-color-accent-500', '--ch-green-500'],
    ['--fw-color-accent-700', '--ch-accent'],
    ['--fw-color-accent-fill', '--ch-green-800'],
    ['--fw-color-warning-bg', '--ch-champagne-100'],
    ['--fw-color-ink-on-deep', '--ch-stage-ink'],
    ['--fw-color-nav-bg', '--ch-frame'],
    ['--fw-color-nav-accent', '--ch-hero-mint'],
  ])('%s is %s', (ours, theirs) => {
    expect(value(crm, ours)).toBe(value(clubhouse, theirs));
  });
});

/** Utilities that set the same thing as a CRM class. The CRM's sheet is in no layer, so it always wins. */
const UTILITIES: Array<[RegExp, string]> = [
  [/^(block|flex|grid|hidden|inline-flex)$/, 'display'], [/^whitespace-|^truncate$/, 'white-space'], [/^text-(text|accent|fw|nav)-/, 'color'],
  [/^(text-(xs|sm|base|lg|xl)|font-(medium|semibold|bold|normal))$/, 'font'], [/^p[xytrbl]?-/, 'padding'], [/^-?m[xytrbl]?-/, 'margin'],
  [/^bg-/, 'background'], [/^rounded/, 'border-radius'], [/^min-h-/, 'min-height'], [/^min-w-/, 'min-width'], [/^w-/, 'width'], [/^h-/, 'height'],
];

describe('utility classes beside a CRM class', () => {
  it('has none that does nothing: end it with "!" or take it out', () => {
    const sets = new Map<string, Set<string>>();
    for (const [, selectors, body] of crm.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
      for (const selector of selectors!.split(',')) {
        const name = /^\s*\.(crm-[\w-]+)(?:\.\1)?\s*$/.exec(selector)?.[1];
        if (!name) continue;
        const props = sets.get(name) ?? new Set();
        for (const [, prop] of body!.matchAll(/([\w-]+)\s*:/g)) props.add(prop!);
        sets.set(name, props);
      }
    }
    const lost = globSync('src/app/golf/admin/crm/components/**/*.tsx').filter((file) => !file.includes('.test.')).flatMap((file) =>
      [...readFileSync(file, 'utf8').matchAll(/["'`]([^"'`\n]*\bcrm-[^"'`\n]*)["'`]/g)].flatMap(([, classes]) => {
        const all = classes!.split(/\s+/);
        const props = new Set(all.flatMap((name) => [...(sets.get(name) ?? [])]));
        return all
          .filter((name) => !name.startsWith('crm-') && UTILITIES.some(([is, prop]) => is.test(name.split(':').at(-1)!) && props.has(prop)) && !name.endsWith('!'))
          .map((name) => `${file.split('/components/')[1]}: ${name} in "${classes}"`);
      }),
    );
    expect(lost).toEqual([]);
  });
});
