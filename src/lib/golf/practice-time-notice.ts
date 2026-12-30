import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@/lib/types/database';
import { parseVersionBody } from '@/lib/coachhelm/v3/practice-plan/model';
import { practiceTables } from '@/lib/golf/practice-db';
import { fanOutPracticePlan } from '@/lib/golf/practice-fanout';
import { planTimeOf, type PlanWindow } from '@/lib/golf/practice-plan-time';
import { activeMemberIds } from '@/lib/golf/practice-roster';

type Sb = SupabaseClient<Database>;

/** A published plan and the time players see on it before a coach moves it. */
export interface LivePlanTime {
  planId: string;
  teamId: string;
  version: number;
  start: string;
  end: string | null;
}

/** null when players have no plan to be told about (a draft, or a plan with no practice). A failed read throws: the caller logs it. */
export async function livePlanTime(sb: Sb, planId: string): Promise<LivePlanTime | null> {
  // '*' so the plan's own time (O-2) comes along once 20261217200000 is applied, and the read still works before.
  const { data, error } = await practiceTables(sb).from('golf_practice_plans').select('*').eq('id', planId).maybeSingle();
  if (error) throw error;
  const row = data as { team_id: string; status?: string; published_version?: number | null; event_id?: string | null; starts_at?: string | null; ends_at?: string | null } | null;
  if (row?.status !== 'published' || row.published_version == null || !row.event_id) return null;
  const { data: event, error: eventError } = await sb.from('golf_events').select('start_time, end_time').eq('id', row.event_id).maybeSingle();
  if (eventError) throw eventError;
  if (!event) return null;
  const at = planTimeOf(event, row.starts_at ? { start: row.starts_at, end: row.ends_at ?? null } : undefined);
  return { planId, teamId: row.team_id, version: row.published_version, start: at.start_time, end: at.end_time };
}

/** What moved, in one line on the team's clock; null when nothing a player would act on did. */
export function timeMovedLine(was: PlanWindow, now: PlanWindow, zone: string): string | null {
  const fmt = (iso: string, opts: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat('en-US', { ...opts, timeZone: zone }).format(new Date(iso));
  const day = (iso: string) => fmt(iso, { weekday: 'long', month: 'short', day: 'numeric' });
  const time = (iso: string) => fmt(iso, { hour: 'numeric', minute: '2-digit' });
  if (day(was.start) !== day(now.start)) return `Now ${day(now.start)}, ${time(now.start)}`;
  if (Date.parse(was.start) !== Date.parse(now.start)) return `Now starts at ${time(now.start)}, not ${time(was.start)}`;
  if (now.end && (!was.end || Date.parse(was.end) !== Date.parse(now.end))) return `Now ends at ${time(now.end)}`;
  return null;
}

/**
 * Tells the published plan's players that its own time moved. The plan page shows the new time at once and the calendar keeps the old
 * one, so without this a player finds out by opening the plan (PRAC-C1). Players who left the team are not told, nor is anyone once
 * the new start has passed.
 */
export async function tellPlanTimeMoved(sb: Sb, was: LivePlanTime, now: PlanWindow, zone: string): Promise<void> {
  const line = timeMovedLine(was, now, zone);
  if (!line || Date.parse(now.start) <= Date.now()) return;
  const { data: live, error } = await practiceTables(sb).from('golf_practice_plan_versions').select('body').eq('plan_id', was.planId).eq('version', was.version).maybeSingle();
  if (error) throw error;
  const active = await activeMemberIds(sb, was.teamId);
  if (!active) throw new Error('active members read failed');
  const players = (parseVersionBody((live as { body?: unknown } | null)?.body)?.players ?? []).filter((id) => active.has(id));
  if (!players.length) return;
  const { data: accounts, error: accountsError } = await sb.from('golf_players').select('user_id').in('id', players);
  if (accountsError) throw accountsError;
  const userIds = (accounts ?? []).flatMap((p) => (p.user_id ? [p.user_id] : []));
  const weekday = new Intl.DateTimeFormat('en-US', { weekday: 'long', timeZone: zone }).format(new Date(was.start));
  await fanOutPracticePlan(was.planId, was.version, 'updated', [{ userIds, title: `${weekday}’s plan changed`, body: line }]);
}
