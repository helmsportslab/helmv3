import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import postcss from 'postcss';
import { describe, expect, it } from 'vitest';

/**
 * Round review's marks keep their meaning: a gain, par and a loss each read their own chart fill, and no mark hand-writes
 * a color. Whether a surface or a mark is flat is the design's to decide (docs/design/DESIGN_GUIDE.md).
 */
const DIR = join(process.cwd(), 'src/clubhouse/styles');
const read = (f: string) => readFileSync(join(DIR, f), 'utf8');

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

describe('Round review marks (#2923)', () => {
  // The stage and plate (#2924, held) and the reading tip are surfaces, not marks.
  const SURFACE = /\.ch-rzstage(?!__tip)|\.ch-rzplate|\.ch-rzstage__tip/;
  const marks = decls('rounds.css').filter(
    (d) => /\.ch-rv \.ch-rz|\.ch-rv(?: \.ch-zn)? \.ch-rv-sg__|\.ch-rv(?: \.ch-zn)? \.ch-rv-dist__t/.test(d.sel) && !SURFACE.test(d.sel) && !/forced-colors|print/.test(d.media),
  );
  it('putt columns read the chart fills: gain, par and the amber loss fill', () => {
    expect(marks.length).toBeGreaterThan(20);
    const fill = (sel: string) => marks.filter((d) => d.sel === sel && d.prop === 'background').map((d) => d.value);
    expect(fill('.ch-rv .ch-rzpt__c i')).toEqual(['var(--ch-chart-par)']);
    expect(fill('.ch-rv .ch-rzpt__c i.is-one')).toEqual(['var(--ch-chart-gain-fill)']);
    expect(fill('.ch-rv .ch-rzpt__c i.is-three')).toEqual(['var(--ch-chart-loss-fill)']);
  });
  it('no literal colour in a mark rule', () => {
    expect(marks.filter((d) => /#[0-9a-f]{3,8}\b|rgb\(/i.test(d.value)).map((d) => `${d.sel} { ${d.prop}: ${d.value} }`)).toEqual([]);
  });
});
