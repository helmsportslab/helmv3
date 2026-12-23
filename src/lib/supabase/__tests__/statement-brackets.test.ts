import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT = 'supabase/schemas';
const files = (dir: string): string[] =>
  readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? files(path) : path.endsWith('.sql') ? [path] : [];
  });

/** The file with everything that can hold a stray bracket taken out: function bodies, comments, quoted text and names. */
const bare = (sql: string) =>
  sql
    .replace(/\$(\w*)\$[\s\S]*?\$\1\$/g, '')
    .replace(/'(?:[^']|'')*'|"[^"]*"|--[^\n]*|\/\*[\s\S]*?\*\//g, '');

/** The first words of each statement that opens and closes a different number of brackets. */
const uneven = (sql: string) =>
  bare(sql)
    .split(';')
    .filter((s) => s.split('(').length !== s.split(')').length)
    .map((s) => s.trim().replace(/\s+/g, ' ').slice(0, 80));

describe('every statement in supabase/schemas closes the brackets it opens', () => {
  // One missing bracket stops the whole file when a new database is built from it, and every rule after it is never made.
  it.each(files(ROOT))('%s', (path) => {
    expect(uneven(readFileSync(path, 'utf8'))).toEqual([]);
  });

  it('sees a missing bracket, and not one inside quotes or a function body', () => {
    expect(uneven('CREATE POLICY p ON t USING ((a = b);')).toHaveLength(1);
    expect(uneven("COMMENT ON TABLE t IS 'a (note'; CREATE FUNCTION f() AS $$ select '('; $$;")).toEqual([]);
  });
});
