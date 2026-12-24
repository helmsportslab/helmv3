'use server';

/**
 * RND-C23: a coach says that two course names mean one course, or that they don't (`golf_course_same_names`).
 *
 * Both writes go through the signed-in coach's own client, so the row level security of
 * 20261223160000_golf_course_same_names.sql is the authority: only a coach of the team adds or removes a line. No round is
 * written here: the readers count the joined names together (src/clubhouse/data/same-course.ts), and removing the line gives
 * the two courses back. Until the migration is applied the table is missing and each call answers "not available yet".
 */

import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { createClient } from '@/lib/supabase/server';
import { withAdminObserved } from '@/lib/admin/observed-action';
import { normalizeName } from '@/lib/golf/course-library';
import { logServerError } from '@/lib/server-error-logger';
import { heldTable } from '@/lib/supabase/held-table';
import { courseKeyString, parseCourseKey } from '@/lib/golf/course-key';
import { loadCourseNames, sameCourseKey } from '@/lib/golf/course-same-names';

type Result = { success: true } | { success: false; error: string };

const side = z.object({ key: z.string().min(3).max(1200), name: z.string().trim().min(1).max(200) });
const saveSchema = z.object({ teamId: z.string().uuid(), from: side, to: side, same: z.boolean() });
const removeSchema = z.object({ teamId: z.string().uuid(), from: z.string().min(3).max(1200), to: z.string().min(3).max(1200) });

const MISSING = new Set(['42P01', 'PGRST205']);
const FAILED = 'Could not save. Try again';
const CHANGED = 'That name was already changed. Refresh to see it';

/** The sentence for a write the database refused, or null for one it did not. */
function refusal(error: { code?: string; message?: string } | null): string | null {
  if (!error) return null;
  const code = String(error.code ?? '');
  if (MISSING.has(code)) return 'Joining course names is not available yet';
  if (code === '42501') return 'Only a coach of this team can do that';
  // The pair is on the list already, or the name already counts as another course.
  if (code === '23505') return CHANGED;
  return FAILED;
}

const EXPECTED = new Set([...MISSING, '42501', '23505']);

async function signedIn() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  return { supabase, user };
}

type Client = Awaited<ReturnType<typeof signedIn>>['supabase'];

/** The course a key names, with the name to keep: the library's own for an id, the typed one only if it is that key's name. */
async function courseOf(supabase: Client, given: { key: string; name: string }): Promise<{ key: string; name: string } | null> {
  const key = parseCourseKey(given.key);
  if (!key) return null;
  if (key.kind === 'name') return normalizeName(given.name) === key.normalized ? { key: courseKeyString(key), name: given.name } : null;
  const { data, error } = await supabase.from('golf_courses').select('name').eq('id', key.id).maybeSingle();
  if (error) throw error;
  return data?.name ? { key: courseKeyString(key), name: data.name } : null;
}

async function saveCourseNameImpl(input: z.input<typeof saveSchema>): Promise<Result> {
  const parsed = saveSchema.safeParse(input);
  if (!parsed.success) return { success: false, error: 'Those courses are not available' };
  const { teamId, same } = parsed.data;
  const log = (what: string) => logServerError(`saveCourseName ${what}`, { action: 'rounds.saveCourseName', teamId });
  try {
    const { supabase, user } = await signedIn();
    if (!user) return { success: false, error: 'You must be signed in' };
    const [from, to] = await Promise.all([courseOf(supabase, parsed.data.from), courseOf(supabase, parsed.data.to)]);
    // A library course is never the one that moves: it has the card and the proper name.
    if (!from || !to || from.key === to.key || parseCourseKey(from.key)?.kind !== 'name') return { success: false, error: 'Those courses are not available' };
    if (same) {
      const names = await loadCourseNames(supabase, teamId, (err) => void log(`could not read the list: ${err instanceof Error ? err.message : JSON.stringify(err)}`));
      // The other one already counts as this one: a second line back would be a loop.
      if (sameCourseKey(to.key, names.lines) === from.key) return { success: false, error: CHANGED };
    }
    const { error } = await heldTable(supabase, 'golf_course_same_names')
      .insert({ team_id: teamId, from_key: from.key, from_name: from.name, to_key: to.key, to_name: to.name, same_course: same, created_by: user.id })
      .select('id')
      .single();
    const said = refusal(error);
    if (said) {
      if (!EXPECTED.has(String(error?.code))) await log(`failed: ${error?.message}`);
      return { success: false, error: said };
    }
    revalidatePath('/golf/dashboard');
    return { success: true };
  } catch (err) {
    await log(`threw: ${err instanceof Error ? err.message : JSON.stringify(err)}`);
    return { success: false, error: FAILED };
  }
}

async function removeCourseNameImpl(input: z.input<typeof removeSchema>): Promise<Result> {
  const parsed = removeSchema.safeParse(input);
  if (!parsed.success) return { success: false, error: 'Those courses are not available' };
  const { teamId, from, to } = parsed.data;
  const log = (what: string) => logServerError(`removeCourseName ${what}`, { action: 'rounds.removeCourseName', teamId });
  try {
    const { supabase, user } = await signedIn();
    if (!user) return { success: false, error: 'You must be signed in' };
    const { data, error } = await heldTable(supabase, 'golf_course_same_names').delete().eq('team_id', teamId).eq('from_key', from).eq('to_key', to).select('id');
    const said = refusal(error);
    if (said) {
      if (!EXPECTED.has(String(error?.code))) await log(`failed: ${error?.message}`);
      return { success: false, error: said };
    }
    if (!Array.isArray(data) || data.length === 0) return { success: false, error: CHANGED };
    revalidatePath('/golf/dashboard');
    return { success: true };
  } catch (err) {
    await log(`threw: ${err instanceof Error ? err.message : JSON.stringify(err)}`);
    return { success: false, error: FAILED };
  }
}

const observedSave = withAdminObserved('saveCourseName', { demoSafe: true, sport: 'golf', feature: 'course_library', observeSoftFailures: false, contextFrom: ([i]) => ({ teamId: i.teamId }) }, saveCourseNameImpl);
const observedRemove = withAdminObserved('removeCourseName', { demoSafe: true, sport: 'golf', feature: 'course_library', observeSoftFailures: false, contextFrom: ([i]) => ({ teamId: i.teamId }) }, removeCourseNameImpl);

/** Two names are one course (`same`), or two courses the coach has told apart. */
export async function saveCourseName(input: z.input<typeof saveSchema>): Promise<Result> {
  return observedSave(input);
}

/** Take a line off the list: the two courses stand on their own again, or may be offered again. */
export async function removeCourseName(input: z.input<typeof removeSchema>): Promise<Result> {
  return observedRemove(input);
}
