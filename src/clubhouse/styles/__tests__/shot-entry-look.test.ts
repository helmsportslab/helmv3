import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import postcss from 'postcss';
import { describe, expect, it } from 'vitest';

/**
 * Nick, 1 Jan 2027: shot entry ships with the live look (release 374272ae1) and keeps the newer fixes. Its look used to
 * move whenever a shared value did, so the values it is drawn from are held in shot-entry.css, for its own pages only.
 */
const css = (f: string) => readFileSync(join(process.cwd(), 'src/clubhouse', f), 'utf8');
const sheet = postcss.parse(css('styles/shot-entry.css'));

const rules: postcss.Rule[] = [];
sheet.walkRules((r) => {
  if (r.parent?.type !== 'atrule' || (r.parent as postcss.AtRule).name !== 'keyframes') rules.push(r);
});
/** The colors' own names in tokens.css, day or night, so a held value reads as what is painted. */
const contrast = (r: postcss.Node) => r.parent?.type === 'atrule' && (r.parent as postcss.AtRule).params.includes('prefers-contrast');
const named = (dark: boolean, more = false) => {
  const out: Record<string, string> = {};
  postcss.parse(css('styles/tokens.css')).walkDecls(/^--ch-entry-/, (d) => {
    if (contrast(d.parent as postcss.Rule) && !more) return;
    const night = (d.parent as postcss.Rule).selector.includes("[data-fw-theme='dark']");
    if (dark || !night) out[d.prop] = d.value;
  });
  return out;
};
const held = (dark: boolean, more = false) => {
  const out: Record<string, string> = {};
  const names = named(dark, more);
  for (const r of rules) {
    if (!r.selector.includes('.ch-df-pop') || (contrast(r) && !more)) continue;
    if (dark ? r.selector.includes(':not([data-fw-theme') : r.selector.startsWith("html[data-fw-theme='dark']")) continue;
    r.walkDecls((d) => void (out[d.prop] = d.value.replace(/^var\((--ch-entry-[\w-]+)\)$/, (_, n: string) => names[n] ?? 'missing')));
  }
  return out;
};

describe('shot entry keeps the live look', () => {
  it('reaches no other page: every rule starts at a frame marked data-ch-entry', () => {
    expect(rules.length).toBeGreaterThan(8);
    for (const r of rules) for (const s of r.selectors) expect(s).toMatch(/^(?:html(?:\[[^\]]+\]|:not\(\[[^\]]+\]\))? )?\.ch-root\[data-ch-entry\](?:\[aria-hidden\])?(?::not\(\[data-motion='off'\]\))?(?: |$)/);
  });

  it('sets values inside the page, so the sidebar, top bar and bell keep the redesign', () => {
    // Each selector that sets one of the app's own values ends inside the page, on the paper under it, or on a pop-up.
    const inside = /(?:\.ch-df-pop\)|\.ch-frame-route\[data-smenu\]|\.ch-canvas|\[data-ch-entry\]\[aria-hidden\]|\.ch-modal--over:not\(\.ch-gl-dialog\))$/;
    const chrome = /ch-(?:topbar|sidebar|nav|dock|bell|toast|strip|pbar)\b/;
    for (const r of rules) {
      const shared = r.nodes.some((n) => n.type === 'decl' && n.prop.startsWith('--ch-') && !n.prop.startsWith('--ch-entry-'));
      for (const s of r.selectors) {
        expect(s).not.toMatch(chrome);
        if (shared) expect(s).toMatch(inside);
      }
    }
    const canvas = rules.find((r) => r.selectors[0]!.endsWith('.ch-canvas'))!;
    expect(canvas.nodes.map((n) => (n as postcss.Declaration).prop)).toEqual(['--ch-workspace', '--ch-light-canvas', '--ch-page-paint']);
    // The copy of the page a phone slides away stands on the same paper.
    expect(canvas.selectors[1]).toMatch(/\[data-ch-entry\]\[aria-hidden\]$/);
  });

  // Nick, 1 Jan 2027, on the raised card's gray edge: every card lies flat with a thin line. Night takes the redesign's own.
  it('lays every card flat with a thin line, on the live page colors', () => {
    const day = held(false);
    const night = held(true);
    expect(day['--ch-elevation-card']).toBe('0 0 0 1px #cbd6cc, 0 3px 8px -3px rgb(24 54 42 / 0.15)');
    expect(night['--ch-elevation-card']).toBeUndefined();
    // No solid lip under any card: a shadow that drops is always blurred.
    for (const v of [...Object.values(day), ...Object.values(night)]) expect(v).not.toMatch(/0 [1-9]\d*px 0(?: 1px)? #/);
    for (const t of [day, night]) {
      expect(t['--ch-elevation-card-banded']).toBe('var(--ch-elevation-card)');
      expect(t['--ch-radius-card']).toBe('14px');
      // Unset, so each title row takes its fallback, the green band.
      for (const p of ['bg', 'ink', 'accent']) expect(t[`--ch-panel-head-${p}`]).toBe('initial');
    }
    expect(day['--ch-page-top']).toBe('#dcd6c8');
    // A phone paints the page with this while it slides in; the canvas must be the same paper, or the page changes color on arrival.
    const canvas = rules.find((r) => r.selectors[0]!.endsWith('.ch-canvas'))!;
    canvas.walkDecls('--ch-light-canvas', (d) => expect(d.value).toBe('var(--ch-entry-light-canvas)'));
    expect(day['--ch-light-canvas']).toBe('radial-gradient(150% 900px at 0% 0%, #dcd6c8 0%, #c9c2b1 100%)');
    expect([...Object.values(day), ...Object.values(night)]).not.toContain('missing');
    expect(day['--ch-bg-page']).toBe('#c9c2b1');
  });

  it('strengthens the card line with Increase Contrast on, day and night', () => {
    for (const dark of [false, true]) {
      const t = held(dark, true);
      for (const p of ['--ch-paper-edge', '--ch-elevation-card', '--ch-elevation-card-pressed']) expect(t[p]).toMatch(/^0 0 0 1px var\(--ch-border-control\)/);
    }
  });

  it('leaves the night contrast fixes alone', () => {
    for (const p of Object.keys(held(true))) expect(p).not.toMatch(/--ch-(switch|skel|press-well)/);
  });

  it('dims the page behind a pop-up and never blurs it', () => {
    const blur = rules.filter((r) => r.selector.includes('::backdrop'));
    expect(blur).toHaveLength(1);
    blur[0]!.walkDecls((d) => expect(d.value).toBe('none'));
  });

  it('loads last, on a page frame that resolves the tokens itself', () => {
    const frame = css('shell/ClubhouseFrame.tsx');
    const sheets = [...frame.matchAll(/import '\.\.\/styles\/([\w-]+)\.css'/g)].map((m) => m[1]);
    expect(sheets.at(-1)).toBe('shot-entry');
    expect(frame).toContain('ownTokens={shotEntry(pathname)}');
  });
});
