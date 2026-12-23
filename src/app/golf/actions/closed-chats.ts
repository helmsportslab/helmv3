'use server';

/**
 * Which of the viewer's chats of two are read only because the two no longer share a team (item 40). The send actions
 * refuse them too (lib/golf/departed.ts); this is what turns their composer off.
 */
import { z } from 'zod';
import { createClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { withAdminObserved } from '@/lib/admin/observed-action';
import { closedDirectChats } from '@/lib/golf/departed';

const Ids = z.array(z.string().uuid()).max(500);

async function getGolfClosedChatsImpl(conversationIds: string[]): Promise<{ success: boolean; closed?: string[] }> {
  const ids = Ids.safeParse(conversationIds);
  if (!ids.success) return { success: false };
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { success: false };
  const closed = await closedDirectChats(createAdminClient(), user.id, ids.data);
  return closed ? { success: true, closed } : { success: false };
}

const observedGetGolfClosedChats = withAdminObserved('getGolfClosedChats', { sport: 'golf', feature: 'messaging', demoSafe: true }, getGolfClosedChatsImpl);

export async function getGolfClosedChats(conversationIds: string[]): Promise<{ success: boolean; closed?: string[] }> {
  return observedGetGolfClosedChats(conversationIds);
}
