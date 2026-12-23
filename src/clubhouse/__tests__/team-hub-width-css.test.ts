import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { ROOT } from './_scan';

/**
 * RD-009 I-3: at iPhone's large text sizes a card's one-line aside is wider than the card's share of the page. A grid
 * with no column of its own takes its widest child's width, so every Team Hub card grew with it, past the right edge.
 */
const css = readFileSync(join(ROOT, 'styles', 'team-hub.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
const body = (sel: string) =>
  [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)]
    .filter((m) => m[1]!.trim() === sel)
    .map((m) => m[2]!)
    .join('\n');

describe('Team Hub keeps its cards inside the page at large text', () => {
  it.each(['.ch-hn', '.ch-hn-stack'])('%s has one column that can be narrower than its content', (sel) => {
    expect(body(sel)).toContain('grid-template-columns: minmax(0, 1fr)');
  });
});
