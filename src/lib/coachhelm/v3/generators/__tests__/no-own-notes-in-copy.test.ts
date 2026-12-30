/**
 * CH-C54: our own research notes are not a source a player or coach can open.
 * No writer may print them, and no writer may print a comparison with college.
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const V3 = resolve(__dirname, '../..');
const WRITER_FOLDERS = ['generators', 'composite/rules', 'insights'];
/** Machine-readable sources kept beside a read (`citations`), never drawn as copy. */
const CITATION_LINE = /RESEARCH_DOC|SG_CITATION|citation: /;

function writers(folder: string): string[] {
  return readdirSync(folder).flatMap((name) => {
    const path = join(folder, name);
    if (statSync(path).isDirectory()) return name === '__tests__' ? [] : writers(path);
    return /\.ts$/.test(name) && !/\.test\.ts$/.test(name) ? [path] : [];
  });
}

/** The code without its comments, so only what can reach a screen is read. */
function withoutComments(source: string): string {
  return source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|\s)\/\/.*$/gm, '$1');
}

describe('no writer prints our own notes', () => {
  const files = WRITER_FOLDERS.flatMap((f) => writers(join(V3, f)));

  it('reads every writer', () => {
    expect(files.length).toBeGreaterThan(20);
  });

  it('names no research doc, no section number and no college figure', () => {
    const found = files.flatMap((file) =>
      withoutComments(readFileSync(file, 'utf8'))
        .split('\n')
        .filter((line) => !CITATION_LINE.test(line) && /research doc|§\s?\d|college/i.test(line))
        .map((line) => `${file.slice(V3.length + 1)}: ${line.trim()}`),
    );
    expect(found).toEqual([]);
  });
});
