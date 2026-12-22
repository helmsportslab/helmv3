import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import postcss, { type AtRule } from 'postcss';
import { describe, expect, it } from 'vitest';
import { code, ROOT, walk } from './_scan';

/**
 * A stylesheet stays on the page once a screen has brought it. So a screen's own sheet that restyles a shared piece also restyles it on
 * every screen opened after it, and the look depends on where you have been: with Roster opened first, Calendar's empty state stacked its
 * buttons; with Calendar never opened, New message drew no switches (Nick, 22 Dec 2026: "an issue before with flags or versions").
 * A shared piece (drawn by `ui/` or `shell/`) takes its look from a sheet every page loads; a screen's sheet names the screen's own part.
 */
const SRC = resolve(ROOT, '..');
const files = [...walk(ROOT, /\.tsx?$/), ...walk(join(SRC, 'app/golf'), /\.tsx?$/)].filter((f) => !f.includes('/preview/'));
const isShared = (f: string) => /\/clubhouse\/(ui|shell)\//.test(f) || /\/(layout|app\/golf\/loading)\.tsx$/.test(f);

/** Each stylesheet and whether every page loads it: the frame, a layout or a shared component imports it. */
const sheets = new Map<string, boolean>();
for (const f of files) {
  for (const m of readFileSync(f, 'utf8').matchAll(/^import ['"]([^'"]+\.css)['"]/gm)) {
    const css = m[1]!.startsWith('@/') ? join(SRC, m[1]!.slice(2)) : resolve(dirname(f), m[1]!);
    if (existsSync(css)) sheets.set(css, sheets.get(css) || isShared(f));
  }
}

/** What the shared pieces draw: their class names and data attributes, not the ones they only look for (`.ch-x`, `[data-x]`). */
const drawn = new Set<string>();
for (const f of files.filter((x) => /\/clubhouse\/(ui|shell)\//.test(x))) {
  for (const m of code(f).matchAll(/(?<![.[\w-])(?:(?:ch|is|has)-|data-|aria-)[\w-]+/g)) drawn.add(m[0]);
}

/** A sheet's rules as shown on screen: print, keyframes and rules that only name tokens (they draw nothing) aside. */
function rules(file: string) {
  const out: { line: number; sel: string }[] = [];
  postcss.parse(readFileSync(file, 'utf8')).walkRules((rule) => {
    for (let up = rule.parent; up && up.type !== 'root'; up = up.parent as typeof up) {
      if (up.type === 'atrule' && /^(keyframes|media)$/.test((up as AtRule).name) && ((up as AtRule).name === 'keyframes' || /^print/.test((up as AtRule).params))) return;
    }
    if (rule.nodes.every((n) => n.type !== 'decl' || n.prop.startsWith('--'))) return;
    for (const sel of rule.selectors) out.push({ line: rule.source?.start?.line ?? 0, sel: sel.replace(/\s+/g, ' ') });
  });
  return out;
}

/** The screen's own part of a selector: a class or attribute no shared piece draws, a page or state named by its value, or an id. */
const namesItsOwn = (sel: string) =>
  /#[\w-]|\[data-ch(-code)?=/.test(sel) ||
  [...sel.matchAll(/\.([\w-]+)/g)].some((m) => !drawn.has(m[1]!) && m[1] !== 'dark') ||
  [...sel.matchAll(/\[(data-[\w-]+)/g)].some((m) => !drawn.has(m[1]!) && !/^data-(ui|fw-theme)$/.test(m[1]!));

/** States a shared piece only takes from the one screen that asks for them. */
const ASKED_FOR: Record<string, RegExp> = {
  'styles/calendar.css': /^\.ch-wks(-pager\[data-frozen\]|__d\.is-drop)$/, // a day under a dragged event
  'styles/coachhelm-thread.css': /^\.ch-th-mk( \.ch-helm-wheel)?$/, // the thread's own mark, drawn by the shell's glyph
  'styles/messages.css': /^\.ch-toasts\.is-pill( |$)/, // the toast as Messages' pill (Toast.tsx, subscribePill)
};

describe('a screen’s stylesheet restyles only its own part', () => {
  const screens = [...sheets].filter(([, everywhere]) => !everywhere).map(([f]) => f);

  it('finds the sheets and what the shared pieces draw', () => {
    expect(screens.length).toBeGreaterThan(50);
    expect([...sheets].filter(([, everywhere]) => everywhere).map(([f]) => relative(ROOT, f))).toEqual(expect.arrayContaining(['styles/controls.css', 'styles/shell.css', 'styles/ui.css']));
    for (const c of ['ch-switch', 'ch-empty__action', 'ch-modal__titles', 'ch-menu__item', 'ch-delta', 'data-ch-crh']) expect(drawn).toContain(c);
  });

  it('no rule in a screen’s sheet reaches a shared piece on other screens', () => {
    const reach = screens.flatMap((f) => {
      const name = relative(ROOT, f);
      return rules(f)
        .filter((r) => !namesItsOwn(r.sel) && !ASKED_FOR[name]?.test(r.sel))
        .map((r) => `${name}:${r.line} ${r.sel}`);
    });
    expect(reach, 'put the rule in the shared sheet, or start it with the screen’s own class').toEqual([]);
  });

  it('a switch a form draws by hand has its look on every page', () => {
    const at = (sel: string) => [...sheets].filter(([f]) => rules(f).some((r) => r.sel === sel)).map(([f]) => relative(ROOT, f));
    expect(at('.ch-switch__t')).toEqual(['styles/controls.css']);
    expect(at('.ch-menu__item:disabled > :not(small)')).toEqual(['styles/controls.css']);
  });
});
