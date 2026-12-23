/**
 * v3 Qualifying chat push (W32).
 *
 * Inserts a pre-composed travel-brief message directly into the coach
 * chat tables. No LLM round-trip — this is a deterministic DB write
 * using the same persistence helpers the chat backend uses.
 */

import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@/lib/types/database';
import {
  appendMessage,
  askForChatTeam,
  chatTeamColumnMissing,
  createConversation,
  noteChatTeamMissing,
} from '@/lib/coachhelm/v3/chat/persistence';
import { fromUntyped } from '@/lib/supabase/untyped';

type Sb = SupabaseClient<Database>;

const QUALIFYING_CONVERSATION_TITLE = 'Qualifying Updates';

/**
 * Push a travel brief into the coach's "Qualifying Updates" conversation.
 * Creates the conversation if it doesn't exist yet. With `team_id`, each team has its own: a coach of two teams never reads one team's
 * brief in the other's chat. Until chats can keep a team (the held migration 20261223200000) there is one for the coach, as before.
 */
export async function pushTravelBriefToChat(
  supabase: Sb,
  coach_id: string,
  brief: string,
  team_id: string | null = null,
): Promise<void> {
  const conversationId = await findOrCreateConversation(supabase, coach_id, team_id);

  await appendMessage(supabase, {
    conversation_id: conversationId,
    role: 'assistant',
    content: brief,
  });
}

async function findOrCreateConversation(
  supabase: Sb,
  coach_id: string,
  team_id: string | null,
): Promise<string> {
  if (team_id && askForChatTeam()) {
    const own = await fromUntyped(supabase, 'golf_coachhelm_chat_conversations')
      .select('id')
      .eq('coach_id', coach_id)
      .eq('title', QUALIFYING_CONVERSATION_TITLE)
      .eq('team_id', team_id)
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle();
    if (own.data) return (own.data as unknown as { id: string }).id;
    if (!own.error) return (await createConversation(supabase, { coach_id, team_id, title: QUALIFYING_CONVERSATION_TITLE })).id;
    if (!chatTeamColumnMissing(own.error)) throw new Error(`qualifying chat lookup: ${own.error.message}`);
    noteChatTeamMissing();
  }
  const { data: existing } = await supabase
    .from('golf_coachhelm_chat_conversations')
    .select('id')
    .eq('coach_id', coach_id)
    .eq('title', QUALIFYING_CONVERSATION_TITLE)
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle();

  if (existing) return existing.id;

  const created = await createConversation(supabase, {
    coach_id,
    title: QUALIFYING_CONVERSATION_TITLE,
  });
  return created.id;
}
