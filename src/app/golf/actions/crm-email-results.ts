'use server';

import { requireAdmin } from '@/lib/crm/require-crm-admin';
import type { EmailResult } from '@/lib/crm/email-results';
import { createAdminClient } from '@/lib/supabase/admin';
import { logServerException } from '@/lib/server-error-logger';

/** What each email led to, by template or by subject, for emails sent since then. All of them when left out. */
export async function getEmailResults(since: string | null = null): Promise<EmailResult[]> {
  await requireAdmin();
  try {
    // Service role: it reads demo visits, which signed-in users can't.
    // eslint-disable-next-line @typescript-eslint/no-explicit-any -- the function isn't in the generated types yet
    const { data, error } = (await (createAdminClient() as any).rpc('get_crm_email_results', { p_since: since })) as { data: EmailResult[] | null; error: { message: string } | null };
    if (error) throw new Error(`The email results couldn’t be read: ${error.message}`);
    return data ?? [];
  } catch (err) {
    await logServerException(err, { action: 'crm_email_results.get', source: 'server_action', sport: 'golf', featureArea: 'crm' });
    throw err;
  }
}
