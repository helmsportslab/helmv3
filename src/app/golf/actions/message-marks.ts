'use server';

import { createClient } from '@/lib/supabase/server';
import { heldTable } from '@/lib/supabase/held-table';
import { logServerError } from '@/lib/server-error-logger';
import { withAdminObserved } from '@/lib/admin/observed-action';

/**
 * "Mark as unread" on the viewer's own seat (item 33; column `marked_unread_at`, migration 20261223090200, held).
 * `supported: false` means the column isn't there yet and the browser keeps the mark. The viewer's own session: the
 * participants update policy is own rows only.
 */

/** Postgres undefined_column on a read; PostgREST's "column not in the schema cache" on a write. */
const missingColumn = (error: { code?: string }) => error.code === '42703' || error.code === 'PGRST204';

async function viewer() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  return { supabase, userId: user?.id ?? null };
}

type Marks = { success: true; supported: boolean; ids: string[] } | { success: false };

async function getGolfMarkedUnreadImpl(): Promise<Marks> {
  const { supabase, userId } = await viewer();
  if (!userId) return { success: false };
  const { data, error } = await heldTable(supabase, 'golf_conversation_participants').select('conversation_id, marked_unread_at').eq('user_id', userId);
  if (error) {
    if (missingColumn(error)) return { success: true, supported: false, ids: [] };
    await logServerError(`[message-marks] read failed: ${error.message}`, { action: 'golf.getGolfMarkedUnread' });
    return { success: false };
  }
  return { success: true, supported: true, ids: (data ?? []).filter((r) => !!r.marked_unread_at).map((r) => r.conversation_id as string) };
}

async function setGolfMarkedUnreadImpl(conversationId: string, unread: boolean): Promise<{ success: boolean; supported?: boolean }> {
  const { supabase, userId } = await viewer();
  if (!userId) return { success: false };
  const { error } = await heldTable(supabase, 'golf_conversation_participants')
    .update({ marked_unread_at: unread ? new Date().toISOString() : null })
    .eq('conversation_id', conversationId)
    .eq('user_id', userId);
  if (error) {
    if (missingColumn(error)) return { success: true, supported: false };
    await logServerError(`[message-marks] write failed: ${error.message}`, { action: 'golf.setGolfMarkedUnread' });
    return { success: false };
  }
  return { success: true, supported: true };
}

const observedGet = withAdminObserved('getGolfMarkedUnread', { sport: 'golf', feature: 'messaging' }, getGolfMarkedUnreadImpl);
const observedSet = withAdminObserved('setGolfMarkedUnread', { sport: 'golf', feature: 'messaging' }, setGolfMarkedUnreadImpl);

export async function getGolfMarkedUnread(): Promise<Marks> {
  return observedGet();
}

export async function setGolfMarkedUnread(conversationId: string, unread: boolean): Promise<{ success: boolean; supported?: boolean }> {
  return observedSet(conversationId, unread);
}
