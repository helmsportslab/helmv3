import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';

/**
 * A preview draws the page people really get (Nick, 22 Dec 2026: "Why are there different ask screens showing up than what's
 * actually in production"). It drew a retired design because the route chose the live one with a prop and the preview left it
 * out. So: when a route sets a prop to a fixed value on a screen, every preview of that screen sets it to the same value, or
 * the prop is named here with why it cannot change the design.
 */
const CLUBHOUSE = join(process.cwd(), 'src/clubhouse');
const PREVIEW_PAGE = join(process.cwd(), 'src/app/clubhouse-preview/[screen]/page.tsx');

const NOT_A_DESIGN: Readonly<Record<string, string>> = {
  live: 'opens the realtime channel; a preview has no server to listen to',
  chained: 'the wait follows another wait, so it skips its own fade in',
  inPage: 'the buttons stand in the page that holds them; the preview draws them alone',
};

const files = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.name === '__tests__' ? [] : e.isDirectory() ? files(join(dir, e.name)) : e.name.endsWith('.tsx') ? [join(dir, e.name)] : []));

/** Each drawing of an imported screen, as the props it is given. A constant in capitals is a fixed value too. */
function drawings(paths: readonly string[]): Map<string, Array<Map<string, string>>> {
  const out = new Map<string, Array<Map<string, string>>>();
  for (const path of paths) {
    const file = ts.createSourceFile(path, readFileSync(path, 'utf8'), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
    const screens = new Set<string>();
    for (const s of file.statements) {
      if (!ts.isImportDeclaration(s) || !/\/screens\//.test((s.moduleSpecifier as ts.StringLiteral).text)) continue;
      const named = s.importClause?.namedBindings;
      if (named && ts.isNamedImports(named)) named.elements.forEach((e) => screens.add(e.name.text));
    }
    const visit = (n: ts.Node) => {
      if ((ts.isJsxSelfClosingElement(n) || ts.isJsxOpeningElement(n)) && screens.has(n.tagName.getText())) {
        const props = new Map<string, string>();
        for (const a of n.attributes.properties) if (ts.isJsxAttribute(a)) props.set(a.name.getText(), a.initializer?.getText() ?? '{true}');
        const name = n.tagName.getText();
        out.set(name, [...(out.get(name) ?? []), props]);
      }
      ts.forEachChild(n, visit);
    };
    visit(file);
  }
  return out;
}

const FIXED = /^("[^"]*"|\{(true|false|\d+|'[^']*'|[A-Z][A-Z0-9_]+)\})$/;

describe('a preview draws what the live page draws', () => {
  const routes = drawings(files(join(CLUBHOUSE, 'routes')));
  const previews = drawings([...files(join(CLUBHOUSE, 'preview')), PREVIEW_PAGE]);

  it('finds the screens it compares', () => {
    expect([...routes.keys()].filter((k) => previews.has(k)).length).toBeGreaterThan(30);
  });

  it('a fixed value the route sets on a screen is the value its previews set', () => {
    const apart: string[] = [];
    for (const [screen, live] of routes) {
      for (const prop of new Set(live.flatMap((p) => [...p.keys()]))) {
        const values = new Set(live.map((p) => p.get(prop)));
        const [value] = values;
        // Set one way every time the route draws it: that is the page's design, not the request's data.
        if (values.size !== 1 || !value || !FIXED.test(value) || prop in NOT_A_DESIGN) continue;
        for (const p of previews.get(screen) ?? []) if (p.get(prop) !== value) apart.push(`${screen}: the route sets ${prop}=${value}, a preview ${p.has(prop) ? `sets ${p.get(prop)}` : 'leaves it out'}`);
      }
    }
    expect(apart).toEqual([]);
  });
});
