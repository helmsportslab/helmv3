#!/usr/bin/env node
/**
 * scripts/db/staging.mjs — bring staging up to production.
 *
 * Applies to staging, oldest first, every migration file on origin/main that production's ledger has and staging's
 * does not. It never decides what production should have: a held or unapplied file is not in production's ledger, so
 * it is never sent. Production is only read, with `--read-only`; every write names the staging project.
 *
 * One transaction per file (the Management API runs a body in one): the file from origin/main, its ledger row, then
 * its own `-- VERIFY:` queries as assertions. A VERIFY that finds nothing raises, so that file rolls back whole.
 *
 *   npm run db:staging                  # list what staging is missing
 *   npm run db:staging -- --rehearse    # send them all in one transaction that rolls back
 *   npm run db:staging -- --apply       # apply them, stopping at the first failure
 */
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { helpOnly } from '../lib/cli-guard.mjs';
import { buildApplyBody, extractVerifyQueries, hasConcurrently, isValidMigrationFilename } from './apply.mjs';
import { linkedQueryArgs, parseQueryRows } from './query-json.mjs';

export const PRODUCTION_REF = 'qmnssrrolpinvwjjnufo';
export const STAGING_REF = 'ybmwektreyrwjscxlogv';

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const SUPABASE_CLI = join(REPO_ROOT, 'node_modules/.bin/supabase');
const MAX_BUFFER = 64 * 1024 * 1024;

const git = (...args) => execFileSync('git', args, { cwd: REPO_ROOT, encoding: 'utf-8', maxBuffer: MAX_BUFFER });

/** Migration filenames on origin/main, oldest first. Fetched first: a stale ref would hide a file and pass. */
export function mainMigrations() {
  git('fetch', '--quiet', 'origin', 'main');
  return git('ls-tree', '-r', '--name-only', 'origin/main', 'supabase/migrations/')
    .split('\n')
    .map((path) => path.replace('supabase/migrations/', ''))
    .filter(isValidMigrationFilename)
    .sort();
}

/** Every version in a project's ledger. */
export function ledgerVersions(ref) {
  const raw = execFileSync(SUPABASE_CLI, linkedQueryArgs('select version from supabase_migrations.schema_migrations', ref), {
    cwd: REPO_ROOT,
    encoding: 'utf-8',
    maxBuffer: MAX_BUFFER,
  });
  const versions = new Set(parseQueryRows(raw).map((row) => String(row.version)));
  // An empty ledger is a failed read. Taken as true it would send every migration, or call production empty.
  if (versions.size === 0) throw new Error(`the ledger of ${ref} read as empty`);
  return versions;
}

/** Files production has and staging does not, oldest first. */
export function missingOnStaging(files, production, staging) {
  return files.filter((file) => {
    const version = file.slice(0, 14);
    return production.has(version) && !staging.has(version);
  });
}

/** The file and its ledger row as db:apply sends them, then each VERIFY query as an assertion in the same transaction. */
export function buildStagingBody(file, text) {
  const queries = extractVerifyQueries(text);
  if (queries.length === 0) throw new Error(`${file} has no -- VERIFY: block`);
  const checks = queries.map((query, i) => {
    const sql = query.replace(/;\s*$/, '');
    return `do $helm_verify$ begin if not exists (${sql}) then raise exception 'VERIFY ${i + 1} of ${file} found nothing'; end if; end $helm_verify$;`;
  });
  return `${buildApplyBody(file, text)}${checks.join('\n')}\n`;
}

/** argv for a write. The target is not an argument: nothing here can write to any project but staging. */
export function stagingWriteArgs(path) {
  return ['db', 'query', '--file', path, '--yes', `--remote=${STAGING_REF}`];
}

function send(sql) {
  const dir = mkdtempSync(join(tmpdir(), 'helm-db-staging-'));
  const path = join(dir, 'body.sql');
  try {
    writeFileSync(path, sql, 'utf-8');
    execFileSync(SUPABASE_CLI, stagingWriteArgs(path), { cwd: REPO_ROOT, encoding: 'utf-8', maxBuffer: MAX_BUFFER, stdio: 'pipe' });
  } catch (err) {
    throw new Error(`${err?.stdout ?? ''}${err?.stderr ?? ''}`.trim().slice(0, 1500) || String(err), { cause: err });
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

/** True when staging has everything production has, or the rehearsal passed. `mode`: 'list', 'rehearse' or 'apply'. */
export function syncStaging({ mode }) {
  const files = mainMigrations();
  const production = ledgerVersions(PRODUCTION_REF);
  const before = ledgerVersions(STAGING_REF);
  const missing = missingOnStaging(files, production, before);
  if (missing.length === 0) {
    console.log('[PASS] staging has every migration production has');
    return true;
  }
  console.log(`staging is missing ${missing.length} migration(s) that production has:`);
  for (const file of missing) console.log(`  ${file}`);
  if (mode === 'list') return false;

  const bodies = missing.map((file) => {
    const text = git('show', `origin/main:supabase/migrations/${file}`);
    if (hasConcurrently(text)) throw new Error(`${file} uses CONCURRENTLY, which cannot run in a transaction: apply it to staging by hand`);
    return [file, buildStagingBody(file, text)];
  });

  if (mode === 'rehearse') {
    send(`begin;\n${bodies.map(([, body]) => body).join('\n')}\nrollback;\n`);
    const after = ledgerVersions(STAGING_REF);
    if (after.size !== before.size) throw new Error(`the rehearsal did not roll back: the ledger went from ${before.size} to ${after.size} rows`);
    console.log(`[PASS] rehearsed ${bodies.length} migration(s) and their VERIFY queries, rolled back`);
    return true;
  }

  for (const [file, body] of bodies) {
    try {
      send(body);
      console.log(`[PASS] ${file}`);
    } catch (err) {
      console.log(`[FAIL] ${file} — rolled back, and nothing after it was sent\n${err.message}`);
      return false;
    }
  }
  const left = missingOnStaging(files, production, ledgerVersions(STAGING_REF));
  console.log(left.length === 0 ? '[PASS] staging has every migration production has' : `[FAIL] still missing: ${left.join(', ')}`);
  return left.length === 0;
}

if (process.argv[1] !== undefined && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  helpOnly({
    name: 'scripts/db/staging.mjs',
    summary: 'Bring staging up to production. Lists what is missing unless told otherwise. Production is only read.',
    usage: '[--rehearse | --apply]',
    secrets: 'SUPABASE_ACCESS_TOKEN (or a signed-in Supabase CLI)',
  });
  const mode = process.argv.includes('--apply') ? 'apply' : process.argv.includes('--rehearse') ? 'rehearse' : 'list';
  try {
    process.exit(syncStaging({ mode }) ? 0 : 1);
  } catch (err) {
    console.error(`db:staging: ${err.message}`);
    process.exit(1);
  }
}
