/**
 * Motion audit 2026-12-03, Lane 5 (decision 1): the command palette opens within 100ms, its panel alone moving, from .98
 * and clear, its dim with it; its field and rows never move; it closes in 110ms on ease-out (dialog-lifetime.ts, pinned
 * in lib/__tests__/dialog-origin.test.tsx for the dim). And the desk's hovers: a sidebar row or a roster row lights in the
 * first frame under a fine pointer and lets go over about 150ms; a focus ring is never animated.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import postcss, { type AtRule, type Declaration, type Rule } from 'postcss';
import { describe, expect, it } from 'vitest';

const STYLES = join(process.cwd(), 'src/clubhouse/styles');
const sheet = (f: string) => postcss.parse(readFileSync(join(STYLES, f), 'utf8'));
const decls = (rule: Rule) => Object.fromEntries((rule.nodes ?? []).filter((n): n is Declaration => n.type === 'decl').map((d) => [d.prop, d.value]));
function rulesFor(file: string, selector: string): Rule[] {
  const out: Rule[] = [];
  sheet(file).walkRules((r) => {
    if (r.selectors.some((s) => s.replace(/\s+/g, ' ') === selector)) out.push(r);
  });
  return out;
}
const media = (r: Rule) => (r.parent?.type === 'atrule' && (r.parent as AtRule).name === 'media' ? (r.parent as AtRule).params : '');

describe('the palette opens within 100ms, panel only', () => {
  it('its panel pops from .98 and clear over --ch-dur-palette on the iOS curve', () => {
    const [rule] = rulesFor('controls.css', ":where(.ch-modal[data-ch-pop='palette']) .ch-modal__panel");
    expect(rule).toBeDefined();
    const d = decls(rule!);
    expect(d['--ch-pop-from']).toBe('scale(0.98)');
    expect(d.animation).toBe('ch-pop var(--ch-dur-palette) var(--ch-ease-ios)');
    expect(readFileSync(join(STYLES, 'tokens.css'), 'utf8')).toMatch(/--ch-dur-palette:\s*100ms;/);
  });

  it('ch-pop moves only opacity and transform', () => {
    const props: string[] = [];
    sheet('controls.css').walkAtRules('keyframes', (k) => {
      if (k.params === 'ch-pop') k.walkDecls((d) => void props.push(d.prop));
    });
    expect([...new Set(props)].sort()).toEqual(['opacity', 'transform']);
  });

  it('the field and the rows never animate', () => {
    const CONTENT = /\.ch-cmd(-(field|input|list|item|label|detail|foot|empty|near|kbd|keys))?(?![\w-])|\[cmdk-/;
    const moving: string[] = [];
    for (const f of readdirSync(STYLES).filter((x) => x.endsWith('.css'))) {
      sheet(f).walkRules((r) => {
        if (!r.selectors.some((s) => CONTENT.test(s))) return;
        r.walkDecls(/^(animation|transition)(-name|-duration)?$/, (d) => {
          if (d.value !== 'none') moving.push(`${f} ${r.selector}: ${d.prop}`);
        });
      });
    }
    expect(moving).toEqual([]);
  });

  it('the palette (the glass search) asks for its own beat at a desk and the shared sheet’s rise on a phone, names its panel for the motion gate, and draws no motion of its own', () => {
    const src = readFileSync(join(process.cwd(), 'src/clubhouse/shell/command/GlassSearch.tsx'), 'utf8');
    expect(src).toMatch(/pop=\{sheet \? undefined : 'palette'\}/);
    expect(src).toMatch(/panelClassName="ch-cmd-panel /);
    expect(src).toMatch(/className=\{sheet \? 'ch-cmd-dialog ch-gl-sheet' : 'ch-cmd-dialog ch-gl-dialog'\}/);
    expect(src).not.toMatch(/from 'motion\/react'/);
  });
});

describe('desk hovers light at once and let go over about 150ms', () => {
  const FINE = '(hover: hover) and (pointer: fine)';
  const OUT = /^background-color calc\(var\(--ch-dur-press\) \* 1\.4\) var\(--ch-ease-out\)$/;
  const cases: Array<[file: string, base: string, hover: string]> = [
    ['top-bar.css', 'button.ch-teamswitch', 'button.ch-teamswitch:hover'],
    ['roster.css', '.ch-rs-row', '.ch-rs-row:not(.ch-rs-row--head):hover'],
  ];
  it.each(cases)('%s %s', (file, base, hover) => {
    const out = rulesFor(file, base).map((r) => decls(r).transition).filter(Boolean);
    expect(out.some((v) => OUT.test(v!))).toBe(true);
    const lit = rulesFor(file, hover);
    expect(lit.length).toBeGreaterThan(0);
    for (const r of lit) {
      expect(media(r)).toBe(FINE);
      expect(decls(r)['transition-duration']).toBe('0s');
    }
  });

  it('a sidebar row lights at once under a fine pointer', () => {
    for (const sel of ['.ch-navitem:hover', '.ch-navitem:hover svg']) {
      const [r] = rulesFor('shell.css', sel);
      expect(media(r!)).toBe(FINE);
      expect(decls(r!)['transition-duration']).toBe('0s');
    }
  });

  it('the account key’s wash is an opacity layer: lit at once, out over about 150ms', () => {
    const [layer] = rulesFor('shell.css', '.ch-identity::before');
    expect(decls(layer!).transition).toBe('opacity calc(var(--ch-dur-press) * 1.4) var(--ch-ease-out)');
    const [lit] = rulesFor('shell.css', '.ch-identity:hover::before');
    expect(media(lit!)).toBe(FINE);
    expect(decls(lit!)['transition-duration']).toBe('0s');
    const [key] = rulesFor('shell.css', '.ch-identity');
    expect(decls(key!).transition).toBeUndefined();
  });

  it('no focus ring is animated: nothing transitions outline or all in the shell, palette or roster sheets', () => {
    const bad: string[] = [];
    for (const f of ['shell.css', 'command.css', 'roster.css']) {
      sheet(f).walkDecls(/^transition(-property)?$/, (d) => {
        if (/(^|[\s,])(outline|outline-\w+|all)(\s|,|$)/.test(d.value)) bad.push(`${f} ${(d.parent as Rule).selector}: ${d.value}`);
      });
      sheet(f).walkRules(/:focus-visible/, (r) => {
        r.walkDecls(/^(transition|animation)/, (d) => {
          if (d.value !== 'none' && d.value !== '0s') bad.push(`${f} ${r.selector}: ${d.prop}`);
        });
      });
    }
    expect(bad).toEqual([]);
  });
});
