import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@/lib/types/database';

/**
 * A new `golf_player_notification_state` row with nothing seen yet. Both seen columns default to now() in the database,
 * so a first save that names one of them, or neither, marked posts or trips the player never opened as seen.
 */
export const NOTHING_SEEN = { last_announcements_seen_at: null, last_travel_seen_at: null } as const;

/** Creates the player's row with nothing seen, before a first save. A row that is already there is left alone. */
export async function startNotificationState(supabase: SupabaseClient<Database>, playerId: string) {
  const { error } = await supabase
    .from('golf_player_notification_state')
    .upsert({ player_id: playerId, ...NOTHING_SEEN }, { onConflict: 'player_id', ignoreDuplicates: true });
  return error;
}
