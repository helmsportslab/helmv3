/**
 * trim-player-names.ts: takes the spaces off the ends of GolfHelm players' first and last names.
 *
 * Sign-up used to save a name as it was typed, so "Smith " kept its space. The app now trims a name when it is saved
 * and when it is drawn; this tidies the rows saved before that. It changes nothing but the outer spaces.
 *
 * Dry run by default: it prints a count and player ids, never a name, and changes nothing. Running it twice is harmless.
 *
 * SCRIPT ONLY. It is reviewed in the PR and not run by its author; it waits for Nick's yes.
 *
 * Run:
 *   npx --no-install tsx scripts/repair/trim-player-names.ts            # dry run
 *   npx --no-install tsx scripts/repair/trim-player-names.ts --confirm  # save
 */
import { config as loadEnv } from 'dotenv';
import { createClient } from '@supabase/supabase-js';
import type { Database } from '../../src/lib/types/database';
import { helpOnly } from '../lib/cli-guard.mjs';

helpOnly({
  name: 'scripts/repair/trim-player-names.ts',
  summary: "Takes the outer spaces off GolfHelm players' names. Dry run unless --confirm.",
  guard: 'its own --confirm flag',
  secrets: 'SUPABASE_SECRET_KEY or SUPABASE_SERVICE_ROLE_KEY, NEXT_PUBLIC_SUPABASE_URL',
});

loadEnv({ path: '.env.local' });

const DRY = !process.argv.includes('--confirm');
const PAGE = 1000;

async function main() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error('NEXT_PUBLIC_SUPABASE_URL and a service key are needed (.env.local)');
  const admin = createClient<Database>(url, key, { auth: { persistSession: false, autoRefreshToken: false } });

  const found: Array<{ id: string; was: { first_name: string | null; last_name: string | null }; first_name: string | null; last_name: string | null }> = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await admin.from('golf_players').select('id, first_name, last_name').order('id').range(from, from + PAGE - 1);
    if (error) throw new Error(`Could not list the players: ${error.message}`);
    for (const row of data) {
      const first_name = row.first_name?.trim() ?? null;
      const last_name = row.last_name?.trim() ?? null;
      if (first_name !== row.first_name || last_name !== row.last_name) found.push({ id: row.id, was: row, first_name, last_name });
    }
    if (data.length < PAGE) break;
  }

  let saved = 0;
  let changedSince = 0;
  let failed = 0;
  for (const row of found) {
    if (DRY) {
      console.log(row.id);
      continue;
    }
    // Only while the row still reads as it did above: a name the player changed in between stays theirs.
    let write = admin.from('golf_players').update({ first_name: row.first_name, last_name: row.last_name }).eq('id', row.id);
    write = row.was.first_name === null ? write.is('first_name', null) : write.eq('first_name', row.was.first_name);
    write = row.was.last_name === null ? write.is('last_name', null) : write.eq('last_name', row.was.last_name);
    // The written row is read back: a write that matches no row returns no error.
    const { data: written, error } = await write.select('id');
    if (error) {
      failed += 1;
      console.error(`${row.id}: ${error.message}`);
    } else if (written.length) saved += 1;
    else changedSince += 1;
  }

  console.log(`${new URL(url).host} ${DRY ? '(dry run, nothing saved)' : ''}`);
  console.log(`Names ${DRY ? 'to tidy' : 'tidied'}: ${DRY ? found.length : saved}`);
  if (!DRY) console.log(`Changed since they were read, left alone: ${changedSince}`);
  console.log(`Players that failed: ${failed}`);
  if (failed > 0) process.exitCode = 1;
}

main().catch((err: unknown) => {
  console.error(err instanceof Error ? err.message : err);
  process.exitCode = 1;
});
