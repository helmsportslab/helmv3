import { readPlanWindows } from '@/lib/golf/practice-plan-time';
import 'server-only';
import { createClient } from '@/lib/supabase/server';
import { parseVersionBody } from '@/lib/coachhelm/v3/practice-plan/model';
import { practiceTables } from '@/lib/golf/practice-db';
import { isPracticeMissing } from '@/lib/golf/practice-errors';
import { readGolfPlayerProfiles } from '@/lib/golf/player-profiles';
import { isPracticeDayOver, ownWorkRollUp } from '@/lib/golf/practice-followup';
import { chLogServer } from '../lib/track-server';
import { loadTeamZone } from './season';

/**
 * Practice follow-up reads (RULES F3). A player's reads never touch golf_practice_plan_versions (PR #2710: players read
 * plans only through golf_practice_plan_player_view / _live): their own lines and marks come from tables whose RLS answers
 * their own rows only. A read that fails leaves the part off,
 * logged; the plan page and Practice home never fail for it.
 */

export interface ChOwnWorkItem {
  blockId: string;
  line: string;
  done: boolean;
}

/** The player's own Own work lines on a plan's live version, each with whether they marked it done. null: none. 'failed': the read failed, and the page says so (PRAC-C48). */
export async function loadOwnWork(planId: string, playerId: string): Promise<ChOwnWorkItem[] | null | 'failed'> {
  const sb = await createClient();
  const db = practiceTables(sb);
  // RLS: a player reads only their own lines, and only in a live version.
  const [lines, marks] = await Promise.all([
    db.from('golf_practice_plan_lines').select('block_id, line, version').eq('plan_id', planId).eq('player_id', playerId),
    db.from('golf_practice_plan_line_done').select('block_id').eq('plan_id', planId).eq('player_id', playerId),
  ]);
  if (lines.error || marks.error) {
    const e = lines.error ?? marks.error!;
    if (isPracticeMissing(e.code)) return null;
    chLogServer('practice.ownwork', 'own work', e, 'practice_plans');
    return 'failed';
  }
  const rows = (lines.data ?? []) as Array<{ block_id: string; line: string; version: number }>;
  if (!rows.length) return null;
  const live = Math.max(...rows.map((r) => r.version));
  const done = new Set(((marks.data ?? []) as Array<{ block_id: string }>).map((m) => m.block_id));
  return rows.filter((r) => r.version === live).map((r) => ({ blockId: r.block_id, line: r.line, done: done.has(r.block_id) }));
}

export interface ChPlanFollowUp {
  planId: string;
  ownWork: { done: number; of: number; notDone: Array<{ name: string; done: number; of: number; overdue: boolean }> } | null;
  /** The own work read failed (a missing table is not this): `ownWork` is unknown, not none (PRAC-C48). */
  ownWorkError?: boolean;
}

/** A coach's follow-up on a published plan: who has done their own work. null when not published. 'failed': the read failed, and the page says so (PRAC-C48). */
export async function loadPlanFollowUp(planId: string): Promise<ChPlanFollowUp | null | 'failed'> {
  const sb = await createClient();
  const db = practiceTables(sb);
  const { data, error } = await db.from('golf_practice_plans').select('id, team_id, kind, status, event_id, published_version').eq('id', planId).maybeSingle();
  if (error) {
    if (isPracticeMissing(error.code)) return null;
    chLogServer('practice.followup', 'plan', error, 'practice_plans');
    return 'failed';
  }
  const plan = data as { id: string; team_id: string; kind: string; status: string; event_id: string | null; published_version: number | null } | null;
  if (!plan || plan.kind !== 'event' || plan.status !== 'published' || plan.published_version == null || !plan.event_id) return null;
  const [event, version, lines, marks, profiles, zone, windows] = await Promise.all([
    sb.from('golf_events').select('start_time').eq('id', plan.event_id).maybeSingle(),
    db.from('golf_practice_plan_versions').select('body').eq('plan_id', plan.id).eq('version', plan.published_version).maybeSingle(),
    db.from('golf_practice_plan_lines').select('player_id, block_id').eq('plan_id', plan.id).eq('version', plan.published_version),
    db.from('golf_practice_plan_line_done').select('player_id, block_id').eq('plan_id', plan.id),
    readGolfPlayerProfiles(sb, { teamIds: [plan.team_id] }),
    loadTeamZone(sb, plan.team_id, 'practice.followup'),
    readPlanWindows(sb, [plan.event_id]),
  ]);
  if (event.error || version.error || profiles.error) {
    chLogServer('practice.followup', 'context', event.error ?? version.error ?? profiles.error ?? { message: 'context failed' }, 'practice_plans');
    return 'failed';
  }
  const names = new Map(profiles.data.map((p) => [p.id, [p.first_name, p.last_name].filter(Boolean).join(' ') || 'A player']));
  const name = (id: string) => names.get(id) ?? 'A player';
  const live = parseVersionBody((version.data as { body: unknown } | null)?.body);
  // O-2: the plan's own start when it has one.
  const start = windows.byEvent.get(plan.event_id)?.start ?? (event.data as { start_time: string } | null)?.start_time;
  // Own work: unread lines or marks leave the roll-up off rather than say "0 of 8".
  let ownWork: ChPlanFollowUp['ownWork'] = null;
  let ownWorkError = false;
  if (lines.error || marks.error) {
    const e = lines.error ?? marks.error!;
    ownWorkError = !isPracticeMissing(e.code);
    if (ownWorkError) chLogServer('practice.followup', 'own work', e, 'practice_plans');
  } else {
    // Only lines on an Own work block the live version still has count (migration review 2 Dec): "x of y done" never counts a
    // line, or a mark, on a block the coach has since removed.
    const liveOwn = new Set((live?.variants.main.blocks ?? []).filter((b) => b.kind === 'own').map((b) => b.id));
    const liveLines = ((lines.data ?? []) as Array<{ player_id: string; block_id: string }>).filter((l) => liveOwn.has(l.block_id));
    const r = ownWorkRollUp(liveLines, (marks.data ?? []) as Array<{ player_id: string; block_id: string }>, start ? isPracticeDayOver(new Date(start), zone) : false);
    if (r.of > 0) ownWork = { done: r.done, of: r.of, notDone: r.notDone.map((p) => ({ name: name(p.playerId), done: p.done, of: p.of, overdue: p.state === 'overdue' })) };
  }
  return {
    planId: plan.id,
    ownWork,
    ...(ownWorkError ? { ownWorkError: true } : {}),
  };
}
