import { readFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { ratchet, ROOT, slack, walk, withoutPressedMirrors, type Hit } from './_scan';

/**
 * B4: what floats lifts. In dark, sheets, the modal, popovers (menus and the bell are popovers) and the peek sit on
 * --ch-bg-elevated, lighter than the cards; and every frosted surface blurs from --ch-glass-blur, so Reduce
 * Transparency and Increase Contrast (which set it to 0) flatten it.
 */
// Pressed mirrors (_scan.ts) are counted once, by their [data-ch-pressed] twin.
const css = (name: string) => withoutPressedMirrors(readFileSync(join(ROOT, 'styles', name), 'utf8').replace(/\/\*[\s\S]*?\*\//g, ''));
const darkBlock = () => {
  const t = css('tokens.css');
  const from = t.indexOf("html[data-fw-theme='dark'] [data-ui='clubhouse'] {");
  return t.slice(from, t.indexOf('\n}\n', from));
};
const hexOf = (block: string, name: string) => new RegExp(`--${name}:\\s*(#[0-9a-f]{6});`).exec(block)?.[1];

describe('elevation tokens (B4)', () => {
  // Audit spec S1.3 and S1.6 (Nick, 15 Nov 2026): one raised step. The card's own values are RD-011's (2026-12-23):
  // #3b433c over the #333a34 card at night, and by day #fffefb over the #fcfaf5 card, the one step that floats, carried by --ch-elevation-raised. The unused second step
  // (--ch-bg-elevated-2) is gone.
  it('in dark, the raised step is lighter than the card', () => {
    const dark = darkBlock();
    const [surface, raised] = ['ch-bg-surface', 'ch-bg-elevated'].map((n) => hexOf(dark, n));
    expect(surface).toBe('#2f3530');
    expect(raised).toBe('#39413a');
    expect(css('tokens.css')).not.toContain('--ch-bg-elevated-2');
  });

  it('in light, the raised step is a hair lighter than the cream card, and not white', () => {
    const light = css('tokens.css');
    expect(hexOf(light, 'ch-bg-surface')).toBe('#fefdf9');
    expect(hexOf(light, 'ch-bg-elevated')).toBe('#fffefb');
    expect(hexOf(light, 'ch-bg-elevated')).not.toBe('#ffffff');
  });

  it.each([
    ['controls.css', '.ch-modal__panel'],
    ['ui.css', '.ch-popover'],
    ['ui.css', '.ch-peek__card'],
    ['ui.css', '.ch-peek__menu'],
  ])('%s %s: dark sits on the elevated surface', (file, selector) => {
    const rules = [...css(file).matchAll(/([^{}]*)\{([^{}]*)\}/g)].filter(
      (m) => m[1]!.includes("[data-fw-theme='dark']") && m[1]!.split(',').some((s) => s.trim().endsWith(selector)) && /background:/.test(m[2]!),
    );
    expect(rules.length).toBeGreaterThan(0);
    for (const r of rules) expect(r[2]).toMatch(/background: var\(--ch-bg-elevated\);/);
  });

  it('every backdrop blur comes from the glass token', () => {
    const raw: string[] = [];
    for (const file of walk(join(ROOT, 'styles'), /\.css$/)) {
      // Declarations only: an @supports condition names the property too.
      for (const m of css(basename(file)).matchAll(/^\s*(?:-webkit-)?backdrop-filter:\s*([^;]+);/gm)) {
        // Ask's message bar and its Latest key (Nick, 22 Dec 2026) and sign in's panel (Nick, 23 Dec 2026) are Liquid Glass, a recipe of their own, in those files only.
        if (['coachhelm-ask-a.css', 'auth.css'].includes(basename(file)) && m[1]!.trim() === 'var(--ch-lg-filter)') continue;
        // Ask's pop-ups (RD-010, Nick's pick, 23 Dec 2026): the page behind is only blurred and the line's sheet is frosted, in Ask's file only.
        if (basename(file) === 'coachhelm-ask-a.css' && /^var\(--ch-ask-a-(?:pop-filter|pop-filter-desk|sheet-filter)\)$/.test(m[1]!.trim())) continue;
        // The two floating composers (30 Dec 2026): one token, itself only the house recipe or none (glass-recipe.test.ts).
        if (['coachhelm-ask-a.css', 'messages.css'].includes(basename(file)) && m[1]!.trim() === 'var(--ch-composer-filter)') continue;
        // The bar material's recipe (--ch-glass-filter, Mat1) is built from --ch-glass-blur in tokens.css.
        if (m[1]!.trim() !== 'none' && !m[1]!.includes('var(--ch-glass-blur)') && m[1]!.trim() !== 'var(--ch-glass-filter)') raw.push(`${basename(file)}: ${m[1]}`);
      }
    }
    expect(raw).toEqual([]);
  });

  /**
   * Row 40: raw shadows are counted per file, so one can't move between files under a single total (auditor, #2361).
   * Most left are rings, wells and halos (state and colour families); a drop shadow is counted on its own, and both
   * only fall as screens move onto the three levels (reading, raised, overlay).
   */
  it('raw shadows and raw drop shadows only fall, file by file', () => {
    const raw: Hit[] = [];
    const drops: Hit[] = [];
    for (const file of walk(join(ROOT, 'styles'), /\.css$/)) {
      if (file.endsWith('tokens.css')) continue;
      for (const m of css(basename(file)).matchAll(/box-shadow:\s*([^;]+);/g)) {
        const v = m[1]!.trim();
        if (v.includes('var(') || v === 'none' || v === 'inherit') continue;
        const hit = { file: `styles/${basename(file)}`, line: 0, text: v };
        raw.push(hit);
        // A drop shadow: an outer layer with a blur (its third length), not a spread-only ring.
        const drop = v.split(/,(?![^(]*\))/).some((l) => {
          const t = l.trim();
          if (/(?:^|\s)inset(?:\s|$)/.test(t)) return false;
          const n = [...t.matchAll(/(-?[\d.]+)(?:px)?(?=\s|$)/g)].map((x) => Number(x[1]));
          return n.length >= 3 && n[2]! > 0;
        });
        if (drop) drops.push(hit);
      }
    }
    for (const [found, allow] of [[raw, RAW_SHADOW], [drops, RAW_DROP]] as const) {
      expect(ratchet(found, allow)).toEqual({ over: [], stale: [] });
      expect(slack(found, allow)).toEqual([]);
    }
  });

  it('three levels: reading, raised and overlay, in light and dark; floating is gone (MOTION-AND-VISUAL 4.6)', () => {
    const t = css('tokens.css');
    // The reading level is the one card (styles/__tests__/depth.test.ts): --ch-elevation-card holds its light and dark
    // values and --ch-elevation-reading is its older name.
    for (const level of ['card', 'raised', 'overlay']) expect(t.match(new RegExp(`--ch-elevation-${level}:`, 'g'))?.length, level).toBeGreaterThanOrEqual(2);
    expect(t).toMatch(/--ch-elevation-reading: var\(--ch-elevation-card\);/);
    expect(t).not.toMatch(/--ch-elevation-floating:/);
    for (const file of walk(join(ROOT, 'styles'), /\.css$/)) expect(css(basename(file)), basename(file)).not.toMatch(/var\(--ch-elevation-floating\)/);
  });

  /** Row 40: a surface on the green or ink casts a tinted drop from the tokens, not a hand-set one. */
  it.each([
    ['rounds-track.css', '.ch-rt-hno', 'green-3'],
    ['ui.css', '.ch-toast', 'ink'],
    ['stats.css', '.ch-st-updating', 'ink'],
  ])('%s %s casts --ch-drop-%s', (file, selector, drop) => {
    const rule = [...css(file).matchAll(/([^{}]*)\{([^{}]*)\}/g)].find((m) => m[1]!.trim() === selector);
    expect(rule?.[2]).toMatch(new RegExp(`box-shadow: var\\(--ch-drop-${drop}\\);`));
    expect(css('tokens.css')).toMatch(new RegExp(`--ch-drop-${drop}: [^;]+;`));
  });

  it('a phone scroller fades over the edge-fade token', () => {
    expect(css('tokens.css')).toMatch(/--ch-edge-fade: 28px;/);
    expect(css('ui.css')).toMatch(/@media \(max-width: 820px\)[^{]*\{\s*\.ch-hscroll \{\s*--ch-hs-fade: var\(--ch-edge-fade\);/);
  });
});

/** Raw box-shadows per stylesheet on 2026-10-24 (row 40): rings, wells, halos and drops. Only falls. */
const RAW_SHADOW: Record<string, number> = {
  'styles/auth.css': 4,
  'styles/calendar.css': 25,
  'styles/classes.css': 6,
  'styles/controls.css': 4,
  'styles/home.css': 5,
  'styles/hub.css': 3,
  'styles/messages.css': 7,
  'styles/onboard.css': 15,
  'styles/qualifiers.css': 7,
  'styles/roster.css': 2,
  'styles/rounds-setup.css': 10,
  'styles/rounds-track.css': 12,
  'styles/rounds.css': 18,
  'styles/settings.css': 1,
  'styles/shell.css': 7,
  'styles/stats.css': 28,
  'styles/ui.css': 13,
};

/** Raw drop shadows per stylesheet on 2026-10-24 (row 40): tinted lifts under green and ink surfaces. Only falls. */
const RAW_DROP: Record<string, number> = {
  'styles/auth.css': 2,
  'styles/classes.css': 1,
  'styles/onboard.css': 6,
  'styles/settings.css': 1,
  'styles/shell.css': 1,
};
