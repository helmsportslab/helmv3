'use server';

import { revalidatePath } from 'next/cache';
import { requireSuperAdmin } from '@/lib/admin/require-super-admin';
import { createClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { withAdminObserved } from '@/lib/admin/observed-action';
import { loose, REPORTS_TABLE } from '@/lib/golf/user-blocks';

/**
 * The reported-message queue's two writes (App Store Guideline 1.2; /admin/reports). Super admins only.
 *
 * Remove: the message is soft-deleted the same way a sender's own delete is (is_deleted, content emptied, a poll's
 * payload cleared), every open report on it is closed as actioned, and audit_log keeps who removed what. The message
 * write is the service role's (a super admin is not a participant, and golf_messages lets only the sender update);
 * the report rows are closed with the admin's own client, under the reports table's super-admin update policy.
 * Dismiss: the report is closed and the message stays.
 *
 * There is no suspend here: no account suspension exists in the app yet (the PR says so). Removing someone from a team
 * stays the team's coach's job; ending an account is Settings › Delete account or a manual request.
 */

type Result = { ok: true } | { ok: false; error: string };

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

const observedRemoveReportedMessage = withAdminObserved('removeReportedMessage', { sport: 'golf', feature: 'admin_dashboard' }, removeReportedMessageImpl);
const observedDismissContentReport = withAdminObserved('dismissContentReport', { sport: 'golf', feature: 'admin_dashboard' }, dismissContentReportImpl);

export async function removeReportedMessage(reportId: string): Promise<Result> {
  return observedRemoveReportedMessage(reportId);
}

export async function dismissContentReport(reportId: string): Promise<Result> {
  return observedDismissContentReport(reportId);
}
