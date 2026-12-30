'use server';

/**
 * What a message said before each edit (item 38), newest first. The database decides who may read it: whoever can read
 * the message (golf_message_edits, 20261223090400). Before that migration there is nothing kept, and nothing is shown.
 */
import { createClient } from '@/lib/supabase/server';
import { withAdminObserved } from '@/lib/admin/observed-action';
import { heldTable } from '@/lib/supabase/held-table';
import { logServerError } from '@/lib/server-error-logger';
import { describeError } from '@/lib/utils/describe-error';

export type MessageEdit = { text: string; replacedAt: string };

/** A table that isn't in the database yet, as opposed to a read that failed. */
const NOT_THERE = new Set(['42P01', 'PGRST205']);

async function getGolfMessageEditsImpl(messageId: string): Promise<{ success: boolean; edits?: MessageEdit[] }> {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { success: false };
  const { data, error } = await heldTable(supabase, 'golf_message_edits')
    .select('content, replaced_at')
    .eq('message_id', messageId)
    .order('replaced_at', { ascending: false })
    .limit(50);
  if (error) {
    if (NOT_THERE.has(error.code ?? '')) return { success: true, edits: [] };
    await logServerError(`message edit history read failed: ${describeError(error)}`, { action: 'messages.editHistory', featureArea: 'messaging' });
    return { success: false };
  }
  return { success: true, edits: (data ?? []).map((r) => ({ text: r.content ?? '', replacedAt: r.replaced_at ?? '' })) };
}

const observedGetGolfMessageEdits = withAdminObserved('getGolfMessageEdits', { sport: 'golf', feature: 'messaging' }, getGolfMessageEditsImpl);

export async function getGolfMessageEdits(messageId: string): Promise<{ success: boolean; edits?: MessageEdit[] }> {
  return observedGetGolfMessageEdits(messageId);
}
