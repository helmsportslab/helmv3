import 'server-only';
import { createAdminClient } from '@/lib/supabase/admin';
import { logServerError } from '@/lib/server-error-logger';

/**
 * Reported messages are private messages, so each time an admin opens them the reading is kept in audit_log: who, when
 * and which reports, never the words.
 *
 * Returns false when the record could not be written. The page then shows no message, so none is read unrecorded.
 */
export async function recordReportsReading(adminUserId: string, reportIds: string[]): Promise<boolean> {
  try {
    const { error } = await createAdminClient().from('audit_log').insert({
      user_id: adminUserId,
      action: 'golf_reported_messages_viewed',
      table_name: 'golf_content_reports',
      record_id: null,
      new_data: { report_ids: reportIds },
    });
    if (error) throw new Error(error.code ?? 'insert failed');
    return true;
  } catch (err) {
    // The error's code only: a database message can echo the value it refused.
    await logServerError(
      `[admin/reports] audit_log write failed (${err instanceof Error ? err.message : 'unknown'})`,
      { action: 'admin.reports.audit_write_failed', featureArea: 'admin' },
    ).catch(() => {});
    return false;
  }
}
