import 'server-only';

import type { SupabaseClient } from '@supabase/supabase-js';
import { logServerError } from '@/lib/server-error-logger';

/**
 * Blocks and reports in GolfHelm messages (App Store Guideline 1.2), the server half: the reads the message actions and
 * the notification fan-out make. The tables and functions come from
 * supabase/migrations/20261216120000_golf_ugc_reports_blocks.sql, held until the owner applies it. Until then they do
 * not exist and `database.ts` (generated from production) does not name them, so the reads here go through an untyped
 * client, and a missing table or function reads as "no blocks, no reports": messaging keeps working exactly as before.
 * After the apply and `npm run db:types`, the loose casts can go.
 */

export const BLOCKS_TABLE = 'golf_user_blocks';
export const REPORTS_TABLE = 'golf_content_reports';

/** The reasons a person can give, in the order the report sheet lists them. Matches the table's check constraint. */
export const GOLF_REPORT_REASONS = ['harassment', 'hate', 'sexual', 'violence', 'spam', 'other'] as const;
export type GolfReportReason = (typeof GOLF_REPORT_REASONS)[number];
export const GOLF_REPORT_NOTE_MAX = 500;

type DbError = { code?: string | null; message?: string | null } | null | undefined;

/**
 * The migration is not applied here: Postgres's undefined_table (42P01) or undefined_function (42883), or PostgREST's
 * "not in the schema cache" for a table (PGRST205) or a function (PGRST202).
 */
export function isSafetySchemaMissing(error: DbError): boolean {
  if (!error) return false;
  const code = error.code ?? '';
  if (code === '42P01' || code === '42883' || code === 'PGRST202' || code === 'PGRST205') return true;
  return /golf_user_blocks|golf_content_reports|golf_report_message|golf_moderate_delete_message|golf_blocked_between|golf_block_user|golf_blocked_people/.test(error.message ?? '') && /does not exist|schema cache|could not find/i.test(error.message ?? '');
}

/** Any Supabase client, read without the generated types (the tables are not in them until the migration is applied). */
export const loose = (sb: unknown) => sb as SupabaseClient;

/**
 * Whether `a` and `b` have blocked each other in either direction. `golf_blocked_between` is granted to the service
 * role only (signed in, it would let anyone learn who blocked them), so pass the admin client. Missing function: not
 * blocked, no error (the migration is not applied). Any other failure, thrown or returned, comes back as `error`, and
 * the caller refuses (fail closed): a new thread with someone who blocked you is the thing this exists to stop.
 */
export async function golfBlockedBetween(adminClient: unknown, a: string, b: string): Promise<{ blocked: boolean; error: DbError }> {
  try {
    const { data, error } = await loose(adminClient).rpc('golf_blocked_between', { p_a: a, p_b: b });
    if (error) return { blocked: false, error: isSafetySchemaMissing(error) ? null : error };
    return { blocked: data === true, error: null };
  } catch (thrown) {
    return { blocked: false, error: { message: thrown instanceof Error ? thrown.message : String(thrown) } };
  }
}

/**
 * Of `recipientUserIds`, the ones who blocked `senderId`: they get no email, push or bell for the sender's messages.
 * Read with the service role (a block is private to its blocker), only for recipients the sender's own RLS-scoped read
 * already proved share the conversation. Missing table or any failure: nobody (the fan-out goes out as before); a failure other than the missing table is logged.
 */
export async function recipientsWhoBlocked(adminClient: unknown, senderId: string, recipientUserIds: string[]): Promise<Set<string>> {
  if (recipientUserIds.length === 0) return new Set();
  try {
    const { data, error } = await loose(adminClient)
      .from(BLOCKS_TABLE)
      .select('blocker_id')
      .eq('blocked_id', senderId)
      .in('blocker_id', recipientUserIds);
    if (error) {
      // Fail open (the message still notifies), but say so: a blocker could get one notification they should not.
      if (!isSafetySchemaMissing(error)) await logServerError(`[golf-message-fanout] block read failed: ${error.message ?? 'unknown'}`, { action: 'golf.recipientsWhoBlocked' });
      // eslint-disable-next-line helm/no-empty-collection-on-error -- deliberate fail open, logged above: the set only withholds notifications from blockers, and on a failed read the fan-out goes out as before (see the doc comment).
      return new Set();
    }
    return new Set(((data ?? []) as { blocker_id: string }[]).map((r) => r.blocker_id));
  } catch (thrown) {
    await logServerError(`[golf-message-fanout] block read threw: ${thrown instanceof Error ? thrown.message : String(thrown)}`, { action: 'golf.recipientsWhoBlocked' });
    return new Set();
  }
}
