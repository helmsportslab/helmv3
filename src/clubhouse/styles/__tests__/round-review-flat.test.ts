import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import postcss from 'postcss';
import { describe, expect, it } from 'vitest';
import { tokenHex, tokenValue, type Theme } from '../../__tests__/_tokens';

/**
 * Round review's marks keep their meaning: a gain, par and a loss each read their own chart fill, and no mark hand-writes
 * a color. Score text reads on whatever is behind it. Whether a surface or a mark is flat is the design's to decide (docs/design/DESIGN_GUIDE.md).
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
  it('putt columns read the chart fills: gain, the flat grey and the amber loss fill', () => {
    expect(marks.length).toBeGreaterThan(20);
    const fill = (sel: string) => marks.filter((d) => d.sel === sel && d.prop === 'background').map((d) => d.value);
    expect(fill('.ch-rv .ch-rzpt__c i')).toEqual(['var(--ch-rz-two)']);
    // The par fill stood at 1.8 to 1 on the card and 1.3 at night, under the 3 a mark needs (full check, 31 Dec 2026).
    expect(decls('rounds.css').filter((d) => d.sel === '.ch-rv' && d.prop === '--ch-rz-two').map((d) => d.value)).toEqual(['color-mix(in srgb, var(--ch-chart-flat) 75%, var(--ch-card-bg))']);
    expect(fill('.ch-rv .ch-rzpt__c i.is-one')).toEqual(['var(--ch-chart-gain-fill)']);
    expect(fill('.ch-rv .ch-rzpt__c i.is-three')).toEqual(['var(--ch-chart-loss-fill)']);
  });
  it('no literal colour in a mark rule', () => {
    expect(marks.filter((d) => /#[0-9a-f]{3,8}\b|rgb\(/i.test(d.value)).map((d) => `${d.sel} { ${d.prop}: ${d.value} }`)).toEqual([]);
  });
});

/**
 * Score text stays readable (docs/design/DESIGN_GUIDE.md, Text contrast): 4.5:1, or 3:1 for large text, in light and dark.
 * Any fill is allowed, a gradient included, which is measured at its worst stop. A text color is measured on the fill its own
 * rule sets, else on the nearest fill its selector sits inside, else on the page and the card.
 */
type Rule = { sel: string; theme: Theme | 'both'; color?: string; bg?: string; font?: string };
const DARK = "html[data-fw-theme='dark'] ";

function rules(file: string, keep: RegExp): Rule[] {
  const by = new Map<string, Rule>();
  for (const d of decls(file)) {
    const dark = d.sel.startsWith(DARK);
    const sel = dark ? d.sel.slice(DARK.length) : d.sel;
    if (!keep.test(sel) || /forced-colors|print/.test(d.media)) continue;
    const key = `${dark} ${d.media} ${sel}`;
    const r: Rule = by.get(key) ?? { sel, theme: dark ? 'dark' : 'both' };
    if (d.prop === 'color' && !/^(?:inherit|currentcolor)$/i.test(d.value)) r.color = d.value;
    if (/^background(?:-color|-image)?$/.test(d.prop) && !/^(?:none|transparent|inherit)$/.test(d.value)) r.bg = d.value;
    if (d.prop === 'font') r.font = d.value;
    by.set(key, r);
  }
  return [...by.values()];
}

