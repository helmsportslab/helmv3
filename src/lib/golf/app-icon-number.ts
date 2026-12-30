import 'server-only';

/**
 * The number on the phone's app icon (messages-18): a person's unread messages plus what the bell counts. One
 * calculation for both users of it: the number that goes out with a push, and the app asking whether nothing is left to
 * read. `null` means it couldn't be worked out, and then nobody touches the icon: a wrong number is worse than an old one.
 */
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@/lib/types/database';
import { countUnreadCalendar, countUnreadNotifications } from './bell-count';
import { countUnreadMessages, readViewerParticipants, type HiddenByViewer } from './unread-message-count';
import { BLOCKS_TABLE, REPORTS_TABLE, isSafetySchemaMissing, loose } from './user-blocks';

type Client = SupabaseClient<Database>;

/**
 * Whom the person blocked and which messages they reported, for a read made on their behalf: the database's own rule
 * (`hidden_from_me`) asks who is signed in, and with the server's client nobody is. One difference: a blocked coach's post
 * in their own Team Channel, which the app covers and still counts, isn't counted here, as it sends no push either.
 */
async function hiddenBy(admin: Client, userId: string): Promise<HiddenByViewer | null> {
  const [blocks, reports] = await Promise.all([
    loose(admin).from(BLOCKS_TABLE).select('blocked_id').eq('blocker_id', userId),
    loose(admin).from(REPORTS_TABLE).select('message_id').eq('reporter_id', userId),
  ]);
  if ((blocks.error && !isSafetySchemaMissing(blocks.error)) || (reports.error && !isSafetySchemaMissing(reports.error))) return null;
  return {
    senders: ((blocks.data ?? []) as { blocked_id: string }[]).map((row) => row.blocked_id),
    messages: ((reports.data ?? []) as { message_id: string | null }[]).flatMap((row) => row.message_id ?? []),
  };
}

/**
 * `client` is the person's own session, or the server's client when `onBehalf` (a push is sent by someone else, or by a
 * job). Every team's chats count: the icon is the phone's, not one team's.
 */
export async function readAppIconNumber(client: Client, userId: string, { onBehalf }: { onBehalf: boolean }): Promise<number | null> {
  try {
    const messages = async () => {
      const [seats, hidden] = await Promise.all([readViewerParticipants(client, userId), onBehalf ? hiddenBy(client, userId) : undefined]);
      if (seats.error || !seats.data || hidden === null) return null;
      return countUnreadMessages(client, userId, seats.data, hidden);
    };
    const parts = await Promise.all([messages(), countUnreadNotifications(client, userId), countUnreadCalendar(client, userId)]);
    return parts.reduce<number | null>((sum, part) => (sum === null || part === null ? null : sum + part), 0);
  } catch {
    return null;
  }
}
