import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import postcss from 'postcss';
import { describe, expect, it } from 'vitest';

/**
 * The page is the ivory light over a deeper linen, and the cards are ivory paper on it (DESIGN_LANGUAGE law 2).
 * Nick, 15 Nov 2026 (production audit WHITE-00 to WHITE-11): "Ivory cards, deeper page". The flat #f2f0e9 page of
 * 11 Nov (#2497) and its near-white #fffefb cards (1.09:1) covered 50 to 73% of a phone screen in white; the call
 * brings back the Oct 21 canvas layers (d0f467a73) over a linen about #e8e3d5, with cards about #faf7ef at 1.20:1 and
 * nothing white. One paint (`--ch-page-paint`) serves the phone page, a pushed screen, a crash screen and the page
 * copies that slide during a push, so one walk through the app crosses one page.
 */
/*
 * Nick, 17 Dec 2026, replaces the linen: the page is the flat light ivory #fbf9f4 (Ask option A's page), the cards a
 * slightly whiter cream #fefdf9 ("a slightly whiter card like this cream you see the difference"), never #ffffff, and
 * nothing grainy ("make it so it's not grainy"), so the ivory light no longer paints a soft gradient that bands. The
 * night page is option A's #101411. The paint keeps its layers; the light layers are flat.
 */
/*
 * RD-011 "Low sun" (G2), newer than the 17 Dec ivory: the page is lit from the top left, from a near-white down to
 * #c9c2b1, with the same #101411 at night under a soft lamp. The cards stay #fefdf9. Bars that must be solid take the
 * light at the page's head, and pop-up sheets keep the old ivory.
 */
/*
 * GolfHelm handoff, 29 Dec 2026, newest: the canvas is a near-neutral cool green-grey #f3f5f2 ("reject ... yellow
 * parchment"), with one quiet fall into #ecf0ec. Cards stay #fefdf9 and lift on a fine edge. Night is unchanged.
 */
/*
 * Nick, 30 Dec 2026, newest: "stick with one style". Every screen and both roles take coach Home's page: #f4f3ec under
 * its wash (a soft light at the top left over #edece1 falling into #e2e9e0). Cards stay #fefdf9. Night is unchanged.
 */
const read = (f: string) => readFileSync(join(process.cwd(), 'src/clubhouse/styles', f), 'utf8');
const tokens = postcss.parse(read('tokens.css'));
const shell = postcss.parse(read('shell.css'));

/** Every declaration of a token, with whether it sits in the dark theme or behind a media query. */
const values = (name: string) => {
  const out: { value: string; dark: boolean }[] = [];
  tokens.walkDecls(name, (d) => {
    const rule = d.parent as postcss.Rule;
    if (rule.selector?.includes("data-ch-role='coach'")) return;
    if (rule.parent?.type === 'atrule') return; // phone, contrast and transparency blocks are checked separately
    out.push({ value: d.value.trim().toLowerCase(), dark: rule.selector.includes("data-fw-theme='dark'") });
  });
  return out;
};
const lightValue = (name: string) => values(name).find((v) => !v.dark)?.value;
const darkValue = (name: string) => values(name).find((v) => v.dark)?.value ?? lightValue(name);

/** Resolves a light or dark token to a hex through var() chains. */
const resolve = (name: string, dark: boolean, depth = 0): string => {
  const v = (dark ? darkValue(name) : lightValue(name)) ?? '';
  const ref = v.match(/^var\((--ch-[\w-]+)\)$/);
  if (ref && depth < 8) return resolve(ref[1]!, dark, depth + 1);
  return v;
};
const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as [number, number, number];
const luminance = (hex: string) => {
  const [r, g, b] = rgb(hex).map((c) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
};
const ratio = (a: string, b: string) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi! + 0.05) / (lo! + 0.05);
};

/** Background declarations of rules whose subject is the canvas, the app, a pushed screen or a layer drawn on one. */
const pageBackgrounds = () => {
  const out: { selector: string; value: string; media: string }[] = [];
  shell.walkRules(/\.ch-(canvas|app|pscreen)\b/, (rule) => {
    const media = rule.parent?.type === 'atrule' ? (rule.parent as postcss.AtRule).params : '';
    for (const selector of rule.selectors.map((s) => s.trim().replace(/\s+/g, ' '))) {
      if (!/\.ch-(canvas|app|pscreen)(\[[^\]]*\])*(::before|::after)?$/.test(selector)) continue;
      rule.walkDecls(/^background$/, (d) => {
        out.push({ selector, value: d.value.replace(/\s+/g, ' ').trim(), media });
      });
    }
  });
  return out;
};
const PHONE = /max-width: 820px/;
const DESKTOP = /min-width: 821px/;

