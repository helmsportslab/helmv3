import { normalizeName } from '@/lib/golf/course-library';
import { courseTargets, sameCourseKey, type ChCourseNameLine } from '@/lib/golf/course-same-names';
import { courseKeyString, parseCourseKey, roundCourseKey, type ChCourseFields, type ChCourseKey } from './course-key';

/*
 * RND-C23: two spellings of one course. A round's course is its library id, else its typed name (course-key.ts), so "Finley"
 * and "UNC Finley GC" were two courses with two histories. A team's list says which of those are one: each line moves one
 * course under another. The loaders pass their rounds through `underSameCourse` and everything after groups as it always
 * did. No round is changed: taking a line off the list gives the two courses back.
 *
 * Pure: no Supabase, no React. The list and its read are lib/golf/course-same-names.ts, the write app/golf/actions/course-names.ts.
 */

export { sameCourseKey, type ChCourseNameLine };

/**
 * RND-C23, a coach's page only: the other spellings counted here, which a coach may take apart again, and the one other course
 * of this player's that may be this one, which a coach may join. Absent for a player, and while the list can't be kept.
 */
export interface ChCoursePageNames {
  teamId: string;
  here: { key: string; name: string };
  joined: Array<{ line: ChCourseNameLine; rounds: number }>;
  offer: { key: string; name: string; rounds: number } | null;
}

/** The rounds, each one's course read as the course it was moved to. The same array comes back when nothing moves. */
export function underSameCourse<T extends ChCourseFields>(rounds: T[], lines: readonly ChCourseNameLine[]): T[] {
  const to = courseTargets(lines);
  if (!to.size) return rounds;
  let moved = false;
  const out = rounds.map((r) => {
    const own = roundCourseKey(r);
    const at = own && to.get(courseKeyString(own));
    const key = at ? parseCourseKey(at.key) : null;
    if (!at || !key) return r;
    moved = true;
    // A library course keeps the name that was typed: a round with that name and no id still joins it (`groupCourseRounds`).
    return key.kind === 'id' ? { ...r, course_id: key.id, course_library_name: at.name } : { ...r, course_id: null, course_name: at.name, course_library_name: null };
  });
  return moved ? out : rounds;
}

/** Stats' course filter, moved the same way: an address saved with the old spelling still finds the rounds. */
export function filterUnderSameCourse<F extends { courses: string[] }>(f: F, lines: readonly ChCourseNameLine[]): F {
  const to = courseTargets(lines);
  if (!f.courses.length || !to.size) return f;
  const moved = f.courses.map((c) => to.get(courseKeyString({ kind: 'name', normalized: normalizeName(c) }))?.name ?? c);
  return moved.some((c, i) => c !== f.courses[i]) ? { ...f, courses: [...new Set(moved)] } : f;
}

/** The Rounds library's rows, moved the same way for its "By course" groups. Each row still reads the name it was logged under. */
export function libraryUnderSameCourse<T extends { course: string; courseId?: string | null; courseRaw?: string | null; courseLibrary?: string | null }>(rounds: T[], lines: readonly ChCourseNameLine[]): T[] {
  const fields = rounds.map((r) => ({ course_id: r.courseId ?? null, course_name: r.courseRaw === undefined ? r.course : r.courseRaw, course_library_name: r.courseLibrary ?? null }));
  const moved = underSameCourse(fields, lines);
  if (moved === fields) return rounds;
  return rounds.map((r, i) => (moved[i] === fields[i] ? r : { ...r, courseId: moved[i]!.course_id, courseRaw: moved[i]!.course_name, courseLibrary: moved[i]!.course_library_name }));
}

/** Round setup's history beside a picked course: counted with the joined names in, and found under each of them. */
export function sameCourseGlances<R extends ChCourseFields, G>(glances: (list: R[]) => Record<string, G>, list: R[], lines: readonly ChCourseNameLine[]): Record<string, G> {
  const out = glances(underSameCourse(list, lines));
  for (const l of lines) {
    const g = l.same ? out[sameCourseKey(l.from, lines)] : undefined;
    if (g && !out[l.from]) out[l.from] = g;
  }
  return out;
}

/** The line that makes two courses one. A library course is always the one kept: it has the card and the proper name. */
export function joinLine(here: { key: ChCourseKey; name: string }, other: { key: ChCourseKey; name: string }): ChCourseNameLine {
  const [from, to] = here.key.kind === 'name' && other.key.kind === 'id' ? [here, other] : [other, here];
  return { from: courseKeyString(from.key), fromName: from.name, to: courseKeyString(to.key), toName: to.name, same: true };
}

// Words that say "a golf course" and nothing about which one.
const PLAIN_WORDS = new Set(['golf', 'club', 'course', 'courses', 'country', 'links', 'gc', 'cc', 'gcc', 'g', 'c', 'and', 'at', 'the', 'of', 'in']);
// Words that tell two courses at one place apart: with one of these on one side only, the names are never offered as one.
const TELLING_WORDS = new Set([
  'north', 'south', 'east', 'west', 'old', 'new', 'upper', 'lower', 'championship', 'executive', 'short', 'par', 'municipal', 'muni', 'national', 'state', 'river', 'lake', 'lakes', 'ocean', 'mountain',
  'valley', 'hills', 'ridge', 'creek', 'black', 'blue', 'white', 'red', 'green', 'gold', 'silver',
]);

const wordsOf = (name: string) =>
  new Set(
    normalizeName(name)
      .normalize('NFD')
      .replace(/[\u0300-\u036f'’.]/g, '')
      .split(/[^a-z0-9]+/)
      .filter((w) => w && !PLAIN_WORDS.has(w)),
  );

/**
 * Whether two course names are likely one course: one name's telling words all sit in the other's, and what the longer one adds
 * is neither a number nor a word that tells two courses apart. It only decides what a coach is asked, never what is joined.
 */
export function likelySameCourse(a: string, b: string): boolean {
  const [short, long] = [wordsOf(a), wordsOf(b)].sort((x, y) => x.size - y.size) as [Set<string>, Set<string>];
  const tells = (w: string) => /\d/.test(w) || /^[ivx]+$/.test(w) || TELLING_WORDS.has(w);
  // "Lakes" alone names no place, so it is in no other course's name.
  if (![...short].some((w) => !tells(w)) || ![...short].every((w) => long.has(w))) return false;
  return [...long].every((w) => short.has(w) || !tells(w));
}

/** The player's other course that may be this one, the one with most rounds first; null when none, or the coach has answered. */
export function sameCourseOffer<G extends { key: ChCourseKey; name: string; rounds: readonly unknown[] }>(here: G, groups: Iterable<G>, lines: readonly ChCourseNameLine[]): G | null {
  const k = courseKeyString(here.key);
  const apart = (x: string) => lines.some((l) => !l.same && ((l.from === k && l.to === x) || (l.from === x && l.to === k)));
  const like = [...groups].filter((g) => {
    const x = courseKeyString(g.key);
    // Two library courses are two courses: the library says so.
    return x !== k && !(here.key.kind === 'id' && g.key.kind === 'id') && !apart(x) && likelySameCourse(here.name, g.name);
  });
  return like.sort((a, b) => b.rounds.length - a.rounds.length)[0] ?? null;
}
