import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { ROOT } from './_scan';

/**
 * Two rules of the same weight are settled by the sheet that loads last, and that differs: `next build` loads base, ui and shell.css once,
 * ahead of the sheets that refine them, while the dev server loads them again after the frame's (app/golf/loading.tsx brings its own copy).
 * Every toggle was a box there and a pill in the app (Nick, 22 Dec 2026), so a local picture was not what ships. Where a later sheet
 * refines one of the shared ones on the same element, it wins on weight.
 */
type Rule = { sel: string; body: string };
const rules = (file: string): Rule[] => {
  const css = readFileSync(join(ROOT, 'styles', file), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
  return [...css.matchAll(/([^{}]*)\{([^{}]*)\}/g)].flatMap((m) =>
    m[1]!.split(/,(?![^(]*\))/).map((s) => ({ sel: s.trim().replace(/\s+/g, ' '), body: m[2]! })),
  );
};
const props = (body: string) => new Set([...body.matchAll(/(?:^|;)\s*([a-z-]+)\s*:/g)].map((m) => m[1]!));
const find = (file: string, sel: string, prop: string): Rule => {
  const hit = rules(file).find((r) => r.sel === sel && props(r.body).has(prop));
  if (!hit) throw new Error(`${file} has no \`${sel}\` that sets ${prop}`);
  return hit;
};

/** A selector's weight as one number: classes, attributes and pseudo-classes in hundreds, elements in ones; `:is()`, `:not()` and `:has()` weigh their heaviest argument. */
const weight = (sel: string): number => {
  let inner = 0;
  const outer = sel.replace(/:(is|not|has|where)\(((?:[^()]|\([^()]*\))*)\)/g, (_, fn: string, args: string) => {
    if (fn !== 'where') inner += Math.max(...args.split(/,(?![^(]*\))/).map(weight));
    return '';
  });
  const classes = outer.match(/\.[\w-]+|\[[^\]]*\]|(?<!:):(?!:)[\w-]+/g)?.length ?? 0;
  const elements = outer.replace(/\.[\w-]+|\[[^\]]*\]|:{1,2}[\w-]+/g, ' ').match(/[a-z][\w-]*/g)?.length ?? 0;
  return inner + classes * 100 + elements;
};

describe('the look does not depend on which stylesheet loads last', () => {
  it('weighs a selector the way a browser does', () => {
    expect(weight('.ch-well')).toBe(100);
    expect(weight('.ch-root p')).toBe(101);
    expect(weight('.ch-topbar:has(.ch-menubtn)')).toBe(200);
    expect(weight(".ch-root .ch-topbar:is([data-phone='root'], [data-phone='start']) .ch-topbar__group > *")).toBe(400);
  });

  it('a toggle’s track is a pill: its corner outweighs the well’s own', () => {
    const well = find('base.css', '.ch-well', 'border-radius');
    const track = find('controls.css', '.ch-seg.ch-well', 'border-radius');
    expect(track.body).toMatch(/border-radius: var\(--ch-radius-seg\);/);
    // Half the tallest toggle (lg, 38) plus its inset: full ends on one row at any Text Size.
    expect(readFileSync(join(ROOT, 'styles', 'tokens.css'), 'utf8')).toMatch(/--ch-radius-seg: calc\(19 \* var\(--ch-type-k\) \+ var\(--ch-seg-inset\)\);/);
    expect(weight(track.sel)).toBeGreaterThan(weight(well.sel));
  });

  it('the bell is a slice of its capsule: what the slice sets outweighs the bell’s own disc', () => {
    const bar = ".ch-root .ch-topbar:is([data-phone='root'], [data-phone='start'])";
    const disc = find('shell.css', `${bar} .ch-bell`, 'background');
    const slice = find('top-bar.css', `${bar} .ch-topbar__group > .ch-bell`, 'background');
    expect(weight(slice.sel)).toBeGreaterThan(weight(disc.sel));
    // The disc's paint and the margin that held it in place are all set again by the slice.
    for (const p of ['margin', 'border', 'border-radius', 'background', 'box-shadow', 'color']) expect(props(slice.body)).toContain(p);
  });

  it('the phone bar’s left edge: with the menu key in it, the key’s inset outweighs every edge the shell sets', () => {
    const inset = find('section-menu.css', '.ch-topbar:has(.ch-menubtn)', 'padding-left');
    const edges = rules('shell.css').filter((r) => /(^| )\.ch-topbar(?![\w-])[^ >]*$/.test(r.sel) && [...props(r.body)].some((p) => /^padding(-left|-inline.*)?$/.test(p)));
    expect(edges.length).toBeGreaterThan(0);
    expect(edges.filter((r) => weight(r.sel) >= weight(inset.sel)).map((r) => r.sel)).toEqual([]);
  });

  it('Home’s brief keeps its 4px under the greeting: it outweighs the reset', () => {
    const reset = find('base.css', '.ch-root p', 'margin');
    const brief = find('home.css', '.ch-hm > .ch-h-bhead > p', 'margin');
    expect(weight(brief.sel)).toBeGreaterThan(weight(reset.sel));
  });
});
