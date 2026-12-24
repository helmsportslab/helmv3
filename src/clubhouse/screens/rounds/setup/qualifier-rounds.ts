import { normalizeName } from '@/lib/golf/course-library';
import type { ChSetupPick, ChSetupPlan, ChSetupQualifier } from './shape';

/*
 * Which round of a qualifier this one is (qualifiers-07, 13, 14). The coach can set a course and tees for each round, and
 * a player can be owed more than one: the round is the one planned where they are playing, not simply the lowest number.
 */

/** Every round the player can still play, lowest first; none when the qualifier has no round open to them. */
export function openRoundsOf(q: ChSetupQualifier): number[] {
  if (q.nextRound == null) return [];
  return q.openRounds?.length ? q.openRounds : [q.nextRound];
}

/** The course and tees set for a round, or null when the coach set none. */
export function planOf(q: ChSetupQualifier, round: number | null): ChSetupPlan | null {
  if (round == null) return null;
  const set = q.plans?.find((p) => p.round === round);
  if (set) return set;
  if (round !== q.nextRound || !q.courseId || !q.courseName) return null;
  const tee = q.teeId && q.teeName ? { id: q.teeId, name: q.teeName, color: null, rating: null, slope: null, yards: null } : null;
  return { round, courseId: q.courseId, courseName: q.courseName, tee };
}

const same = (a: string | null | undefined, b: string | null | undefined) => {
  const x = normalizeName(a);
  return x.length > 0 && x === normalizeName(b);
};

/** The picked course is the planned one: the library's id, or the same name (one typed in by hand has no id). */
const atCourse = (plan: ChSetupPlan, pick: ChSetupPick) =>
  (!!plan.courseId && plan.courseId.toLowerCase() === pick.courseId?.toLowerCase()) || same(plan.courseName, pick.courseName);

const fromTee = (plan: ChSetupPlan, pick: ChSetupPick) => !plan.tee || plan.tee.id === pick.teeId || same(plan.tee.name, pick.teeName);

/** Whether the picked course and tees are the ones set for the round. */
export const playsPlan = (plan: ChSetupPlan, pick: ChSetupPick) => atCourse(plan, pick) && fromTee(plan, pick);

/** The round this pick is: the first open one planned at its course and tees, then at its course, then simply the next. */
export function roundFor(q: ChSetupQualifier, pick: ChSetupPick | null): number | null {
  const open = openRoundsOf(q);
  if (!pick) return q.nextRound;
  const at = open.filter((n) => {
    const plan = planOf(q, n);
    return !!plan && atCourse(plan, pick);
  });
  return at.find((n) => fromTee(planOf(q, n)!, pick)) ?? at[0] ?? q.nextRound;
}

/** The first open round set for exactly this library course and tee, or null. */
export function plannedRoundAt(q: ChSetupQualifier, courseId: string, teeId: string): number | null {
  return openRoundsOf(q).find((n) => {
    const plan = planOf(q, n);
    return plan?.courseId === courseId && plan.tee?.id === teeId;
  }) ?? null;
}

const runsOn = (q: ChSetupQualifier, day: string) => !!q.startDate && q.startDate.slice(0, 10) <= day && (!q.endDate || day <= q.endDate.slice(0, 10));

/**
 * Every qualifier with a round open, the likeliest first (qualifiers-40): one set for the picked course and tees, then
 * one set for the course, then one whose days hold the round's, then the list's own order.
 */
export function offersFor(qualifiers: ChSetupQualifier[], pick: ChSetupPick | null, day: string): ChSetupQualifier[] {
  const fit = (q: ChSetupQualifier) => {
    const plan = pick ? planOf(q, roundFor(q, pick)) : null;
    const place = !pick || !plan || !atCourse(plan, pick) ? 0 : fromTee(plan, pick) ? 2 : 1;
    return place * 2 + (runsOn(q, day) ? 1 : 0);
  };
  return qualifiers
    .filter((q) => q.nextRound != null)
    .map((q) => ({ q, fit: fit(q) }))
    .sort((a, b) => b.fit - a.fit)
    .map((x) => x.q);
}

/** "Finley GC, Blue tees", for a round's option and the note on a course that isn't the one set. */
export function planWords(plan: ChSetupPlan): string {
  if (!plan.tee) return plan.courseName;
  return `${plan.courseName}, ${plan.tee.name}${/\btees?\b/i.test(plan.tee.name) ? '' : ' tees'}`;
}
