import 'server-only';
import { createAdminClient } from '@/lib/supabase/admin';

/**
 * The team a player is still on but marked inactive, or null. A player's own session only sees active places
 * (`golf_team_members_select_v5` reads `get_current_player_team_ids`), so the database's one-team rule refused a join
 * for a reason no page could show. Read with the service role and filtered to the one player.
 *
 * `playerId` must be the signed-in user's own player: the caller proves that first.
 */
export async function ownInactiveTeam(playerId: string): Promise<{ data: { teamId: string; name: string | null } | null; error: unknown }> {
  try {
    const { data, error } = await createAdminClient()
      .from('golf_team_members')
      .select('team_id, team:golf_teams(name)')
      .eq('player_id', playerId)
      .eq('status', 'inactive')
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle();
    if (error) return { data: null, error };
    const row = data as { team_id: string; team: { name: string | null } | null } | null;
    return { data: row ? { teamId: row.team_id, name: row.team?.name ?? null } : null, error: null };
  } catch (error) {
    // No service-role client is a read that didn't happen, never "not inactive anywhere".
    return { data: null, error };
  }
}
