import 'server-only';
import type { createClient } from '@/lib/supabase/server';

type Client = Awaited<ReturnType<typeof createClient>>;

/**
 * The posts a player owes an acknowledgement, however old: every published post addressed to them that asks for one
 * they haven't given. One definition for Home's "From your coach" (player-home.ts loadPlayerAsks) and Team Hub's
 * Your queue (hub.ts), the same rule Messages' acknowledgement card applies to its own read (getAnnouncementsWithMeta,
 * needsMyAck: requires it, not acknowledged by me, not a test post).
 *
 * Read here, not from the hub's announcements function (get_player_hub_announcements): that one lists the newest five
 * posts of the last 30 days, so a post still waiting on the player fell out of Home and Team Hub after a month while
 * Messages kept asking for it (player audit 13 Dec 2026: Messages "2 need your acknowledgement", Home the first-run
 * welcome, Team Hub "Nothing is asked of you").
 *
 * On the player's own client: RLS shows a player only the posts addressed to them ("Team members can view
 * announcements", golf_announcement_addressed_to_me) and only their own acknowledgements (golf_acks_select_own).
 */
export interface ChOwedAck {
  id: string;
  title: string;
  body: string | null;
  urgency: string | null;
  created_by: string | null;
  created_at: string | null;
  published_at: string | null;
  /** Files attached to the post, so Team Hub offers them on a post it lists only because it is owed. */
  document_count: number;
}

/** As many posts as Messages reads (getAnnouncementsWithMeta's ANNOUNCEMENTS_FEED_LIMIT), newest first. */
export const OWED_ACK_LIMIT = 200;

type AskRow = Omit<ChOwedAck, 'document_count'> & { is_test?: boolean | null; requires_acknowledgement?: boolean | null; golf_announcement_documents?: Array<{ count?: number | null }> | null };

/**
 * What is owed from the two answers: posts that ask for an acknowledgement, are not QA test posts (`is_test`, hidden on
 * every screen) and that this player hasn't acknowledged. Newest first, as the read returns them. Pure, for the tests.
 */
export function owedAcks(rows: readonly AskRow[], acked: ReadonlySet<string>): ChOwedAck[] {
  return rows
    .filter((r) => r.requires_acknowledgement === true && r.is_test !== true && !acked.has(r.id))
    .map(({ golf_announcement_documents: docs, is_test: _t, requires_acknowledgement: _r, ...r }) => ({ ...r, document_count: docs?.[0]?.count ?? 0 }));
}

/**
 * The player's owed posts, or the read that failed (never an empty list for a failed read: an undercount would say
 * "nothing is asked of you").
 */
export async function loadOwedAcks(supabase: Client, input: { teamId: string; playerId: string }): Promise<{ ok: true; rows: ChOwedAck[] } | { ok: false; error: unknown }> {
  const posts = await supabase
    .from('golf_announcements')
    .select('id, title, body, urgency, created_by, created_at, published_at, is_test, requires_acknowledgement, golf_announcement_documents(count)')
    .eq('team_id', input.teamId)
    .eq('requires_acknowledgement', true)
    .eq('is_test', false)
    .not('published_at', 'is', null)
    .order('published_at', { ascending: false })
    .limit(OWED_ACK_LIMIT);
  if (posts.error) return { ok: false, error: posts.error };
  const rows = (posts.data ?? []) as unknown as AskRow[];
  if (!rows.length) return { ok: true, rows: [] };
  // At most OWED_ACK_LIMIT ids: one URL-safe slice (chunk-ids.ts). The cap is PostgREST's, far past one row a post.
  const acks = await supabase
    .from('golf_announcement_acknowledgements')
    .select('announcement_id')
    .eq('player_id', input.playerId)
    .in('announcement_id', rows.map((r) => r.id))
    .limit(1000);
  if (acks.error) return { ok: false, error: acks.error };
  return { ok: true, rows: owedAcks(rows, new Set((acks.data ?? []).map((a) => a.announcement_id))) };
}
