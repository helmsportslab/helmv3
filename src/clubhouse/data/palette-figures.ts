'use server';

import { getGolfSessionProfile } from '@/lib/auth/session';
import { createClient } from '@/lib/supabase/server';
import { chLogServer } from '../lib/track-server';
import { resolveClubhouseTeam } from '../routes/team';
import type { MenuExtra, MenuScore } from '../shell/menu-data';
import { loadPlayerFigures } from './section-menu-reads';

/** How one player is scoring, for the search's top hit. `average` null: they have no round a figure may count. */
export interface ChPlayerFigures {
  average: NonNullable<MenuExtra['average']> | null;
  scores: MenuScore[];
  last: { score: number; toPar: number | null; day: string; course: string | null } | null;
}

/**
 * The top hit's figures, for the signed-in coach and one player at a time. The palette's list stays names and ids (owner,
 * decision 16): this is asked for only once a player is the match, and is held in memory with the list. The team comes from
 * the session, and the player must be active on it; anyone else gets null, as does any failure.
 */
export async function getPlayerFigures(playerId: string): Promise<ChPlayerFigures | null> {
  try {
    if (typeof playerId !== 'string' || !/^[0-9a-f-]{36}$/i.test(playerId)) return null;
    const session = await getGolfSessionProfile();
    if (!session) return null;
    const team = await resolveClubhouseTeam(session);
    if (team?.role !== 'coach') return null;
    return await loadPlayerFigures(await createClient(), team.teamId, playerId);
  } catch (err) {
    chLogServer('shell', 'playerFigures', err, 'rounds');
    return null;
  }
}
