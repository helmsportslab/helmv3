import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';

/**
 * A file the browser loads must never reach `server-only` code, however many files apart they are. Types, lint and unit tests
 * all pass when one does; only the full build stops, so a change made without a build can break every page at once.
 */
const SRC = resolve(process.cwd(), 'src');

interface Module {
  directive: string | null;
  serverOnly: boolean;
  imports: string[];
}

function filesUnder(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return entry.name === '__tests__' ? [] : filesUnder(path);
    return /\.tsx?$/.test(entry.name) && !/\.(test|spec|d)\.tsx?$/.test(entry.name) ? [path] : [];
  });
}

function resolveImport(from: string, specifier: string): string | null {
  const base = specifier.startsWith('@/') ? join(SRC, specifier.slice(2)) : specifier.startsWith('.') ? resolve(dirname(from), specifier) : null;
  if (!base) return null;
  const candidates = [base, `${base}.ts`, `${base}.tsx`, join(base, 'index.ts'), join(base, 'index.tsx')];
  return candidates.find((path) => /\.tsx?$/.test(path) && existsSync(path) && statSync(path).isFile()) ?? null;
}

/** True when the statement brings in only types, which the build drops. */
function typesOnly(statement: ts.ImportDeclaration | ts.ExportDeclaration): boolean {
  if (ts.isExportDeclaration(statement)) {
    const named = statement.exportClause && ts.isNamedExports(statement.exportClause) ? statement.exportClause.elements : null;
    return statement.isTypeOnly || (named != null && named.length > 0 && named.every((element) => element.isTypeOnly));
  }
  const clause = statement.importClause;
  if (!clause) return false;
  if (clause.isTypeOnly) return true;
  const named = clause.namedBindings && ts.isNamedImports(clause.namedBindings) ? clause.namedBindings.elements : null;
  return !clause.name && named != null && named.length > 0 && named.every((element) => element.isTypeOnly);
}

const modules = new Map<string, Module>();
function read(path: string): Module {
  const known = modules.get(path);
  if (known) return known;
  const source = ts.createSourceFile(path, readFileSync(path, 'utf8'), ts.ScriptTarget.Latest, false, path.endsWith('x') ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  const result: Module = { directive: null, serverOnly: false, imports: [] };
  const first = source.statements[0];
  if (first && ts.isExpressionStatement(first) && ts.isStringLiteral(first.expression)) result.directive = first.expression.text;
  for (const statement of source.statements) {
    if (!ts.isImportDeclaration(statement) && !ts.isExportDeclaration(statement)) continue;
    if (!statement.moduleSpecifier || !ts.isStringLiteral(statement.moduleSpecifier) || typesOnly(statement)) continue;
    if (statement.moduleSpecifier.text === 'server-only') result.serverOnly = true;
    const target = resolveImport(path, statement.moduleSpecifier.text);
    if (target) result.imports.push(target);
  }
  modules.set(path, result);
  return result;
}

/** The files from a browser entry to the first server-only file it reaches, or null. Server actions are called, not loaded. */
function pathToServer(entry: string): string[] | null {
  const from = new Map<string, string | null>([[entry, null]]);
  const queue = [entry];
  for (let path = queue.shift(); path != null; path = queue.shift()) {
    const found = read(path);
    if (found.directive === 'use server') continue;
    if (found.serverOnly) {
      const trail: string[] = [];
      for (let step: string | null = path; step != null; step = from.get(step) ?? null) trail.unshift(relative(SRC, step));
      return trail;
    }
    for (const next of found.imports) {
      if (from.has(next)) continue;
      from.set(next, path);
      queue.push(next);
    }
  }
  return null;
}

describe('browser files and server-only code', () => {
  it('no Clubhouse browser file reaches a server-only file', () => {
    const entries = filesUnder(join(SRC, 'clubhouse')).filter((path) => read(path).directive === 'use client');
    expect(entries.length).toBeGreaterThan(100);
    const broken = entries.map(pathToServer).filter((trail) => trail != null).map((trail) => trail.join(' > '));
    expect(broken).toEqual([]);
  }, 60_000);
});
