/**
 * The Messages badge's unread count, shared by the coach and player badge actions (coach-notifications.ts,
 * player-notifications.ts). Not a server action: a plain module the two actions call with their own client.
 *
 * Unread: messages someone else sent after the viewer's `last_read_at` and has not deleted, summed over the viewer's
 * conversations.
 *
 * A conversation the viewer deleted is skipped (wiring review 2026-10-27, item 3). Delete is a per-person hide: it sets
 * the viewer's `hidden_at` and nothing else (conversation-hide.ts), so before this the deleted conversation's unread
 * messages stayed on the badge for good, with no row in the inbox to open and clear them. The rule is the inbox's own
 * (get_golf_conversations_with_details, migration 20261008160000): a hidden conversation is out of the inbox until a
 * message arrives after `hidden_at`, and from then on it is back and counts as any other conversation does, from
 * `last_read_at`, so the badge and the row it opens agree. Delete does not move `last_read_at`: other members read it
 * as "Seen by", and a delete is not a read.
 *
 * A conversation the viewer muted is skipped too (MSG-6, owner pick 3 Dec 2026): mute already stops its pushes
 * (`isConversationMuted`, golf-message-fanout.ts); now it stops feeding the badge as well, and its row shows a hollow
 * unread dot instead of a filled one. The rule is the fan-out's: `notification_level = 'muted'` with no `muted_until`, or
 * one still ahead. When the mute runs out the conversation counts again, from `last_read_at`.
 *
 * Messages the viewer hid (a blocked sender, a reported message) don't count, and don't bring a deleted conversation back:
 * the database's own rule, read through `leaveOutHidden`.
 *
 * `null` means UNKNOWN (a read failed), never "no unread messages"; see the note in coach-notifications.ts.
 */

import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@/lib/types/database';
import { heldTable } from '@/lib/supabase/held-table';
import { HIDDEN_FROM_ME, leaveOutHidden } from './hidden-messages';

type Sb = SupabaseClient<Database>;

/** One of the viewer's own participant rows. `hidden_at` is absent on a database without the hide migration. */
export interface ViewerParticipantRow {
  conversation_id: string;
  last_read_at: string | null;
  hidden_at?: string | null;
  /** MSG-6: 'muted' with `muted_until` absent or ahead keeps the conversation off the badge. */
  notification_level?: string | null;
  muted_until?: string | null;
  /** Item 33: the viewer's own "Mark as unread". Absent on a database without the column. */
  marked_unread_at?: string | null;
}

/**
 * Whether the viewer has this conversation muted now (MSG-6). The fan-out's rule (`isConversationMuted`), as a plain
 * function the badge and the inbox's mute glyph share.
 */
export function isMutedParticipant(row: { notification_level?: string | null; muted_until?: string | null }, now: number = Date.now()): boolean {
  if (row.notification_level !== 'muted') return false;
  if (!row.muted_until) return true;
  const until = Date.parse(row.muted_until);
  return Number.isFinite(until) && until > now;
}

/**
 * What a person hid, for a count made with the server's client: the database's rule (`leaveOutHidden`) asks who is signed
 * in, and there nobody is. Leave it out with the person's own session.
 */
export interface HiddenByViewer {
  senders: readonly string[];
  messages: readonly string[];
}

/** Postgres undefined_column; PostgREST also words it "column … does not exist". */
const NO_COLUMN = '42703';
const missingHiddenAt = (error: { code?: string | null; message?: string | null }) =>
  error.code === NO_COLUMN || /hidden_at/.test(error.message ?? '');

/**
 * The chats the viewer marked unread (item 33). Read beside the seats and never required: on a database without the
 * column, or when the read fails, nothing is marked and the counts are what they were.
 */
async function readMarks(supabase: Sb, viewerId: string): Promise<Set<string>> {
  try {
    const { data, error } = await heldTable(supabase, 'golf_conversation_participants').select('conversation_id, marked_unread_at').eq('user_id', viewerId);
    // eslint-disable-next-line helm/no-empty-collection-on-error -- marks are an extra on the count; a failed read leaves the counts as they were
    if (error) return new Set();
    return new Set((data ?? []).filter((r) => !!r.marked_unread_at).map((r) => r.conversation_id as string));
  } catch {
    return new Set();
  }
}

