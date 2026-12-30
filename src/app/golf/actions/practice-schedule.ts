'use server';

import { revalidatePath } from 'next/cache';
import { after } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { withAdminObserved } from '@/lib/admin/observed-action';
import { updateTag } from '@/lib/cache/safe-update-tag';
import { CACHE_TAGS } from '@/lib/cache/tags';
import { logServerError } from '@/lib/server-error-logger';
import { describeError } from '@/lib/utils/describe-error';
import { practiceRpc, practiceTables } from '@/lib/golf/practice-db';
import { isPracticeMissing, practiceErrorOf } from '@/lib/golf/practice-errors';
import { practiceTeamZone } from '@/lib/golf/practice-publish-core';
import { publishAtInstant } from '@/lib/golf/practice-schedule-time';
import { livePlanTime, tellPlanTimeMoved } from '@/lib/golf/practice-time-notice';
import type { PracticeResult } from './practice-plans';

/*
 * Scheduled publish (RULES F6). A team coach sets, changes or cancels the time a plan publishes itself; the minute cron
 * (/api/cron/practice-scheduled-publish) does the publish. The day and time arrive as the team's wall clock and are read in the
 * team's zone here, so the device's zone never decides when players are told. golf_practice_plan_set_publish_at is the check that
 * counts (a coach of the plan's team, a time in the future and before the practice); the reads here only say what went wrong.
 * Only async functions are exported: anything else exported from a 'use server' file becomes a server action.
 */

const FAILED_SET = 'Couldn’t schedule the publish. Nothing changed.';
const FAILED_CANCEL = 'Couldn’t cancel the scheduled publish. It still goes at its time.';

type Sb = Awaited<ReturnType<typeof createClient>>;

/** Signed in, and the plan is one this coach can read (plans are coach-only, so another team's plan reads as no row). */
async function coachPlan(sb: Sb, planId: string, failed: string): Promise<{ ok: true; teamId: string } | { ok: false; result: PracticeResult<never> }> {
  const { data: auth, error: authError } = await sb.auth.getUser();
  if (authError || !auth.user) return { ok: false, result: { success: false, error: 'Sign in again to change this plan.', code: 'CH-17020' } };
  const { data: plan, error } = await practiceTables(sb).from('golf_practice_plans').select('id, team_id').eq('id', planId).maybeSingle();
  if (error) return { ok: false, result: { success: false, error: failed, code: 'CH-17020', unavailable: isPracticeMissing(error.code) } };
  if (!plan) return { ok: false, result: { success: false, error: 'That plan is gone.', code: 'CH-17020' } };
  return { ok: true, teamId: (plan as { team_id: string }).team_id };
}

async function schedulePracticePublishImpl(input: { planId: string; date: string; time: string }): Promise<PracticeResult<{ publishAt: string }>> {
  const sb = await createClient();
  const plan = await coachPlan(sb, input.planId, FAILED_SET);
  if (!plan.ok) return plan.result;
  const zone = await practiceTeamZone(sb, plan.teamId);
  const at = publishAtInstant(input.date, input.time, zone);
  if (!at) return { success: false, error: 'Pick a day and a time.', code: 'CH-17020' };
  if (at.getTime() <= Date.now()) return { success: false, error: 'Pick a time that hasn’t passed.', code: 'CH-17020' };
  const { error } = await practiceRpc(sb, 'golf_practice_plan_set_publish_at', { p_plan_id: input.planId, p_publish_at: at.toISOString() });
  if (error) {
    const m = practiceErrorOf(error.message);
    return { success: false, error: m.token ? m.message : FAILED_SET, code: m.token ? m.code : 'CH-17020', unavailable: isPracticeMissing(error.code) };
  }
  revalidatePath(`/golf/dashboard/practice/plan/${input.planId}`);
  return { success: true, publishAt: at.toISOString() };
}

async function cancelScheduledPublishImpl(input: { planId: string }): Promise<PracticeResult<object>> {
  const sb = await createClient();
  const plan = await coachPlan(sb, input.planId, FAILED_CANCEL);
  if (!plan.ok) return plan.result;
  const { error } = await practiceRpc(sb, 'golf_practice_plan_set_publish_at', { p_plan_id: input.planId, p_publish_at: null });
  if (error) {
    const m = practiceErrorOf(error.message);
    return { success: false, error: m.token === 'practice_plan_forbidden' ? m.message : FAILED_CANCEL, code: 'CH-17020', unavailable: isPracticeMissing(error.code) };
  }
  revalidatePath(`/golf/dashboard/practice/plan/${input.planId}`);
  return { success: true };
}

const FAILED_MOVE = 'Couldn’t move the start. Nothing changed.';
/** The steps Run offers (PRAC-2): five-minute steps, at most a quarter of an hour either way. */
const MOVE_STEPS = new Set([-15, -10, -5, 5, 10, 15]);