/** Every var() in a value replaced by what it stands for in a theme. */
function resolve(value: string, theme: Theme): string {
  let out = value;
  for (let i = 0; i < 12 && out.includes('var(--ch-'); i++) out = out.replace(/var\((--ch-[\w-]+)(?:,\s*([^()]*))?\)/g, (all, name: string, fallback?: string) => tokenValue(name, theme) ?? fallback ?? all);
  return out;
}
type RGB = number[];
const rgb = (hex: string): RGB => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
/** Every color in a value, each laid over what is under it when it is see-through. */
function colors(value: string, theme: Theme, under: RGB): RGB[] {
  const text = resolve(value, theme);
  const found = [...text.matchAll(/#([0-9a-f]{3,8})\b|rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)(?:\s*[/,]\s*([\d.]+)(%?))?\s*\)/gi)];
  // A color this can't read (color-mix, oklch) has to be a token with a hex, or it would pass unmeasured.
  if (!found.length || /color-mix|oklch|oklab|hsl|\blab\(|\blch\(|var\(/.test(text)) throw new Error(`can't measure "${value}" (${theme}): ${text}`);
  return found.map((m) => {
    let c: RGB;
    let a = 1;
    if (m[1]) {
      const h = m[1].length < 6 ? [...m[1]].map((x) => x + x).join('') : m[1];
      c = rgb(`#${h}`);
      if (h.length === 8) a = parseInt(h.slice(6), 16) / 255;
    } else {
      c = [Number(m[2]), Number(m[3]), Number(m[4])];
      if (m[5]) a = Number(m[5]) / (m[6] ? 100 : 1);
    }
    return c.map((v, i) => v * a + under[i]! * (1 - a));
  });
}
const lum = (c: RGB) => {
  const [r, g, b] = c.map((v) => (v / 255 <= 0.03928 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
};
const ratio = (a: RGB, b: RGB) => (Math.max(lum(a), lum(b)) + 0.05) / (Math.min(lum(a), lum(b)) + 0.05);
/** 24px, or 18.66px bold, is large text. A rule that sets no font counts as small. */
const need = (font: string | undefined, theme: Theme) => {
  const m = /(?:^|\s)(\d{3})?\s*(?:calc\(\s*)?([\d.]+)(?:px)?(?:\s*\*|\/|\s)/.exec(resolve(font ?? '', theme));
  const px = Number(m?.[2] ?? 0);
  return px >= 24 || (px >= 18.66 && Number(m?.[1] ?? 0) >= 700) ? 3 : 4.5;
};

/** The pairs that can't be read, worst stop first. */
function unreadable(all: Rule[], theme: Theme): string[] {
  // A night rule for the same selector replaces what the day rule set.
  const night = (r: Rule, k: 'color' | 'bg') => theme === 'dark' && r.theme === 'both' && all.some((n) => n.theme === 'dark' && n.sel === r.sel && n[k]);
  const here = all
    .filter((r) => r.theme === 'both' || r.theme === theme)
    .map((r): Rule => ({ ...r, color: night(r, 'color') ? undefined : r.color, bg: night(r, 'bg') ? undefined : r.bg }));
  const bases = ['ch-bg-page', 'ch-bg-surface'].map((t) => rgb(tokenHex(t, theme)));
  const fills = here.filter((r) => r.bg);
  const inside = (sel: string) => fills.filter((f) => sel.startsWith(`${f.sel} `)).sort((a, b) => b.sel.length - a.sel.length)[0];
  const bad = new Set<string>();
  const check = (text: Rule, fill: Rule | undefined) => {
    for (const base of bases) {
      for (const bg of fill ? colors(fill.bg!, theme, base) : [base]) {
        const r = Math.min(...colors(text.color!, theme, bg).map((c) => ratio(c, bg)));
        if (r < need(text.font, theme)) bad.add(`${theme}: ${text.sel} { color: ${text.color} } on ${fill ? `${fill.sel} { ${fill.bg} }` : 'the page or card'}: ${r.toFixed(2)}`);
      }
    }
  };
  const texts = here.filter((r) => r.color);
  for (const t of texts) check(t, t.bg ? t : inside(t.sel));
  // A fill that names no text color of its own: the text set inside it, or else any of the group's text that sits on no other fill.
  for (const f of fills.filter((x) => !x.color)) {
    const own = texts.filter((t) => t.sel.startsWith(`${f.sel} `));
    if (!own.length) for (const t of texts.filter((x) => !x.bg && !inside(x.sel))) check(t, f);
  }
  return [...bad];
}

describe('score text reads on what is behind it, in light and dark', () => {
  // The drawn layers: the review's nines, and the player's Rounds (approved design A, 31 Dec 2026): a row, its month's band and the
  // fills they take under a mouse, a press or a selection; then the plates a score to par stands on, each its own pair.
  const review = rules('rounds.css', /^\.ch-rv(?:\.is-phone)? \.ch-rv-nine\b/);
  const list = rules('rounds.css', /^(?:a?\.ch-rd-sc(?:__(?:date|k)|:hover|\[data-ch-pressed\])?|\.ch-rd-grp__(?:band|h|sum)|\.ch-root \.ch-rd-sc \.ch-rd-sc__k > \.ch-badge\.ch-badge--neutral|\.ch-rd-lib:not\(\.is-phone\) :is\(\.ch-rd-grp__band, .+\))$/);
  const plates = rules('rounds-frame.css', /^\.ch-rf-plate(?:\.is-[a-z0-9-]+)?$/);
  const marks = (['birdie', 'eagle', 'bogey', 'double'] as const).map((m) => ({ m, set: rules('ui.css', new RegExp(`^\\.ch-score--${m}$`)) }));

  for (const theme of ['light', 'dark'] as const) {
    it(`the review scorecard, ${theme}`, () => {
      expect(review.filter((r) => r.color).length).toBeGreaterThan(3);
      expect(unreadable(review, theme)).toEqual([]);
    });
    it(`the Rounds rows, ${theme}`, () => {
      expect(list.filter((r) => r.color).length).toBeGreaterThan(3);
      expect(list.filter((r) => r.bg).length).toBeGreaterThan(3);
      // The desk's own night fill, a step lighter than the card, is measured too.
      expect(list.some((r) => r.theme === 'dark' && r.bg === 'var(--ch-bg-elevated)')).toBe(true);
      expect(unreadable(list, theme)).toEqual([]);
      // The plates' ink, and the four filled ones (even is an outline).
      expect([plates.filter((r) => r.color).length, plates.filter((r) => r.bg).length]).toEqual([2, 4]);
      expect(unreadable(plates, theme)).toEqual([]);
    });
    it(`the marks around a score, ${theme}`, () => {
      for (const { m, set } of marks) {
        const last = (k: 'color' | 'bg') => set.filter((r) => r[k] && (r.theme === 'both' || r.theme === theme)).at(-1)?.[k];
        const mark: Rule = { sel: `.ch-score--${m}`, theme: 'both', color: last('color') ?? 'var(--ch-text-primary)', bg: last('bg') };
        expect(unreadable([mark], theme)).toEqual([]);
      }
    });
  }

  it('would catch dark green behind dark score text, as a fill or as a gradient', () => {
    const text: Rule = { sel: '.a b', theme: 'both', color: 'var(--ch-text-primary)' };
    for (const bg of ['#0f4a2f', 'linear-gradient(180deg, #ffffff, #0f4a2f)']) expect(unreadable([text, { sel: '.a', theme: 'both', bg }], 'light')).toHaveLength(1);
    // Light text on the same green is a fair choice.
    expect(unreadable([{ ...text, color: '#ffffff' }, { sel: '.a', theme: 'both', bg: '#0f4a2f' }], 'light')).toEqual([]);
  });
});
