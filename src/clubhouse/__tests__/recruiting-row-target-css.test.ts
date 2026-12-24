import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { ROOT } from './_scan';

/**
 * RD-009 I-2: on the desktop Recruiting list each name's click target is a pseudo-element drawn over its whole row.
 * Safari does not place it against the row (`position: relative` on a <tr> is ignored there), so every target covered
 * the whole table and any click opened the last prospect. The row's header cell holds it instead.
 */
const css = readFileSync(join(ROOT, 'styles', 'recruiting.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
const rules = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((m) => ({ sel: m[1]!.trim(), body: m[2]! }));
const body = (sel: string) =>
  rules
    .filter((r) => r.sel === sel)
    .map((r) => r.body)
    .join('\n');

describe("a prospect's row opens that prospect in Safari", () => {
  it('the name cell, not the table row, holds the click target', () => {
    expect(body(".ch-rec-tb th[scope='row']")).toContain('position: relative');
    const rows = rules.filter((r) => /(^|[\s>+~,])tr(?![\w-])[^\s,]*$/m.test(r.sel) && r.body.includes('position: relative'));
    expect(rows.map((r) => r.sel)).toEqual([]);
  });
  it.each([
    ['.ch-rec-tb__name::after', '100cqi'],
    ['.ch-rec[data-canopy] .ch-rec-tb__name::before', '100cqi'],
  ])('%s starts at the cell and is as wide as the table', (sel, width) => {
    expect(body(sel)).toContain(`width: ${width}`);
  });
  it('the list is the container those widths are measured from', () => {
    expect(body('.ch-rec-list')).toContain('container-type: inline-size');
    expect(body('.ch-rec[data-canopy] .ch-rec-tb')).toContain('width: 100%');
  });
  // REC-C8: the table was 24px wider than its sheet's column, and the words at both edges were cut off.
  it('the table stays inside the sheet: as wide as the list, with no pull past its sides', () => {
    expect(body('.ch-rec[data-canopy] .ch-rec-tb')).toContain('margin-inline: 0;');
    expect(css).not.toContain('100cqi + 24px');
  });
});
