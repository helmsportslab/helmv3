import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { fetchAllRowsResult } from '@/lib/supabase/fetch-all-rows';
import { chunkIds } from '@/lib/supabase/chunk-ids';
import { logServerError } from '@/lib/server-error-logger';
import { describeError } from '@/lib/utils/describe-error';
import { observeAuthResult } from '@/lib/observability/supabase/observe-auth';
import { observeStorageResult } from '@/lib/observability/supabase/observe-storage';
import { teamsCoachedBy, teamsOnlyCoachedBy } from '@/lib/golf/coachless-teams';
import { tellOtherCoaches } from '@/lib/golf/coach-notices';
import { soleCoachLine } from '@/lib/golf/sole-coach';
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
// The only coach of a team with players gets one 409 naming the team, and deletes
// anyway with `?anyway=1` (5.1.1(v): it is a question, never a refusal).
//
// BEFORE THE DELETE, the files this person sent in GolfHelm chats. Only the
// attachment rows say whose they are, and those rows go with the account, so
// the files go first. A file the rows don't prove is theirs stays. If one can't
// be removed the delete stops there and says so: the account is whole and the
// person can try again. A reported message's files go too, on purpose: the
// report's own link to the message is cleared by the same delete. Team documents and
// recruiting files belong to the team and stay.
//
// AFTER THE DELETE, clean-ups that cannot strand an account (it is already
// gone), reported as `warnings` if they fail:
//   - baseball_player_engagement_events this person recorded as a coach. The
//     coach_id FK is ON DELETE SET NULL, so the ids are captured BEFORE the
//     delete and the rows removed after it.
//   - the Bridge's hourly signal counts (`clubhouse_forget_user`), which keep
//     user ids with no foreign key to cascade.
//   - the person's profile photos in the `avatars` bucket. Every upload path
//     writes `<user id>/avatar-<time>.<ext>` and the bucket's storage policies
//     key on that first folder, so the folder is exactly this person's files.
// `warnings` carries short labels only (WARNING_LABELS); the database or
// Storage error behind each one is logged server-side, never returned.
// =============================================================================

const DEMO_ACCOUNT_MESSAGE = "The demo account can't be deleted.";
const DELETE_FAILED_MESSAGE = "We couldn't delete your account. Nothing was removed. Please try again.";
/** Said once chat files may have gone, when "Nothing was removed" would no longer be true. */
const DELETE_FAILED_FILES_GONE_MESSAGE = "We couldn't delete your account. Some files you sent in chats may already be gone. Please try again.";

/** The only strings `warnings` may hold: labels, never a raw error message. */
const WARNING_LABELS = {
  coachLookup: 'coach_profile_lookup',
  engagementLookup: 'engagement_events_lookup',
  engagementDelete: 'engagement_events_delete',
  bridgeForget: 'bridge_signal_counts',
  avatarFiles: 'avatar_files',
  staffTeams: 'golf_staff_teams_lookup',
} as const;
type WarningLabel = (typeof WARNING_LABELS)[keyof typeof WARNING_LABELS];

const CHAT_FILES_BUCKET = 'golf-attachments';

/** Storage holds no file under a longer path, so a row with one names nothing. */
const LONGEST_STORAGE_PATH = 1024;
/** How much of one read's web address the paths may take. The whole address fails at about 22.8 KB. */
const PATHS_PER_ADDRESS = 8_000;

/**
 * Paths in lists that each fit in one web address. `chunkIds` counts items and is sized for 36-character ids; a chat
 * file's path is three times that and more, so 200 of them would not fit.
 */
function pathBatches(paths: readonly string[]): string[][] {
  const batches: string[][] = [];
  let left = 0;
  for (const path of paths) {
    // The quotes and the comma around it, written out for an address, take up to 9 more.
    const size = encodeURIComponent(path).length + 9;
    if (!batches.length || size > left) {
      batches.push([]);
      left = PATHS_PER_ADDRESS;
    }
    batches[batches.length - 1]!.push(path);
    left -= size;
  }
  return batches;
}

/** Whether a path goes nowhere but down: a name may hold two dots in a row, a folder may not be them. */
const staysInFolder = (path: string): boolean => path.length <= LONGEST_STORAGE_PATH && !path.split('/').some((part) => part === '..' || part === '.');

type ChatFileRow = { id: string; storage_path: string; golf_messages: { sender_id: string | null; conversation_id: string } };
type ChatFiles = { paths: string[]; kept: number; error: unknown };

