import 'server-only';
import { createAdminClient } from '@/lib/supabase/admin';
import { createClient } from '@/lib/supabase/server';
import { readGolfPlayerProfiles } from '@/lib/golf/player-profiles';
import { chLogServer } from '../lib/track-server';
import { isoDay } from '../lib/dates';
import { classYearLabel, currentSeasonLabel, displayHandicap, fullName, loadTeamZone } from './season';

/**
 * The player's Roster (Clubhouse): their own team, read-only. It is a separate loader from the coach's on purpose
 * (data/roster.ts reads the join code, the join requests, the coach's private notes, every player's rounds, focus
 * areas and goals, and judges who "needs a look"; none of that is a teammate's to read).
 *
 * What a player sees of a teammate is what Fairway's player roster showed: name, class year and handicap. Scores
 * stay out, as everywhere a player is concerned (a player is set against the Tour, never against teammates).
 * The reads are RLS-scoped to the player's own team (the coaching staff too, wave 7: their names and roles head the list); only active members are listed, so a pending invite or a
 * removed player is never a teammate here. Nothing is selected that isn't shown: no email, phone, avatar or
 * hometown.
 */

export interface ChTeammate {
  id: string;
  name: string;
  /** As saved, for the list's order (lib/name-order.ts). */
  lastName?: string | null;
  classYear: string | null;
  /** For ordering by class only: it is not drawn. */
  gradYear: number | null;
  handicap: number | null;
  /** The signed-in player's own row: it reads "You", and is on the list like everyone else. */
  isYou: boolean;
}

/** One of the team's coaches, as a player's roster names them: name and role, and (ROS-9) a way to message them. */
export interface ChTeamCoach {
  id: string;
  name: string;
  /** "Head coach", their own title, or "Coach". */
  role: string;
  /**
   * ROS-9: the coach's account (`golf_coaches.user_id`), so the row can open Messages with them (`messages?user=`, as Home's
   * Message coach does). Null or absent for a coach with no account: the row stays plain text.
   */
  userId?: string | null;
}

export interface ChPlayerRoster {
  teamName: string;
  season: string | null;
  /** The team row didn't load: the name falls back, nothing else depends on it. */
  teamError: boolean;
  players: ChTeammate[];
  playersError: boolean;
  /** The team's coaching staff, head coach first. Null when it didn't load (logged): the group is left out, never "no coaches". */
  coaches?: ChTeamCoach[] | null;
  /** Behind `clubhouse_classes_roster_home_v1`: the team's zone and day, for the year coins and the day and 1 August rollover. */
  clock?: { tz: string; day: string };
  /** ROS-7: when the server read this roster (an ISO instant), for "Updated 4:52 PM" under the title. Absent in fixtures. */
  renderedAt?: string;
}

export async function loadPlayerRoster(input: { teamId: string; playerId: string; }): Promise<ChPlayerRoster> {
  const supabase = await createClient();
  const now = new Date();

  const [teamRes, membersRes, staffRes, tz] = await Promise.all([
    supabase.from('golf_teams').select('name').eq('id', input.teamId).maybeSingle(),
    // Teammates' display columns through golf_player_profiles: a player may no longer read a teammate's golf_players
    // row (security review S4).
    (async () => {
      const [members, profiles] = await Promise.all([
        supabase.from('golf_team_members').select('player_id').eq('team_id', input.teamId).eq('status', 'active'),
        readGolfPlayerProfiles(supabase, { teamIds: [input.teamId] }),
      ]);
      if (members.error) return { data: null, error: members.error };
      if (profiles.error) return { data: null, error: profiles.error };
      const active = new Set((members.data ?? []).map((m) => m.player_id));
      for (const id of await testPlayers([...active])) if (id !== input.playerId) active.delete(id);
      return { data: profiles.data.filter((p) => active.has(p.id)), error: null };
    })(),
    // The staff rows are readable by the team's players (golf_team_coach_staff_select); a coach's name, title and account by
    // anyone signed in. The account (user_id) is only what Messages needs to open a thread with them (ROS-9).
    supabase.from('golf_team_coach_staff').select('role, is_primary, coach:golf_coaches(id, user_id, full_name, title)').eq('team_id', input.teamId).limit(50),
    // The class year turns on 1 August in the team's zone (decision 9), as the coach's Roster reads it.
    loadTeamZone(supabase, input.teamId, 'roster'),
  ]);

  if (teamRes.error) chLogServer('roster', 'playerTeam', teamRes.error, 'teams');
  if (membersRes.error) chLogServer('roster', 'playerMembers', membersRes.error, 'teams');
  if (staffRes.error) chLogServer('roster', 'playerCoaches', staffRes.error, 'teams');

  const players: ChTeammate[] = (membersRes.error ? [] : (membersRes.data ?? []))
    .map((p) => ({
      id: p.id,
      name: fullName(p),
      lastName: p.last_name,
      classYear: classYearLabel(p.graduation_year, now, tz),
      gradYear: p.graduation_year,
      handicap: displayHandicap(p),
      isYou: p.id === input.playerId,
    }));

  return {
    teamName: teamRes.data?.name ?? 'Your team',
    // Computed from 1 August in the team's zone, never the stored free text (F-0002).
    season: currentSeasonLabel(now, tz),
    teamError: !!teamRes.error,
    players,
    playersError: !!membersRes.error,
    coaches: staffRes.error ? null : coachesOf((staffRes.data ?? []) as unknown as Staff[]),
    clock: { tz, day: isoDay(now, tz) },
    renderedAt: now.toISOString(),
  };
}

