'use server';

import { revalidatePath } from 'next/cache';
import { createClient } from '@/lib/supabase/server';
import { getGolfSessionProfile } from '@/lib/auth/session';
import { withAdminObserved } from '@/lib/admin/observed-action';
import { logServerError } from '@/lib/server-error-logger';
import { parsePlanBody, playersInTwoGroups, toSaveBody, twoGroupsWords, validatePlan, type PlanBodyV2 } from '@/lib/coachhelm/v3/practice-plan/model';
import { practiceRpc, practiceTables } from '@/lib/golf/practice-db';
import { readPlayerLive } from '@/lib/golf/practice-player-read';
import { isPracticeMissing, practiceErrorOf } from '@/lib/golf/practice-errors';
import { refuseScoredPlanDelete } from '@/lib/golf/practice-event-delete';
import { withActiveRoster } from '@/lib/golf/practice-roster';

export type PracticeResult<T> = ({ success: true } & T) | { success: false; error: string; code?: string; stale?: boolean; unavailable?: boolean; staleBy?: string | null; /** The item that already has the name, so the message can offer Open (PRAC-C37). */ existingId?: string };

const fail = (error: { code?: string; message: string }): { success: false; error: string; code: string; stale: boolean; unavailable: boolean } => {
  const mapped = practiceErrorOf(error.message);
  return { success: false, error: mapped.message, code: mapped.code, stale: mapped.token === 'practice_plan_stale', unavailable: isPracticeMissing(error.code) };
};

/** The coach who last saved a plan, by name; null when it can't be read (the builder then says "Another coach"). */
async function lastSavedBy(sb: Awaited<ReturnType<typeof createClient>>, planId: string): Promise<string | null> {
  const { data, error } = await practiceTables(sb).from('golf_practice_plans').select('updated_by, created_by').eq('id', planId).maybeSingle();
  if (error || !data) return null;
  const row = data as { updated_by?: string | null; created_by?: string | null };
  const userId = row.updated_by ?? row.created_by ?? null;
  if (!userId) return null;
  const { data: coach, error: coachError } = await sb.from('golf_coaches').select('full_name').eq('user_id', userId).limit(1).maybeSingle();
  if (coachError) return null;
  return coach?.full_name?.trim() || null;
}

async function savePracticePlanImpl(input: { eventId?: string | null; planId?: string | null; expectedVersion: number | null; title?: string | null; step?: string; body: PlanBodyV2 }): Promise<PracticeResult<{ planId: string; version: number; updatedAt: string | null }>> {

  const parsed = parsePlanBody(input.body);
  if (!parsed) return { success: false, error: 'That plan couldn’t be saved.', code: 'CH-17001' };
  const limit = validatePlan(parsed).errors.find((e) => e.code === 'CH-17109');
  if (limit) return { success: false, error: limit.message, code: limit.code };
  const sb = await createClient();
  const body = await withActiveRoster(sb, { planId: input.planId, eventId: input.eventId }, parsed, 'practice.save');
  const { data, error } = await practiceRpc(sb, 'golf_practice_plan_save', { p_event_id: input.eventId ?? null, p_plan_id: input.planId ?? null, p_expected_version: input.expectedVersion, p_title: input.title ?? null, p_step: input.step ?? 'blocks', p_body: toSaveBody(body) });
  if (error) {
    await logServerError(`savePracticePlan: ${error.message}`, { action: 'practice.save', errorCode: 'CH-17001' }, 'warning');
    // The database answers one word for "in two groups" and "not in this plan"; the coach reads which one it is (PRAC-C36).
    const twice = error.message.includes('practice_plan_group_player') ? playersInTwoGroups(body)[0] : undefined;
    const failed = twice ? { ...fail(error), error: twoGroupsWords('A player', twice.groups), code: 'CH-17120' } : fail(error);
    // RULES R14: a stale save says who saved first, so the builder can name them.
    return failed.stale && input.planId ? { ...failed, staleBy: await lastSavedBy(sb, input.planId) } : failed;
  }
  const row = (Array.isArray(data) ? data[0] : data) as { plan_id: string; plan_version: number; updated_at?: string } | null;
  if (!row) return { success: false, error: 'That plan couldn’t be saved.', code: 'CH-17001' };
  return { success: true, planId: row.plan_id, version: row.plan_version, updatedAt: row.updated_at ?? null };
}

