'use server';

import { after } from 'next/server';
import { revalidatePath } from 'next/cache';
import { createClient } from '@/lib/supabase/server';
import { withAdminObserved } from '@/lib/admin/observed-action';
import { parsePlanBody, parseVersionBody, restoreLiveBody, toSaveBody, type PlanBodyV2 } from '@/lib/coachhelm/v3/practice-plan/model';
import { freezeDrills, layoutDrillRefs, sameDrills, type LibDrillFreezeRow, type TeamDrillFreezeRow } from '@/lib/coachhelm/v3/practice-plan/lifecycle';
import { practiceRpc, practiceTables } from '@/lib/golf/practice-db';
import { fanOutPracticePlan } from '@/lib/golf/practice-fanout';
import { isPracticeMissing, practiceErrorOf } from '@/lib/golf/practice-errors';
import { runPracticePublish, type PublishInput } from '@/lib/golf/practice-publish-core';
import { withActiveRoster } from '@/lib/golf/practice-roster';
import { logServerError } from '@/lib/server-error-logger';
import type { PracticeResult } from './practice-plans';

interface Recipient {
  user_id: string;
  role?: string;
}

/**
 * `notify: 'defer'` is the Undo path: the fan-out waits for the caller (the 8 second hold) and Undo's take down tells nobody. Republish with only wording changes sends nothing.
 * The publish itself is `runPracticePublish`, shared with the scheduled publish cron (RULES F6), so both publish the same way.
 */
async function publishPracticePlanImpl(input: PublishInput): Promise<PracticeResult<{ version: number; recipients: number; documentId: string | null; firstPublish: boolean }>> {
  const sb = await createClient();
  const r = await runPracticePublish(sb, input, (args) => practiceRpc(sb, 'golf_practice_plan_publish', args));
  if (!r.success) return { success: false, error: r.error, code: r.code, ...(r.stale ? { stale: true } : {}), ...(r.unavailable ? { unavailable: true } : {}) };
  return { success: true, version: r.version, recipients: r.recipients, documentId: r.documentId, firstPublish: r.firstPublish };
}

async function takeDownPracticePlanImpl(input: { planId: string; expectedVersion: number; notify: boolean; title?: string; body?: string }): Promise<PracticeResult<object>> {
  const sb = await createClient();
  const { data, error } = await practiceRpc(sb, 'golf_practice_plan_take_down', { p_plan_id: input.planId, p_expected_version: input.expectedVersion });
  if (error) {
    const m = practiceErrorOf(error.message);
    return { success: false, error: m.token ? m.message : 'Couldn’t take the plan down. Players can still see it.', code: 'CH-17004', stale: m.token === 'practice_plan_stale', unavailable: isPracticeMissing(error.code) };
  }
  const row = (Array.isArray(data) ? data[0] : data) as { plan_version: number; recipients: Recipient[] | null } | null;
  // RULES F6: a plan taken down has no scheduled publish, or the cron would put it back up and tell its players again. The trigger
  // clears it in the take-down's own write (20261201100000); this clears it here too. Before that migration there is nothing to clear.
  const unscheduled = await practiceRpc(sb, 'golf_practice_plan_set_publish_at', { p_plan_id: input.planId, p_publish_at: null });
  if (unscheduled.error && !isPracticeMissing(unscheduled.error.code)) await logServerError(`take down: clearing the schedule failed: ${unscheduled.error.message}`, { action: 'practice.takeDown', featureArea: 'practice_plans' }, 'warning');
  // Undo inside the window passes notify false: nobody was told, so nobody hears.
  if (input.notify && row?.recipients?.length) {
    const notices = [{ userIds: row.recipients.map((r) => r.user_id), title: input.title ?? 'A practice plan was taken down', body: input.body ?? 'It’s no longer on your Practice page.' }];
    after(() => fanOutPracticePlan(input.planId, row.plan_version, 'taken_down', notices));
  }
  // Clubhouse addresses: the old Fairway ones only redirect now (GAP-R-14).
  revalidatePath('/golf/dashboard/team-hub');
  return { success: true };
}