/**
 * The viewer's participant rows with their read and hide marks. On a database without `hidden_at` (the column came
 * with a migration that was held until 2026-10-21) the rows are read again without it: nothing can be hidden there.
 */
export async function readViewerParticipants(
  supabase: Sb,
  viewerId: string,
): Promise<{ data: ViewerParticipantRow[] | null; error: unknown }> {
  const [seats, marks] = await Promise.all([readSeats(supabase, viewerId), readMarks(supabase, viewerId)]);
  if (!seats.data || marks.size === 0) return seats;
  return { ...seats, data: seats.data.map((s) => (marks.has(s.conversation_id) ? { ...s, marked_unread_at: 'set' } : s)) };
}

async function readSeats(
  supabase: Sb,
  viewerId: string,
): Promise<{ data: ViewerParticipantRow[] | null; error: unknown }> {
  const { data, error } = await supabase
    .from('golf_conversation_participants')
    .select('conversation_id, last_read_at, hidden_at, notification_level, muted_until')
    .eq('user_id', viewerId);
  if (!error || !missingHiddenAt(error)) return { data, error };
  const { data: plain, error: plainError } = await supabase
    .from('golf_conversation_participants')
    .select('conversation_id, last_read_at, notification_level, muted_until')
    .eq('user_id', viewerId);
  return { data: plain, error: plainError };
}

/** Whether a conversation the viewer hid is back in their inbox: a message (from anyone) arrived after the hide. */
async function backInInbox(supabase: Sb, conversationId: string, hiddenAt: string, hiddenBy?: HiddenByViewer): Promise<boolean | null> {
  const { count, error } = await leaveOutHidden((hide) => {
    let q = supabase
      .from('golf_messages')
      .select('id', { count: 'exact', head: true })
      .eq('conversation_id', conversationId)
      .eq('is_deleted', false)
      .eq('is_test', false)
      .gt('created_at', hiddenAt);
    for (const id of hiddenBy?.senders ?? []) q = q.neq('sender_id', id);
    for (const id of hiddenBy?.messages ?? []) q = q.neq('id', id);
    return hide ? q.eq(HIDDEN_FROM_ME as never, false as never) : q;
  });
  if (error) return null;
  return (count ?? 0) > 0;
}

/**
 * The total unread for the badge over `participants` (the viewer's rows from `readViewerParticipants`). One unreadable
 * conversation makes the total unknown: a partial sum shown as complete is the same lie as a false zero, just smaller.
 */
export async function countUnreadMessages(
  supabase: Sb,
  viewerId: string,
  participants: ViewerParticipantRow[],
  hiddenBy?: HiddenByViewer,
): Promise<number | null> {
  if (participants.length === 0) return 0;
  const now = Date.now();
  const counts = await Promise.all(
    participants.map(async (p) => {
      // MSG-6: a muted conversation is off the badge (its row still shows a hollow dot).
      if (isMutedParticipant(p, now)) return 0;
      if (p.hidden_at) {
        const back = await backInInbox(supabase, p.conversation_id, p.hidden_at, hiddenBy);
        if (back === null) return null;
        if (!back) return 0;
      }
      const { count, error } = await leaveOutHidden((hide) => {
        let q = supabase
          .from('golf_messages')
          .select('*', { count: 'exact', head: true })
          .eq('conversation_id', p.conversation_id)
          .neq('sender_id', viewerId)
          .eq('is_deleted', false)
          .eq('is_test', false)
          .gt('created_at', p.last_read_at || '1970-01-01');
        for (const id of hiddenBy?.senders ?? []) q = q.neq('sender_id', id);
        for (const id of hiddenBy?.messages ?? []) q = q.neq('id', id);
        return hide ? q.eq(HIDDEN_FROM_ME as never, false as never) : q;
      });
      // A chat marked unread with nothing new in it still asks to be opened: it counts as 1.
      return error ? null : (count ?? 0) || (p.marked_unread_at ? 1 : 0);
    }),
  );
  return counts.some((c) => c === null) ? null : counts.reduce((sum: number, c) => sum + (c ?? 0), 0);
}
