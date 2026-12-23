'use server';

import { after } from 'next/server';
import { revalidatePath } from 'next/cache';
import { createClient } from '@/lib/supabase/server';
import { withAdminObserved } from '@/lib/admin/observed-action';
import { logServerError } from '@/lib/server-error-logger';
import { getValidTimezone } from '@/lib/calendar/timezone';
import { parseVersionBody, totalMinutes, withOwnLines } from '@/lib/coachhelm/v3/practice-plan/model';
import { keptAtOnServerClock, notWriterWords } from '@/lib/golf/kept-clock';
import { practiceRpc, practiceTables } from '@/lib/golf/practice-db';
import { isPracticeMissing, practiceErrorOf } from '@/lib/golf/practice-errors';
import { fanOutPracticePlan } from '@/lib/golf/practice-fanout';
import { buildMakeupBody, dueWords, localDay, makeupTitle } from '@/lib/golf/practice-followup';
import type { PracticeResult } from './practice-plans';

/**
 * Practice follow-up (RULES F3, F4): a player marks own work done, a coach makes a make-up for a player who missed a
 * practice, and the player marks it done. Every action checks who is signed in and that the plan is on their team before
 * the database function, which checks again (golf_practice_line_done_set, golf_practice_makeup_*).
 */

const DONE_FAILED = 'Couldn’t mark it done. Try again.';
const MAKEUP_FAILED = 'Couldn’t create the make-up. Nothing was sent.';
const MAKEUP_DONE_FAILED = 'Couldn’t mark the make-up done. Try again.';
const HOME = '/golf/dashboard/practice';

async function signedIn(sb: Awaited<ReturnType<typeof createClient>>): Promise<string | null> {
  const { data, error } = await sb.auth.getUser();
  if (error) return null;
  return data.user?.id ?? null;
}

/**
 * A tick names who marked it: it is saved only while that person is signed in, so it never lands as someone else's, and a
 * kept one stays on the phone for them (`notWriter`). `retry`: the failure may pass, so the phone tries again later.
 */
type TickResult<T> = PracticeResult<T> & { notWriter?: true; retry?: true };
const notWriter = (userId: string | null) => ({ success: false, error: notWriterWords(userId), code: 'CH-17010', notWriter: true }) as const;

/** A tick, and for one kept on a phone when it was kept (`keptAt`) and the phone's clock as it sends (`sentAt`). */
interface Tick {
  planId: string;
  done: boolean;
  writerId?: string;
  keptAt?: number;
  sentAt?: number;
}
const whole = (t: Tick) => [t.keptAt, t.sentAt].every((n) => n === undefined || Number.isFinite(n));
const DONE_SINCE = { success: false, error: 'This was marked done since, so it stays done.', code: 'CH-17010' } as const;

/**
 * A kept "not done" that is older than the done mark now saved writes nothing, or a tap from last week would take off
 * yesterday's work. Only that way round can be told: a mark that was taken off leaves no time behind, so a kept "done"
 * goes as it is. Times are compared on the server's clock.
 */
const doneSince = (t: Tick, doneAt: string | null | undefined): boolean => {
  const at = doneAt ? Date.parse(doneAt) : Number.NaN;
  return t.keptAt !== undefined && Number.isFinite(at) && at > keptAtOnServerClock(t.keptAt, t.sentAt, Date.now());
};

/** The signed-in player's own player id; null: not a player; undefined: the read failed. */
async function ownPlayerId(sb: Awaited<ReturnType<typeof createClient>>, userId: string): Promise<string | null | undefined> {
  const { data, error } = await sb.from('golf_players').select('id').eq('user_id', userId).limit(1).maybeSingle();
  if (error) {
    await logServerError(`practice own player: ${error.message}`, { action: 'practice.ownWorkDone', errorCode: 'CH-17010' }, 'warning');
    return undefined;
  }
  return (data as { id: string } | null)?.id ?? null;
}