/**
 * RULES R13, Discard edits: a published plan's draft goes back to what players have. The live version's body (with its Own work
 * lines put back) and title are saved over the draft, then published again telling nobody: an unchanged republish is what clears
 * "Edits not published" (the save keeps that flag once set), and its What changed is empty, so no player hears anything.
 * A republish also freezes each drill as the bank has it now (migration 010600), so when a drill changed since the publish it is
 * not republished (Codex review of PR #2714): the draft is still set back, players keep what they have, and `note` says why the
 * plan still reads as edited.
 */
async function discardPracticePlanEditsImpl(input: { planId: string; expectedVersion: number }): Promise<PracticeResult<{ version: number; note?: string }>> {
  const sb = await createClient();
  const db = practiceTables(sb);
  const FAILED = 'Couldn’t discard your edits. The plan is as it was.';
  const { data: plan, error: planError } = await db.from('golf_practice_plans').select('id, team_id, status, published_version, body, step, active_variant').eq('id', input.planId).maybeSingle();
  if (planError) return { success: false, error: FAILED, code: 'CH-17003', unavailable: isPracticeMissing(planError.code) };
  const row = plan as { id: string; team_id: string; status: string; published_version: number | null; body: unknown; step: string | null; active_variant?: string | null } | null;
  if (!row) return { success: false, error: 'That plan is gone.', code: 'CH-17003' };
  if (row.status !== 'published' || row.published_version == null) return { success: false, error: 'This plan isn’t published, so there are no edits to discard.', code: 'CH-17003' };
  const draft = parsePlanBody(row.body);
  const [{ data: version, error: versionError }, { data: lines, error: linesError }] = await Promise.all([
    db.from('golf_practice_plan_versions').select('title, body').eq('plan_id', row.id).eq('version', row.published_version).maybeSingle(),
    db.from('golf_practice_plan_lines').select('block_id, player_id, line').eq('plan_id', row.id).eq('version', row.published_version),
  ]);
  // Without the live version, or its Own work lines, a discard would save a body players don't have: nothing is written.
  if (versionError || linesError) return { success: false, error: FAILED, code: 'CH-17003' };
  const live = version ? parseVersionBody((version as { body: unknown }).body) : null;
  if (!draft || !live) return { success: false, error: FAILED, code: 'CH-17201' };
  // Read before anything is written: a bank that can't be read can't show the republish would leave the drills as players have them.
  const drillsMoved = await drillsChangedSincePublish(sb, row.team_id, live, (version as { body: unknown }).body);
  if (drillsMoved === null) return { success: false, error: FAILED, code: 'CH-17003' };
  // A player who left since the publish would make the save refuse the whole body: they come out, as on every save.
  const body = await withActiveRoster(sb, { planId: row.id }, restoreLiveBody(draft, live, (lines ?? []) as Array<{ block_id: string; player_id: string; line: string }>, row.active_variant === 'rain' ? 'rain' : 'main'), 'practice.discardEdits');
  const saved = await practiceRpc(sb, 'golf_practice_plan_save', { p_event_id: null, p_plan_id: row.id, p_expected_version: input.expectedVersion, p_title: (version as { title: string }).title, p_step: row.step ?? 'blocks', p_body: toSaveBody(body) });
  if (saved.error) {
    const m = practiceErrorOf(saved.error.message);
    return { success: false, error: m.token === 'practice_plan_stale' ? m.message : FAILED, code: 'CH-17003', stale: m.token === 'practice_plan_stale' };
  }
  const savedRow = (Array.isArray(saved.data) ? saved.data[0] : saved.data) as { plan_version: number } | null;
  if (!savedRow) return { success: false, error: FAILED, code: 'CH-17003' };
  if (drillsMoved) {
    // No publish, so the trigger that clears a scheduled publish when published_version moves (20261201100000) doesn't run: the
    // schedule is cleared here, or the cron would publish the updated drills later. Before that migration there is nothing to clear.
    const unscheduled = await practiceRpc(sb, 'golf_practice_plan_set_publish_at', { p_plan_id: row.id, p_publish_at: null });
    if (unscheduled.error && !isPracticeMissing(unscheduled.error.code)) await logServerError(`discard edits: clearing the schedule failed: ${unscheduled.error.message}`, { action: 'practice.discardEdits', featureArea: 'practice_plans' }, 'warning');
    revalidatePath('/golf/dashboard/practice');
    return { success: true, version: row.published_version, note: DRILLS_MOVED_NOTE };
  }
  const published = await practiceRpc(sb, 'golf_practice_plan_publish', { p_plan_id: row.id, p_expected_version: savedRow.plan_version, p_changes: [], p_notified: false });
  if (published.error) return { success: false, error: 'Your edits were set back, but the plan still shows as edited. Publish to finish.', code: 'CH-17003' };
  const pubRow = (Array.isArray(published.data) ? published.data[0] : published.data) as { published_version: number } | null;
  revalidatePath('/golf/dashboard/practice');
  return { success: true, version: pubRow?.published_version ?? savedRow.plan_version };
}

