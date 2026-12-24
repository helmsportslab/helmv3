import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@/lib/types/database';

/**
 * The course and tees a coach set for each round of a qualifier (`golf_qualifier_round_courses`), read for the player who
 * is about to play one. Round setup fills them in and suggests the round they belong to (qualifiers-07, qualifiers-13).
 */

export interface PlannedTee {
  id: string;
  name: string;
  /** As the library stores it: a hex value or a word, or null. */
  color: string | null;
  rating: number | null;
  slope: number | null;
  yards: number | null;
}

export interface PlannedRound {
  roundNumber: number;
  courseId: string | null;
  courseName: string;
  /** Null when no tees were set, or the ones that were are gone or unfinished. */
  tee: PlannedTee | null;
}

interface PlanRow {
  qualifier_id: string;
  round_number: number;
  course_id: string | null;
  course_name: string | null;
  tee_id: string | null;
}

/**
 * The plan of each of these qualifiers, its rounds in order. A round with no course named is left out. `tee_id` has no
 * foreign key, so the tees are their own read. A failed read is handed to `onError` and leaves out only what it would
 * have given: the plan is a help, and a player can always pick the course themselves.
 */
export async function readQualifierRoundPlans(
  supabase: SupabaseClient<Database>,
  qualifierIds: readonly string[],
  onError: (what: 'courses' | 'tees', error: { message: string; code?: string | null }) => void,
): Promise<Map<string, PlannedRound[]>> {
  const plans = new Map<string, PlannedRound[]>();
  if (!qualifierIds.length) return plans;
  const { data, error } = await supabase
    .from('golf_qualifier_round_courses')
    .select('qualifier_id, round_number, course_id, course_name, tee_id')
    .in('qualifier_id', [...qualifierIds])
    .order('round_number', { ascending: true });
  if (error) {
    onError('courses', error);
    return plans;
  }
  const rows = (data ?? []) as PlanRow[];
  const teeIds = [...new Set(rows.flatMap((r) => (r.tee_id ? [r.tee_id] : [])))];
  const tees = teeIds.length
    ? await supabase.from('golf_course_tees').select('id, tee_name, tee_color, course_rating, slope_rating, total_yards').in('id', teeIds).eq('is_draft', false).is('deleted_at', null)
    : { data: [], error: null };
  if (tees.error) onError('tees', tees.error);
  const teeById = new Map((tees.data ?? []).map((t) => [t.id, t]));
  for (const r of rows) {
    const courseName = r.course_name?.trim();
    if (!courseName) continue;
    const t = r.tee_id ? teeById.get(r.tee_id) : undefined;
    const round: PlannedRound = {
      roundNumber: r.round_number,
      courseId: r.course_id,
      courseName,
      tee: t ? { id: t.id, name: t.tee_name, color: t.tee_color, rating: t.course_rating, slope: t.slope_rating, yards: t.total_yards } : null,
    };
    plans.set(r.qualifier_id, [...(plans.get(r.qualifier_id) ?? []), round]);
  }
  return plans;
}
