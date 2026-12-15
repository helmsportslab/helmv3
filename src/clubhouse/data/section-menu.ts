'use server';

import { getGolfSessionProfile } from '@/lib/auth/session';
import { createClient } from '@/lib/supabase/server';
import { resolveClubhouseTeam } from '../routes/team';
import { chLogServer } from '../lib/track-server';
import type { MenuExtra } from '../shell/menu-data';
import { loadSectionMenuExtra } from './section-menu-reads';

/**
 * The phone section menu's reads for the signed-in person (docs/clubhouse/section-menu, PLACEMENT.md step 4): the next event,
 * the averages, the newest CoachHelm insight and the rest of `MenuExtra`. Called by the menu (section-menu-state.tsx) once the
 * phone shell is idle and again when it opens on a stale copy, never with the page, so no navigation waits on it. The role and
 * the team come from the session, never from the browser. Null with no session or no team, and when the team itself could not
 * be resolved: the menu then keeps what it had (or draws SPEC 3's fallbacks).
 */
export async function getSectionMenuExtra(): Promise<MenuExtra | null> {
  try {
    const session = await getGolfSessionProfile();
    if (!session) return null;
    const team = await resolveClubhouseTeam(session);
    if (!team) return null;
    const supabase = await createClient();
    return team.role === 'coach'
      ? await loadSectionMenuExtra(supabase, { role: 'coach', teamId: team.teamId, coachId: team.coachId, userId: session.userId })
      : await loadSectionMenuExtra(supabase, { role: 'player', teamId: team.teamId, playerId: team.playerId, userId: session.userId });
  } catch (err) {
    chLogServer('sectionMenu', 'extra', err, 'teams');
    return null;
  }
}
