'use server';

import { after } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { withAdminObserved } from '@/lib/admin/observed-action';
import { logServerError } from '@/lib/server-error-logger';
import { describeError } from '@/lib/utils/describe-error';
import { parsePlanBody, validatePlan, type PlanBodyV2 } from '@/lib/coachhelm/v3/practice-plan/model';
import { practiceTables } from '@/lib/golf/practice-db';
import { isUuid } from '@/lib/utils/uuid';
import { createGolfEvent, deleteGolfEvent, updateGolfEvent, type GolfEventInput } from './calendar-events';
import { savePracticePlan } from './practice-plans';

/**
 * New plan's one write (RULES R2, owner 1 Dec 2026): the practice and its plan are made together, or nothing is made.
 *
 * On a practice already on the calendar (`on.eventId`) it saves the plan, and when the coach chose to (R4) moves the practice's end
 * to fit the plan through the calendar's own update, which tells its attendees.
 *
 * An all-day practice has no times to plan against, and the database refuses its plan. With `on.times` they are saved first, through
 * the calendar's own update, then the plan (PRAC-C2). Times another coach set meanwhile are never replaced: the sheet says so instead.
 *
 * A new practice (`on.practice`) is made in this order:
 *   1. The request id, which the sheet keeps for one set of contents, is looked up first. Found, it is a repeat of a create whose
 *      reply was lost: its plan is the answer and nothing is made or removed. An event found with no plan is planned now (a
 *      rollback that did not land); nothing this call did not make is ever deleted.
 *   2. The event is made through the Calendar's create, with nobody on it yet: a practice with attendance rows cannot be removed
 *      (`deleteGolfEvent` refuses a hard delete then), and the rollback below must be able to remove it.
 *   3. The plan is saved on it. When that fails the event is removed again (a hard delete, which an event with no attendance allows),
 *      and the failure is the answer. A removal that fails is logged as an error with the event's id.
 *   4. Only then is the roster put on it (the attendance rows, as the Calendar's editor starts a practice). It asks no replies, so
 *      nobody is notified. A failure there leaves the practice and plan made and says the invitations didn't go out.
 */
interface OnTheDay {
  startDate: string;
  startTime: string;
  endTime: string;
  /** Minutes the team's zone is behind UTC on that day. */
  timezoneOffset?: number;
}
type CreateOn = { eventId: string; extend?: OnTheDay; times?: OnTheDay } | { practice: GolfEventInput; requestId: string };
type CreateResult = { success: true; planId: string; eventId: string; invitationsError?: string; extendError?: string } | { success: false; error: string; code?: string; stale?: boolean; unavailable?: boolean };

const NOT_MADE = 'That didn’t go through. Nothing was made. Try again.';
const atMs = (t: OnTheDay, clock: string) => Date.parse(`${t.startDate}T${clock}:00Z`) + (t.timezoneOffset ?? 0) * 60_000;

/** Puts the coach's times on an all-day practice. Null when they are on it, else why not. */
async function giveTimes(eventId: string, times: OnTheDay): Promise<string | null> {
  const sb = await createClient();
  const { data: row, error } = await sb.from('golf_events').select('id, all_day, start_time, end_time, updated_at').eq('id', eventId).maybeSingle();
  if (error || !row) {
    if (error) await logServerError(`createPracticePlan: practice read failed: ${error.message}`, { action: 'practice.create.times', featureArea: 'practice_plans', errorCode: 'CH-17001', extra: { eventId } }, 'warning');
    return error ? NOT_MADE : 'That practice isn’t on the calendar any more.';
  }
  if (!row.all_day) {
    // A repeat of a create whose plan failed finds its own times here, and goes on to the plan.
    const same = Date.parse(row.start_time) === atMs(times, times.startTime) && !!row.end_time && Date.parse(row.end_time) === atMs(times, times.endTime);
    return same ? null : 'This practice has other times on the calendar now. Close this and open it again to see them.';
  }
  const saved = await updateGolfEvent(eventId, { ...times, allDay: false, ...(row.updated_at ? { expectedUpdatedAt: row.updated_at } : {}) }).catch((err: unknown) => ({ success: false as const, error: describeError(err), code: undefined }));
  if (saved.success) return null;
  await logServerError(`createPracticePlan: the practice's times were not saved: ${saved.error}`, { action: 'practice.create.times', featureArea: 'practice_plans', errorCode: 'CH-17001', extra: { eventId } }, 'warning');
  return saved.code === 'stale' || saved.code === 'gone' ? saved.error : 'The practice’s times didn’t save, so no plan was made. Try again.';
}

