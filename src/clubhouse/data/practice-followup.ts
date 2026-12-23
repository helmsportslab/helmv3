import { readPlanWindows } from '@/lib/golf/practice-plan-time';
import 'server-only';
import { createClient } from '@/lib/supabase/server';
import { parseVersionBody } from '@/lib/coachhelm/v3/practice-plan/model';
import { practiceRpc, practiceTables } from '@/lib/golf/practice-db';
import { readPlayerLive } from '@/lib/golf/practice-player-read';
import { isPracticeMissing } from '@/lib/golf/practice-errors';
import { readGolfPlayerProfiles } from '@/lib/golf/player-profiles';
import { dueWords, isMakeupOverdue, isPracticeDayOver, localDay, ownWorkRollUp } from '@/lib/golf/practice-followup';
import { chLogServer } from '../lib/track-server';
import { loadTeamZone } from './season';

/**
 * Practice follow-up reads (RULES F3, F4). A player's reads never touch golf_practice_plan_versions (PR #2710: players read
 * plans only through golf_practice_plan_player_view / _live): their own lines and marks come from tables whose RLS answers
 * their own rows only, and a make-up's stops through golf_practice_plan_player_view. A read that fails leaves the part off,
 * logged; the plan page and Practice home never fail for it.
 */

type Sb = Awaited<ReturnType<typeof createClient>>;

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

export interface ChMakeupRow {
  id: string;
  name: string;
  due: string;
  state: 'done' | 'overdue' | 'open';
}
export interface ChPlanFollowUp {
  planId: string;
  ownWork: { done: number; of: number; notDone: Array<{ name: string; done: number; of: number; overdue: boolean }> } | null;
  /** The own work read failed (a missing table is not this): `ownWork` is unknown, not none (PRAC-C48). */
  ownWorkError?: boolean;
  makeups: ChMakeupRow[];
  /** The make-ups read failed (a missing table is not this): `makeups` is unknown, not none (CH-17216). */
  makeupsError?: boolean;
  /**
   * Who a make-up can go to: players marked absent from this practice first, then by name (practice-22). `sent`: one from this plan is
   * already theirs, so the sheet doesn't send a second.
   */
  players: Array<{ id: string; name: string; absent?: true; sent?: true }>;
  /** The due date's bounds, in the team's zone (the database refuses outside them). */
  today: string;
  lastDue: string;
}

