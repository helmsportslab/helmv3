/** Takes someone's own word that they don't want our email. The list is what every send checks. */
import type { createAdminClient } from '@/lib/supabase/admin';
import { logServerError } from '@/lib/server-error-logger';

/**
 * Puts an address on the do-not-email list as unsubscribed, and says so on the coach it belongs to. `failed` means it
 * is not on the list, so whoever called has to try again.
 */
export async function stopEmailing(
  supabase: ReturnType<typeof createAdminClient>,
  { email, coachId, via }: { email: string; coachId: string | null; via: 'list-unsubscribe' | 'reply' },
): Promise<'added' | 'already' | 'failed'> {
  const report = (what: string, error: { message: string; code?: string }) =>
    logServerError(`Do-not-email list: ${what} failed: ${error.message}`, { action: 'crm.stop_emailing', featureArea: 'crm', errorCode: error.code, extra: { coachId, via } });

  // The list is unique by address and reason. Only an unsubscribe counts as already there: a bounce or an address added
  // by hand can be allowed again later, and must not take this request with it.
  const { data, error } = await supabase
    .from('crm_email_suppressions')
    .upsert(
      { email: email.trim().toLowerCase(), reason: 'unsubscribed', source: 'system', metadata: { via, ...(coachId && { coach_id: coachId }) } },
      { onConflict: 'email,reason', ignoreDuplicates: true },
    )
    .select('id');
  if (error) {
    await report('adding an address', error);
    return 'failed';
  }
  if (coachId) {
    const { error: coachError } = await supabase
      .from('crm_coaches')
      .update({ email_status: 'unsubscribed', updated_at: new Date().toISOString() })
      .eq('id', coachId)
      .or('email_status.is.null,email_status.neq.unsubscribed');
    // They are on the list, which is what holds the email back.
    if (coachError) await report('marking the coach', coachError);
  }
  return data.length > 0 ? 'added' : 'already';
}