describe('the page: a near-neutral canvas under the cards', () => {
  it('--ch-workspace is Home\'s canvas by day, #101411 at night', () => {
    expect(values('--ch-workspace')).toEqual([
      { value: '#f4f3ec', dark: false },
      { value: '#101411', dark: true },
    ]);
  });

  it('--ch-bg-page is the same canvas by day and the same #101411 at night', () => {
    expect(values('--ch-bg-page')).toEqual([
      { value: '#f4f3ec', dark: false },
      { value: '#101411', dark: true },
    ]);
  });

  it('--ch-grouped-bg reads the linen in both themes, with no value of its own', () => {
    expect(values('--ch-grouped-bg').map((v) => v.value)).toEqual(['var(--ch-workspace)', 'var(--ch-workspace)']);
  });

  it('no phone-only page, card or ivory value comes back', () => {
    tokens.walkAtRules('media', (at) => {
      if (!PHONE.test(at.params)) return;
      at.walkDecls(/^--ch-(workspace|bg-page|grouped-bg|bg-surface|card-bg|ivory-\d+|page-paint)$/, (d) => {
        throw new Error(`a phone block redefines ${d.prop}: ${d.value}`);
      });
    });
  });

  it('the light is one smooth fall from the top left in both themes, and the paper tint stays clear', () => {
    expect(values('--ch-light-canvas').map((v) => v.value.replace(/\s+/g, ' '))).toEqual([
      'radial-gradient(ellipse at 4% 0%, #f9f7ed, transparent 62%), linear-gradient(145deg, #edece1, #e2e9e0)',
      'radial-gradient(130% 760px at 0% 0%, #1b211c 0%, rgb(16 20 17 / 0) 100%)',
    ]);
    expect(values('--ch-light-paper-tint').map((v) => v.value)).toEqual(['transparent', 'transparent']);
  });

  it('--ch-page-paint is the light, the paper tint and the linen, defined once', () => {
    expect(values('--ch-page-paint')).toEqual([{ value: 'var(--ch-light-canvas), var(--ch-light-paper), var(--ch-workspace)', dark: false }]);
  });

  it('the phone page and a pushed screen paint the page, and the app behind them is paper over the linen', () => {
    const bg = pageBackgrounds().filter((b) => PHONE.test(b.media));
    // The last phone rule for each wins; it must be the page paint.
    const last = (re: RegExp) => bg.filter((b) => re.test(b.selector)).at(-1)?.value;
    expect(last(/\.ch-canvas$/)).toBe('var(--ch-page-paint)');
    expect(last(/\.ch-pscreen$/)).toBe('var(--ch-page-paint)');
    expect(last(/\.ch-app$/)).toBe('var(--ch-light-paper), var(--ch-workspace)');
  });

  it('the desktop canvas paints a sidebar bleed, the light, the paper and the stone, scrolling with the page, under a mist', () => {
    const canvas = pageBackgrounds().filter((b) => DESKTOP.test(b.media) && /\.ch-canvas$/.test(b.selector)).at(-1)?.value ?? '';
    // The light is opaque, so the sidebar's bleed is painted above it.
    expect(canvas.startsWith('linear-gradient(90deg,'), canvas).toBe(true);
    expect(canvas.endsWith(') local, var(--ch-light-canvas) local, var(--ch-light-paper), var(--ch-workspace)'), canvas).toBe(true);
    let mist = 0;
    shell.walkRules(/\.ch-canvas::before$/, () => {
      mist++;
    });
    expect(mist).toBe(1);
  });

  it('no canvas, app or pushed-screen rule paints a flat page colour alone', () => {
    // The 11 Nov regression: `background: var(--ch-grouped-bg)` on the canvas flattened the light away.
    for (const b of pageBackgrounds()) {
      expect(b.value, `${b.selector} { background: ${b.value} }`).not.toMatch(/^var\(--ch-(grouped-bg|bg-page|workspace)\)$/);
    }
  });

  it('a page copy that slides during a push or a pop paints the page, so no flat band crosses the screen', () => {
    const copies: string[] = [];
    shell.walkRules(/\.ch-frame-(route|popping|under)/, (rule) => {
      rule.walkDecls('background', (d) => {
        copies.push(d.value.trim());
      });
    });
    // Three since the motion fix (#2537) retired the view-transition slide and its `html[data-ch-nav] .ch-frame-route`
    // rule: the pop copy, the copy under a push and the page sliding over it. Each still paints the page.
    expect(copies.length).toBeGreaterThanOrEqual(3);
    for (const v of copies) expect(v).toBe('var(--ch-page-paint)');
  });
});

