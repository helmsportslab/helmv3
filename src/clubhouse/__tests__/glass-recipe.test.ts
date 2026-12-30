import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

// Mat1 / CC-1 (premium plan batch 5): Clubhouse has one bar material. Every backdrop filter in a page stylesheet is the
// token recipe, `none`, or the message scrim's own blur; a bespoke blur or saturation (the old new-round dock's 1.7x and
// 170%) fails here.
const dir = join(__dirname, '..', 'styles');
const ALLOWED = [/^var\(--ch-glass-filter\)$/, /^none$/, /^blur\(var\(--ch-scrim-blur-msg, var\(--ch-glass-blur\)\)\) saturate\(var\(--ch-scrim-saturate-msg, 120%\)\)$/];
/** Liquid Glass is a recipe of its own (Nick, 22 Dec 2026), in two files only: Ask's message bar and its Latest key, and sign in's panel (23 Dec). */
const LIQUID = ['coachhelm-ask-a.css', 'auth.css'];
const isLiquidGlass = (file: string, v: string) => LIQUID.includes(file) && v === 'var(--ch-lg-filter)';
/** Ask's pop-ups (RD-010, Nick's pick, 23 Dec 2026): the page behind is only blurred, and the line's sheet is frosted. Ask's file only. */
const isAskPopUp = (file: string, v: string) => file === 'coachhelm-ask-a.css' && /^var\(--ch-ask-a-(?:pop-filter|pop-filter-desk|sheet-filter)\)$/.test(v);

/** The two floating composers (redesign handoff, 30 Dec 2026) read one token so they can fall back to solid together. The
 *  token itself may only be the house recipe or `none`, which the test below pins. */
const isComposer = (file: string, v: string) => ['coachhelm-ask-a.css', 'messages.css'].includes(file) && v === 'var(--ch-composer-filter)';

describe('one glass recipe (Mat1)', () => {
  it('the composer token is only the house recipe or none', () => {
    const tokens = readFileSync(join(dir, 'tokens.css'), 'utf8');
    const values = [...tokens.matchAll(/--ch-composer-filter:\s*([^;]+);/g)].map((m) => m[1]!.trim());
    expect(values.length).toBeGreaterThan(0);
    expect([...new Set(values)].sort()).toEqual(['none', 'var(--ch-glass-filter)']);
  });

  it('every backdrop filter is the bar material, none, the scrim, or Liquid Glass where the owner asked for it', () => {
    const bad: string[] = [];
    for (const f of readdirSync(dir).filter((n) => n.endsWith('.css') && n !== 'tokens.css')) {
      // A feature query (`@supports … (backdrop-filter: blur(1px))`) is a test, not a declaration.
      const css = readFileSync(join(dir, f), 'utf8').replace(/@supports[^{]*\{/g, '{');
      for (const m of css.matchAll(/(?<![\w-])(?:-webkit-)?backdrop-filter:\s*([^;}]+)/g)) {
        const v = m[1]!.trim();
        if (!isLiquidGlass(f, v) && !isAskPopUp(f, v) && !isComposer(f, v) && !ALLOWED.some((re) => re.test(v))) bad.push(`${f}: ${v}`);
      }
    }
    expect(bad).toEqual([]);
  });

  it('the recipe is the glass blur and saturation tokens', () => {
    const tokens = readFileSync(join(dir, 'tokens.css'), 'utf8');
    expect(tokens).toMatch(/--ch-glass-filter: blur\(var\(--ch-glass-blur\)\) saturate\(var\(--ch-glass-saturate\)\);/);
  });
});
