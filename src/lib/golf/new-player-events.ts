import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@/lib/types/database';
import { isClassEvent } from '@/lib/calendar/class-events';
import { COPYABLE_EVENT_TYPES } from '@/lib/calendar/copy-week';
import { chunkIds } from '@/lib/supabase/chunk-ids';
import { fetchAllRowsResult } from '@/lib/supabase/fetch-all-rows';

/**
 * The coming events a player who just joined was never invited to (calendar-11). A coach's invite list is written once,
 * when the event is made, so a player who joins later is on none of them. This only finds them: adding is the coach's tap.
 *
 * An event counts when all of this holds:
 * - it is a practice, a meeting or another plain team event that hasn't started and isn't cancelled. Tournament lineups
 *   and trips are picked by name elsewhere, and classes are a player's own;
 * - the coach invited people by list (`notified_at`). With no list it is already open to the whole team;
 * - the list holds more than half of the other active players. A one-to-one or a small group stays as the coach made it;
 * - this player isn't on it.
 */
export type NewPlayerEvents = { data: string[]; error: null } | { data: null; error: { message: string } };

export async function comingEventsWithoutPlayer(
  supabase: SupabaseClient<Database>,
  { teamId, playerId, now = new Date() }: { teamId: string; playerId: string; now?: Date },
): Promise<NewPlayerEvents> {
  const members = await supabase.from('golf_team_members').select('player_id').eq('team_id', teamId).eq('status', 'active');
  if (members.error) return { data: null, error: members.error };
  const others = new Set((members.data ?? []).map((row) => row.player_id).filter((id) => id !== playerId));
  if (others.size === 0) return { data: [], error: null };

  const events = await fetchAllRowsResult((from, to) =>
    supabase
      .from('golf_events')
      .select('id, event_type, description, status')
      .eq('team_id', teamId)
      .eq('is_test', false)
      .gt('start_time', now.toISOString())
      .in('event_type', [...COPYABLE_EVENT_TYPES])
      .order('id', { ascending: true })
      .range(from, to),
  );
  if (events.error) return { data: null, error: events.error };
  const ids = (events.data ?? []).filter((event) => event.status !== 'cancelled' && !isClassEvent(event)).map((event) => event.id);

  const invited = new Map<string, number>();
  const alreadyOn = new Set<string>();
  for (const chunk of chunkIds(ids)) {
    const rows = await fetchAllRowsResult((from, to) =>
      supabase
        .from('golf_event_attendance')
        .select('event_id, player_id, notified_at')
        .in('event_id', chunk)
        .order('id', { ascending: true })
        .range(from, to),
    );
    if (rows.error) return { data: null, error: rows.error };
    for (const row of rows.data ?? []) {
      if (row.player_id === playerId) alreadyOn.add(row.event_id);
      else if (row.notified_at && others.has(row.player_id)) invited.set(row.event_id, (invited.get(row.event_id) ?? 0) + 1);
    }
  }
  return { data: ids.filter((id) => !alreadyOn.has(id) && (invited.get(id) ?? 0) * 2 > others.size), error: null };
}
