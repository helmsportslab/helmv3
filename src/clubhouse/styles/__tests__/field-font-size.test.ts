import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import postcss, { type AtRule, type ChildNode, type Container, type Declaration, type Document, type Rule } from 'postcss';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';

/**
 * Layer 4 of the input-keyboards test method (2026-12-03): on a phone layout every field's text computes to at least
 * 16px, or iOS zooms the page when the field takes focus (UI constitution Article II, "iOS input zoom"; Article VII).
 * jsdom loads no stylesheets, so this reads them: postcss parses src/clubhouse/styles/** and the app's globals.css,
 * and font tokens are resolved from tokens.css at the default text size (--ch-type-k = 1px).
 *
 * The floor is held by two guards, both `!important` up to 1023px wide (wider than any phone, landscape included):
 * the app's, in globals.css (`@layer base`, 16px), and Clubhouse's own in controls.css, which keeps 16px as a floor and
 * grows with the iPhone's Text Size. So a field rule may draw a smaller size for a desk, and the phone still gets 16;
 * what would break the floor is a guard going away or narrowing, or a field rule of its own marked `!important` below
 * 16px on a phone width. Both are checked. A field is anything the selector's subject names as one: input, textarea,
 * select, `.ch-input`, `.ch-textarea`, `[contenteditable]`, or a class a Clubhouse field carries in the TSX.
 */

const ROOT = process.cwd();
const STYLES = join(ROOT, 'src/clubhouse/styles');
const read = (p: string) => readFileSync(p, 'utf8');

function walk(dir: string, test: (p: string) => boolean, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) {
      if (name !== '__tests__' && name !== 'node_modules') walk(p, test, out);
    } else if (test(p)) out.push(p);
  }
  return out;
}

// ── Phone widths ── A media query applies on a phone if any width from 320 (iPhone SE) to 932 (a Pro Max on its side)
// satisfies it. Hover and a fine pointer never hold on a phone; anything else (dark mode, reduced motion, resolution)
// may, so it counts.
const PHONE_MIN = 320;
const PHONE_MAX = 932;
function queryOnPhone(q: string): boolean {
  const s = q.trim().toLowerCase();
  if (/^print\b/.test(s) || /^only print\b/.test(s)) return false;
  if (/\(hover:\s*hover\)/.test(s) && !/^not\b/.test(s)) return false;
  if (/\(pointer:\s*fine\)/.test(s) && !/^not\b/.test(s)) return false;
  if (/\(any-hover:\s*hover\)/.test(s) && !/^not\b/.test(s)) return false;
  let lo = PHONE_MIN;
  let hi = PHONE_MAX;
  for (const m of s.matchAll(/\(max-width:\s*([\d.]+)px\)/g)) hi = Math.min(hi, Number(m[1]));
  for (const m of s.matchAll(/\(min-width:\s*([\d.]+)px\)/g)) lo = Math.max(lo, Number(m[1]));
  for (const m of s.matchAll(/\(width\s*<=?\s*([\d.]+)px\)/g)) hi = Math.min(hi, Number(m[1]));
  for (const m of s.matchAll(/\(width\s*>=?\s*([\d.]+)px\)/g)) lo = Math.max(lo, Number(m[1]));
  return lo <= hi;
}
function onPhone(node: ChildNode): boolean {
  for (let p: Container | Document | undefined = node.parent; p && p.type !== 'root'; p = p.parent) {
    if (p.type === 'atrule' && (p as AtRule).name === 'media' && !(p as AtRule).params.split(',').some(queryOnPhone)) return false;
  }
  return true;
}

// ── Tokens ── Every custom property the Clubhouse sheets define, read at a phone width (later wins, as in the cascade).
function tokenMap(): Map<string, string> {
  const tokens = new Map<string, string>();
  for (const file of ['tokens.css', 'auth-tokens.css', 'onboard-tokens.css']) {
    postcss.parse(read(join(STYLES, file))).walkDecls(/^--/, (d) => {
      if (onPhone(d)) tokens.set(d.prop, d.value);
    });
  }
  return tokens;
}
const TOKENS = tokenMap();

