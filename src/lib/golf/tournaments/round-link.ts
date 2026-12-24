import { tourTable } from '../tournaments-tables';

/**
 * Whether a round is linked to a tournament round, whose total the event then reads as that player's. An error is "couldn't tell", for
 * the caller to log and to treat as linked: what turns on it (posting nine of 18) would give the team a wrong score.
 */
export async function tournamentLinkOf(supabase: object, roundId: string): Promise<{ linked: boolean; error: { message: string; code?: string } | null }> {
  const { data, error } = await tourTable(supabase, 'golf_tournament_player_rounds').select('round_id').eq('round_id', roundId).limit(1).maybeSingle();
  return { linked: error != null || data != null, error };
}