/**
 * The files this person sent in GolfHelm chats, and only the ones that are safe to remove.
 *
 * The sender's own browser writes a file's path on the row, so the row proves who sent the message, not whose file it
 * is. A path outside the message's own chat folder, or one that somebody else's message also names, is left alone. So is
 * one the second read doesn't come back with: nothing then says it is only theirs.
 * `kept` counts those; the account still goes.
 */
async function chatFilesSentBy(admin: ReturnType<typeof createAdminClient>, userId: string): Promise<ChatFiles> {
  const rows = () =>
    admin.from('golf_message_attachments').select('id, storage_path, golf_messages!inner(sender_id, conversation_id)');

  const mine = await fetchAllRowsResult<ChatFileRow>((from, to) =>
    rows().eq('golf_messages.sender_id', userId).order('id', { ascending: true }).range(from, to),
  );
  if (mine.error) return { paths: [], kept: 0, error: mine.error };

  const named = new Set((mine.data ?? []).map((row) => row.storage_path));
  const own = new Set(
    (mine.data ?? [])
      .filter((row) => row.storage_path.split('/')[1] === row.golf_messages.conversation_id && staysInFolder(row.storage_path))
      .map((row) => row.storage_path),
  );

  const paths = new Set<string>();
  for (const batch of pathBatches([...own])) {
    const naming = await fetchAllRowsResult<ChatFileRow>((from, to) =>
      rows().in('storage_path', batch).order('id', { ascending: true }).range(from, to),
    );
    if (naming.error) return { paths: [], kept: 0, error: naming.error };
    // Compared here, not with `.neq`: a message whose sender has left holds no sender, and `.neq` would skip it.
    const rowsBack = naming.data ?? [];
    const alsoNamedBySomebodyElse = new Set(rowsBack.filter((row) => row.golf_messages.sender_id !== userId).map((row) => row.storage_path));
    for (const row of rowsBack) {
      if (!alsoNamedBySomebodyElse.has(row.storage_path)) paths.add(row.storage_path);
    }
  }
  return { paths: [...paths], kept: named.size - paths.size, error: null };
}