/**
 * PRAC-2 (owner, 3 Dec 2026): move a practice's start from Run before it begins, by a few minutes, and tell players only when
 * the coach asks (Run's Tell players, off by default). The calendar's own `updateGolfEvent` tells attendees about every start
 * change, so Run moves the start here instead. The practice is the plan's own event, read through the plan (a coach-only read),
 * never an event id from the page. The start and the end move together, so the practice keeps its length, and only the start the
 * coach saw moves: a second tap, or another coach's move in between, changes nothing and says so. A plan's blocks are timed
 * from the start, so the plan moves with it and nothing is republished.
 */
async function movePracticeStartImpl(input: { planId: string; by: number; from: string; notify: boolean }): Promise<PracticeResult<{ start: string }>> {
  if (!MOVE_STEPS.has(input.by)) return { success: false, error: 'Move the start by 5, 10 or 15 minutes.', code: 'CH-17021' };
  const seen = Date.parse(input.from);
  if (!Number.isFinite(seen)) return { success: false, error: FAILED_MOVE, code: 'CH-17021' };
  const sb = await createClient();
  const plan = await coachPlan(sb, input.planId, FAILED_MOVE);
  if (!plan.ok) return { ...plan.result, code: 'CH-17021' };
  // '*' so the plan's own time (O-2) comes along once 20261217200000 is applied, and the read still works before.
  const { data: row, error: rowError } = await practiceTables(sb).from('golf_practice_plans').select('*').eq('id', input.planId).maybeSingle();
  const planRow = row as { event_id: string | null; starts_at?: string | null } | null;
  const eventId = planRow?.event_id ?? null;
  if (rowError || !eventId) return { success: false, error: rowError ? FAILED_MOVE : 'This plan has no practice to move.', code: 'CH-17021' };
  const { data: event, error: eventError } = await sb.from('golf_events').select('id, team_id, start_time, end_time, all_day, status, cancelled_at').eq('id', eventId).maybeSingle();
  if (eventError) {
    void logServerError(`movePracticeStart: event read failed: ${describeError(eventError)}`, { action: 'golf.movePracticeStart', featureArea: 'practice' }, 'warning');
    return { success: false, error: FAILED_MOVE, code: 'CH-17021' };
  }
  if (!event || event.team_id !== plan.teamId || event.status === 'cancelled' || event.cancelled_at) return { success: false, error: 'This practice was cancelled or moved off the calendar.', code: 'CH-17021' };
  if (event.all_day) return { success: false, error: 'An all-day practice has no start to move.', code: 'CH-17021' };
  // Run shows the plan's start: its own when it has one. Moving the event carries the plan's own time by the same amount (the
  // golf_events trigger), so the plan's start moves by `by` either way.
  const start = Date.parse(planRow?.starts_at ?? event.start_time);
  if (start !== seen) return { success: false, error: 'The start changed since you opened Run. Nothing moved.', code: 'CH-17021', stale: true };
  const now = Date.now();
  if (now >= start) return { success: false, error: 'Practice has started. Move the rest of it instead.', code: 'CH-17021' };
  const shift = input.by * 60_000;
  if (start + shift <= now) return { success: false, error: 'That start has already passed.', code: 'CH-17021' };
  const eventStart = Date.parse(event.start_time);
  const next = { start_time: new Date(eventStart + shift).toISOString(), ...(event.end_time ? { end_time: new Date(Date.parse(event.end_time) + shift).toISOString() } : {}), updated_at: new Date().toISOString() };
  // Only the start the coach saw: zero rows means it moved meanwhile (or the coach can't edit this team's calendar).
  const { data: moved, error } = await sb.from('golf_events').update(next).eq('id', eventId).eq('team_id', plan.teamId).eq('start_time', event.start_time).select('id');
  if (error) {
    void logServerError(`movePracticeStart write failed: ${describeError(error)}`, { action: 'golf.movePracticeStart.write', featureArea: 'practice', extra: { eventId } }, 'warning');
    return { success: false, error: FAILED_MOVE, code: 'CH-17021' };
  }
  if (!moved?.length) return { success: false, error: 'The start changed since you opened Run. Nothing moved.', code: 'CH-17021', stale: true };
  // Tell players only when the coach turned it on; a failed notice never undoes the move.
  if (input.notify) {
    try {
      const { notifyEventUpdate } = await import('@/lib/calendar/rsvp');
      await notifyEventUpdate(eventId, sb);
    } catch (err) {
      void logServerError(`movePracticeStart notify failed: ${describeError(err)}`, { action: 'golf.movePracticeStart.notify', featureArea: 'practice', extra: { eventId } }, 'warning');
    }
  }
  revalidatePath(`/golf/dashboard/practice/plan/${input.planId}`);
  revalidatePath('/golf/dashboard/practice');
  revalidatePath('/golf/dashboard/calendar');
  updateTag(CACHE_TAGS.DASHBOARD);
  updateTag(CACHE_TAGS.CALENDAR);
  return { success: true, start: new Date(start + shift).toISOString() };
}

