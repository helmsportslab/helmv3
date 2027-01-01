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
const held = (dark: boolean) => {
  const out: Record<string, string> = {};
  for (const r of rules) {
    if (!r.selector.includes('.ch-df-pop')) continue;
    if (dark ? r.selector.includes(':not([data-fw-theme') : r.selector.startsWith("html[data-fw-theme='dark']")) continue;
    r.walkDecls((d) => void (out[d.prop] = d.value));
  }
  return out;
};

describe('shot entry keeps the live look', () => {
  it('reaches no other page: every rule starts at a frame marked data-ch-entry', () => {
    expect(rules.length).toBeGreaterThan(8);
    for (const r of rules) for (const s of r.selectors) expect(s).toMatch(/^(?:html(?:\[[^\]]+\]|:not\(\[[^\]]+\]\))? )?\.ch-root\[data-ch-entry\](?::not\(\[data-motion='off'\]\))? /);
  });

  it('sets values inside the page, so the sidebar, top bar and bell keep the redesign', () => {
    for (const r of rules) {
      const tokens = r.nodes.some((n) => n.type === 'decl' && n.prop.startsWith('--ch-'));
      if (tokens) expect(r.selector).toMatch(/\.ch-frame-route|\.ch-canvas$|\.ch-modal--over/);
    }
    const canvas = rules.find((r) => r.selector.endsWith('.ch-canvas'))!;
    expect(canvas.nodes.map((n) => (n as postcss.Declaration).prop)).toEqual(['--ch-workspace', '--ch-light-canvas', '--ch-page-paint']);
  });

  it('holds the raised card with its gray edge, day and night', () => {
    const day = held(false);
    const night = held(true);
    expect(day['--ch-elevation-card']).toContain('0 0 0 1px #8f8b81, 0 7px 0 1px #837f75');
    expect(night['--ch-elevation-card']).toContain('0 0 0 1px #0a0d0b, 0 7px 0 1px #060807');
    for (const t of [day, night]) {
      expect(t['--ch-radius-card']).toBe('14px');
      // Unset, so each title row takes its fallback, the green band.
      for (const p of ['bg', 'ink', 'accent']) expect(t[`--ch-panel-head-${p}`]).toBe('initial');
    }
    expect(day['--ch-page-top']).toBe('#dcd6c8');
    // A phone paints the page with this while it slides in; the canvas must be the same paper, or the page changes color on arrival.
    const canvas = rules.find((r) => r.selector.endsWith('.ch-canvas'))!;
    canvas.walkDecls('--ch-light-canvas', (d) => expect(day['--ch-light-canvas']).toBe(d.value));
    expect(day['--ch-bg-page']).toBe('#c9c2b1');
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
