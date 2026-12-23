import type { createAdminClient } from '@/lib/supabase/admin';

/** How the note a merge leaves on the record that stayed begins. It is the only trace of where the other one went. */
export const mergeNoteFor = (mergedId: string) => `Merged duplicate coach record ${mergedId} into this one`;

/**
 * The record a merged coach's details live in now, for a link we sent before the merge. A later merge takes the note
 * along, so this is always the last one. Null when the coach was put away and not merged.
 */
export async function mergedInto(admin: ReturnType<typeof createAdminClient>, id: string): Promise<string | null> {
  const { data, error } = await admin.from('crm_notes').select('coach_id').eq('kind', 'internal').like('body', `${mergeNoteFor(id)}%`).limit(1).maybeSingle();
  if (error) throw new Error(`Where a merged coach went couldn't be read: ${error.message}`);
  return data?.coach_id ?? null;
}
