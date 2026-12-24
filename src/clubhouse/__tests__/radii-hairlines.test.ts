import { readFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { ROOT, walk } from './_scan';

/**
 * B3: corners and separators. A bottom sheet's top corners are the sheet radius (X-3: 20), a Surface card's corner is
 * the card radius (X-4: 16) on its own elevation, and no stylesheet writes a radius in pixels that a token already
 * names. The sheets are listed by hand: a selector pattern would also catch panels and page cards that are not sheets.
 */
const SHEETS: Array<[file: string, selector: string]> = [
  ['controls.css', '.ch-modal__panel'],
  ['auth.css', '.ch-au-panel'],
  ['controls.css', '.ch-fsheet'],
  ['rounds-track.css', '.ch-rtcv__sheet'],
];
const TOKEN_PX = new Set([2, 4, 6, 8, 12, 16, 20]);

const css = (name: string) => readFileSync(join(ROOT, 'styles', name), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
/** Every `border-*-radius` value in rules whose selector list holds exactly `selector`. */
function radii(name: string, selector: string): string[] {
  const out: string[] = [];
  for (const m of css(name).matchAll(/([^{}]*)\{([^{}]*)\}/g)) {
    if (!m[1]!.split(',').some((s) => s.trim() === selector)) continue;
    for (const d of m[2]!.matchAll(/border(?:-[a-z]+)*-radius:\s*([^;]+);/g)) out.push(d[1]!.trim());
  }
  return out;
}

describe('radii and hairlines (B3)', () => {
  it.each(SHEETS)('%s %s: a sheet top is the sheet radius', (file, selector) => {
    const tops = radii(file, selector).filter((v) => /\s0\s+0$/.test(v));
    expect(tops.length).toBeGreaterThan(0);
    expect(tops.filter((v) => v !== 'var(--ch-radius-xl) var(--ch-radius-xl) 0 0')).toEqual([]);
  });

  it('.ch-surface is the card radius on its own elevation', () => {
    const ui = css('ui.css');
    const rule = ui.slice(ui.indexOf('.ch-surface {'), ui.indexOf('}', ui.indexOf('.ch-surface {')));
    expect(rule).toMatch(/border-radius: var\(--ch-radius-card\);/);
    // The one card recipe, by its named elevation (dsx-07; --ch-card-shadow is a retiring alias of it).
    expect(rule).toMatch(/box-shadow: var\(--ch-elevation-card\);/);
  });

  it('no stylesheet writes a radius in pixels a token names', () => {
    const raw: string[] = [];
    for (const file of walk(join(ROOT, 'styles'), /\.css$/)) {
      if (file.endsWith('tokens.css')) continue;
      for (const d of css(basename(file)).matchAll(/border(?:-[a-z]+)*-radius:\s*([^;]+);/g)) {
        for (const [, px] of d[1]!.matchAll(/(?<![\d.-])(\d+)px\b/g)) if (TOKEN_PX.has(Number(px))) raw.push(`${basename(file)}: ${d[1]}`);
      }
    }
    expect(raw).toEqual([]);
  });

  it('a separator border is the hairline width, one device pixel on Retina and a full pixel under Increase Contrast', () => {
    const raw: string[] = [];
    for (const file of walk(join(ROOT, 'styles'), /\.css$/)) {
      for (const m of css(basename(file)).matchAll(/border(?:-[a-z]+)*:\s*1px solid var\(--ch-border-(?:hairline|subtle)\)/g)) raw.push(`${basename(file)}: ${m[0]}`);
    }
    expect(raw).toEqual([]);
    const tokens = css('tokens.css');
    expect(tokens).toMatch(/@media \(min-resolution: 2dppx\) \{\s*\[data-ui='clubhouse'\] \{\s*--ch-hairline-w: 0\.5px;/);
    const contrast = tokens.slice(tokens.indexOf('@media (prefers-contrast: more)'));
    expect(contrast).toMatch(/--ch-hairline-w: 1px;/);
  });

  it('every text button is a pill, an icon key keeps 8 and 12 (RD-011) and the phone cards are cards (CONS-32)', () => {
    expect(radii('ui.css', '.ch-btn')).toEqual(['var(--ch-radius-full)']);
    expect(radii('ui.css', '.ch-btn--sm')).toEqual([]);
    expect(radii('ui.css', '.ch-btn--lg')).toEqual([]);
    expect(radii('ui.css', '.ch-iconbtn')).toEqual(['var(--ch-radius-md)']);
    expect(radii('ui.css', '.ch-iconbtn.ch-btn--sm')).toEqual(['var(--ch-radius-sm)']);
    for (const [file, sel] of [['stats.css', '.ch-stm-panel'], ['shell.css', '.ch-bst-card']] as const) {
      expect(radii(file, sel), `${file} ${sel}`).toContain('var(--ch-radius-lg)');
    }
    // A card (RD-011) rounds 14.
    expect(radii('rounds-track.css', '.ch-rt-card')).toContain('var(--ch-radius-card)');
  });

  it('the tokens hold the settled values', () => {
    const tokens = css('tokens.css');
    expect(tokens).toMatch(/--ch-radius-sm: 8px;/);
    expect(tokens).toMatch(/--ch-radius-md: 12px;/);
    expect(tokens).toMatch(/--ch-radius-lg: 16px;/);
    expect(tokens).toMatch(/--ch-radius-xl: 20px;/);
    expect(tokens).toMatch(/--ch-radius-full: 999px;/);
    expect(tokens).toMatch(/--ch-hairline-w: 1px;/);
  });
});
