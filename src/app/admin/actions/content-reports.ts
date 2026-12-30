'use server';

import { revalidatePath } from 'next/cache';
import { requireSuperAdmin } from '@/lib/admin/require-super-admin';
import { createClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { withAdminObserved } from '@/lib/admin/observed-action';
import { isSharedDemoAccount } from '@/lib/demo/shared-demo-account';
import { isSafetySchemaMissing, loose, REPORTS_TABLE } from '@/lib/golf/user-blocks';

/**
 * The reported-message queue's writes (App Store Guideline 1.2; /admin/reports). Super admins only.
 *
 * Remove: the message is soft-deleted the same way a sender's own delete is (is_deleted, content emptied, a poll's
 * payload cleared), every open report on it is closed as actioned, and audit_log keeps who removed what. The message
 * write is the service role's (a super admin is not a participant, and golf_messages lets only the sender update);
 * the report rows are closed with the admin's own client, under the reports table's super-admin update policy.
 * Dismiss: the report is closed and the message stays.
 *
 * Suspend: a row in golf_account_suspensions (the database then refuses that account's new messages), a sign-in ban,
 * and its push devices turned off. Lift undoes the ban and the row. The ban is on the sign-in, so it covers every Helm
 * app that account uses. Removing someone from a team stays the team's coach's job; ending an account is Settings ›
 * Delete account or a manual request.
 */

type Result = { ok: true } | { ok: false; error: string };

const SUSPENSIONS_TABLE = 'golf_account_suspensions';
/** A hundred years: auth has no "until lifted". */
const BAN_DURATION = '876000h';

async function removeReportedMessageImpl(reportId: string): Promise<Result> {
  const admin = await requireSuperAdmin();
  const supabase = loose(await createClient());
  const { data: report, error: readError } = await supabase.from(REPORTS_TABLE).select('id, message_id, status').eq('id', reportId).maybeSingle();
  if (readError) return { ok: false, error: readError.message };
  const row = report as { id: string; message_id: string | null; status: string } | null;
  if (!row) return { ok: false, error: 'That report is gone.' };
  if (row.message_id) {
    const service = createAdminClient();
    const { data: message, error: msgError } = await service
      .from('golf_messages')
      .select('id, content, sender_id, conversation_id, kind, is_deleted')
      .eq('id', row.message_id)
      .maybeSingle();
    if (msgError) return { ok: false, error: msgError.message };
    if (message && !message.is_deleted) {
      const { error: delError } = await service
        .from('golf_messages')
        .update({ is_deleted: true, content: '', ...(message.kind === 'poll' ? { payload: null } : {}) })
        .eq('id', message.id);
      if (delError) return { ok: false, error: delError.message };
      await service.from('audit_log').insert({
        user_id: admin.userId,
        action: 'golf_message_removed_by_admin',
        table_name: 'golf_messages',
        record_id: message.id,
        old_data: { content: message.content, sender_id: message.sender_id, conversation_id: message.conversation_id, report_id: row.id },
        new_data: { is_deleted: true },
      });
    }
    const { error: closeError } = await supabase
      .from(REPORTS_TABLE)
      .update({ status: 'actioned', resolved_at: new Date().toISOString(), resolved_by: admin.userId })
      .eq('message_id', row.message_id)
      .eq('status', 'open');
    if (closeError) return { ok: false, error: closeError.message };
  } else {
    // The message was already hard-deleted (its sender's account went): nothing left to remove, close this report.
    const { error } = await supabase.from(REPORTS_TABLE).update({ status: 'actioned', resolved_at: new Date().toISOString(), resolved_by: admin.userId }).eq('id', row.id);
    if (error) return { ok: false, error: error.message };
  }
  revalidatePath('/admin/reports');
  return { ok: true };
}

async function dismissContentReportImpl(reportId: string): Promise<Result> {
  const admin = await requireSuperAdmin();
  const supabase = loose(await createClient());
  const { error } = await supabase
    .from(REPORTS_TABLE)
    .update({ status: 'dismissed', resolved_at: new Date().toISOString(), resolved_by: admin.userId })
    .eq('id', reportId)
    .eq('status', 'open');
  if (error) return { ok: false, error: error.message };
  revalidatePath('/admin/reports');
  return { ok: true };
}

async function suspendReportedAccountImpl(reportId: string): Promise<Result> {
  const admin = await requireSuperAdmin();
  const supabase = loose(await createClient());
  const { data: report, error: readError } = await supabase.from(REPORTS_TABLE).select('id, reported_user_id').eq('id', reportId).maybeSingle();
  if (readError) return { ok: false, error: readError.message };
  const row = report as { id: string; reported_user_id: string | null } | null;
  if (!row) return { ok: false, error: 'That report is gone.' };
  const target = row.reported_user_id;
  if (!target) return { ok: false, error: 'That account is gone.' };
  if (target === admin.userId) return { ok: false, error: 'You can’t suspend your own account.' };
  const service = createAdminClient();
  const { data: admins, error: adminsError } = await loose(service).from('admin_allowlist').select('user_id').eq('user_id', target);
  if (adminsError) return { ok: false, error: adminsError.message };
  if ((admins ?? []).length > 0) return { ok: false, error: 'A platform admin can’t be suspended here.' };
  const { data: auth, error: userError } = await service.auth.admin.getUserById(target);
  if (userError || !auth.user) return { ok: false, error: userError?.message ?? 'That account is gone.' };
  if (isSharedDemoAccount(auth.user)) return { ok: false, error: 'The shared demo account can’t be suspended.' };

  // The row first: until it exists the database would still take the account's messages.
  const { error: rowError } = await loose(service)
    .from(SUSPENSIONS_TABLE)
    .upsert({ user_id: target, suspended_by: admin.userId, report_id: row.id }, { onConflict: 'user_id' });
  if (rowError) {
    return { ok: false, error: isSafetySchemaMissing(rowError) ? 'Suspensions aren’t set up on this database yet (migration 20261223090000).' : rowError.message };
  }
  const { error: banError } = await service.auth.admin.updateUserById(target, { ban_duration: BAN_DURATION });
  if (banError) {
    // Half a suspension would read as a whole one.
    await loose(service).from(SUSPENSIONS_TABLE).delete().eq('user_id', target);
    return { ok: false, error: `The sign-in ban didn’t go through: ${banError.message}` };
  }
  const { error: tokenError } = await service.from('device_tokens').update({ active: false }).eq('user_id', target);
  await service.from('audit_log').insert({
    user_id: admin.userId,
    action: 'golf_account_suspended',
    table_name: SUSPENSIONS_TABLE,
    record_id: target,
    new_data: { report_id: row.id, push_devices_off: !tokenError },
  });
  revalidatePath('/admin/reports');
  return tokenError ? { ok: false, error: `Suspended, but their devices may still get pushes: ${tokenError.message}` } : { ok: true };
}

async function liftSuspensionImpl(userId: string): Promise<Result> {
  const admin = await requireSuperAdmin();
  const service = createAdminClient();
  // The ban first: if it can't be lifted the account stays listed as suspended, which it still is.
  const { error: banError } = await service.auth.admin.updateUserById(userId, { ban_duration: 'none' });
  if (banError) return { ok: false, error: banError.message };
  const { error } = await loose(service).from(SUSPENSIONS_TABLE).delete().eq('user_id', userId);
  if (error) return { ok: false, error: error.message };
  await service.from('audit_log').insert({
    user_id: admin.userId,
    action: 'golf_account_suspension_lifted',
    table_name: SUSPENSIONS_TABLE,
    record_id: userId,
  });
  revalidatePath('/admin/reports');
  return { ok: true };
}

const observedRemoveReportedMessage = withAdminObserved('removeReportedMessage', { sport: 'golf', feature: 'admin_dashboard' }, removeReportedMessageImpl);
const observedDismissContentReport = withAdminObserved('dismissContentReport', { sport: 'golf', feature: 'admin_dashboard' }, dismissContentReportImpl);

const observedSuspendReportedAccount = withAdminObserved('suspendReportedAccount', { sport: 'golf', feature: 'admin_dashboard' }, suspendReportedAccountImpl);
const observedLiftSuspension = withAdminObserved('liftSuspension', { sport: 'golf', feature: 'admin_dashboard' }, liftSuspensionImpl);

export async function suspendReportedAccount(reportId: string): Promise<Result> {
  return observedSuspendReportedAccount(reportId);
}

export async function liftSuspension(userId: string): Promise<Result> {
  return observedLiftSuspension(userId);
}

export async function removeReportedMessage(reportId: string): Promise<Result> {
  return observedRemoveReportedMessage(reportId);
}

export async function dismissContentReport(reportId: string): Promise<Result> {
  return observedDismissContentReport(reportId);
}
