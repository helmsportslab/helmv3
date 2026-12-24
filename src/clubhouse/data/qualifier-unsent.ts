import 'server-only';
import { profilesById, readGolfPlayerProfiles } from '@/lib/golf/player-profiles';
import { createClient } from '@/lib/supabase/server';
import { chLogServer } from '../lib/track-server';
import { fullName } from './season';
import { readUnsentRows, toUnsentRounds, type ChUnsentRound } from './unsent-rounds';

const SURFACE = 'qualifiers';

/**
 * The rounds started for one qualifier that nobody sent in, for a coach's page of it (RND-C19). Null when any of its reads failed:
 * without the posted rounds a round already sent in could be listed, and without the names one could be missing.
 */
export async function loadQualifierUnsent(a: { teamId: string; qualifierId: string }, now = new Date()): Promise<ChUnsentRound[] | null> {
  const failed = (read: string, error: unknown) => {
    chLogServer(SURFACE, read, error, 'qualifiers');
    return null;
  };
  try {
    const supabase = await createClient();
    const open = await readUnsentRows(supabase, { teamId: a.teamId, qualifierId: a.qualifierId, now });
    if (open.error) return failed('unsent', open.error);
    const playerIds = [...new Set(open.data.map((r) => r.player_id))];
    if (!playerIds.length) return [];
    const [posted, profiles] = await Promise.all([
      supabase
        .from('golf_rounds')
        .select('player_id, qualifier_id, qualifier_round_number')
        .eq('qualifier_id', a.qualifierId)
        .eq('status', 'completed')
        .in('player_id', playerIds),
      readGolfPlayerProfiles(supabase, { playerIds }),
    ]);
    if (posted.error) return failed('unsentPosted', posted.error);
    if (profiles.error) return failed('unsentNames', profiles.error);
    const names = new Map([...profilesById(profiles.data)].map(([id, p]) => [id, fullName(p)]));
    return toUnsentRounds(open.data, { now, names, posted: posted.data ?? [] });
  } catch (error) {
    return failed('unsent', error);
  }
}
