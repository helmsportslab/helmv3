import { heldTable } from '@/lib/supabase/held-table';

/*
 * The team's list of names that mean the same course (`golf_course_same_names`, migration 20261223160000), read with the
 * viewer's own session: row level security shows a coach and a player their own team's list. Read by the server loaders and by
 * round setup in the browser, so nothing here is server-only.
 *
 * The migration is applied by hand after the code is live. Until then, and when the read fails, the list is empty and every
 * course stands on its own, as before; `ready` is false, so no screen offers to join two courses it could not save.
 */

/** One line of a team's list (`golf_course_same_names`): `from` and `to` are course keys as the address has them. */
export interface ChCourseNameLine {
  from: string;
  fromName: string;
  to: string;
  toName: string;
  /** False when a coach said the two are different courses: they are kept apart and not offered again. */
  same: boolean;
}

export type ChCourseTarget = { key: string; name: string };

/** The course each moved course ends under, followed to the end of the line; a loop in the list moves nothing. */
export function courseTargets(lines: readonly ChCourseNameLine[]): Map<string, ChCourseTarget> {
  const next = new Map<string, ChCourseTarget>();
  for (const l of lines) if (l.same && l.from !== l.to) next.set(l.from, { key: l.to, name: l.toName });
  const out = new Map<string, ChCourseTarget>();
  for (const from of next.keys()) {
    const seen = new Set([from]);
    let at = next.get(from)!;
    while (next.has(at.key) && !seen.has(at.key)) {
      seen.add(at.key);
      at = next.get(at.key)!;
    }
    if (!seen.has(at.key)) out.set(from, at);
  }
  return out;
}

/** The key a course is found under now: its own, or the course it was moved to. */
export function sameCourseKey(key: string, lines: readonly ChCourseNameLine[]): string {
  return courseTargets(lines).get(key)?.key ?? key;
}

const MISSING = new Set(['42P01', 'PGRST205']);

export interface ChCourseNames {
  lines: ChCourseNameLine[];
  ready: boolean;
}

export const NO_COURSE_NAMES: ChCourseNames = { lines: [], ready: false };

type Client = Parameters<typeof heldTable>[0];

/** `teamId` null reads every list the viewer may see: a player with no team known here has none or their own. */
export async function loadCourseNames(client: Client, teamId: string | null, onError: (err: unknown) => void): Promise<ChCourseNames> {
  try {
    let q = heldTable(client, 'golf_course_same_names').select('from_key, from_name, to_key, to_name, same_course');
    if (teamId) q = q.eq('team_id', teamId);
    const { data, error } = await q.order('created_at', { ascending: true }).limit(1000);
    if (error) {
      if (!MISSING.has(String(error.code))) onError(error);
      return NO_COURSE_NAMES;
    }
    const lines = (data ?? []).flatMap((r) => (r.from_key && r.to_key ? [{ from: r.from_key, fromName: r.from_name ?? '', to: r.to_key, toName: r.to_name ?? '', same: r.same_course !== false }] : []));
    return { lines, ready: true };
  } catch (err) {
    onError(err);
    return NO_COURSE_NAMES;
  }
}
