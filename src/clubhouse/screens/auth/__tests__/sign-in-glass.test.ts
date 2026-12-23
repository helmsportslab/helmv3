import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

// Sign in's panel is one pane of Liquid Glass over the course (owner 2026-12-23), solid where glass is not wanted.
const styles = join(__dirname, '..', '..', '..', 'styles');
const auth = readFileSync(join(styles, 'auth.css'), 'utf8');
const tokens = readFileSync(join(styles, 'auth-tokens.css'), 'utf8');
const glass = auth.slice(auth.indexOf("Sign in's glass (owner"));

describe('sign in glass', () => {
  it('is the Liquid Glass material, and only where a backdrop filter exists', () => {
    expect(glass).toMatch(/@supports \(backdrop-filter: blur\(1px\)\)[^{]*\{\s*\.ch-au\[data-sheet='hug'\] \.ch-au-panel,/);
    expect(glass).toContain('background: var(--ch-au-pane);');
    expect(glass).toContain('-webkit-backdrop-filter: var(--ch-lg-filter);');
  });

  it('is sign in only: every rule is under the hugging sheet', () => {
    const selectors = [...glass.slice(glass.indexOf('*/')).matchAll(/^\s*((?:html|\.ch-au)[^{]*)\{/gm)].flatMap((m) => m[1]!.split(/,\s*\n/));
    expect(selectors.length).toBeGreaterThan(5);
    for (const s of selectors) expect(s).toContain("[data-sheet='hug']");
  });

  it('is solid when transparency is reduced or contrast is raised, by day and by night', () => {
    const solid = /--ch-au-pane: var\(--ch-bg-page\);\s*--ch-au-pane-night: var\(--ch-bg-page\);/;
    expect(tokens.slice(tokens.indexOf('prefers-reduced-transparency: reduce), (prefers-contrast: more)'))).toMatch(solid);
    expect(tokens.slice(tokens.lastIndexOf('html[data-reduce-transparency]'))).toMatch(solid);
  });

  it('reads only spacing steps that exist', () => {
    const all = readFileSync(join(styles, 'tokens.css'), 'utf8');
    for (const [, name] of glass.matchAll(/var\((--ch-space-[\w]+)\)/g)) expect(all).toContain(`${name}:`);
  });
});