/**
 * EAR-C54: which of these are test accounts, left out of the team's list as Calendar and Home leave them out. Read on the
 * service-role client, because a player can't read a teammate's row and `golf_player_profiles` doesn't carry the mark; only
 * ids come back. A failed read (logged) leaves everyone on the list.
 */
async function testPlayers(ids: string[]): Promise<string[]> {
  if (!ids.length) return [];
  const { data, error } = await createAdminClient().from('golf_players').select('id').in('id', ids).eq('is_test', true);
  if (error) chLogServer('roster', 'playerTestAccounts', error, 'teams');
  return (data ?? []).map((p) => p.id);
}

type Staff = { role: string | null; is_primary: boolean | null; coach: { id: string; user_id?: string | null; full_name: string | null; title: string | null } | null };

/** The staff as the roster lists them: the head coach (or the primary one) first, then by name; a coach without a name is left out. */
export function coachesOf(rows: Staff[]): ChTeamCoach[] {
  const head = (r: Staff) => (r.role === 'head_coach' ? 0 : r.is_primary ? 1 : 2);
  return rows
    .filter((r): r is Staff & { coach: NonNullable<Staff['coach']> } => !!r.coach?.full_name?.trim())
    .sort((a, b) => head(a) - head(b) || a.coach.full_name!.localeCompare(b.coach.full_name!))
    .map((r) => ({ id: r.coach.id, name: r.coach.full_name!.trim(), role: r.role === 'head_coach' ? 'Head coach' : r.coach.title?.trim() || 'Coach', userId: r.coach.user_id ?? null }));
}

/** Why a player has no active team: a request a coach hasn't answered, a coach marked them inactive, they were on a team and aren't now, or none of these. */
export type ChNoTeamReason = 'waiting' | 'inactive' | 'removed' | 'never';

/**
 * roster-10: why this player has no active team, for the no-team page. Null when a read failed (logged): the page then says nothing
 * it doesn't know. `playerId` is the session's own player, never the address's.
 *
 * The memberships are read on the service-role client because RLS shows a player only their active ones (as `resolveOwnStatsTeam`
 * does), filtered to this player and to `status` alone. Taking a player off a roster deletes the row, so what is left of it is the
 * approved request; a player who joined by code and was taken off has neither, and reads "never", whose next step is the same.
 */
export async function loadNoTeamReason(playerId: string): Promise<ChNoTeamReason | null> {
  const supabase = await createClient();
  const [members, requests] = await Promise.all([
    createAdminClient().from('golf_team_members').select('status').eq('player_id', playerId),
    supabase.from('golf_team_join_requests').select('status').eq('player_id', playerId),
  ]);
  if (members.error) chLogServer('roster', 'noTeamMemberships', members.error, 'teams');
  if (requests.error) chLogServer('roster', 'noTeamRequests', requests.error, 'teams');
  if (members.error || requests.error) return null;
  const was = new Set((members.data ?? []).map((m) => m.status));
  const asked = new Set((requests.data ?? []).map((r) => r.status));
  if (asked.has('pending') || was.has('pending')) return 'waiting';
  if (was.has('inactive')) return 'inactive';
  if (was.has('removed') || asked.has('approved')) return 'removed';
  return 'never';
}
