import { normalizeName } from '@/lib/golf/course-library';
import { isUuid } from '@/lib/utils/uuid';

/*
 * A course's key: its library id, else its normalized typed name. It is the address of a course page (P-7) and how a line of the
 * team's course names (course-same-names.ts) says which course it means. Grouping rounds by it is src/clubhouse/data/course-key.ts.
 *
 * Pure: no Supabase, no React.
 */

export type ChCourseKey = { kind: 'id'; id: string } | { kind: 'name'; normalized: string };

const NAME_PREFIX = 'n-';
const NAME_MAX = 120;

/** The key as it sits in the address: the bare uuid, or `n-` plus the normalized name, URI-encoded. */
export function courseKeyString(k: ChCourseKey): string {
  return k.kind === 'id' ? k.id : NAME_PREFIX + encodeURIComponent(k.normalized);
}

/** A key read back from the address; null for anything that is neither a uuid nor a usable name key. */
export function parseCourseKey(raw: string): ChCourseKey | null {
  // `isUuid` is a type guard on unknown; read through it without narrowing `raw` away on the false branch.
  if (isUuid(raw as unknown)) return { kind: 'id', id: raw.toLowerCase() };
  if (!raw.startsWith(NAME_PREFIX)) return null;
  let decoded: string;
  try {
    decoded = decodeURIComponent(raw.slice(NAME_PREFIX.length));
  } catch {
    // A malformed escape in a hand-edited address: not a course key, nothing failed.
    return null;
  }
  // Read back through the same normalizer, so a hand-edited address cannot name a group no round belongs to.
  const normalized = normalizeName(decoded);
  if (!normalized || normalized.length > NAME_MAX || normalized !== decoded) return null;
  return { kind: 'name', normalized };
}
