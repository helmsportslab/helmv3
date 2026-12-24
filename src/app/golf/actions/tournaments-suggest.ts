'use server';

import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { createClient } from '@/lib/supabase/server';
import { withAdminObserved } from '@/lib/admin/observed-action';
import { logServerError } from '@/lib/server-error-logger';
import { getGolfSessionProfile } from '@/lib/auth/session';
import { getGolfDashboardRole } from '@/lib/auth/get-golf-dashboard-role';
import { resolveCoachActiveTeamForRequest } from '@/lib/golf/dashboard-request-cache';
import { TOUR_REFUSAL_COPY, tourRefusalOf, type TourRefusalCode } from '@/lib/golf/tournament-refusals';
import { tourTable, type TourLinkCandidateRow } from '@/lib/golf/tournaments-tables';
import { planTourEvent } from '@/lib/golf/tournaments/suggest-event';
import { describeError } from '@/lib/utils/describe-error';
import { isUuid } from '@/lib/utils/uuid';
import type { ActionResult } from './golf-action-shared';
import { createTournament, deleteTournament, setTournamentEntries } from './tournaments';

/**
 * One tap from the coach's Rounds (RND-C36): the tournament a group of posted tournament rounds was, made with those rounds linked.
 * It is built from the same writes as the Tournaments pages. Everyone who played is an individual, because rounds alone don't say who
 * was in the five; the coach sets a lineup on the event. It is all or nothing: a step that fails takes the new event back out, and the
 * players' rounds themselves are never changed. It sends nothing to anyone.
 */

const input = z.array(z.string().refine((v) => isUuid(v), 'not an id')).min(1).max(120);

function refuse<T>(code: TourRefusalCode): ActionResult<T> {
  return { success: false, error: TOUR_REFUSAL_COPY[code], code };
}

async function refused<T>(step: string, error: { code?: string | null; message?: string | null }): Promise<ActionResult<T>> {
  const code = tourRefusalOf(error);
  if (code === 'failed') await logServerError(`[tournaments] createTournamentFromRounds ${step} failed: ${describeError(error)}`, { action: 'createTournamentFromRounds', featureArea: 'calendar_events', errorCode: error.code ?? undefined });
  return refuse(code);
}

async function createTournamentFromRoundsImpl(roundIds: string[]): Promise<ActionResult<{ id: string; name: string }>> {
  const parsed = input.safeParse(roundIds);
  if (!parsed.success) return refuse('invalid');
  if ((await getGolfDashboardRole()) !== 'coach') return refuse('not_coach');
  const session = await getGolfSessionProfile();
  if (!session) return refuse('not_signed_in');
  if (!session.coach) return refuse('not_coach');
  const team = await resolveCoachActiveTeamForRequest(session.coach.organization_id ?? null, session.coach.id);
  if (team.status !== 'ok') return refuse(team.status === 'failed' ? 'failed' : 'not_coach');
  const supabase = await createClient();

  // The team's own rounds that are still linked to nothing. Any that isn't among them was linked (a second tap, another coach) or was
  // never theirs: the page is out of date.
  const ids = [...new Set(parsed.data)];
  const [candidates, started] = await Promise.all([
    supabase.rpc('golf_tournament_link_candidates' as never, { p_team_id: team.teamId } as never),
    supabase.from('golf_rounds').select('id, created_at').in('id', ids),
  ]);
  if (candidates.error) return refused('candidates', candidates.error);
  if (started.error) return refused('order', started.error);
  const rounds = ((candidates.data ?? []) as TourLinkCandidateRow[]).filter((r) => ids.includes(r.round_id));
  if (rounds.length !== ids.length) return refuse('stale');
  const plan = planTourEvent(rounds, new Map((started.data ?? []).map((r) => [r.id, r.created_at ?? ''])));
  if (!plan) return refuse('invalid');

  const courses = new Set(rounds.map((r) => r.course_id));
  const courseId = courses.size === 1 ? rounds[0]!.course_id : null;
  const course = rounds.find((r) => r.course_name?.trim())?.course_name?.trim();
  const name = (course ? `Tournament at ${course}` : 'Tournament').slice(0, 120);
  const made = await createTournament({
    name,
    startDate: plan[0]!.date,
    endDate: plan.at(-1)!.date,
    courseId,
    format: 'individual',
    holesPerRound: rounds.every((r) => r.holes_played === 9) ? 9 : 18,
    rounds: plan.map((r) => ({ date: r.date, courseId })),
  });
  if (!made.success) return made;
  const id = made.data.id;
  const undo = async <T,>(result: ActionResult<T>): Promise<ActionResult<T>> => {
    const gone = await deleteTournament(id, true);
    if (!gone.success) await logServerError('[tournaments] createTournamentFromRounds left an event behind after a failed step', { action: 'createTournamentFromRounds', featureArea: 'calendar_events' });
    return result;
  };

  const entries = await setTournamentEntries(id, [...new Set(rounds.map((r) => r.player_id))].map((playerId) => ({ playerId, role: 'individual' as const })), null);
  if (!entries.success) return undo({ success: false, error: entries.error, code: entries.code });
  const eventRounds = await tourTable(supabase, 'golf_tournament_rounds').select('round_event_id, round_number').eq('tournament_id', id);
  if (eventRounds.error) return undo(await refused('rounds', eventRounds.error));
  const eventOf = new Map(((eventRounds.data ?? []) as Array<{ round_event_id: string; round_number: number }>).map((r) => [r.round_number, r.round_event_id]));
  if (plan.some((_, i) => !eventOf.has(i + 1))) return undo(refuse('failed'));
  // One write for every link, so they land together or not at all.
  const { error } = await tourTable(supabase, 'golf_tournament_player_rounds').upsert(
    plan.flatMap((r, i) => r.rounds.map((x) => ({ round_event_id: eventOf.get(i + 1)!, team_id: team.teamId, player_id: x.playerId, round_id: x.roundId, link_source: 'coach' as const }))),
    { onConflict: 'round_event_id,player_id' },
  );
  if (error) return undo(await refused('links', error));
  revalidatePath('/golf/dashboard/tournaments', 'layout');
  revalidatePath('/golf/dashboard/rounds');
  return { success: true, data: { id, name } };
}

const observed = withAdminObserved('createTournamentFromRounds', { sport: 'golf', feature: 'calendar_events', demoSafe: true, observeSoftFailures: false }, createTournamentFromRoundsImpl);
export async function createTournamentFromRounds(roundIds: string[]) {
  return observed(roundIds);
}
