#!/usr/bin/env node
/**
 * scripts/db/status.mjs — what is applied, what is waiting, and what must never be applied.
 *
 * Answers from the two ledgers and the migration files on origin/main, never from a count somebody wrote down. HELD.md
 * supplies only the reason a file waits, and is checked: a row still marked HOLD for a file production has is an error
 * (four rows said that for up to three weeks, found 2026-12-21). Read-only on both databases.
 *
 *   npm run db:status      # exit 1 when HELD.md is wrong or staging is behind production
 */
import { readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { helpOnly } from '../lib/cli-guard.mjs';
import { isHeldInRegister } from './apply.mjs';
import { ledgerVersions, mainMigrations, missingOnStaging, PRODUCTION_REF, STAGING_REF } from './staging.mjs';

const HELD_PATH = join(resolve(dirname(fileURLToPath(import.meta.url)), '..', '..'), 'supabase/migrations/HELD.md');

/** Sorts every migration file into one group. Pure, so the rules are testable without a database. */
export function classify({ files, production, staging, heldText }) {
  const inProduction = (file) => production.has(file.slice(0, 14));
  const held = files.filter((file) => isHeldInRegister(heldText, file));
  // The register marks both HOLD and OBSOLETE rows as held; only the word tells them apart.
  const obsolete = held.filter((file) => isHeldInRegister(heldText.replace(/\*\*HOLD\b/gi, '**WAITING'), file));
  const rest = files.filter((file) => !inProduction(file) && !held.includes(file));
  const explained = (file) => heldText.split('\n').some((line) => line.startsWith(`| \`${file.slice(0, 14)}`));
  return {
    applied: files.filter(inProduction),
    waiting: held.filter((file) => !inProduction(file) && !obsolete.includes(file)),
    never: obsolete.filter((file) => !inProduction(file)),
    ready: rest.filter((file) => !explained(file)),
    explained: rest.filter(explained),
    staleHolds: held.filter(inProduction),
    stagingMissing: missingOnStaging(files, production, staging),
  };
}

function list(title, files) {
  console.log(`\n${title}: ${files.length}`);
  for (const file of files) console.log(`  ${file}`);
}

function main() {
  helpOnly({
    name: 'scripts/db/status.mjs',
    summary: 'What is applied to production, what is waiting, what must never be applied, and whether staging has kept up. Read-only.',
    secrets: 'SUPABASE_ACCESS_TOKEN (or a signed-in Supabase CLI)',
  });
  const files = mainMigrations();
  const s = classify({
    files,
    production: ledgerVersions(PRODUCTION_REF),
    staging: ledgerVersions(STAGING_REF),
    heldText: readFileSync(HELD_PATH, 'utf-8'),
  });
  console.log(`Production has ${s.applied.length} of the ${files.length} migration files on main.`);
  list('Ready to apply (merged, no hold)', s.ready);
  list('Waiting on purpose (HOLD in HELD.md, which says why)', s.waiting);
  list('Never apply (OBSOLETE)', s.never);
  console.log(`\nOlder files without a ledger row, explained in HELD.md: ${s.explained.length}`);
  if (s.staleHolds.length) list('WRONG IN HELD.md: marked HOLD or OBSOLETE, but production has them', s.staleHolds);
  if (s.stagingMissing.length) list('STAGING IS BEHIND (npm run db:staging -- --apply)', s.stagingMissing);
  const ok = s.staleHolds.length === 0 && s.stagingMissing.length === 0;
  console.log(ok ? '\n[PASS] HELD.md agrees with production, and staging has kept up' : '\n[FAIL] see the capitals above');
  return ok;
}

if (process.argv[1] !== undefined && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    process.exit(main() ? 0 : 1);
  } catch (err) {
    console.error(`db:status: ${err.message}`);
    process.exit(1);
  }
}
