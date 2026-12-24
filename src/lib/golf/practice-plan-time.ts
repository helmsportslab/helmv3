import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@/lib/types/database';
import { chunkIds } from '@/lib/supabase/chunk-ids';

/**
 * A practice plan's own time (Practice O-2, migration 20261217200000). A plan follows its calendar event unless a coach
 * changed the plan's time with "Move the calendar event too" Off; then `golf_practice_plans.starts_at`/`ends_at` hold
 * it. Plan-facing reads (the builder, the call sheet, a player's plan and Practice page, the chat card, CoachHelm) show
 * the plan's time; calendar reads keep the event's. Players cannot read plans, so every reader asks
 * `golf_practice_plan_windows`, which answers coaches always and players once the plan is published.
 */
export interface PlanWindow {
  start: string;
  end: string | null;
}

export interface PlanWindows {
  /** Event id to the plan's own time. No entry: the plan follows its event. */
  byEvent: Map<string, PlanWindow>;
  /** The function is there. False before the migration is applied: every plan follows its event, and the builder keeps
   *  "Move the calendar event too" Off holding Save. */
  ready: boolean;
  /** A read that failed for another reason. Callers fall back to the event's time and report it. */
  error: { message: string; code?: string } | null;
}

/** Postgres 42883 or PostgREST PGRST202: the function is not there yet. */
export const isMissingFunction = (code: string | undefined): boolean => code === 'PGRST202' || code === '42883';

/** The own times of the plans on these events. One call per 200 events. */
export async function readPlanWindows(sb: SupabaseClient<Database>, eventIds: readonly string[]): Promise<PlanWindows> {
  const byEvent = new Map<string, PlanWindow>();
  const ids = [...new Set(eventIds.filter(Boolean))];
  if (ids.length === 0) return { byEvent, ready: true, error: null };
  for (const chunk of chunkIds(ids)) {
    const { data, error } = await sb.rpc('golf_practice_plan_windows', { p_event_ids: chunk });
    if (error) {
      if (isMissingFunction(error.code)) return { byEvent: new Map(), ready: false, error: null };
      return { byEvent: new Map(), ready: true, error };
    }
    for (const row of data ?? []) if (row.starts_at) byEvent.set(row.event_id, { start: row.starts_at, end: row.ends_at });
  }
  return { byEvent, ready: true, error: null };
}

/** Two instants that are the same moment, however each is written; an end nobody gave matches anything. */
const sameInstant = (a: string | null, b: string | null): boolean => a == null || b == null || Date.parse(a) === Date.parse(b);

/**
 * A practice at the time its plan runs, and whether the calendar says another (PRAC-C9). Every Practice reader places and times a plan
 * by `plan`; the calendar keeps the event's own time and says so where `differs`. A plan with its own time has a time, so it is
 * never all day, whatever its event is.
 */
export function planWindow<E extends { start_time: string; end_time: string | null; all_day?: boolean | null }>(event: E, own: PlanWindow | undefined): { plan: E; differs: boolean } {
  if (!own) return { plan: event, differs: false };
  return { plan: { ...event, start_time: own.start, end_time: own.end, all_day: false }, differs: !!event.all_day || !sameInstant(own.start, event.start_time) || !sameInstant(own.end, event.end_time) };
}

/** The time a plan-facing read shows: the plan's own when it has one, else its event's. */
export function planTimeOf(event: { start_time: string; end_time: string | null }, own: PlanWindow | undefined): { start_time: string; end_time: string | null; own: boolean } {
  return own ? { start_time: own.start, end_time: own.end, own: true } : { start_time: event.start_time, end_time: event.end_time, own: false };
}