async function createPracticePlanImpl(input: { on: CreateOn; title: string; body: PlanBodyV2; roster: string[] }): Promise<CreateResult> {
  // The body is checked before anything is written: a plan that can't be saved puts no practice on the calendar.
  const body = parsePlanBody(input.body);
  if (!body) return { success: false, error: 'That plan couldn’t be saved.', code: 'CH-17001' };
  const limit = validatePlan(body).errors.find((e) => e.code === 'CH-17109');
  if (limit) return { success: false, error: limit.message, code: limit.code };
  const title = input.title.trim().slice(0, 80) || 'Practice';
  const save = (eventId: string) => savePracticePlan({ eventId, expectedVersion: null, title, step: 'blocks', body });

  if ('eventId' in input.on) {
    const { eventId, extend, times } = input.on;
    const refused = times ? await giveTimes(eventId, times) : null;
    if (refused) return { success: false, error: refused };
    const res = await save(eventId);
    if (!res.success) return times && !res.stale ? { ...res, error: `The practice has its times now, but the plan wasn’t made. ${res.error}` } : res;
    if (!extend) return { success: true, planId: res.planId, eventId };
    const moved = await updateGolfEvent(eventId, extend).catch((err: unknown) => ({ success: false as const, error: describeError(err) }));
    if (!moved.success) {
      await logServerError(`createPracticePlan: plan saved, practice not extended: ${'error' in moved ? moved.error : ''}`, { action: 'practice.create.extend', featureArea: 'practice_plans', errorCode: 'CH-17001', extra: { eventId } }, 'warning');
      return { success: true, planId: res.planId, eventId, extendError: 'The plan is made, but the practice still ends at its old time.' };
    }
    return { success: true, planId: res.planId, eventId };
  }

  const { practice, requestId } = input.on;
  if (!isUuid(requestId)) return { success: false, error: NOT_MADE };
  const sb = await createClient();
  const planOn = async (eventId: string) => ((await practiceTables(sb).from('golf_practice_plans').select('id').eq('event_id', eventId).maybeSingle()).data as { id?: string } | null)?.id ?? null;
  const prior = await sb.from('golf_events').select('id').eq('id', requestId).maybeSingle();
  if (prior.error) {
    await logServerError(`createPracticePlan: request lookup failed: ${prior.error.message}`, { action: 'practice.create', featureArea: 'practice_plans', errorCode: 'CH-17001' }, 'warning');
    return { success: false, error: NOT_MADE };
  }
  if (prior.data) {
    const found = await planOn(requestId);
    if (found) return { success: true, planId: found, eventId: requestId };
    const res = await save(requestId);
    return res.success ? { success: true, planId: res.planId, eventId: requestId } : res;
  }

  const { attendeeIds: _nobodyYet, ...bare } = practice;
  const made = await createGolfEvent({ ...bare, requiresRsvp: false, requestId });
  if (!made.success) return { success: false, error: made.error ?? NOT_MADE };
  const eventId = made.data.eventId;

  const res = await save(eventId).catch((err: unknown) => ({ success: false as const, error: 'That plan couldn’t be saved.', code: 'CH-17001', thrown: err }));
  if (!res.success) {
    // A twin of this request (the same request id, sent again while this one ran) may have planned the practice: then it is theirs, and kept.
    const twin = await planOn(eventId).catch(() => null);
    if (twin) return { success: true, planId: twin, eventId };
    const undone = await deleteGolfEvent(eventId, { hard: true }).catch((err: unknown) => ({ success: false, error: describeError(err) }));
    if (!undone.success) {
      await logServerError(`createPracticePlan: the plan failed and its new practice ${eventId} could not be removed: ${undone.error ?? ''}`, { action: 'practice.create.rollback', featureArea: 'practice_plans', errorCode: 'CH-17001', extra: { eventId } }, 'error');
    }
    const { thrown: _t, ...answer } = res as typeof res & { thrown?: unknown };
    return answer;
  }

  let invitationsError: string | undefined;
  const roster = input.roster.filter(Boolean).slice(0, 60);
  if (roster.length) {
    try {
      const { sendEventInvitations } = await import('@/lib/calendar/rsvp');
      await sendEventInvitations(eventId, roster, sb, { deferNotices: (task) => after(task) });
    } catch (err) {
      invitationsError = 'The practice and plan are made, but the team isn’t on the practice yet.';
      await logServerError(`createPracticePlan: invitations failed for ${eventId}: ${describeError(err)}`, { action: 'practice.create.invitations', featureArea: 'practice_plans', extra: { eventId } }, 'warning');
    }
  }
  return { success: true, planId: res.planId, eventId, ...(invitationsError ? { invitationsError } : {}) };
}

const observedCreate = withAdminObserved('createPracticePlan', { sport: 'golf', feature: 'practice_plans', demoSafe: true }, createPracticePlanImpl);
export async function createPracticePlan(input: Parameters<typeof createPracticePlanImpl>[0]) {
  return observedCreate(input);
}