export async function DELETE(request?: Request) {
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

    // The only coach of a team with players is told so once, before anything is removed: nobody could run that team
    // afterwards. `?anyway=1` is their answer to it, and the delete goes ahead: an account can always be deleted.
    const anyway = !!request && new URL(request.url).searchParams.get('anyway') === '1';
    if (!anyway) {
      const sole = await teamsOnlyCoachedBy(admin, user.id);
      if (sole.error) {
        await logServerError(
          `Account deletion stopped: could not check for teams left without a coach: ${describeError(sole.error)}`,
          { action: 'route.DELETE', userId: user.id },
        );
        return NextResponse.json({ error: DELETE_FAILED_MESSAGE }, { status: 500 });
      }
      if (sole.data.length > 0) {
        return NextResponse.json({ error: soleCoachLine(sole.data), soleCoachOf: sole.data }, { status: 409 });
      }
    }

    // Labels go back to the client; details stay in the server log.
    const warnings: WarningLabel[] = [];
    const warningDetails: string[] = [];
    const warn = (label: WarningLabel, detail: string) => {
      warnings.push(label);
      warningDetails.push(`${label}: ${detail}`);
    };

    // Enumerate (do NOT yet delete) the engagement events this user recorded AS
    // A COACH. `coach_id` references baseball_coaches.id, not the auth user id,
    // and the delete below SET NULLs it, so the ids must be captured now.
    const { data: baseballCoach, error: baseballCoachError } = await admin
      .from('baseball_coaches')
      .select('id')
      .eq('user_id', user.id)
      .maybeSingle();
    if (baseballCoachError) {
      warn(WARNING_LABELS.coachLookup, describeError(baseballCoachError));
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
        warn(WARNING_LABELS.engagementLookup, describeError(engagementReadError));
      }
      for (const row of engagementRows ?? []) engagementEventIds.push(row.id);
    }

    const chatFiles = await chatFilesSentBy(admin, user.id);
    if (chatFiles.error) {
      await logServerError(
        `Account deletion stopped: chat files could not be listed: ${describeError(chatFiles.error)}`,
        { action: 'route.DELETE', userId: user.id },
      );
      return NextResponse.json({ error: DELETE_FAILED_MESSAGE }, { status: 500 });
    }
    if (chatFiles.kept > 0) {
      await logServerError(
        `Account deletion left ${chatFiles.kept} chat file(s) in place: not provably this person's`,
        { action: 'route.DELETE', userId: user.id },
      );
    }
    for (const batch of chunkIds(chatFiles.paths)) {
      const { error: chatFileError } = await admin.storage.from(CHAT_FILES_BUCKET).remove(batch);
      observeStorageResult({
        error: chatFileError,
        operation: 'delete',
        feature: 'account_deletion',
        action: 'delete_chat_files',
        bucketClass: 'golf-attachments/message_file',
        accessDeniedOnOwnPath: true,
      });
      if (chatFileError) {
        await logServerError(
          `Account deletion stopped: ${batch.length} chat file(s) could not be removed: ${describeError(chatFileError)}`,
          { action: 'route.DELETE', userId: user.id },
        );
        return NextResponse.json({ error: DELETE_FAILED_FILES_GONE_MESSAGE }, { status: 500 });
      }
    }

    // The staff rows go with the account, so the teams are read now. A failed read costs their coaches a line in the
    // bell, never the delete.
    const staffTeams = await teamsCoachedBy(admin, user.id);
    if (staffTeams.error) warn(WARNING_LABELS.staffTeams, describeError(staffTeams.error));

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
      return NextResponse.json(
        { error: chatFiles.paths.length > 0 ? DELETE_FAILED_FILES_GONE_MESSAGE : DELETE_FAILED_MESSAGE },
        { status: 500 },
      );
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
        warn(WARNING_LABELS.engagementDelete, describeError(engagementError));
        break;
      }
    }

    // Each team's other coaches hear that its staff changed. No name: the person has just asked for their details to go.
    await Promise.all(
      (staffTeams.data ?? []).map((team) =>
        tellOtherCoaches(admin, {
          team,
          except: [user.id],
          title: 'A coach left the staff',
          body: `A coach closed their account and is no longer on the staff of ${team.name}.`,
          action: 'route.DELETE',
        }),
      ),
    );

    // The Bridge's hourly counts keep the ids of who sent each signal, with no foreign key to cascade: forget this one.
    // PGRST202: the Bridge migration (20261124090000) isn't applied, so there is nothing to forget.
    try {
      const { error: bridgeForgetError } = await (admin as unknown as { rpc: (fn: string, args: Record<string, unknown>) => Promise<{ error: { code?: string; message: string } | null }> }).rpc(
        'clubhouse_forget_user',
        { p_user: user.id },
      );
      if (bridgeForgetError && bridgeForgetError.code !== 'PGRST202') warn(WARNING_LABELS.bridgeForget, describeError(bridgeForgetError));
    } catch (forgetError) {
      warn(WARNING_LABELS.bridgeForget, describeError(forgetError));
    }

    // Profile photos: everything under `<user id>/` in the avatars bucket.
    try {
      const avatars = admin.storage.from('avatars');
      const { data: avatarObjects, error: avatarListError } = await avatars.list(user.id, { limit: 1000 });
      if (avatarListError) {
        warn(WARNING_LABELS.avatarFiles, `list: ${describeError(avatarListError)}`);
      } else {
        const avatarPaths = (avatarObjects ?? [])
          .filter((object) => object.name)
          .map((object) => `${user.id}/${object.name}`);
        if (avatarPaths.length > 0) {
          const { error: avatarRemoveError } = await avatars.remove(avatarPaths);
          observeStorageResult({
            error: avatarRemoveError,
            operation: 'delete',
            feature: 'account_deletion',
            action: 'delete_avatar_objects',
            bucketClass: 'avatars/profile_photo',
            // The service-role client removes the deleted person's own folder:
            // a denial here is a real defect, not a routine boundary.
            accessDeniedOnOwnPath: true,
          });
          if (avatarRemoveError) {
            warn(WARNING_LABELS.avatarFiles, `remove ${avatarPaths.length} object(s): ${describeError(avatarRemoveError)}`);
          }
        }
      }
    } catch (avatarError) {
      warn(WARNING_LABELS.avatarFiles, describeError(avatarError));
    }

    if (warningDetails.length > 0) {
      await logServerError(
        `Account deleted; clean-up incomplete: ${warningDetails.join('; ')}`,
        { action: 'route.DELETE', userId: user.id },
      );
    }

    return NextResponse.json({
      success: true,
      warnings: warnings.length ? warnings : undefined,
    });
  } catch (error) {
    await logServerError(`Account deletion failed: ${describeError(error)}`, { action: 'route.DELETE' });
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    );
  }
}