/**
 * Delete a draft. A published plan is refused: players have it, so the coach takes it down first (audit 1 Dec 2026, P2), as the
 * builder only ever offered Delete on a draft. A draft with drill scores (one taken down after practice) is refused too, because the
 * scores would go with it. A delete that removed nothing (no such plan, or not this coach's under RLS) is a
 * failure, never a quiet success.
 */
async function deletePracticePlanImpl(input: { planId: string }): Promise<PracticeResult<object>> {
  const sb = await createClient();
  const db = practiceTables(sb);
  const { data: plan, error: readError } = await db.from('golf_practice_plans').select('status').eq('id', input.planId).maybeSingle();
  if (readError) return { success: false, error: 'Couldn’t delete the plan.', code: 'CH-17008', unavailable: isPracticeMissing(readError.code) };
  if (!plan) return { success: false, error: 'That plan is gone, or it isn’t yours to delete.', code: 'CH-17008' };
  if ((plan as { status: string }).status === 'published') return { success: false, error: 'This plan is published. Take it down first, then delete it.', code: 'CH-17008' };
  const scored = await refuseScoredPlanDelete(sb, input.planId);
  if (scored) return { success: false, error: scored, code: 'CH-17008' };
  const { data, error } = await db.from('golf_practice_plans').delete().eq('id', input.planId).eq('status', 'draft').select('id');
  if (error) return { success: false, error: 'Couldn’t delete the plan.', code: 'CH-17008', unavailable: isPracticeMissing(error.code) };
  if (!data?.length) return { success: false, error: 'Couldn’t delete the plan. It may have just been published.', code: 'CH-17008' };
  revalidatePath('/golf/dashboard/team-hub');
  revalidatePath('/golf/dashboard/practice');
  return { success: true };
}

/** Called once per page view by the player page, after paint; never awaited by the render. */
async function recordPracticePlanOpenImpl(input: { planId: string }): Promise<void> {
  const sb = await createClient();
  await practiceRpc(sb, 'golf_practice_plan_record_open', { p_plan_id: input.planId });
}

/**
 * practice-56: the version of a plan its players have now, for a player's page left open during practice. Null when there is no longer
 * one to follow. It is the same read their page makes, so it answers only for a player on the plan's team.
 */
async function livePlanVersionImpl(input: { planId: string }): Promise<{ ok: true; version: number | null } | { ok: false }> {
  const session = await getGolfSessionProfile();
  if (!session?.player) return { ok: false };
  const { data, error } = await readPlayerLive(await createClient(), { planId: input.planId }, session.player.id);
  if (error) return { ok: false };
  const row = (Array.isArray(data) ? data[0] : null) as { version?: number } | null | undefined;
  return { ok: true, version: row?.version ?? null };
}

/** New plan's Copy a past practice: a plan the coach can read, for the sheet to copy. RLS answers coaches of its team only. Saves nothing. */
async function copyPlanBodyImpl(input: { planId: string }): Promise<PracticeResult<{ body: PlanBodyV2 }>> {

  const sb = await createClient();
  const { data, error } = await practiceTables(sb).from('golf_practice_plans').select('body').eq('id', input.planId).maybeSingle();
  if (error) return { success: false, error: 'That plan couldn’t be copied.', unavailable: isPracticeMissing(error.code) };
  const body = parsePlanBody((data as { body?: unknown } | null)?.body);
  return body ? { success: true, body } : { success: false, error: 'That plan couldn’t be copied.' };
}

const observedSave = withAdminObserved('savePracticePlan', { sport: 'golf', feature: 'practice_plans', demoSafe: true }, savePracticePlanImpl);
const observedDelete = withAdminObserved('deletePracticePlan', { sport: 'golf', feature: 'practice_plans', demoSafe: true }, deletePracticePlanImpl);
const observedOpen = withAdminObserved('recordPracticePlanOpen', { sport: 'golf', feature: 'practice_plans' }, recordPracticePlanOpenImpl);
const observedLive = withAdminObserved('livePlanVersion', { sport: 'golf', feature: 'practice_plans' }, livePlanVersionImpl);

const observedCopy = withAdminObserved('copyPlanBody', { sport: 'golf', feature: 'practice_plans' }, copyPlanBodyImpl);
export async function copyPlanBody(input: { planId: string }) {
  return observedCopy(input);
}
export async function savePracticePlan(input: Parameters<typeof savePracticePlanImpl>[0]) {
  return observedSave(input);
}
export async function deletePracticePlan(input: { planId: string }) {
  return observedDelete(input);
}
export async function recordPracticePlanOpen(input: { planId: string }) {
  return observedOpen(input);
}
export async function livePlanVersion(input: { planId: string }) {
  return observedLive(input);
}
