import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const css = readFileSync(join(process.cwd(), 'src/clubhouse/styles/live.css'), 'utf8');

/** NA-9: figures and scorecards stop growing at XXL, so nine holes and their total still fit a phone. */
describe('Live at the Larger Accessibility Sizes', () => {
  const rule = /:is\(([^)]*)\) \{\s*--ch-type-footnote: [^;]*13 \* var\(--ch-type-k\)\)[^;]*;\s*--ch-type-caption: [^;]*12 \* var\(--ch-type-k\)\)/.exec(css);
  it.each(['.ch-lv-lane', '.ch-lv-ribbon', '.ch-lv-scgrid', '.ch-lv-figure', '.ch-lv-chip', '.ch-lv-tools'])('%s keeps the capped steps', (sel) => {
    expect(rule?.[1]?.split(', ')).toContain(sel);
  });
});

it('the panel’s change of view stays a fade under Reduce Motion', () => {
  expect(/\.ch-lv-panel__round \{([^}]*)\}/.exec(css)?.[1]).toContain('--ch-rm-animation: var(--ch-dur-fade)');
});
