import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@/lib/types/database';
import { isPracticeMissing } from '@/lib/golf/practice-errors';
import { practiceTables } from '@/lib/golf/practice-db';

/**
 * What goes with a practice when its calendar event is deleted for good: the plan, every published version and every drill score hang
 * off the event through the database's own cascade. Scores are players' work, so an event that has any is kept; a plan with none may go,
 * and the coach is told first. `golf_events_keep_scored_practice` (20261223070100) holds the same line in the database.
 */
export interface PracticeOnEvents {
  plans: number;
  scores: number;
}

type Sb = SupabaseClient<Database>;

/** SQLSTATE the database refuses with when a deleted event has drill scores. */
export const SCORED_PRACTICE_CODE = 'HG001';

const CHUNK = 100;

/** Plans and drill scores on these events. Null: they couldn't be read, which is never "none". */
export async function readPracticeOnEvents(sb: Sb, eventIds: readonly string[]): Promise<PracticeOnEvents | null> {
  const db = practiceTables(sb);
  const on: PracticeOnEvents = { plans: 0, scores: 0 };
  for (let i = 0; i < eventIds.length; i += CHUNK) {
    const plans = await db.from('golf_practice_plans').select('id').in('event_id', eventIds.slice(i, i + CHUNK));
    if (plans.error) {
      if (isPracticeMissing(plans.error.code)) continue;
      return null;
    }
    const ids = ((plans.data ?? []) as Array<{ id: string }>).map((p) => p.id);
    if (!ids.length) continue;
    on.plans += ids.length;
    const scores = await db.from('golf_practice_drill_results').select('id', { count: 'exact', head: true }).in('plan_id', ids);
    if (scores.error) {
      if (isPracticeMissing(scores.error.code)) continue;
      return null;
    }
    on.scores += scores.count ?? 0;
  }
  return on;
}

const scoresWord = (n: number) => (n === 1 ? '1 drill score' : `${n} drill scores`);

export const scoredEventRefusal = (scores: number) => `Players’ scores are saved here (${scoresWord(scores)}), so this practice stays on the calendar.`;
export const scoredSeriesRefusal = (scores: number) => `Practices in this series have players’ scores saved (${scoresWord(scores)}). Nothing was deleted. Choose “This and following” from a later date to keep them.`;
const UNREAD = 'Couldn’t check for players’ practice scores. Nothing was deleted. Try again.';

/** Why this plan may not be deleted, in words for the coach; null when it may. A plan taken down is a draft again and keeps its scores. */
export async function refuseScoredPlanDelete(sb: Sb, planId: string): Promise<string | null> {
  const { count, error } = await practiceTables(sb).from('golf_practice_drill_results').select('id', { count: 'exact', head: true }).eq('plan_id', planId);
  if (error) return isPracticeMissing(error.code) ? null : UNREAD;
  return count ? `Players’ scores are saved in this plan (${scoresWord(count)}), so it can’t be deleted.` : null;
}

/** Why these events may not be deleted, in words for the coach; null when they may. */
export async function refuseScoredDelete(sb: Sb, eventIds: readonly string[], of: 'event' | 'series'): Promise<string | null> {
  const on = await readPracticeOnEvents(sb, eventIds);
  if (!on) return UNREAD;
  if (!on.scores) return null;
  return of === 'event' ? scoredEventRefusal(on.scores) : scoredSeriesRefusal(on.scores);
}