async function setOwnWorkDoneImpl(input: Tick & { blockId: string }): Promise<TickResult<{ doneAt: string | null }>> {
  const sb = await createClient();
  const userId = await signedIn(sb);
  if (input.writerId !== undefined && input.writerId !== userId) return notWriter(userId);
  if (!userId) return { success: false, error: 'Sign in to mark your work.', code: 'CH-17010' };
  if (!whole(input)) return { success: false, error: DONE_FAILED, code: 'CH-17010' };
  const playerId = await ownPlayerId(sb, userId);
  if (playerId === undefined) return { success: false, error: DONE_FAILED, code: 'CH-17010', retry: true };
  if (!playerId) return { success: false, error: DONE_FAILED, code: 'CH-17010' };
  // The player's own line on this plan: RLS answers only their own lines, in the live version, on their team.
  const { data: line, error: lineError } = await practiceTables(sb).from('golf_practice_plan_lines').select('block_id').eq('plan_id', input.planId).eq('player_id', playerId).eq('block_id', input.blockId).limit(1).maybeSingle();
  if (lineError) return { success: false, error: DONE_FAILED, code: 'CH-17010', unavailable: isPracticeMissing(lineError.code), retry: true };
  if (!line) return { success: false, error: 'That isn’t on your plan any more.', code: 'CH-17010' };
  if (!input.done && input.keptAt !== undefined) {
    const { data: mark, error: markError } = await practiceTables(sb).from('golf_practice_plan_line_done').select('done_at').eq('plan_id', input.planId).eq('player_id', playerId).eq('block_id', input.blockId).maybeSingle();
    if (markError) return { success: false, error: DONE_FAILED, code: 'CH-17010', unavailable: isPracticeMissing(markError.code), retry: true };
    if (doneSince(input, (mark as { done_at: string | null } | null)?.done_at)) return DONE_SINCE;
  }
  const { data, error } = await practiceRpc(sb, 'golf_practice_line_done_set', { p_plan_id: input.planId, p_block_id: input.blockId, p_done: input.done });
  if (error) {
    if (!isPracticeMissing(error.code)) await logServerError(`practice own work done: ${error.message}`, { action: 'practice.ownWorkDone', errorCode: 'CH-17010' }, 'warning');
    return { success: false, error: DONE_FAILED, code: 'CH-17010', unavailable: isPracticeMissing(error.code), ...(practiceErrorOf(error.message).token ? {} : { retry: true as const }) };
  }
  return { success: true, doneAt: typeof data === 'string' ? data : null };
}

async function teamZone(sb: Awaited<ReturnType<typeof createClient>>, teamId: string): Promise<string> {
  const { data, error } = await sb.from('golf_team_settings').select('timezone').eq('team_id', teamId).maybeSingle();
  if (error) await logServerError(`practice make-up zone: ${error.message}`, { action: 'practice.makeup', errorCode: 'CH-17009' }, 'warning');
  return getValidTimezone((data as { timezone?: string | null } | null)?.timezone ?? null);
}

const ymd = /^\d{4}-\d{2}-\d{2}$/;

async function createMakeupImpl(input: { sourcePlanId: string; playerId: string; dueOn: string }): Promise<PracticeResult<{ planId: string }>> {
  const sb = await createClient();
  const db = practiceTables(sb);
  const userId = await signedIn(sb);
  if (!userId) return { success: false, error: 'Sign in to make a make-up.', code: 'CH-17009' };
  if (!ymd.test(input.dueOn)) return { success: false, error: 'Pick a due date.', code: 'CH-17009' };
  // golf_practice_plans answers coaches of the plan's team only: a row here is the team check.
  const { data: plan, error: planError } = await db.from('golf_practice_plans').select('id, team_id, kind, status, title, published_version').eq('id', input.sourcePlanId).maybeSingle();
  if (planError) return { success: false, error: MAKEUP_FAILED, code: 'CH-17009', unavailable: isPracticeMissing(planError.code) };
  const src = plan as { id: string; team_id: string; kind: string; status: string; title: string; published_version: number | null } | null;
  if (!src) return { success: false, error: 'You can’t make a make-up from this plan.', code: 'CH-17001' };
  if (src.kind !== 'event' || src.status !== 'published' || src.published_version == null) return { success: false, error: 'Publish the plan first.', code: 'CH-17009' };
  const zone = await teamZone(sb, src.team_id);
  const today = localDay(Date.now(), zone);
  const last = localDay(Date.now() + 60 * 86_400_000, zone);
  if (input.dueOn < today || input.dueOn > last) return { success: false, error: 'Pick a due date from today to 60 days out.', code: 'CH-17009' };

  // What players have (the live version), with this player's own Own work line put back.
  const [{ data: version, error: versionError }, { data: lines, error: linesError }] = await Promise.all([
    db.from('golf_practice_plan_versions').select('body').eq('plan_id', src.id).eq('version', src.published_version).maybeSingle(),
    db.from('golf_practice_plan_lines').select('block_id, line').eq('plan_id', src.id).eq('version', src.published_version).eq('player_id', input.playerId),
  ]);
  if (versionError || linesError) return { success: false, error: MAKEUP_FAILED, code: 'CH-17009' };
  const live = parseVersionBody((version as { body: unknown } | null)?.body);
  if (!live) return { success: false, error: MAKEUP_FAILED, code: 'CH-17009' };
  if (!live.players.includes(input.playerId)) return { success: false, error: 'That player isn’t on this plan.', code: 'CH-17001' };
  const body = buildMakeupBody(withOwnLines(live, input.playerId, (lines ?? []) as Array<{ block_id: string; line: string }>), input.playerId);
  if (!body) return { success: false, error: 'This plan has nothing for that player to make up.', code: 'CH-17009' };
  const title = makeupTitle(src.title);

  const created = await practiceRpc(sb, 'golf_practice_makeup_create', { p_source_plan_id: src.id, p_player_id: input.playerId, p_due_on: input.dueOn, p_title: title, p_body: body });
  if (created.error) {
    const m = practiceErrorOf(created.error.message);
    if (!m.token) await logServerError(`practice make-up create: ${created.error.message}`, { action: 'practice.makeup', errorCode: 'CH-17009' }, 'warning');
    return { success: false, error: m.token && m.token !== 'practice_makeup_due' ? m.message : MAKEUP_FAILED, code: m.token ? m.code : 'CH-17009', unavailable: isPracticeMissing(created.error.code) };
  }
  const makeupId = typeof created.data === 'string' ? created.data : null;
  if (!makeupId) return { success: false, error: MAKEUP_FAILED, code: 'CH-17009' };

  // Published like any plan: one player told. A new plan is at version 1.
  const published = await practiceRpc(sb, 'golf_practice_plan_publish', { p_plan_id: makeupId, p_expected_version: 1, p_changes: [], p_notified: true });
  const row = published.error ? null : ((Array.isArray(published.data) ? published.data[0] : published.data) as { published_version: number; recipients: Array<{ user_id: string }> | null } | null);
  if (!row) {
    // Never leave a draft make-up nobody was told about.
    const { error: dropError } = await db.from('golf_practice_plans').delete().eq('id', makeupId);
    await logServerError(`practice make-up publish: ${published.error?.message ?? 'no row'}${dropError ? `; cleanup: ${dropError.message}` : ''}`, { action: 'practice.makeup', errorCode: 'CH-17009' }, 'warning');
    return { success: false, error: MAKEUP_FAILED, code: 'CH-17009' };
  }
  const userIds = (row.recipients ?? []).map((r) => r.user_id);
  if (userIds.length) {
    const notice = { userIds, title: 'A make-up from your coach', body: `${title} · ${dueWords(input.dueOn, zone)} · ${totalMinutes(body.variants.main)} min` };
    after(() => fanOutPracticePlan(makeupId, row.published_version, 'published', [notice], { url: HOME }));
  }
  revalidatePath(`/golf/dashboard/practice/plan/${src.id}`);
  return { success: true, planId: makeupId };
}