const FAILED_TIME = 'Couldn’t save the plan’s time. Nothing changed.';

/** A notice that could not be prepared or sent never undoes the new time. */
function timeNoticeFailed(err: unknown): null {
  void logServerError(`setPracticePlanTime notice failed: ${describeError(err)}`, { action: 'golf.setPracticePlanTime.notify', featureArea: 'practice' }, 'warning');
  return null;
}

/**
 * O-2 (owner, 17 Dec 2026): "Move the calendar event too" Off. The plan takes its own time and the calendar event stays where it
 * is; players see the plan's time on the plan and the event's on their calendar. The day and times arrive as the team's wall clock
 * and are read in the team's zone here. A null start clears the plan's time, so it follows its event again (the switch On does
 * this after it moves the event). Players who have the plan are told its new time once. golf_practice_plan_set_time is the check that counts; it does not bump the plan's version.
 */
async function setPracticePlanTimeImpl(input: { planId: string; date: string; start: string; end: string | null } | { planId: string; clear: true }): Promise<PracticeResult<{ start: string | null; end: string | null }>> {
  const sb = await createClient();
  const plan = await coachPlan(sb, input.planId, FAILED_TIME);
  if (!plan.ok) return { ...plan.result, code: 'CH-17021' };
  let start: Date | null = null;
  let end: Date | null = null;
  let zone = '';
  if (!('clear' in input)) {
    zone = await practiceTeamZone(sb, plan.teamId);
    start = publishAtInstant(input.date, input.start, zone);
    end = input.end ? publishAtInstant(input.date, input.end, zone) : null;
    if (!start || (input.end && !end)) return { success: false, error: 'Pick a day and a start time.', code: 'CH-17021' };
    if (end && end.getTime() <= start.getTime()) return { success: false, error: 'End the plan after it starts.', code: 'CH-17021' };
  }
  // Read before the write: the time players see now, on a plan they have. Clearing follows a calendar move, which tells them itself.
  const was = start ? await livePlanTime(sb, input.planId).catch(timeNoticeFailed) : null;
  const { error } = await practiceRpc(sb, 'golf_practice_plan_set_time', { p_plan_id: input.planId, p_starts_at: start?.toISOString() ?? null, p_ends_at: end?.toISOString() ?? null });
  if (error) {
    const m = practiceErrorOf(error.message);
    if (!m.token) void logServerError(`setPracticePlanTime failed: ${describeError(error)}`, { action: 'golf.setPracticePlanTime', featureArea: 'practice' }, 'warning');
    const words = m.token === 'practice_plan_event_cancelled' ? 'This practice was cancelled, so its time can’t change.' : m.token ? m.message : FAILED_TIME;
    return { success: false, error: words, code: 'CH-17021', unavailable: isPracticeMissing(error.code) };
  }
  if (was && start) {
    const now = { start: start.toISOString(), end: end?.toISOString() ?? null };
    after(() => tellPlanTimeMoved(sb, was, now, zone).catch(timeNoticeFailed));
  }
  revalidatePath(`/golf/dashboard/practice/plan/${input.planId}`);
  revalidatePath('/golf/dashboard/practice');
  updateTag(CACHE_TAGS.DASHBOARD);
  return { success: true, start: start?.toISOString() ?? null, end: end?.toISOString() ?? null };
}

const observedSchedule = withAdminObserved('schedulePracticePublish', { sport: 'golf', feature: 'practice_plans' }, schedulePracticePublishImpl);
const observedCancel = withAdminObserved('cancelScheduledPublish', { sport: 'golf', feature: 'practice_plans' }, cancelScheduledPublishImpl);
const observedMoveStart = withAdminObserved('movePracticeStart', { sport: 'golf', feature: 'practice_plans' }, movePracticeStartImpl);
const observedPlanTime = withAdminObserved('setPracticePlanTime', { sport: 'golf', feature: 'practice_plans' }, setPracticePlanTimeImpl);

export async function schedulePracticePublish(input: { planId: string; date: string; time: string }) {
  return observedSchedule(input);
}
export async function cancelScheduledPublish(input: { planId: string }) {
  return observedCancel(input);
}
export async function movePracticeStart(input: { planId: string; by: number; from: string; notify: boolean }) {
  return observedMoveStart(input);
}
export async function setPracticePlanTime(input: { planId: string; date: string; start: string; end: string | null } | { planId: string; clear: true }) {
  return observedPlanTime(input);
}
