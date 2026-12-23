import 'server-only';

import type { createAdminClient } from '@/lib/supabase/admin';
import type { SoleCoachTeam } from './sole-coach';

/**
 * Teams and the coaches who can run them. A golf team with no row in golf_team_coach_staff can be run by nobody: its
 * settings, roster and invites all need one. Read with the server's client, because the people asking (someone leaving,
 * someone not yet on a team) can't see every staff row themselves.
 */
type Admin = ReturnType<typeof createAdminClient>;
type Read<T> = { data: T; error: null } | { data: null; error: { message: string; code?: string } };

/** The teams with players that would have no coach left if this person went. Empty for a player. */
export async function teamsOnlyCoachedBy(admin: Admin, userId: string): Promise<Read<SoleCoachTeam[]>> {
  const coach = await admin.from('golf_coaches').select('id').eq('user_id', userId).maybeSingle();
  if (coach.error) return { data: null, error: coach.error };
  if (!coach.data) return { data: [], error: null };
  const coachId = coach.data.id;

  const mine = await admin.from('golf_team_coach_staff').select('team_id').eq('coach_id', coachId);
  if (mine.error) return { data: null, error: mine.error };
  const teamIds = [...new Set((mine.data ?? []).map((row) => row.team_id))];
  if (teamIds.length === 0) return { data: [], error: null };

  const others = await admin.from('golf_team_coach_staff').select('team_id').in('team_id', teamIds).neq('coach_id', coachId);
  if (others.error) return { data: null, error: others.error };
  const covered = new Set((others.data ?? []).map((row) => row.team_id));
  const alone = teamIds.filter((id) => !covered.has(id));
  if (alone.length === 0) return { data: [], error: null };

  const [teams, members] = await Promise.all([
    admin.from('golf_teams').select('id, name').in('id', alone).order('name', { ascending: true }),
    admin.from('golf_team_members').select('team_id').in('team_id', alone).eq('status', 'active').limit(1000),
  ]);
  if (teams.error) return { data: null, error: teams.error };
  if (members.error) return { data: null, error: members.error };
  const counts = new Map<string, number>();
  for (const row of members.data ?? []) counts.set(row.team_id, (counts.get(row.team_id) ?? 0) + 1);
  return {
    data: (teams.data ?? []).map((team) => ({ name: team.name, players: counts.get(team.id) ?? 0 })).filter((team) => team.players > 0),
    error: null,
  };
}

/** The teams this person is on the staff of. Empty for a player. Read before an account goes, since its staff rows go with it. */
export async function teamsCoachedBy(admin: Admin, userId: string): Promise<Read<Array<{ id: string; name: string }>>> {
  const coach = await admin.from('golf_coaches').select('id').eq('user_id', userId).maybeSingle();
  if (coach.error) return { data: null, error: coach.error };
  if (!coach.data) return { data: [], error: null };
  const staff = await admin.from('golf_team_coach_staff').select('team_id').eq('coach_id', coach.data.id);
  if (staff.error) return { data: null, error: staff.error };
  const teamIds = [...new Set((staff.data ?? []).map((row) => row.team_id))];
  if (teamIds.length === 0) return { data: [], error: null };
  const teams = await admin.from('golf_teams').select('id, name').in('id', teamIds).order('name', { ascending: true });
  return teams.error ? { data: null, error: teams.error } : { data: teams.data ?? [], error: null };
}

/** The logins of the coaches on one team's staff: who hears about that team, and nobody from the school's other team. */
export async function coachUserIdsOf(admin: Admin, teamId: string): Promise<Read<string[]>> {
  const staff = await admin.from('golf_team_coach_staff').select('coach:golf_coaches!inner(user_id)').eq('team_id', teamId);
  if (staff.error) return { data: null, error: staff.error };
  const ids = (staff.data ?? []).map((row) => row.coach.user_id).filter((id): id is string => Boolean(id));
  return { data: [...new Set(ids)], error: null };
}

/**
 * Whether the school already on Helm under this name has a golf coach who could invite someone. `false` means there is
 * nobody to ask: its coaches have left, or it has no golf team yet.
 */
export async function schoolHasGolfCoach(admin: Admin, schoolName: string): Promise<Read<boolean>> {
  // The unique index is on lower(btrim(name)); ilike with the wildcards escaped is the same comparison.
  const escaped = schoolName.trim().replace(/[\\%_]/g, (c) => `\\${c}`);
  const orgs = await admin.from('organizations').select('id').ilike('name', escaped).limit(5);
  if (orgs.error) return { data: null, error: orgs.error };
  const orgIds = (orgs.data ?? []).map((row) => row.id);
  if (orgIds.length === 0) return { data: null, error: { message: 'no school found under a name the database says exists' } };
  const teams = await admin.from('golf_teams').select('id').in('organization_id', orgIds).limit(50);
  if (teams.error) return { data: null, error: teams.error };
  const teamIds = (teams.data ?? []).map((row) => row.id);
  if (teamIds.length === 0) return { data: false, error: null };
  const staff = await admin.from('golf_team_coach_staff').select('team_id').in('team_id', teamIds).limit(1);
  if (staff.error) return { data: null, error: staff.error };
  return { data: (staff.data ?? []).length > 0, error: null };
}
