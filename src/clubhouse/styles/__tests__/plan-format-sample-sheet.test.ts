import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import postcss, { type Rule } from 'postcss';
import { describe, expect, it } from 'vitest';

/**
 * Practice › Plan format draws a practice sheet while it reads an upload, and a small one beside the file in the upload sheet
 * (#2897). Paper is drawn as paper: a 2-4px corner, never the pill radius that made a 176 x 228 sheet a stadium and the
 * thumbnail a capsule, nothing crossing its edge, and a named paper colour that is not white at night.
 */
/** The raw-colour ratchet's literal pattern (raw-colour.test.ts), comments removed. */
const literals = (css: string) => (css.replace(/\/\*[\s\S]*?\*\//g, '').match(/#[0-9a-f]{3,8}\b|\b(?:rgba?|hsla?|oklch|oklab|lab|lch|hwb)\(|(?<![\w-])(?:white|black)(?![\w-])/gi) ?? []).length;
const DIR = join(process.cwd(), 'src/clubhouse/styles');
const plan = postcss.parse(readFileSync(join(DIR, 'coachhelm-plan.css'), 'utf8'));
const tokens = readFileSync(join(DIR, 'tokens.css'), 'utf8');

const SHEET = (s: string) => s.startsWith('.ch-cpv .smp') || s.startsWith('.ch-cpv-sheet .thb');
const sheetRules = () => {
  const out: Rule[] = [];
  plan.walkRules((r) => {
    if (r.selectors.some((s) => SHEET(s.trim()))) out.push(r);
  });
  return out;
};
const decl = (r: Rule, prop: string) => {
  let v: string | undefined;
  r.walkDecls(prop, (d) => {
    v = d.value.trim();
  });
  return v;
};
const rule = (selector: string) => sheetRules().find((r) => r.selectors.map((s) => s.trim()).includes(selector));

describe('Plan format’s sample sheet is paper (#2897)', () => {
  it('no part of the drawing takes the pill radius', () => {
    const rules = sheetRules();
    expect(rules.length).toBeGreaterThan(8);
    for (const r of rules) expect(decl(r, 'border-radius') ?? '', r.selector).not.toContain('--ch-radius-full');
  });

  it('the sheet has a sheet’s corner and clips what it holds; the thumbnail and the parts have 2px corners', () => {
    expect(decl(rule('.ch-cpv .smp')!, 'border-radius')).toBe('var(--ch-radius-xs)');
    expect(decl(rule('.ch-cpv .smp')!, 'overflow')).toBe('hidden');
    for (const s of ['.ch-cpv-sheet .thb', '.ch-cpv .smp .sbx span', '.ch-cpv .smp .stb', '.ch-cpv .smp .sh1 i', '.ch-cpv .smp .sh2', '.ch-cpv .smp .stb i']) {
      expect(decl(rule(s)!, 'border-radius'), s).toBe('var(--ch-radius-sample)');
    }
    expect(tokens).toMatch(/--ch-radius-sample: 2px;/);
  });

  it('no literal colour in the drawing: the paper, ink, rules and fills are named tokens', () => {
    for (const r of sheetRules()) expect(literals(r.toString()), r.selector).toBe(0);
    expect(decl(rule('.ch-cpv .smp')!, 'background')).toBe('var(--ch-sample-paper)');
    expect(decl(rule('.ch-cpv-sheet .thb')!, 'background')).toBe('var(--ch-sample-paper)');
  });

  it('the paper is defined, is the raised step (not white) in light and at night, and its fills step up at night', () => {
    expect(tokens).toMatch(/--ch-sample-paper: var\(--ch-bg-elevated\);/);
    const dark = tokens.slice(tokens.indexOf("html[data-fw-theme='dark'] [data-ui='clubhouse'] {"));
    expect(dark).toMatch(/--ch-sample-fill: var\(--ch-ivory-300\);/);
    expect(tokens).not.toMatch(/--ch-sample-paper: (#fff|white)/i);
  });
});
