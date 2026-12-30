import { tidyCourseName } from '../lib/course-name';
import { normalizeName } from '@/lib/golf/course-library';
import { courseKeyString, parseCourseKey, type ChCourseKey } from '@/lib/golf/course-key';

/*
 * P-7: what counts as "a course" for one player's rounds, and the address of its page.
 *
 * Rounds carry `course_id` when the course is in the library, and always `course_name`. Many rounds have no id (a typed
 * course, a saved course with no library row), so a course is grouped by id first and then by normalized name: a round
 * with no id joins an id group when its normalized name maps to exactly one id, and otherwise forms a name group. A round
 * with no name belongs to no course. The Rounds library's "By course" view and the course page both group with this, so
 * their counts never disagree. Stats' course filter and its toughest holes key a round the same way (`roundCourseKey`,
 * `courseFilterKey`), and every one of them names a course by `courseDisplayName`: the linked library course's name when
 * the round has one (a typed name can differ from it: 24 rounds in production on 2026-12-10), else the name as typed.
 *
 * Pure: no Supabase, no React.
 */

export { courseKeyString, parseCourseKey, type ChCourseKey };

/** The fields a round needs to be grouped. */
export interface ChCourseRoundLite {
  id: string;
  course_id: string | null;
  course_name: string | null;
  /** The linked library course's name (`golf_courses.name` through `course_id`), when the loader read it. */
  course_library_name?: string | null;
}

/** What one round says about its course: the library id, the name as typed and, when read, the library course's name. */
export interface ChCourseFields {
  course_id?: string | null;
  course_name: string | null;
  course_library_name?: string | null;
}

/**
 * A round's course on its own, without the other rounds to join: its library id when it has one, else its typed name
 * normalized (`normalizeName`: case, spacing, "No." and "#" ignored); null with neither.
 */
export function roundCourseKey(r: ChCourseFields): ChCourseKey | null {
  if (r.course_id) return { kind: 'id', id: r.course_id.toLowerCase() };
  const n = normalizeName(r.course_name);
  return n ? { kind: 'name', normalized: n } : null;
}

/**
 * The name a round's course reads under: the linked library course's when the round has one, else the name as typed,
 * tidied for display; '' with neither.
 */
export function courseDisplayName(r: ChCourseFields): string {
  const library = r.course_id ? r.course_library_name?.trim() : '';
  return library || tidyCourseName(r.course_name);
}

/**
 * What a course filter compares: the course's display name, normalized. A filter keeps a course by its name (the address
 * and its chips read "at Finley GC"), so every round of one library course matches it, whatever was typed on each, and a
 * typed-only round matches by its normalized name. Null for a round with no course.
 */
export function courseFilterKey(nameOrRound: string | null | ChCourseFields): string | null {
  const name = typeof nameOrRound === 'string' || nameOrRound == null ? nameOrRound : courseDisplayName(nameOrRound);
  const n = normalizeName(name);
  return n || null;
}

export interface ChCourseRoundGroup<T extends ChCourseRoundLite> {
  key: ChCourseKey;
  /** The group's name: its library course's when read (`courseDisplayName`), else as typed on its newest round (the first in `rounds` order), tidied. */
  name: string;
  rounds: T[];
}

/**
 * One player's rounds by course, keyed by `courseKeyString`. Order inside each group is the input's (the loaders pass
 * newest first). Rounds with no course name and no id belong to no group.
 */
export function groupCourseRounds<T extends ChCourseRoundLite>(rounds: readonly T[]): Map<string, ChCourseRoundGroup<T>> {
  // Which library ids each normalized name has been seen with.
  const idsByName = new Map<string, Set<string>>();
  for (const r of rounds) {
    if (!r.course_id) continue;
    const n = normalizeName(r.course_name);
    if (!n) continue;
    const set = idsByName.get(n) ?? new Set<string>();
    set.add(r.course_id.toLowerCase());
    idsByName.set(n, set);
  }
  const groups = new Map<string, ChCourseRoundGroup<T>>();
  for (const r of rounds) {
    let key = roundCourseKey(r);
    if (key?.kind === 'name') {
      const ids = idsByName.get(key.normalized);
      if (ids && ids.size === 1) key = { kind: 'id', id: [...ids][0]! };
    }
    if (!key) continue;
    const k = courseKeyString(key);
    const g = groups.get(k);
    if (g) {
      g.rounds.push(r);
      // A name-only round can open an id group; the library's name, once a round of the group carries it, is the group's.
      const library = r.course_id ? r.course_library_name?.trim() : '';
      if (library && g.name !== library) g.name = library;
    } else groups.set(k, { key, name: courseDisplayName(r), rounds: [r] });
  }
  return groups;
}

/**
 * Which group an address names, or where it should go instead: a name key whose name now maps to one library id
 * redirects to that id; an id key no round carries, whose library name matches a name group, redirects to the name.
 * `libraryName` is the `golf_courses` name for an id key, when the loader read it.
 */
export function resolveCourseKey<T extends ChCourseRoundLite>(
  key: ChCourseKey,
  groups: Map<string, ChCourseRoundGroup<T>>,
  libraryName?: string | null,
): { group: string | null; redirectTo: string | null } {
  const k = courseKeyString(key);
  if (groups.has(k)) return { group: k, redirectTo: null };
  if (key.kind === 'name') {
    for (const [gk, g] of groups) {
      if (g.key.kind === 'id' && g.rounds.some((r) => normalizeName(r.course_name) === key.normalized)) return { group: null, redirectTo: gk };
    }
    return { group: null, redirectTo: null };
  }
  const n = normalizeName(libraryName);
  if (n) {
    const byName = courseKeyString({ kind: 'name', normalized: n });
    if (groups.has(byName)) return { group: null, redirectTo: byName };
  }
  return { group: null, redirectTo: null };
}

/** The course page for a key: `/golf/dashboard/rounds/course/<key>`, with the coach's player, a hole or the season window. */
export function courseHref(k: ChCourseKey | string, opts: { player?: string; hole?: number; window?: 'season' } = {}): string {
  const key = typeof k === 'string' ? k : courseKeyString(k);
  const q = new URLSearchParams();
  if (opts.player) q.set('player', opts.player);
  if (opts.hole != null && Number.isInteger(opts.hole) && opts.hole >= 1 && opts.hole <= 18) q.set('hole', String(opts.hole));
  if (opts.window) q.set('w', opts.window);
  const s = q.toString();
  return `/golf/dashboard/rounds/course/${key}${s ? `?${s}` : ''}`;
}