/** When the player's own make-up was marked done; null: it isn't, or it isn't on their list; undefined: the read failed. */
async function makeupDoneAt(sb: Awaited<ReturnType<typeof createClient>>, userId: string, planId: string): Promise<string | null | undefined> {
  const playerId = await ownPlayerId(sb, userId);
  if (!playerId) return playerId;
  const { data: teams, error } = await sb.from('golf_team_members').select('team_id').eq('player_id', playerId).eq('status', 'active');
  if (error) return undefined;
  const lists = await Promise.all((teams ?? []).map((t) => practiceRpc(sb, 'golf_practice_my_makeups', { p_team: t.team_id })));
  if (lists.some((l) => l.error)) return undefined;
  const mine = lists.flatMap((l) => (l.data ?? []) as Array<{ plan_id: string; completed_at: string | null }>);
  return mine.find((m) => m.plan_id === planId)?.completed_at ?? null;
}

async function completeMakeupImpl(input: Tick): Promise<TickResult<{ completedAt: string | null }>> {
  const sb = await createClient();
  const userId = await signedIn(sb);
  if (input.writerId !== undefined && input.writerId !== userId) return notWriter(userId);
  if (!userId) return { success: false, error: 'Sign in to mark the make-up.', code: 'CH-17010' };
  if (!whole(input)) return { success: false, error: MAKEUP_DONE_FAILED, code: 'CH-17010' };
  if (!input.done && input.keptAt !== undefined) {
    const doneAt = await makeupDoneAt(sb, userId, input.planId);
    if (doneAt === undefined) return { success: false, error: MAKEUP_DONE_FAILED, code: 'CH-17010', retry: true };
    if (doneSince(input, doneAt)) return DONE_SINCE;
  }
  // The database function is the team check: the make-up's own player (an active member, the make-up published) or a coach of its team.
  const { data, error } = await practiceRpc(sb, 'golf_practice_makeup_complete', { p_plan_id: input.planId, p_done: input.done });
  if (error) {
    const m = practiceErrorOf(error.message);
    if (!m.token && !isPracticeMissing(error.code)) await logServerError(`practice make-up complete: ${error.message}`, { action: 'practice.makeupDone', errorCode: 'CH-17010' }, 'warning');
    return { success: false, error: m.token === 'practice_plan_forbidden' ? 'You can’t mark this make-up.' : MAKEUP_DONE_FAILED, code: 'CH-17010', unavailable: isPracticeMissing(error.code), ...(m.token ? {} : { retry: true as const }) };
  }
  revalidatePath(HOME);
  return { success: true, completedAt: typeof data === 'string' ? data : null };
}

const observedDone = withAdminObserved('setOwnWorkDone', { sport: 'golf', feature: 'practice_plans' }, setOwnWorkDoneImpl);
const observedCreate = withAdminObserved('createPracticeMakeup', { sport: 'golf', feature: 'practice_plans' }, createMakeupImpl);
const observedComplete = withAdminObserved('completePracticeMakeup', { sport: 'golf', feature: 'practice_plans' }, completeMakeupImpl);

export async function setOwnWorkDone(input: Tick & { blockId: string }) {
  return observedDone(input);
}
export async function createPracticeMakeup(input: { sourcePlanId: string; playerId: string; dueOn: string }) {
  return observedCreate(input);
}
export async function completePracticeMakeup(input: Tick) {
  return observedComplete(input);
}
