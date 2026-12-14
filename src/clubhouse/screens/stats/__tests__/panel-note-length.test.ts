import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';

/**
 * #2913 (DESIGN_LANGUAGE §9 "a one-line note", §10 no captions over two lines): a Game detail panel's `note` is the one
 * short line that names the figure; the method sits in `how`, behind "How this is measured". At 402 px a caption is about
 * 50 characters a line, so a note over 90 characters runs to three lines. Every string a `<Panel note=…>` can show is
 * read: a literal, each branch of a condition, and a template's text (each substitution counted as three characters).
 */
const MAX = 90;
const DIR = join(__dirname, '..');

/** The longest text each string in `node` can show, with where it starts. */
function texts(node: ts.Node, src: ts.SourceFile): { text: string; line: number }[] {
  const out: { text: string; line: number }[] = [];
  const at = (n: ts.Node) => src.getLineAndCharacterOfPosition(n.getStart(src)).line + 1;
  const visit = (n: ts.Node) => {
    if (ts.isStringLiteral(n) || ts.isNoSubstitutionTemplateLiteral(n)) out.push({ text: n.text, line: at(n) });
    else if (ts.isTemplateExpression(n)) {
      out.push({ text: n.head.text + n.templateSpans.map((s) => '###' + s.literal.text).join(''), line: at(n) });
      n.templateSpans.forEach((s) => visit(s.expression));
      return;
    }
    ts.forEachChild(n, visit);
  };
  visit(node);
  return out;
}

/** Every `<Panel note=…>` string over `max` characters in `text`. */
function longNotes(file: string, text: string, max = MAX): string[] {
  const src = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const out: string[] = [];
  const visit = (node: ts.Node) => {
    const open = ts.isJsxSelfClosingElement(node) ? node : ts.isJsxElement(node) ? node.openingElement : null;
    if (open && open.tagName.getText(src) === 'Panel') {
      const note = open.attributes.properties.find((p) => ts.isJsxAttribute(p) && p.name.getText(src) === 'note') as ts.JsxAttribute | undefined;
      if (note?.initializer) for (const t of texts(note.initializer, src)) if (t.text.length > max) out.push(`${file}:${t.line} (${t.text.length}) ${t.text}`);
    }
    ts.forEachChild(node, visit);
  };
  visit(src);
  return out;
}

describe('Game detail panel notes are one short line (#2913)', () => {
  it('reads literals, condition branches and templates', () => {
    const long = 'x'.repeat(MAX + 1);
    expect(longNotes('a.tsx', `<Panel title="t" note="${long}">x</Panel>`)).toHaveLength(1);
    expect(longNotes('a.tsx', `<Panel title="t" note={on ? 'short' : '${long}'} />`)).toHaveLength(1);
    expect(longNotes('a.tsx', `<Panel title="t" note={\`${'y'.repeat(MAX - 2)}\${n}\`} />`)).toHaveLength(1);
    expect(longNotes('a.tsx', `<Panel title="t" note="Short." how="${long}" />`)).toHaveLength(0);
  });

  it(`no <Panel note> under screens/stats is over ${MAX} characters`, () => {
    const files = readdirSync(DIR).filter((f) => f.endsWith('.tsx'));
    expect(files.length).toBeGreaterThan(0);
    expect(files.flatMap((f) => longNotes(f, readFileSync(join(DIR, f), 'utf8')))).toEqual([]);
  });
});
