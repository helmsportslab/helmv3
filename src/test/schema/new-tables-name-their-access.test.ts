// Every public table or view that a migration creates must say who may use it.
//
// Held migration 20261223210000 takes signed-in users out of the default for
// new tables. After it, a table whose migration names no access is refused to
// every signed-in user, and the app sees an error. Before it, the same table
// is open to them for everything that row level security doesn't stop. A GRANT
// or a REVOKE on the table in the same file settles both.
//
// Older files are left alone: they are live, and tables that exist keep their
// rights.

import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

const MIGRATIONS_DIR = join(process.cwd(), 'supabase/migrations');
const FIRST_CHECKED = '20261223210000';

/** SQL without comments and function bodies, which may hold words like CREATE. */
function statementsOnly(sql: string): string {
  return sql
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/--[^\n]*/g, '')
    .replace(/\$(\w*)\$[\s\S]*?\$\1\$/g, "''");
}

function namesAccessOn(sql: string, relation: string): boolean {
  return new RegExp(`\\b(?:GRANT|REVOKE)\\b[^;]*\\bON\\b[^;]*\\b${relation}\\b[^;]*;`, 'i').test(sql);
}

/** Relations this file creates without a GRANT or REVOKE that names them. */
function relationsWithoutAccess(rawSql: string, earlierSql: readonly string[] = []): string[] {
  const sql = statementsOnly(rawSql);
  const created = sql.matchAll(
    /\bCREATE\s+(OR\s+REPLACE\s+)?(?:UNLOGGED\s+)?(?:MATERIALIZED\s+)?(?:RECURSIVE\s+)?(?:TABLE|VIEW)\s+(?:IF\s+NOT\s+EXISTS\s+)?(?:"?(\w+)"?\s*\.\s*)?"?(\w+)"?/gi,
  );
  const missing = new Set<string>();
  for (const [, orReplace, schema = 'public', relation = ''] of created) {
    if (schema.toLowerCase() !== 'public') continue;
    if (namesAccessOn(sql, relation)) continue;
    // Replacing a view keeps the rights it already has.
    if (orReplace && earlierSql.some((earlier) => namesAccessOn(earlier, relation))) continue;
    missing.add(relation);
  }
  return [...missing];
}

describe('new public tables and views name their access', () => {
  it('holds for every migration from 20261223210000 on', () => {
    const files = readdirSync(MIGRATIONS_DIR)
      .filter((file) => file.endsWith('.sql'))
      .sort()
      .map((file) => ({ file, sql: readFileSync(join(MIGRATIONS_DIR, file), 'utf8') }));
    const firstChecked = files.findIndex(({ file }) => file >= FIRST_CHECKED);
    expect(firstChecked).toBeGreaterThan(0);

    const problems = files.slice(firstChecked).flatMap(({ file, sql }, index) =>
      relationsWithoutAccess(
        sql,
        files.slice(0, firstChecked + index).map((earlier) => earlier.sql),
      ).map((relation) => `${file}: public.${relation} has no GRANT or REVOKE`),
    );
    expect(problems).toEqual([]);
  });

  it('finds a table that names no access, and accepts one that does', () => {
    const table = 'CREATE TABLE IF NOT EXISTS public.golf_probe (id uuid);';
    expect(relationsWithoutAccess(table)).toEqual(['golf_probe']);
    expect(relationsWithoutAccess('CREATE TABLE golf_probe (id uuid);')).toEqual(['golf_probe']);
    expect(relationsWithoutAccess(`${table} -- GRANT SELECT ON public.golf_probe TO authenticated;`)).toEqual([
      'golf_probe',
    ]);
    expect(relationsWithoutAccess(`${table} GRANT SELECT ON public.golf_probe_two TO authenticated;`)).toEqual([
      'golf_probe',
    ]);
    expect(relationsWithoutAccess(`${table} GRANT SELECT ON public.golf_probe TO authenticated;`)).toEqual([]);
    expect(relationsWithoutAccess(`${table} REVOKE ALL ON TABLE "public"."golf_probe" FROM authenticated;`)).toEqual(
      [],
    );
  });

  it('lets a replaced view keep the access an earlier file gave it', () => {
    const view = 'CREATE OR REPLACE VIEW public.golf_probe_view AS SELECT 1;';
    expect(relationsWithoutAccess(view)).toEqual(['golf_probe_view']);
    expect(relationsWithoutAccess(view, ['GRANT SELECT ON public.golf_probe_view TO authenticated;'])).toEqual([]);
  });

  it('leaves other schemas, temporary tables and function bodies out', () => {
    expect(relationsWithoutAccess('CREATE TABLE helm_private.probe (id uuid);')).toEqual([]);
    expect(relationsWithoutAccess('CREATE TEMP TABLE probe (id uuid);')).toEqual([]);
    expect(
      relationsWithoutAccess('CREATE FUNCTION public.f() RETURNS void AS $fn$ CREATE TABLE probe (id int); $fn$;'),
    ).toEqual([]);
  });
});
