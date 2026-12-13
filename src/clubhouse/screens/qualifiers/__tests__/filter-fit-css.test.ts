import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const css = readFileSync(join(process.cwd(), 'src/clubhouse/styles/qualifiers.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');

/**
 * iPhone pass, 12 Dec 2026: on a phone the status filter fills the row. Three equal thirds with 16px sides ran
 * "Concluded 2" past the well's end at the largest text sizes, so the options size from their labels with 8px sides,
 * as the kit's block well does (controls.css `.ch-seg--block`, L-021).
 */
describe('the Qualifiers status filter fits the phone at any text size', () => {
  const rule = css.match(/\.ch-qf-tools > \.ch-seg \.ch-seg__b \{([^}]*)\}/)?.[1] ?? '';

  it('each option sizes from its label, not an equal third', () => {
    expect(rule).toMatch(/flex:\s*1 1 auto;/);
    expect(rule).not.toMatch(/flex:\s*1;/);
  });

  it('with the block well’s 8px sides', () => {
    expect(rule).toMatch(/padding-inline:\s*var\(--ch-space-2\);/);
  });
});
