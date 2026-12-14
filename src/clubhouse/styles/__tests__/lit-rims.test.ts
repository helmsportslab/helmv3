import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import postcss from 'postcss';
import { describe, expect, it } from 'vitest';

/**
 * Flat keys, no lit rims (#2919; DESIGN_LANGUAGE §4 "No lit inset rim", §9 "the primary key is solid … never a gradient",
 * law 2 "nothing is white"). The only control highlight allowed is the Segmented thumb's `--ch-seg-on-shadow`. The shared
 * controls named below may draw none; the white rims and lips left in page stylesheets are counted per file and may only
 * fall.
 */
const DIR = join(process.cwd(), 'src/clubhouse/styles');
const sheets = readdirSync(DIR).filter((f) => f.endsWith('.css') && f !== 'tokens.css' && f !== 'auth-tokens.css');
const parse = (f: string) => postcss.parse(readFileSync(join(DIR, f), 'utf8'), { from: f });

const WHITE = String.raw`(?:#fff(?:fff)?\b|white\b|rgb\(255 255 255)`;
/** A lit top rim (`inset 0 1px 0 <white>`) or a white lip under a box (`0 1px 0 <white>`). */
const LIT = new RegExp(String.raw`inset\s+0\s+(?:1px|var\(--ch-hairline-w\))\s+0\s+${WHITE}|(?:^|,)\s*0\s+1px\s+0\s+${WHITE}`);

/** White rims and lips in a box shadow or a custom property, per page stylesheet, where they stand today (12 Dec 2026). */
const RIMS: Record<string, number> = {
  'classes.css': 1,
  'home.css': 1,
  'messages.css': 1,
  'onboard.css': 5,
  'quick-chat.css': 1,
};

/** The shared controls #2919 flattened: their rules may hold no gradient face and no lit rim. */
const FLAT = /\.ch-btn--danger\b|\.ch-btn--ink\b|\.ch-slider input::-(?:webkit-slider|moz-range)-thumb|\.ch-tab-t__n\b|\.ch-avatar\b|\.ch-inset\b/;

describe('flat keys and no lit rims', () => {
  it('no key (.ch-btn--*) is painted with a gradient', () => {
    const found: string[] = [];
    for (const f of sheets)
      parse(f).walkDecls(/^background(-image)?$/, (d) => {
        const sel = (d.parent as postcss.Rule).selector ?? '';
        if (/\.ch-btn--/.test(sel) && /gradient\(/.test(d.value)) found.push(`${f}:${d.source?.start?.line} ${sel}`);
      });
    expect(found).toEqual([]);
  });

  it('the danger key, the slider thumb, the ink key, the tab counts, the avatar and the Inset well draw no gradient and no lit rim', () => {
    const found: string[] = [];
    for (const f of sheets)
      parse(f).walkDecls((d) => {
        const sel = (d.parent as postcss.Rule).selector ?? '';
        if (!FLAT.test(sel)) return;
        if ((/^background/.test(d.prop) && /gradient\(/.test(d.value)) || (/box-shadow/.test(d.prop) && LIT.test(d.value)))
          found.push(`${f}:${d.source?.start?.line} ${sel} ${d.prop}`);
      });
    expect(found).toEqual([]);
  });

  it('the danger key has a night fill of its own', () => {
    const tokens = readFileSync(join(DIR, 'tokens.css'), 'utf8');
    expect(tokens.match(/--ch-danger-bg:/g)?.length).toBeGreaterThanOrEqual(2);
    expect(tokens).not.toMatch(/--ch-danger-fill-(top|bottom)/);
  });

  it('white rims left in page stylesheets only fall, file by file', () => {
    const by: Record<string, number> = {};
    for (const f of sheets)
      parse(f).walkDecls((d) => {
        if (d.prop === '--ch-seg-on-shadow') return;
        if ((/box-shadow/.test(d.prop) || d.prop.startsWith('--')) && LIT.test(d.value)) by[f] = (by[f] ?? 0) + 1;
      });
    const over = Object.entries(by).filter(([f, n]) => n > (RIMS[f] ?? 0)).map(([f, n]) => `${f}: ${n} > ${RIMS[f] ?? 0}`);
    const slack = Object.entries(RIMS).filter(([f, n]) => (by[f] ?? 0) < n).map(([f, n]) => `${f}: now ${by[f] ?? 0}, lower it from ${n}`);
    expect(over, 'a lit white rim or lip: DESIGN_LANGUAGE §4').toEqual([]);
    expect(slack).toEqual([]);
  });

  it('reads a lit rim and a lip, and leaves a ring alone', () => {
    expect(LIT.test('inset 0 1px 0 rgb(255 255 255 / 0.2), 0 1px 2px red')).toBe(true);
    expect(LIT.test('0 0 0 1px red, 0 1px 0 #fff')).toBe(true);
    expect(LIT.test('0 0 0 1px var(--ch-av-ring), 0 1px 2px rgb(28 25 18 / 0.14)')).toBe(false);
  });
});
