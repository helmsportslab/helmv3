/**
 * remove-deleted-message-files.ts: takes the files of GolfHelm messages that were deleted before deleting took them.
 *
 * Until messages-10, deleting a message hid it and left its photos and files in the `golf-attachments` bucket. The app
 * now takes them when a message is deleted (src/lib/golf/after-message-delete.ts); this takes what was left behind, and
 * anything a failed removal leaves later. It uses the app's own rule (`deletedMessageFiles`), which the database
 * answers: a reported message keeps its files for the admin, and a file goes only when the message's sender uploaded it
 * into that message's own folder and no other message names it. It needs 20261223223000_golf_deleted_message_files.sql
 * applied first; without it every message fails and nothing is removed.
 *
 * Dry run by default: it prints counts and message ids, never names, file names or text, and removes nothing. A file
 * taken out of storage can't be brought back. Running it twice is harmless.
 *
 * SCRIPT ONLY. It is reviewed in the PR and not run by its author; it waits for Nick's yes.
 *
 * Run:
 *   npx --no-install tsx scripts/repair/remove-deleted-message-files.ts            # dry run
 *   npx --no-install tsx scripts/repair/remove-deleted-message-files.ts --confirm  # remove
 */
import { config as loadEnv } from 'dotenv';
import { createClient } from '@supabase/supabase-js';
import type { Database } from '../../src/lib/types/database';
import { deletedMessageFiles, removeDeletedMessageFiles } from '../../src/lib/golf/deleted-message-files';
import { helpOnly } from '../lib/cli-guard.mjs';

helpOnly({
  name: 'scripts/repair/remove-deleted-message-files.ts',
  summary: 'Takes the files of deleted GolfHelm messages out of storage. Dry run unless --confirm.',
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

  const ids = new Set<string>();
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await admin
      .from('golf_message_attachments')
      .select('id, message_id, golf_messages!inner(is_deleted)')
      .eq('golf_messages.is_deleted', true)
      .order('id')
      .range(from, from + PAGE - 1);
    if (error) throw new Error(`Could not list the deleted messages: ${error.message}`);
    for (const row of data) ids.add(row.message_id);
    if (data.length < PAGE) break;
  }

  const total = { files: 0, left: 0, reported: 0, failed: 0 };
  for (const id of ids) {
    const found = DRY ? await deletedMessageFiles(admin, id) : await removeDeletedMessageFiles(admin, id);
    if (found.error) {
      total.failed += 1;
      console.error(`${id}: ${found.error}`);
      continue;
    }
    total.files += found.paths.length;
    total.left += found.left;
    if (found.kept) total.reported += 1;
  }

  console.log(`${new URL(url).host} ${DRY ? '(dry run, nothing removed)' : ''}`);
  console.log(`Deleted messages with files: ${ids.size}`);
  console.log(`Files ${DRY ? 'to remove' : 'removed'}: ${total.files}`);
  console.log(`Files left alone (not provably the sender's, or used elsewhere): ${total.left}`);
  console.log(`Messages kept because they were reported: ${total.reported}`);
  console.log(`Messages that failed: ${total.failed}`);
  if (total.failed > 0) process.exitCode = 1;
}

main().catch((err: unknown) => {
  console.error(err instanceof Error ? err.message : err);
  process.exitCode = 1;
});