function resolveVars(value: string, depth = 0): string {
  if (depth > 12) throw new Error(`token loop in ${value}`);
  const next = value.replace(/var\(\s*(--[\w-]+)\s*(?:,\s*([^()]*(?:\([^()]*\))*[^()]*))?\)/g, (_m, name: string, fallback?: string) => {
    if (name === '--ch-type-k') return '1px';
    if (name === '--ch-type-scale') return '1';
    // A font family (next/font sets --ch-font-instrument) is not a size: left as a word, it never reaches evalPx.
    return TOKENS.get(name) ?? fallback ?? 'unresolved-token';
  });
  return next === value ? next : resolveVars(next, depth + 1);
}

/** A CSS length expression in px (calc, max, min, clamp, px, rem), or null when it depends on the parent (em, %, inherit). */
function evalPx(expr: string): number | null {
  const e = expr.trim();
  if (/\b(inherit|initial|unset|revert|smaller|larger|unresolved-token)\b|%|\d(?:em|ex|ch|vw|vh|svh|dvh)\b/.test(e)) return null;
  const named: Record<string, number> = { 'xx-small': 9, 'x-small': 10, small: 13, medium: 16, large: 18, 'x-large': 24, 'xx-large': 32 };
  if (e in named) return named[e] ?? null;
  let js = e
    .replace(/([\d.]+)rem\b/g, '($1*16)')
    .replace(/([\d.]+)px\b/g, '($1)')
    .replace(/\bcalc\(/g, '(')
    .replace(/\bmax\(/g, 'Math.max(')
    .replace(/\bmin\(/g, 'Math.min(')
    .replace(/\bclamp\(([^,]+),([^,]+),([^)]+)\)/g, 'Math.min(Math.max($1,$2),$3)');
  js = js.replace(/Math\.(max|min)/g, 'M$1');
  if (!/^[\d\s.+\-*/(),Mmaxin]*$/.test(js)) return null;
  js = js.replace(/Mmax/g, 'Math.max').replace(/Mmin/g, 'Math.min');
  return Function(`"use strict"; return (${js});`)() as number;
}

/** The size a `font` shorthand or `font-size` sets, in px; null when it inherits or is relative. */
function declaredPx(d: Declaration): number | null {
  const value = resolveVars(d.value);
  if (d.prop === 'font-size') return evalPx(value);
  // font: [style] [variant] [weight] size[/line-height] family: the size is the first length, before any slash.
  const beforeSlash = value.split('/')[0] ?? '';
  const parts = beforeSlash.match(/(?:calc|max|min|clamp)\((?:[^()]|\([^()]*\))*\)|[\d.]+(?:px|rem|em|%)|xx-small|x-small|small|medium|large|x-large|xx-large/g);
  const size = parts?.at(-1);
  return size === undefined ? null : evalPx(size);
}

// ── Fields ── The classes Clubhouse puts on a field, read from its TSX: ui/Input's two components and any raw field.
function fieldClasses(): Set<string> {
  const out = new Set<string>(['ch-input', 'ch-textarea']);
  const files = walk(join(ROOT, 'src/clubhouse'), (p) => p.endsWith('.tsx') && !p.includes('.test.'));
  for (const file of files) {
    const src = read(file);
    if (!/<(?:input|textarea|Input|Textarea)\b/.test(src)) continue;
    const sf = ts.createSourceFile(file, src, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
    const visit = (n: ts.Node) => {
      if ((ts.isJsxOpeningElement(n) || ts.isJsxSelfClosingElement(n)) && /^(input|textarea|Input|Textarea)$/.test(n.tagName.getText(sf))) {
        for (const a of n.attributes.properties) {
          if (!ts.isJsxAttribute(a) || a.name.getText(sf) !== 'className' || !a.initializer) continue;
          for (const m of a.initializer.getText(sf).matchAll(/[\w-]+/g)) if (/^(ch-|cmp__|inp$|free$|note$)/.test(m[0])) out.add(m[0]);
        }
      }
      ts.forEachChild(n, visit);
    };
    visit(sf);
  }
  return out;
}
const FIELD_CLASSES = fieldClasses();

/** Whether one selector's subject (the part after the last combinator) is a field, and not a pseudo-element of one. */
function subjectIsField(selector: string): boolean {
  if (selector.includes('::')) return false;
  const subject = selector.trim().split(/\s*[\s>+~]\s*(?![^(]*\))/).pop() ?? '';
  const bare = subject.replace(/:(?:not|is|where|has)\((?:[^()]|\([^()]*\))*\)/g, '');
  if (/^(input|textarea|select)\b/.test(bare) || /\[contenteditable/.test(subject)) return true;
  if (/^(input|textarea|select)\b/.test(subject)) return true;
  return [...bare.matchAll(/\.([\w-]+)/g)].some((m) => FIELD_CLASSES.has(m[1] ?? ''));
}

interface FieldFont {
  at: string;
  selector: string;
  px: number | null;
  important: boolean;
}
function fieldFonts(): FieldFont[] {
  const out: FieldFont[] = [];
  for (const file of walk(STYLES, (p) => p.endsWith('.css'))) {
    const rootNode = postcss.parse(read(file), { from: file });
    rootNode.walkDecls(/^(font|font-size)$/, (d) => {
      const rule = d.parent as Rule;
      if (rule?.type !== 'rule' || !onPhone(rule)) return;
      const fields = rule.selectors.filter(subjectIsField);
      if (!fields.length) return;
      out.push({ at: `${relative(ROOT, file)}:${d.source?.start?.line}`, selector: fields.join(', '), px: declaredPx(d), important: !!d.important });
    });
  }
  return out;
}

/** The guard rule: up to which width it holds, what it sets, and which inputs it leaves out. */
function findGuard(css: string, test: (selectors: string[]) => boolean) {
  let found: { maxWidth: number; px: number | null; important: boolean; selectors: string[] } | null = null;
  postcss.parse(css).walkDecls('font-size', (d) => {
    const rule = d.parent as Rule;
    if (rule?.type !== 'rule' || !test(rule.selectors)) return;
    const media = rule.parent?.type === 'atrule' ? (rule.parent as AtRule).params : '';
    const max = Number(media.match(/max-width:\s*(\d+)px/)?.[1] ?? 0);
    found = { maxWidth: max, px: evalPx(resolveVars(d.value)), important: !!d.important, selectors: rule.selectors };
  });
  return found as { maxWidth: number; px: number | null; important: boolean; selectors: string[] } | null;
}
const coversTyping = (selectors: string[]) => {
  const input = selectors.find((s) => /(^|\s)input:not/.test(s)) ?? '';
  const left = [...input.matchAll(/:not\(\[type=['"]?([\w-]+)['"]?\]\)/g)].map((m) => m[1] ?? '').sort();
  return {
    input: !!input,
    textarea: selectors.some((s) => /(^|\s)textarea$/.test(s.trim())),
    select: selectors.some((s) => /(^|\s)select$/.test(s.trim())),
    // Only fields that open no keyboard may be left out.
    leftOutOnlyNonTyping: left.every((t) => ['checkbox', 'radio', 'color', 'range', 'file'].includes(t)),
  };
};

describe('phone field text is at least 16px (no iOS zoom on focus)', () => {
  it('reads the fields: the kit classes and the classes Clubhouse fields carry', () => {
    for (const c of ['ch-input', 'ch-textarea', 'ch-rsu-in', 'ch-ed__title', 'ch-msp-to__in', 'ch-tour-imp-g__in', 'ch-setm-field__i', 'ch-ask-cmp__ta']) {
      expect(FIELD_CLASSES.has(c), c).toBe(true);
    }
  });

  it('resolves the body token the fields use to the phone’s 17px', () => {
    const body = postcss.parse('a{font: var(--ch-type-body)}').first as Rule;
    expect(declaredPx(body.first as Declaration)).toBe(17);
  });

  it('the app guard (globals.css) holds every typed field at 16px, !important, on every phone width', () => {
    const guard = findGuard(read(join(ROOT, 'src/app/globals.css')), (sel) => sel.some((s) => /^input:not/.test(s.trim())) && sel.includes('textarea'));
    expect(guard).not.toBeNull();
    expect(guard!.important).toBe(true);
    expect(guard!.px).toBeGreaterThanOrEqual(16);
    expect(guard!.maxWidth).toBeGreaterThanOrEqual(PHONE_MAX);
    expect(coversTyping(guard!.selectors)).toEqual({ input: true, textarea: true, select: true, leftOutOnlyNonTyping: true });
  });

  it('the Clubhouse guard (controls.css) keeps 16px as the floor at any Text Size and grows above it', () => {
    const guard = findGuard(read(join(STYLES, 'controls.css')), (sel) => sel.some((s) => /^\.ch-root input:not/.test(s.trim())));
    expect(guard).not.toBeNull();
    expect(guard!.important).toBe(true);
    expect(guard!.px).toBeGreaterThanOrEqual(16);
    expect(guard!.maxWidth).toBeGreaterThanOrEqual(PHONE_MAX);
    expect(coversTyping(guard!.selectors)).toEqual({ input: true, textarea: true, select: true, leftOutOnlyNonTyping: true });
    // In the same cascade layer as the app guard: an !important rule outside every layer loses to one inside, so there the
    // field stayed at 16px whatever the Text Size.
    const layers: string[] = [];
    postcss.parse(read(join(STYLES, 'controls.css'))).walkRules((r) => {
      if (!r.selectors.some((s) => /^\.ch-root input:not/.test(s.trim()))) return;
      for (let p = r.parent as postcss.Container | undefined; p; p = p.parent as postcss.Container | undefined) {
        if (p.type === 'atrule' && (p as postcss.AtRule).name === 'layer') layers.push((p as postcss.AtRule).params);
      }
    });
    expect(layers).toEqual(['base']);
    const raw = read(join(STYLES, 'controls.css'));
    // The size is one token, shared with the sign-in pages (auth.css), which load without controls.css.
    expect(raw).toContain('font-size: var(--ch-type-field-size) !important;');
    expect(read(join(STYLES, 'auth.css'))).toContain('font-size: var(--ch-type-field-size) !important;');
    expect(read(join(STYLES, 'tokens.css'))).toMatch(/--ch-type-field-size: max\(16px, calc\(16 \* var\(--ch-type-k\)\)\);/);
  });

  it('no field rule on a phone width overrides the guards with an !important size under 16px', () => {
    const fonts = fieldFonts();
    // The sweep finds the field rules (a sanity floor, so a parser change that finds nothing fails here).
    expect(fonts.length).toBeGreaterThan(40);
    const bad = fonts.filter((f) => f.important && (f.px === null || f.px < 16));
    expect(bad, JSON.stringify(bad, null, 1)).toEqual([]);
  });

  it('every field rule on a phone width computes to 16px or more once the guards apply', () => {
    // The guards are !important for input, textarea and select up to 1023px, so a plain declaration loses to them and
    // the field computes to the guards' 16px; a field's own !important size is taken to win (it may be more specific),
    // and one that can't be resolved counts as 0.
    const guardPx = 16;
    const computed = fieldFonts().map((f) => ({ ...f, computed: f.important ? (f.px ?? 0) : guardPx }));
    expect(computed.filter((f) => f.computed < 16)).toEqual([]);
  });
});
