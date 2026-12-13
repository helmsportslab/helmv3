import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { fetchAllRowsResult } from '@/lib/supabase/fetch-all-rows';
import { chunkIds } from '@/lib/supabase/chunk-ids';
import { logServerError } from '@/lib/server-error-logger';
import { describeError } from '@/lib/utils/describe-error';
import { observeAuthResult } from '@/lib/observability/supabase/observe-auth';
import { isSharedDemoAccount } from '@/lib/demo/shared-demo-account';

// =============================================================================
// DELETE /api/account/delete: the signed-in person deletes their own account.
//
// App Store guideline 5.1.1(v): deletion must complete in the app, for every
// account type, without "contact support". This route used to return 409
// "contact support" for coaches who had created goals, qualifier selections,
// travel expenses or box score uploads, because those rows pointed at the user
// with NOT NULL, ON DELETE NO ACTION foreign keys.
//
// ONE ATOMIC DELETE. Migration 20261213140000_account_delete_attribution_set_null
// gives every foreign key reachable from auth.users a delete rule that cannot
// block (team rows keep their data with the creator column set to NULL; a
// coach's invite codes and a player's own attendance marks cascade away), and
// its pgTAP suite (supabase/tests/rls/account_delete_never_blocked.sql) fails if
// a new blocking key is ever added. So the account goes in a single statement:
// `auth.admin.deleteUser` deletes the auth.users row, which cascades to
// public.users and from there to golf_coaches / baseball_coaches /
// baseball_players and everything that hangs off them, all in one
// transaction. If anything refuses, nothing is removed: there is no
// half-deleted account to strand, and the person is told to try again.
//
// The hand-written pre-steps this route used to run (nulling a dozen
// attribution columns, deleting invite codes, probing for blockers) were
// separate auto-committed PostgREST calls; the database does all of it now,
// inside the one delete.
//
// THE SHARED DEMO ACCOUNTS are refused with 403 before anything runs: every
// visitor of the public demo gates signs into the same account, so one visitor
// deleting it would end the demo for everyone.
//
// AFTER THE DELETE, two clean-ups that cannot strand an account (it is already
// gone), reported as `warnings` if they fail:
//   - baseball_player_engagement_events this person recorded as a coach. The
//     coach_id FK is ON DELETE SET NULL, so the ids are captured BEFORE the
//     delete and the rows removed after it.
//   - the Bridge's hourly signal counts (`clubhouse_forget_user`), which keep
//     user ids with no foreign key to cascade.
// =============================================================================

const DEMO_ACCOUNT_MESSAGE = "The demo account can't be deleted.";
const DELETE_FAILED_MESSAGE = "We couldn't delete your account. Nothing was removed. Please try again.";

export async function DELETE() {
  try {
    const supabase = await createClient();
    const { data: { user }, error: userError } = await supabase.auth.getUser();

    if (userError || !user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    if (isSharedDemoAccount(user)) {
      return NextResponse.json({ error: DEMO_ACCOUNT_MESSAGE }, { status: 403 });
    }

    let admin;
    try {
      admin = createAdminClient();
    } catch {
      return NextResponse.json(
        { error: 'Account deletion is not configured' },
        { status: 500 }
      );
    }

    const cleanupErrors: string[] = [];

    // Enumerate (do NOT yet delete) the engagement events this user recorded AS
    // A COACH. `coach_id` references baseball_coaches.id, not the auth user id,
    // and the delete below SET NULLs it, so the ids must be captured now.
    const { data: baseballCoach, error: baseballCoachError } = await admin
      .from('baseball_coaches')
      .select('id')
      .eq('user_id', user.id)
      .maybeSingle();
    if (baseballCoachError) {
      cleanupErrors.push(`baseball_coaches (resolve): ${baseballCoachError.message}`);
    }
    const baseballCoachId: string | null = baseballCoach?.id ?? null;

    const engagementEventIds: string[] = [];
    if (baseballCoachId) {
      const { data: engagementRows, error: engagementReadError } = await fetchAllRowsResult<{ id: string }>(
        (from, to) =>
          admin
            .from('baseball_player_engagement_events')
            .select('id')
            .eq('coach_id', baseballCoachId)
            .order('id', { ascending: true })
            .range(from, to),
      );
      if (engagementReadError) {
        cleanupErrors.push(`engagement_events (enumerate): ${engagementReadError.message}`);
      }
      for (const row of engagementRows ?? []) engagementEventIds.push(row.id);
    }

    // The one destructive statement. Atomic: either the whole account goes
    // (auth.users -> public.users -> profiles and everything below them), or
    // nothing does.
    const { error: authDeleteError } = await admin.auth.admin.deleteUser(user.id);

    if (authDeleteError) {
      observeAuthResult({
        error: authDeleteError,
        feature: 'account_deletion',
        action: 'delete_auth_user',
        operation: 'other',
      });
      // A foreign key that still blocks (the migration not yet applied, or a
      // new table added without a delete rule) lands here. The account is
      // intact, so the person can retry. Status and code only: an Auth error
      // message can carry an email address (observe-auth.ts header); Postgres
      // logs hold the constraint name.
      await logServerError(
        `Account deletion failed: auth delete refused (status=${authDeleteError.status ?? 'none'} code=${authDeleteError.code ?? 'none'})`,
        { action: 'route.DELETE', userId: user.id },
      );
      return NextResponse.json({ error: DELETE_FAILED_MESSAGE }, { status: 500 });
    }

    // The account is gone. Everything from here is clean-up that can no longer
    // strand a half-deleted account. The engagement rows are removed by the ids
    // captured before the delete, because the cascade has already SET NULL
    // their `coach_id`.
    for (const batch of chunkIds(engagementEventIds)) {
      const { error: engagementError } = await admin
        .from('baseball_player_engagement_events')
        .delete()
        .in('id', batch);
      if (engagementError) {
        cleanupErrors.push(`engagement_events: ${engagementError.message}`);
        break;
      }
    }

    // The Bridge's hourly counts keep the ids of who sent each signal, with no foreign key to cascade: forget this one.
    // PGRST202: the Bridge migration (20261124090000) isn't applied, so there is nothing to forget.
    try {
      const { error: bridgeForgetError } = await (admin as unknown as { rpc: (fn: string, args: Record<string, unknown>) => Promise<{ error: { code?: string; message: string } | null }> }).rpc(
        'clubhouse_forget_user',
        { p_user: user.id },
      );
      if (bridgeForgetError && bridgeForgetError.code !== 'PGRST202') cleanupErrors.push(`clubhouse_signal_hourly: ${bridgeForgetError.message}`);
    } catch (forgetError) {
      cleanupErrors.push(`clubhouse_signal_hourly: ${describeError(forgetError)}`);
    }

    return NextResponse.json({
      success: true,
      warnings: cleanupErrors.length ? cleanupErrors : undefined,
    });
  } catch (error) {
    await logServerError(`Account deletion failed: ${describeError(error)}`, { action: 'route.DELETE' });
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    );
  }
}
