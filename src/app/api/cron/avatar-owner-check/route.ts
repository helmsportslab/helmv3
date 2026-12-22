/**
 * Once a week, list the profile photo folders whose account no longer exists.
 *
 * Photos live in the public `avatars` bucket under `<user id>/`. Deleting an account removes them as its last step
 * (src/app/api/account/delete/route.ts), but that step can fail, and accounts deleted before it existed left theirs
 * behind. This finds what was missed.
 *
 * It lists and nothing more: it removes no file and tells no person. The ids it would remove are in the run's row in
 * the job log (the first eight; the count covers all). Removing them is a separate change.
 *
 * A read that fails ends the run as failed. It never turns "couldn't check" into "has no owner".
 *
 * Auth: Vercel Cron sends `Authorization: Bearer ${CRON_SECRET}`.
 */
import { NextResponse, type NextRequest } from 'next/server';
import { requireCronAuth } from '@/lib/cron/auth';
import { recordJobRun } from '@/lib/admin/job-log';
import { createAdminClient } from '@/lib/supabase/admin';
import { chunkIds } from '@/lib/supabase/chunk-ids';
import { describeError } from '@/lib/utils/describe-error';

export const runtime = 'nodejs';
export const maxDuration = 120;
export const dynamic = 'force-dynamic';

const PAGE = 1000;
const ACCOUNT_ID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

type Admin = ReturnType<typeof createAdminClient>;

async function folderNames(admin: Admin): Promise<string[]> {
  const names: string[] = [];
  for (let offset = 0; ; offset += PAGE) {
    const { data, error } = await admin.storage.from('avatars').list('', { limit: PAGE, offset, sortBy: { column: 'name', order: 'asc' } });
    if (error) throw new Error(`avatar owner check: folders could not be listed: ${describeError(error)}`);
    names.push(...data.map((entry) => entry.name));
    if (data.length < PAGE) return names;
  }
}

async function withoutProfile(admin: Admin, ids: string[]): Promise<string[]> {
  const known = new Set<string>();
  for (const batch of chunkIds(ids)) {
    const { data, error } = await admin.from('users').select('id').in('id', batch);
    if (error) throw new Error(`avatar owner check: accounts could not be read: ${describeError(error)}`);
    for (const row of data) known.add(row.id);
  }
  return ids.filter((id) => !known.has(id));
}

/** The sign-in itself has the last word: a login whose profile row is missing still owns its photo. */
async function hasNoLogin(admin: Admin, id: string): Promise<boolean> {
  const { data, error } = await admin.auth.admin.getUserById(id);
  if (data?.user) return false;
  if (error?.status === 404) return true;
  throw new Error(`avatar owner check: a login could not be read (status=${error?.status ?? 'none'})`);
}

export async function GET(req: NextRequest) {
  const unauthorized = requireCronAuth(req);
  if (unauthorized) return unauthorized;
  return recordJobRun('avatar-owner-check', async () => {
    const admin = createAdminClient();
    const names = await folderNames(admin);
    const ids = names.filter((name) => ACCOUNT_ID.test(name));
    const ownerless: string[] = [];
    for (const id of await withoutProfile(admin, ids)) {
      if (await hasNoLogin(admin, id)) ownerless.push(id);
    }
    return NextResponse.json({
      ok: true,
      foldersChecked: ids.length,
      foldersWithNoAccount: ownerless.length,
      unreadableNames: names.length - ids.length,
      wouldRemove: ownerless.join(' '),
    });
  });
}
