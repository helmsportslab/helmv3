'use server';

/** Setting a coach's next follow-up. Who is due, and who has none, is worked out in Today (today-plan.ts). */

import { revalidatePath } from 'next/cache';
import { createClient } from '@/lib/supabase/server';

const CRM_REVALIDATE_PATH = '/golf/admin/crm';

async function getAuthedClient() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) {
    throw new Error('Unauthorized');
  }
  return { supabase, user };
}

// ---------------------------------------------------------------------------
// setNextFollowUp — the quick date on a Today row and in the coach panel. RLS on
// crm_coaches covers authorization (admin-only), so getAuthedClient() only
// needs to fail fast on a missing session.
// ---------------------------------------------------------------------------
export async function setNextFollowUp(
  coachId: string,
  followUpAt: string | null,
): Promise<{ success: true }> {
  const { supabase } = await getAuthedClient();

  const { error } = await supabase
    .from('crm_coaches')
    .update({ next_follow_up_at: followUpAt })
    .eq('id', coachId);

  if (error) {
    throw new Error(`Failed to set next follow-up: ${error.message}`);
  }

  revalidatePath(CRM_REVALIDATE_PATH);
  return { success: true };
}