const DRILLS_MOVED_NOTE = 'Edits discarded. A drill in this plan changed in your library since you published, so the plan still shows Edits not published. Players keep the drill as they have it until you publish again.';

/**
 * Whether a publish now would freeze other drill cards than the live version did; null when the bank can't be read. The rows are
 * read as the publish reads them (a team drill of the plan's team, archived or not; a library drill), for the drills the live layout
 * names. A version written before the freeze has no `drills`: its players read the bank already, so republishing changes nothing.
 */
async function drillsChangedSincePublish(sb: Awaited<ReturnType<typeof createClient>>, teamId: string, live: PlanBodyV2, versionBody: unknown): Promise<boolean | null> {
  const frozen = versionBody && typeof versionBody === 'object' ? (versionBody as { drills?: unknown }).drills : undefined;
  if (!frozen || typeof frozen !== 'object' || Array.isArray(frozen)) return false;
  const refs = layoutDrillRefs(live.variants.main);
  const teamIds = [...new Set(refs.filter((r) => r.src === 'team').map((r) => r.id))];
  const libIds = [...new Set(refs.filter((r) => r.src === 'lib').map((r) => r.id))];
  const none = { data: [], error: null };
  const [team, lib] = await Promise.all([
    // chunk-audit-bounded: drills referenced by one practice plan
    teamIds.length ? practiceTables(sb).from('golf_team_drills').select('id, name, area, kind, minutes, players, equipment, setup, goal, scoring, levels, tags, media_url, diagram, score_format').eq('team_id', teamId).in('id', teamIds) : Promise.resolve(none),
    // chunk-audit-bounded: drills referenced by one practice plan
    libIds.length ? practiceTables(sb).from('golf_drills').select('id, title, category, duration_min, description, tags, video_url').in('id', libIds) : Promise.resolve(none),
  ]);
  if (team.error || lib.error) {
    await logServerError(`discard edits: reading the drills failed: ${(team.error ?? lib.error)?.message}`, { action: 'practice.discardEdits', featureArea: 'practice_plans' }, 'warning');
    return null;
  }
  // A version from before scoring was frozen has no `scoreFormat` on its cards, and is still scored by the bank.
  const cards = frozen as Record<string, { scoreFormat?: unknown } | undefined>;
  const rows = ((team.data ?? []) as TeamDrillFreezeRow[]).map(({ score_format, ...row }) => ('scoreFormat' in (cards[`team:${row.id}`] ?? {}) ? { ...row, score_format: score_format ?? null } : row));
  return !sameDrills(frozen, freezeDrills(rows, (lib.data ?? []) as LibDrillFreezeRow[]));
}

const observedPublish = withAdminObserved('publishPracticePlan', { sport: 'golf', feature: 'practice_plans' }, publishPracticePlanImpl);
const observedTakeDown = withAdminObserved('takeDownPracticePlan', { sport: 'golf', feature: 'practice_plans' }, takeDownPracticePlanImpl);

export async function publishPracticePlan(input: Parameters<typeof publishPracticePlanImpl>[0]) {
  return observedPublish(input);
}
const observedDiscard = withAdminObserved('discardPracticePlanEdits', { sport: 'golf', feature: 'practice_plans' }, discardPracticePlanEditsImpl);
export async function discardPracticePlanEdits(input: { planId: string; expectedVersion: number }) {
  return observedDiscard(input);
}
export async function takeDownPracticePlan(input: Parameters<typeof takeDownPracticePlanImpl>[0]) {
  return observedTakeDown(input);
}
