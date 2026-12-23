/**
 * Who in a chat has left the team (item 40). A group or the Team Channel belongs to a team: someone who is not on it, as
 * an active player or a coach of it, is out. A two person chat closes once its two people share no team at all, so a
 * move between teams of one program keeps it. Read with the service role: a person can't read another's memberships.
 *
 * A coach's teams are their staff rows; a coach with none (a program from before those rows existed) is on every team of
 * their program, as the team's own list of coaches has it (data/messages.ts, conversation-audience.ts).
 *
 * Every answer is `null` when a read failed or there is no team to go by, and the caller then carries on as before.
 */
import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import { createAdminClient } from '@/lib/supabase/admin';
import type { Database } from '@/lib/types/database';
import { logServerError } from '@/lib/server-error-logger';
import { describeError } from '@/lib/utils/describe-error';
import { chunkIds } from '@/lib/supabase/chunk-ids';

type Admin = SupabaseClient<Database>;

/** What a send into a closed chat is told. */
export const CLOSED_CHAT_MESSAGE = 'Replies are off: you no longer share a team.';

/** Thrown inside the reads, so every failure ends in one place. */
function ok<T>(res: { data: T[] | null; error: unknown }): T[] {
  if (res.error) throw res.error;
  return res.data ?? [];
}

/** The teams each of these people is on now. A person on none has an empty set. */
export async function teamsOfUsers(admin: Admin, userIds: readonly string[]): Promise<Map<string, Set<string>>> {
  const teams = new Map<string, Set<string>>([...new Set(userIds)].map((id) => [id, new Set<string>()]));
  for (const ids of chunkIds([...teams.keys()])) {
    const players = ok(await admin.from('golf_players').select('id, user_id').in('user_id', ids));
    const playerUser = new Map(players.map((p) => [p.id, p.user_id]));
    if (players.length) {
      for (const m of ok(await admin.from('golf_team_members').select('player_id, team_id').eq('status', 'active').in('player_id', [...playerUser.keys()]))) {
        const user = playerUser.get(m.player_id);
        if (user) teams.get(user)?.add(m.team_id);
      }
    }
    const coaches = ok(await admin.from('golf_coaches').select('id, user_id, organization_id').in('user_id', ids));
    if (!coaches.length) continue;
    const staff = ok(await admin.from('golf_team_coach_staff').select('coach_id, team_id').in('coach_id', coaches.map((c) => c.id)));
    const unstaffed = coaches.filter((c) => c.organization_id && !staff.some((s) => s.coach_id === c.id));
    const programTeams = unstaffed.length
      ? ok(await admin.from('golf_teams').select('id, organization_id').in('organization_id', [...new Set(unstaffed.map((c) => c.organization_id!))]))
      : [];
    for (const coach of coaches) {
      const set = coach.user_id ? teams.get(coach.user_id) : undefined;
      if (!set) continue;
      for (const s of staff) if (s.coach_id === coach.id) set.add(s.team_id);
      if (unstaffed.some((c) => c.id === coach.id)) for (const t of programTeams) if (t.organization_id === coach.organization_id) set.add(t.id);
    }
  }
  return teams;
}

const share = (a: ReadonlySet<string>, b: ReadonlySet<string>) => [...a].some((id) => b.has(id));

async function quietly<T>(what: string, read: () => Promise<T>): Promise<T | null> {
  try {
    return await read();
  } catch (err) {
    await logServerError(`[departed] ${what} could not be told: ${describeError(err)}`, { action: 'messages.departed', featureArea: 'messaging' }, 'warning');
    return null;
  }
}

/** Of these recipients of a message, those who have left and are to hear nothing of it. */
export function recipientsWhoLeft(admin: Admin, conversationId: string, senderId: string, recipientIds: readonly string[]): Promise<Set<string> | null> {
  return quietly('who left the chat', async () => {
    if (!recipientIds.length) return new Set<string>();
    const { data: chat, error } = await admin.from('golf_conversations').select('team_id, is_team_chat, is_team_channel').eq('id', conversationId).maybeSingle();
    if (error) throw error;
    if (!chat?.team_id) return null;
    const direct = !chat.is_team_chat && !chat.is_team_channel;
    const teams = await teamsOfUsers(admin, [senderId, ...recipientIds]);
    const from = teams.get(senderId) ?? new Set<string>();
    return new Set(
      recipientIds.filter((id) => {
        const theirs = teams.get(id) ?? new Set<string>();
        return direct ? !share(theirs, from) : !theirs.has(chat.team_id!);
      }),
    );
  });
}

/**
 * Of these conversations, the viewer's two person chats whose two people no longer share a team: they are read only.
 * Only the viewer's own conversations are answered for.
 */
export function closedDirectChats(admin: Admin, viewerId: string, conversationIds: readonly string[]): Promise<string[] | null> {
  return quietly('which chats are closed', async () => {
    if (!conversationIds.length) return [];
    const direct: string[] = [];
    const people = new Map<string, string[]>();
    for (const ids of chunkIds([...new Set(conversationIds)])) {
      const chats = ok(await admin.from('golf_conversations').select('id, team_id, is_team_chat, is_team_channel').in('id', ids));
      const two = chats.filter((c) => c.team_id && !c.is_team_chat && !c.is_team_channel).map((c) => c.id);
      if (!two.length) continue;
      direct.push(...two);
      for (const p of ok(await admin.from('golf_conversation_participants').select('conversation_id, user_id').in('conversation_id', two))) {
        people.set(p.conversation_id, [...(people.get(p.conversation_id) ?? []), p.user_id]);
      }
    }
    const mine = direct.filter((id) => people.get(id)?.includes(viewerId) && people.get(id)!.length === 2);
    if (!mine.length) return [];
    const teams = await teamsOfUsers(admin, mine.flatMap((id) => people.get(id)!));
    const own = teams.get(viewerId) ?? new Set<string>();
    return mine.filter((id) => !share(own, teams.get(people.get(id)!.find((u) => u !== viewerId)!) ?? new Set<string>()));
  });
}

/** Whether this send goes into a chat of two that is closed. Unknown (a read failed) lets it through, as before. */
export async function chatIsClosed(userId: string, conversationId: string): Promise<boolean> {
  const closed = await quietly('whether the chat is closed', async () => closedDirectChats(createAdminClient(), userId, [conversationId]));
  return !!closed?.length;
}
