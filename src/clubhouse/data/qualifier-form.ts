import 'server-only';
import type { createClient } from '@/lib/supabase/server';
import { normalizeName } from '@/lib/golf/course-library';
import { chLogServer } from '../lib/track-server';
import { tidyCourseName } from '../lib/course-name';
import type { ChQForm } from '../screens/qualifiers/model';
import { roundsForFigures } from './figure-window';
import { isFull18, loadSeasonRounds, loadTeamZone, seasonStartDate, type ChRound } from './season';
import { weightedMean } from './stats-weight';

/**
 * A field's form for the coach's pick (qualifiers audit, the pick made blind): what each player shot lately, their season
 * average and how they score at this qualifier's courses. The rounds are the ones every other figure reads
 * (`loadSeasonRounds`, `roundsForFigures`): counted, practice left out, 18 holes.
 */

type Supabase = Awaited<ReturnType<typeof createClient>>;

export interface ChQFormCourse {
  id: string | null;
  name: string;
}

/** Whether a round was played at a course: by the library id when both have one, else by the name, typed or the library's. */
function playedAt(r: ChRound, course: ChQFormCourse): boolean {
  if (r.course_id && course.id) return r.course_id.toLowerCase() === course.id.toLowerCase();
  const want = normalizeName(course.name);
  return !!want && [r.course_name, r.course_library_name].some((n) => !!n && normalizeName(n) === want);
}

/** One player's form from their rounds, newest first. */
export function formOf(rounds: readonly ChRound[], courses: readonly ChQFormCourse[], seasonStart: string): ChQForm {
  const full = roundsForFigures(rounds).filter(isFull18);
  const season = full.filter((r) => r.round_date >= seasonStart);
  const mean = (list: ChRound[]) => weightedMean(list, (r) => r.total_score);
  return {
    last: full.slice(0, 3).map((r) => r.total_score as number),
    avg: mean(season),
    avgRounds: season.length,
    courses: courses.map((c) => {
      const here = full.filter((r) => playedAt(r, c));
      return { name: tidyCourseName(c.name), avg: mean(here), rounds: here.length };
    }),
  };
}

/** The qualifier's courses, each once: one a round, or the one named on the qualifier. */
async function readCourses(supabase: Supabase, qualifierId: string, named: string | null): Promise<ChQFormCourse[]> {
  const { data, error } = await supabase.from('golf_qualifier_round_courses').select('course_id, course_name').eq('qualifier_id', qualifierId).order('round_number', { ascending: true });
  // Without the courses the recent rounds and the average still help, so only the course's part is left out.
  if (error) chLogServer('qualifiers', 'formCourses', error, 'qualifiers');
  const out = new Map<string, ChQFormCourse>();
  for (const c of (data ?? []) as Array<{ course_id: string | null; course_name: string | null }>) {
    const key = c.course_name ? normalizeName(c.course_name) : '';
    if (key && !out.has(key)) out.set(key, { id: c.course_id, name: c.course_name! });
  }
  if (!out.size && !error && named?.trim()) out.set(named, { id: null, name: named });
  return [...out.values()];
}

/** The form of each player, by id. `error` when the rounds didn't load: said on the page, never read as "no rounds". */
export async function loadQualifierForms(
  supabase: Supabase,
  input: { teamId: string; qualifierId: string; courseName: string | null; playerIds: string[] },
): Promise<{ forms: Map<string, ChQForm>; error: boolean }> {
  if (!input.playerIds.length) return { forms: new Map(), error: false };
  const [read, courses, tz] = await Promise.all([
    loadSeasonRounds(supabase, input.playerIds, { surface: 'qualifiers', since: null, teamId: input.teamId }),
    readCourses(supabase, input.qualifierId, input.courseName),
    loadTeamZone(supabase, input.teamId, 'qualifiers'),
  ]);
  if (read.error) return { forms: new Map(), error: true };
  const start = seasonStartDate(new Date(), tz);
  const byPlayer = new Map<string, ChRound[]>(input.playerIds.map((id) => [id, []]));
  for (const r of read.rounds) byPlayer.get(r.player_id)?.push(r);
  return { forms: new Map([...byPlayer].map(([id, rounds]) => [id, formOf(rounds, courses, start)])), error: false };
}
