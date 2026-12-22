'use server';

/**
 * Writes down an email someone sent from Gmail's own window, once they say it went: a line in the coach's history, the
 * date they were last contacted, and "contacted" for a new lead. A coach further along keeps their stage. The hourly
 * Gmail sync finds the same email later and leaves it alone.
 */
import { revalidatePath } from 'next/cache';
import { requireAdmin } from '@/lib/crm/require-crm-admin';
import { createClient } from '@/lib/supabase/server';
import { logServerError } from '@/lib/server-error-logger';
import { describeError } from '@/lib/utils/describe-error';

const CRM_REVALIDATE_PATH = '/golf/admin/crm';

// The typed client doesn't expose the crm_* CRM tables, mirroring
// crm-foundations.ts. Cast through this alias so the from() calls type-check.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AnySupabase = any;

async function getAuthedClient() {
  const { userId } = await requireAdmin();
  return { supabase: await createClient(), user: { id: userId } };
}

/** `ok` is false when it couldn't be saved: never throws, because production hides a thrown message. */
export async function logManualGmailTouch(input: {
  coach_id: string;
  subject: string;
  /** What it started from, so the template's results count it. */
  template_id?: string | null;
  /** A first email from a template. It doesn't count as an answer to someone who is waiting. */
  first?: boolean;
}): Promise<{ ok: boolean }> {
  try {
    const { supabase, user } = await getAuthedClient();
    const client = supabase as AnySupabase;
    const nowIso = new Date().toISOString();

    const { error: logError } = await client
      .from('crm_contact_log')
      .insert({
        coach_id: input.coach_id,
        contact_type: 'email',
        subject: input.subject,
        // activity-model.ts reads the words in brackets as "a mass email".
        notes: input.first ? 'Manual Gmail send (outside automated batch)' : 'Manual Gmail send',
        created_by: user.id,
        metadata: { channel: 'gmail_manual', ...(input.template_id && { template_id: input.template_id }) },
      });
    if (logError) throw logError;

    // Fetch current status so we only promote new_lead -> contacted (a coach
    // already engaged/proposal/won must not be demoted back to contacted).
    const { data: existing, error: fetchError } = await client
      .from('crm_coaches')
      .select('status')
      .eq('id', input.coach_id)
      .maybeSingle();
    if (fetchError) throw fetchError;

    const updates: Record<string, unknown> = {
      last_contacted_at: nowIso,
      updated_at: nowIso,
    };
    if (existing?.status === 'new_lead') {
      updates.status = 'contacted';
    }

    const { error: updateError } = await client
      .from('crm_coaches')
      .update(updates)
      .eq('id', input.coach_id);
    if (updateError) throw updateError;

    revalidatePath(CRM_REVALIDATE_PATH);
    return { ok: true };
  } catch (err) {
    await logServerError(
      `[crm-manual-send] logManualGmailTouch failed: ${describeError(err)}`,
      {
        action: 'crm_manual_send.logManualGmailTouch',
        source: 'server_action',
        sport: 'golf',
        featureArea: 'crm',
        metadata: { coachId: input.coach_id, subject: input.subject },
      },
    );
    return { ok: false };
  }
}
