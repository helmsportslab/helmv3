import 'server-only';

import { cache } from 'react';
import { cookies } from 'next/headers';
import { createClient } from '@/lib/supabase/server';
import { fetchAllRowsResult } from '@/lib/supabase/fetch-all-rows';
import { resolveCoachActiveTeam, type CoachTeamResolution } from '@/lib/golf/resolve-team';
import { ACTIVE_TEAM_COOKIE } from '@/app/golf/actions/team-switcher.constants';

/**
 * Request-scoped (React `cache()`) reads shared by the golf dashboard layout
 * and the pages rendered under it.
 *
 * Next renders a layout and its page in the same request, and both used to
 * resolve the same facts separately: the coach's active team (cookie +
 * staff-row validation, 1–3 queries) and the player's active team membership
 * (1 query). On a shared, fragile production database that is duplicated
 * load on every hard navigation. `cache()` keys on arguments by value for
 * primitives, so every caller here passes primitives only and gets its own
 * server Supabase client internally — the same RLS-scoped client the callers
 * were creating themselves, for the same signed-in user.
 *
 * Outside a React server render (server actions, tests) `cache()` simply calls
 * through, so behaviour there is unchanged.
 */

/** The raw `golf_active_team` cookie value (unvalidated), or null. */
export const readActiveTeamCookie = cache(async (): Promise<string | null> => {
  try {
    const cookieStore = await cookies();
    return cookieStore.get(ACTIVE_TEAM_COOKIE)?.value ?? null;
  } catch {
    // `cookies()` throws outside a request scope.
    return null;
  }
});

/**
 * The coach's active team id for this request — identical resolution to
 * `resolveCoachTeamIdWithCookie` (cookie validated against staff rows, then
 * staffed team, then the org resolver), memoised per request.
 */
export const resolveCoachActiveTeamForRequest = cache(
  async (organizationId: string | null, coachId: string | null): Promise<CoachTeamResolution> => {
    const [supabase, cookieTeamId] = await Promise.all([createClient(), readActiveTeamCookie()]);
    return resolveCoachActiveTeam(supabase, organizationId, coachId, cookieTeamId);
  },
);

/** The team id, or null for "no team" and "could not tell" alike (the layout's and Fairway's reading). */
export const resolveCoachActiveTeamIdForRequest = cache(
  async (organizationId: string | null, coachId: string | null): Promise<string | null> => {
    const r = await resolveCoachActiveTeamForRequest(organizationId, coachId);
    return r.status === 'ok' ? r.teamId : null;
  },
);

/**
 * The player's ACTIVE team membership, with the team name. Returns the raw
 * supabase-js `{ data, error }` so each caller keeps its own failure policy
 * (the layout logs and renders on; the dashboard home throws to its error
 * boundary).
 */
export const getActivePlayerTeamMembership = cache(async (playerId: string) => {
  const supabase = await createClient();
  return supabase
    .from('golf_team_members')
    .select('team_id, golf_teams(id, name)')
    .eq('player_id', playerId)
    .eq('status', 'active')
    // A player active on two teams (two Shenandoah squads) is not an error: the newest membership is theirs. Without
    // the order and limit, maybeSingle returned PGRST116 and every Clubhouse page threw (audit 2026-10-31).
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle();
});

type RequestClient = Awaited<ReturnType<typeof createClient>>;

/**
 * One read per team and per request, made with the first caller's client (the shape `readTeamTimezone` set). React `cache()` hands every
 * caller in one render the same map; in a server action or a test each call gets its own, so every read goes through as before. Pass the
 * signed-in person's client only, never the service role's: the answer is shared with every other caller in the request.
 */
function oncePerTeam<T>(read: (supabase: RequestClient, teamId: string) => PromiseLike<T>): (supabase: RequestClient, teamId: string) => Promise<T> {
  const readsOfRequest = cache(() => new Map<string, Promise<T>>());
  return (supabase, teamId) => {
    const reads = readsOfRequest();
    const known = reads.get(teamId);
    if (known) return known;
    const made = Promise.resolve(read(supabase, teamId));
    reads.set(teamId, made);
    return made;
  };
}

/** The team: its name, school, and what names its Tour (gender, own strokes gained baseline). Raw `{ data, error }`: each caller keeps its own rule for a failed read. */
export const readTeamForRequest = oncePerTeam((supabase, teamId) =>
  supabase.from('golf_teams').select('id, name, gender, organization_id, created_by, golf_team_settings(sg_baseline)').eq('id', teamId).maybeSingle(),
);

/** Everyone on the team's staff, with the columns a coach or a player of the team may read (RLS: golf_team_coach_staff_select). */
export const readTeamStaffForRequest = oncePerTeam((supabase, teamId) =>
  supabase.from('golf_team_coach_staff').select('coach_id, role, is_primary').eq('team_id', teamId).limit(50),
);

/**
 * The team's active players, every one of them (paged past the row cap). `availability` is a coach's to see: a loader that also serves
 * players must leave it out of what it returns. Test accounts are in the list, marked by `is_test`, for each caller's own rule.
 */
export const readActiveTeamMembersForRequest = oncePerTeam((supabase, teamId) =>
  fetchAllRowsResult((from, to) =>
    supabase
      .from('golf_team_members')
      .select('player_id, availability, joined_at, player:golf_players(id, first_name, last_name, graduation_year, is_test)')
      .eq('team_id', teamId)
      .eq('status', 'active')
      .order('id', { ascending: true })
      .range(from, to),
  ),
);