/** A coach's follow-up on a published plan: who has done their own work, and the make-ups made from it. null when not published. 'failed': the read failed, and the page says so (PRAC-C48). */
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
  const [event, version, lines, marks, makeups, profiles, zone, windows, away] = await Promise.all([
    sb.from('golf_events').select('start_time').eq('id', plan.event_id).maybeSingle(),
    db.from('golf_practice_plan_versions').select('body').eq('plan_id', plan.id).eq('version', plan.published_version).maybeSingle(),
    db.from('golf_practice_plan_lines').select('player_id, block_id').eq('plan_id', plan.id).eq('version', plan.published_version),
    db.from('golf_practice_plan_line_done').select('player_id, block_id').eq('plan_id', plan.id),
    db.from('golf_practice_plans').select('id, for_player_id, due_on, completed_at').eq('source_plan_id', plan.id).eq('kind', 'makeup').eq('status', 'published').order('due_on', { ascending: true }).limit(60),
    readGolfPlayerProfiles(sb, { teamIds: [plan.team_id] }),
    loadTeamZone(sb, plan.team_id, 'practice.followup'),
    readPlanWindows(sb, [plan.event_id]),
    sb.from('golf_event_attendance').select('player_id').eq('event_id', plan.event_id).eq('attendance_status', 'no_show').limit(200),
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
  // A failed read is unknown, never "no make-ups" (CH-17216); missing Practice tables are the feature not there yet.
  const makeupsError = !!makeups.error && !isPracticeMissing(makeups.error.code);
  if (makeupsError) chLogServer('practice.followup', 'make-ups', makeups.error, 'practice_plans');
  const rows = makeups.error ? [] : ((makeups.data ?? []) as Array<{ id: string; for_player_id: string; due_on: string; completed_at: string | null }>);
  // Unread attendance only loses the order: the list is then by name, as before.
  if (away.error) chLogServer('practice.followup', 'absent players', away.error, 'practice_plans');
  const absent = new Set((away.error ? [] : (away.data ?? [])).map((a) => a.player_id));
  const sent = new Set(rows.map((m) => m.for_player_id));
  const now = Date.now();
  return {
    planId: plan.id,
    ownWork,
    ...(ownWorkError ? { ownWorkError: true } : {}),
    ...(makeupsError ? { makeupsError: true } : {}),
    makeups: rows.map((m) => ({ id: m.id, name: name(m.for_player_id), due: dueWords(m.due_on, zone, now), state: m.completed_at ? 'done' : isMakeupOverdue({ dueOn: m.due_on, completedAt: null }, zone, now) ? 'overdue' : 'open' })),
    players: (live?.players ?? []).map((id) => ({ id, name: name(id), ...(absent.has(id) ? { absent: true as const } : {}), ...(sent.has(id) ? { sent: true as const } : {}) }))
      .sort((a, b) => Number(!!b.absent) - Number(!!a.absent) || a.name.localeCompare(b.name)),
    today: localDay(now, zone),
    lastDue: localDay(now + 60 * 86_400_000, zone),
  };
}

export interface ChMyMakeup {
  id: string;
  title: string;
  due: string;
  overdue: boolean;
  done: boolean;
  minutes: number;
  /** What to do, from the player's own view of it; null when that read isn't there (the card still opens and marks done). */
  stops: Array<{ key: string; title: string; minutes: number; place: string; line: string }> | null;
}

/** What `golf_practice_my_makeups` answers at most (its LIMIT, 20261026010800): no more cards than that, each with its blocks read. */
const MAKEUPS_MAX = 20;

/**
 * The player's make-ups for Practice home: every open one, and done ones until their due day passes. Every open card gets its
 * blocks: the card is the make-up's only surface, so one without them (a fourth, when only three were read) left the player a
 * title and Mark done with nothing to do (Codex review, Dec 2026). null: the read failed, so the home says the make-ups didn't
 * load (CH-17215) rather than show none. Missing Practice tables are none.
 */
export async function loadMyMakeups(teamId: string, playerId: string): Promise<ChMyMakeup[] | null> {
  const sb = await createClient();
  const [{ data, error }, zone] = await Promise.all([practiceRpc(sb, 'golf_practice_my_makeups', { p_team: teamId }), loadTeamZone(sb, teamId, 'practice.makeups')]);
  if (error) {
    if (isPracticeMissing(error.code)) return [];
    chLogServer('practice.makeups', 'my make-ups', error, 'practice_plans');
    return null;
  }
  if (!data) return [];
  const now = Date.now();
  const today = localDay(now, zone);
  const rows = ((data ?? []) as Array<{ plan_id: string; title: string; due_on: string; completed_at: string | null; minutes: number }>).filter((m) => !m.completed_at || m.due_on >= today).slice(0, MAKEUPS_MAX);
  const open = rows.filter((m) => !m.completed_at);
  const stops = new Map(await Promise.all(open.map(async (m) => [m.plan_id, await makeupStops(sb, m.plan_id, playerId)] as const)));
  return rows.map((m) => ({ id: m.plan_id, title: m.title, due: dueWords(m.due_on, zone, now), overdue: isMakeupOverdue({ dueOn: m.due_on, completedAt: m.completed_at }, zone, now), done: !!m.completed_at, minutes: m.minutes, stops: stops.get(m.plan_id) ?? null }));
}

/** One make-up's blocks, read the way a player reads any plan (golf_practice_plan_player_view), with their own lines. */
async function makeupStops(sb: Sb, planId: string, playerId: string): Promise<ChMyMakeup['stops']> {
  const [view, lines] = await Promise.all([
    readPlayerLive(sb, { planId }, playerId),
    practiceTables(sb).from('golf_practice_plan_lines').select('block_id, line').eq('plan_id', planId).eq('player_id', playerId),
  ]);
  if (view.error || lines.error) {
    const e = view.error ?? lines.error!;
    if (!isPracticeMissing(e.code)) chLogServer('practice.makeups', 'make-up stops', e, 'practice_plans');
    return null;
  }
  const row = (Array.isArray(view.data) ? view.data[0] : view.data) as { body?: unknown } | null;
  const body = parseVersionBody(row?.body);
  if (!body) return null;
  const own = new Map(((lines.data ?? []) as Array<{ block_id: string; line: string }>).map((l) => [l.block_id, l.line]));
  return body.variants.main.blocks.map((b) => ({ key: b.id, title: b.title, minutes: b.len, place: 'place' in b && b.place !== b.title ? b.place : '', line: (b.kind === 'own' ? own.get(b.id) : b.note) ?? '' }));
}