describe('cream cards on the canvas, never white', () => {
  it('the card is the cream #fefdf9 by day, lighter than the page (Nick, 17 and 24 Dec 2026; RD-011)', () => {
    expect(resolve('--ch-card-bg', false)).toBe('#fefdf9');
    expect(resolve('--ch-bg-surface', false)).toBe('#fefdf9');
    expect(luminance(resolve('--ch-card-bg', false))).toBeGreaterThan(luminance(resolve('--ch-workspace', false)));
  });

  it('tiles and wells inside a card are #eef2ef', () => {
    expect(resolve('--ch-bg-subtle', false)).toBe('#eef2ef');
    expect(resolve('--ch-well-bg-flat', false)).toBe('#eef2ef');
  });

  it.each(['--ch-card-bg', '--ch-bg-surface', '--ch-bg-elevated', '--ch-sheet-bg', '--ch-chart-paper', '--ch-bubble-theirs-bg', '--ch-raised-bg', '--ch-ivory-0', '--ch-ivory-25', '--ch-ivory-50', '--ch-fsheet-bg', '--ch-field-bg'])(
    '%s is cream, never white, by day (blue channel at least 4 under red, so it keeps its warmth)',
    (name) => {
      const hex = resolve(name, false);
      expect(hex, name).toMatch(/^#[0-9a-f]{6}$/);
      expect(hex, name).not.toBe('#ffffff');
      const [r, , b] = rgb(hex);
      expect(r! - b!, `${name} ${hex}`).toBeGreaterThanOrEqual(4);
    },
  );

  it('solid bars take the canvas itself, so they never read as a band', () => {
    expect(resolve('--ch-page-top', false)).toBe('#f4f3ec');
    expect(resolve('--ch-page-mid', false)).toBe('#f4f3ec');
  });

  it('at night the card is #2f3530 and lifts off the page', () => {
    expect(resolve('--ch-card-bg', true)).toBe('#2f3530');
    expect(ratio(resolve('--ch-card-bg', true), resolve('--ch-workspace', true))).toBeGreaterThan(1.1);
  });
});

it('gives both roles one page and one set of heading inks', () => {
  const shared = new Map<string, string>();
  const oneRole: string[] = [];
  tokens.walkRules((rule) => {
    if (/data-ch-role=/.test(rule.selector)) oneRole.push(rule.selector);
    if (rule.selector.includes('[data-ch-role]') && !rule.selector.startsWith("html[data-fw-theme='dark']")) {
      rule.walkDecls((d) => { shared.set(d.prop, d.value); });
    }
  });
  // Neither role has a token of its own: one look (Nick, 30 Dec 2026).
  expect(oneRole).toEqual([]);
  // The page is set for everyone, not scoped to the role attribute at all.
  for (const prop of ['--ch-workspace', '--ch-bg-page', '--ch-light-canvas', '--ch-feature-bg', '--ch-radius-card']) expect(shared.has(prop), prop).toBe(false);
  expect(shared.get('--ch-panel-head-ink')).toBe('var(--ch-text-primary)');
  expect(shared.has('--ch-band-accent')).toBe(false);
});

it('keeps the iPhone header one green, from the bar through its lip and whatever hangs under it', () => {
  const bar: string[] = [];
  tokens.walkDecls('--ch-phone-bar-bg', (d) => { bar.push(d.value); });
  expect(bar).toEqual(['var(--ch-green-800)']);
  const shell = readFileSync(join(process.cwd(), 'src/clubhouse/styles/shell.css'), 'utf8');
  const lip = shell.slice(shell.indexOf(".ch-pbar::after {\n    --ch-lip"), shell.indexOf('translate: 0 -120px'));
  expect(lip).toContain('background: var(--ch-phone-bar-bg);');
  // Night no longer swaps the bar for the darker frame green, which left the lip a shade off.
  expect(shell).not.toMatch(/background: var\(--ch-light-bar\), var\(--ch-frame\)/);
});
