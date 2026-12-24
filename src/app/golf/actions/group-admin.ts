'use server';

import { createClient } from '@/lib/supabase/server';
import { withAdminObserved } from '@/lib/admin/observed-action';
import { logServerError } from '@/lib/server-error-logger';
import { heldTable } from '@/lib/supabase/held-table';

/**
 * A group's name and its maker (item 37), and who left it with the team (item 39). Both writes are database functions (migration 20261223090300, held) that check
 * who is asking: any coach in the group renames; its maker hands it to another coach in it. The viewer's own session.
 */

type Result = { success: true } | { error: string };

const NAME_RULE = 'A group name is 1 to 80 characters.';
const REFUSALS: Record<string, string> = {
  golf_group_denied: 'Only a coach in this group can do that.',
  golf_group_title: NAME_RULE,
  golf_group_new_owner: 'Choose another coach who is in the group.',
};

type RpcError = { code?: string; message: string; hint?: string | null };
type Rpc = (fn: string, args?: Record<string, unknown>) => Promise<{ data: unknown; error: RpcError | null }>;

async function rpcAs(): Promise<Rpc> {
  const supabase = await createClient();
  return supabase.rpc.bind(supabase) as unknown as Rpc;
}

async function call(fn: string, args: Record<string, unknown>): Promise<Result> {
  const rpc = await rpcAs();
  const { error } = await rpc(fn, args);
  if (!error) return { success: true };
  const refusal = error.hint ? REFUSALS[error.hint] : undefined;
  if (refusal) return { error: refusal };
  // PostgREST's "no such function": the migration is not applied here.
  if (error.code === 'PGRST202') return { error: 'This isn’t set up yet.' };
  await logServerError(`[group-admin] ${fn} failed: ${error.message}`, { action: `golf.${fn}` });
  return { error: 'Try again.' };
}

async function canManageGolfGroupsImpl(): Promise<boolean> {
  const rpc = await rpcAs();
  const { data, error } = await rpc('golf_group_admin_ready');
  return !error && data === true;
}

async function renameGolfGroupImpl(conversationId: string, title: string): Promise<Result> {
  const name = title.trim();
  if (!name || name.length > 80) return { error: NAME_RULE };
  return call('golf_rename_group', { p_conversation_id: conversationId, p_title: name });
}

async function handOverGolfGroupImpl(conversationId: string, userId: string): Promise<Result> {
  return call('golf_hand_over_group', { p_conversation_id: conversationId, p_new_owner: userId });
}

/** Who left this group by leaving the team (migration 20261223090500, held). Only its maker reads them; none without the table. */
async function getGolfDepartedMembersImpl(conversationId: string): Promise<string[]> {
  const supabase = await createClient();
  const { data, error } = await heldTable(supabase, 'golf_conversation_departures').select('user_id').eq('conversation_id', conversationId);
  if (error) {
    // 42P01 / PGRST205: the table is not there yet.
    if (error.code !== '42P01' && error.code !== 'PGRST205') await logServerError(`[group-admin] departures read failed: ${error.message}`, { action: 'golf.getGolfDepartedMembers' });
    // eslint-disable-next-line helm/no-empty-collection-on-error -- display only: who left the group; no permission hangs on it
    return [];
  }
  return (data ?? []).map((r) => r.user_id as string);
}

const observedDeparted = withAdminObserved('getGolfDepartedMembers', { sport: 'golf', feature: 'messaging' }, getGolfDepartedMembersImpl);
const observedCanManage = withAdminObserved('canManageGolfGroups', { sport: 'golf', feature: 'messaging' }, canManageGolfGroupsImpl);
const observedRename = withAdminObserved('renameGolfGroup', { sport: 'golf', feature: 'messaging', demoSafe: true }, renameGolfGroupImpl);
const observedHandOver = withAdminObserved('handOverGolfGroup', { sport: 'golf', feature: 'messaging', demoSafe: true }, handOverGolfGroupImpl);

export async function getGolfDepartedMembers(conversationId: string): Promise<string[]> {
  return observedDeparted(conversationId);
}

/** Whether this database can rename and hand over groups (false until the migration is applied). */
export async function canManageGolfGroups(): Promise<boolean> {
  return observedCanManage();
}

export async function renameGolfGroup(conversationId: string, title: string): Promise<Result> {
  return observedRename(conversationId, title);
}

export async function handOverGolfGroup(conversationId: string, userId: string): Promise<Result> {
  return observedHandOver(conversationId, userId);
}
