import 'server-only';
import { getRecruits } from '@/app/golf/actions/recruiting';
import { resolveCoachTeamIdWithCookie } from '@/lib/golf/resolve-team-server';
import { createClient } from '@/lib/supabase/server';
import { chLogServer } from '../lib/track-server';
import { isProgramGender, parseDivision } from './recruiting-calendar';
import { toProspect, type ChRecruiting } from './recruiting-shape';

/**
 * The Recruiting page's one read (Clubhouse, coach only). It is the current page's own action, `getRecruits`, which
 * resolves the coach's active team from the session and filters the read on it, with RLS behind that, so this loader
 * adds no team logic of its own and a player's session has no path to the rows. A read that fails is flagged, never
 * thrown and never turned into an empty list; a coach with no resolvable team gets its own answer.
 *
 * Three quiet extras, each guarded so none can fail the page:
 * - Whether golf_recruits has the next-step columns yet (P014 C1). A zero-row probe names one column; any error,
 *   42703 before the migration is applied included, reads as "not yet" and the page hides every next-step surface.
 *   The list itself stays on `select('*')`, so it never names a column that may not exist.
 * - The program the recruiting calendar reads (C2): the team's gender and its organization's free-text division.
 * - How many active players finish in each year, which the Classes card sets beside the classes being recruited.
 */
export type ChRecruitingLoad = { kind: 'ready'; data: ChRecruiting } | { kind: 'noTeam' };

type Supabase = Awaited<ReturnType<typeof createClient>>;

async function hasNextStepColumns(supabase: Supabase): Promise<boolean> {
  const { error } = await supabase.from('golf_recruits').select('next_step_date', { head: true }).limit(0);
  // Only a missing column turns the fields off; a passing timeout must not hide them for this load.
  return !(error?.code === '42703' || error?.code === 'PGRST204');
}

/** The team the page is for, answered from one look at who is signed in: its program, and who is graduating from it. Null when that look failed. */
async function teamExtras(supabase: Supabase): Promise<Pick<ChRecruiting, 'program' | 'leaving'> | null> {
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return {};
  const { data: coach, error: coachError } = await supabase.from('golf_coaches').select('id, organization_id').eq('user_id', user.id).maybeSingle();
  // "Program unknown" hides the calendar's program line, so a failed read is reported, not just read as no program.
  if (coachError) chLogServer('recruiting', 'program', coachError, 'recruiting');
  if (coachError) return null;
  if (!coach?.organization_id) return {};
  const teamId = await resolveCoachTeamIdWithCookie(supabase, coach.organization_id, coach.id);
  if (!teamId) return {};
  const [program, leaving] = await Promise.all([
    programOf(supabase, teamId),
    leavingOf(supabase, teamId).catch((err: unknown) => {
      chLogServer('recruiting', 'leaving', err, 'recruiting');
      return null;
    }),
  ]);
  return { ...(program ? { program } : {}), ...(leaving ? { leaving } : {}) };
}

async function programOf(supabase: Supabase, teamId: string): Promise<NonNullable<ChRecruiting['program']> | null> {
  const { data: team, error } = await supabase.from('golf_teams').select('gender, organization:organizations(division)').eq('id', teamId).maybeSingle();
  if (error) chLogServer('recruiting', 'program', error, 'recruiting');
  if (error || !team) return null;
  const t = team as { gender: string | null; organization: { division: string | null } | null };
  return { division: parseDivision(t.organization?.division), gender: isProgramGender(t.gender) ? t.gender : null };
}

/**
 * How many of the team's active players finish in each year, for the Classes card: who is leaving, beside who is coming.
 * Test accounts are left out, as Calendar leaves them out. Null when the read failed: the card then says nothing of the roster.
 */
async function leavingOf(supabase: Supabase, teamId: string): Promise<Record<number, number> | null> {
  const { data, error } = await supabase.from('golf_team_members').select('player:golf_players(graduation_year, is_test)').eq('team_id', teamId).eq('status', 'active');
  if (error) {
    chLogServer('recruiting', 'leaving', error, 'recruiting');
    return null;
  }
  const years: Record<number, number> = {};
  for (const row of (data ?? []) as unknown as Array<{ player: { graduation_year: number | null; is_test?: boolean | null } | null }>) {
    const year = row.player?.is_test === true ? null : row.player?.graduation_year;
    if (year) years[year] = (years[year] ?? 0) + 1;
  }
  return years;
}

/** The extras, never thrown: a failure is "feature off" and "program unknown". */
async function extras(): Promise<Pick<ChRecruiting, 'nextStep' | 'program' | 'leaving'>> {
  let supabase: Supabase;
  try {
    supabase = await createClient();
  } catch (err) {
    chLogServer('recruiting', 'extras', err, 'recruiting');
    return {};
  }
  const [nextStep, team] = await Promise.all([
    hasNextStepColumns(supabase).catch((err: unknown) => {
      chLogServer('recruiting', 'nextStepColumns', err, 'recruiting');
      return false;
    }),
    teamExtras(supabase).catch((err: unknown) => {
      chLogServer('recruiting', 'program', err, 'recruiting');
      return {};
    }),
  ]);
  return { ...(nextStep ? { nextStep: true } : {}), ...team };
}

export async function loadRecruiting(now: Date = new Date()): Promise<ChRecruitingLoad> {
  let result: Awaited<ReturnType<typeof getRecruits>>;
  const more = extras();
  try {
    result = await getRecruits();
  } catch (e) {
    chLogServer('recruiting', 'prospects', e, 'recruiting');
    return { kind: 'ready', data: { prospects: [], error: true, now: now.toISOString(), ...(await more) } };
  }
  // Only a coach with genuinely no team is noTeam (CH-14306). A team lookup that failed carries no code and is the
  // failed list with Try again (CH-14201), never "join a team".
  if (!result.success && result.errorCode === 'no_team') return { kind: 'noTeam' };
  if (!result.success) chLogServer('recruiting', 'prospects', result.error ?? 'unknown', 'recruiting');
  return {
    kind: 'ready',
    data: { prospects: result.success ? (result.data ?? []).map(toProspect) : [], error: !result.success, now: now.toISOString(), ...(await more) },
  };
}
