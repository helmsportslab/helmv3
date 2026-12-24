import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import postcss from 'postcss';
import { describe, expect, it } from 'vitest';

/**
 * Round review, Rounds and the zones read in solid ink on flat paper (#2917, #2923, #2925; DESIGN_LANGUAGE laws 3-5, §3
 * "Data marks", §4, §10). The rules already ban each of these; this keeps the ban holding.
 */
const DIR = join(process.cwd(), 'src/clubhouse/styles');
const read = (f: string) => readFileSync(join(DIR, f), 'utf8');
const GRADIENT = /\b(?:linear|radial|conic)-gradient\(/;
const ELEVATION = /var\(--ch-elevation-[\w-]+\)/;

type Decl = { sel: string; prop: string; value: string; media: string };
function decls(file: string): Decl[] {
  const out: Decl[] = [];
  postcss.parse(read(file)).walkDecls((d) => {
    if (d.parent?.type !== 'rule') return;
    let media = '';
    for (let p: postcss.Node | undefined = d.parent.parent as postcss.Node | undefined; p; p = p.parent as postcss.Node | undefined) if (p.type === 'atrule') media += (p as postcss.AtRule).params;
    for (const sel of (d.parent as postcss.Rule).selectors) out.push({ sel, prop: d.prop, value: d.value, media });
  });
  return out;
}

describe('no gradient-filled type (#2917)', () => {
  // One exception, the owner's pick (RD-010, 23 Dec 2026): the light passing over Ask's thinking words. The type is solid
  // ink when it stands still.
  const SHIMMER = 'coachhelm-ask-a.css: .ch-ask.ch-ask-a .ch-aka-work.is-live .hd[data-working] > .t';

  it('no Clubhouse stylesheet clips a background to text, bar Ask’s thinking words', () => {
    const files = readdirSync(DIR).filter((f) => f.endsWith('.css'));
    const hits = files.flatMap((f) => decls(f).filter((d) => /background-clip$/.test(d.prop) && d.value === 'text').map((d) => `${f}: ${d.sel}`));
    expect(hits.filter((h) => h !== SHIMMER)).toEqual([]);
  });

  it('the big zone figure is solid ink', () => {
    const big = decls('ui.css').filter((d) => /^\.ch-znbig\b|\.ch-znbig(?:\.|:)/.test(d.sel.replace(/^:where\([^)]*\)\s*/, '')));
    expect(big.find((d) => d.sel === '.ch-znbig' && d.prop === 'color')?.value).toBe('var(--ch-text-primary)');
    expect(big.filter((d) => d.prop.startsWith('background') && GRADIENT.test(d.value))).toEqual([]);
  });
});

describe('no gradient behind score text (#2917)', () => {
  // The drawn layers: the review's nines and the desk Rounds rows. (The older base `.ch-rv-nine` and `.ch-rd-sc__grid` rules
  // under them are outranked everywhere; the dead ones are #2921's.)
  const score = decls('rounds.css').filter((d) => /^\.ch-rv(?:\.is-phone)? \.ch-rv-nine\b|^\.ch-rd\[data-canopy\] (?:a\.ch-rd-sc )?\.ch-rd-sc__grid\b/.test(d.sel) && !/forced-colors|print/.test(d.media));
  it('the review scorecard and the Rounds row figures draw on no gradient and no green', () => {
    expect(score.length).toBeGreaterThan(0);
    const bad = score.filter((d) => d.prop.startsWith('background') && (GRADIENT.test(d.value) || /#[0-9a-f]{3,8}\b/i.test(d.value) || /--ch-(?:green|feature)-/.test(d.value)));
    expect(bad.map((d) => `${d.sel} { ${d.prop}: ${d.value} }`)).toEqual([]);
  });
  it('no board shadow on the Rounds row figures', () => {
    const board = score.filter((d) => d.sel.includes('[data-canopy]') && d.prop === 'box-shadow');
    expect(board.every((d) => d.value === 'none')).toBe(true);
  });
  it('the phone review hero is flat: no sky light and no lit rim', () => {
    const hero = decls('rounds.css').filter((d) => d.sel === '.ch-rv.is-phone .ch-rv-hero' && !d.media);
    expect(hero.filter((d) => d.prop === 'background').map((d) => d.value)).toEqual(['var(--ch-feature-bg)']);
    expect(hero.some((d) => /--ch-light-/.test(d.value))).toBe(false);
  });
});

describe('Round review marks are flat (#2923)', () => {
  // The stage and plate (#2924, held) and the reading tip are surfaces, not marks.
  const SURFACE = /\.ch-rzstage(?!__tip)|\.ch-rzplate|\.ch-rzstage__tip/;
  const marks = decls('rounds.css').filter(
    (d) => /\.ch-rv \.ch-rz|\.ch-rv(?: \.ch-zn)? \.ch-rv-sg__|\.ch-rv(?: \.ch-zn)? \.ch-rv-dist__t/.test(d.sel) && !SURFACE.test(d.sel) && !/forced-colors|print/.test(d.media),
  );
  it('no mark, bar or numeral is a gradient, reads an elevation, or clips its fill to text', () => {
    expect(marks.length).toBeGreaterThan(20);
    const bad = marks.filter((d) => GRADIENT.test(d.value) || ELEVATION.test(d.value) || (/background-clip$/.test(d.prop) && d.value === 'text'));
    expect(bad.map((d) => `${d.sel} { ${d.prop}: ${d.value} }`)).toEqual([]);
  });
  it('putt columns read the chart fills: gain, par and the amber loss fill', () => {
    const fill = (sel: string) => marks.filter((d) => d.sel === sel && d.prop === 'background').map((d) => d.value);
    expect(fill('.ch-rv .ch-rzpt__c i')).toEqual(['var(--ch-chart-par)']);
    expect(fill('.ch-rv .ch-rzpt__c i.is-one')).toEqual(['var(--ch-chart-gain-fill)']);
    expect(fill('.ch-rv .ch-rzpt__c i.is-three')).toEqual(['var(--ch-chart-loss-fill)']);
  });
  it('no literal colour in a mark rule, and no hover scale on a hit', () => {
    expect(marks.filter((d) => /#[0-9a-f]{3,8}\b|rgb\(/i.test(d.value)).map((d) => `${d.sel} { ${d.prop}: ${d.value} }`)).toEqual([]);
    expect(marks.filter((d) => /\.ch-rzhit__c/.test(d.sel) && d.prop === 'transform')).toEqual([]);
  });
});

describe('zone heads carry no ornament (#2925)', () => {
  const zone = decls('ui.css').filter((d) => /\.ch-zn(?:[\s.:_-]|$)/.test(d.sel) && !/forced-colors/.test(d.media));
  it('no numbered coin, no dash under the title, no alternate band', () => {
    expect(zone.filter((d) => /\.ch-zn__n\b|h2::after|\.ch-zn--alt/.test(d.sel)).map((d) => d.sel)).toEqual([]);
  });
  it('no coloured edge bar on a zone (an inset 0 Npx 0 shadow) and one paper for every zone', () => {
    const bars = zone.filter((d) => d.prop === 'box-shadow' && /inset\s+0\s+-?\d+(?:\.\d+)?px\s+0\s+(?!0)/.test(d.value) && /^\.ch-zn(?:\s*\+\s*\.ch-zn)?$/.test(d.sel));
    expect(bars).toEqual([]);
    // RD-011: each zone is its own card, so the one paper is the card's.
    expect(zone.filter((d) => d.sel === '.ch-zn' && d.prop === 'background').map((d) => d.value)).toEqual(['var(--ch-card-bg)']);
  });
});
