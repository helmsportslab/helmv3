/**
 * What a school's page says that the CRM doesn't. Every difference is a suggestion somebody approves; nothing here
 * writes to a coach. A name that isn't on the page is only that: people are left off pages, and pages go stale.
 */
import { compareNames } from './names';
import { digitsOf, ownNumbers } from './phone';
import { isGolf, isSupport, rankOf, teamsIn, type StaffPerson, type Team } from './read-staff';
import { isSame, type CoachOnFile, type SchoolOnFile, type SchoolRead, type SeenCoach } from './read-school';

export type ChangeKind = 'phone' | 'cell' | 'email' | 'title' | 'program' | 'not_listed' | 'new_coach';
export type Program = CoachOnFile['program'];

export interface NewPerson {
  name: string;
  title: string;
  email: string | null;
  phone: string | null;
  cell: string | null;
  /** Their own number by the look of it. The page doesn't call it a cell. */
  likelyCell: string | null;
  /** crm_coaches.role_level. */
  role: string;
  /** Null where the page doesn't say which team. */
  program: Program | null;
  /** For a school the CRM has nobody at, as the NCAA lists it. */
  division: string;
  conference: string | null;
  newSchool: boolean;
}

export interface Change {
  /** The same finding always has the same key, so one that was skipped isn't suggested again. */
  key: string;
  kind: ChangeKind;
  coachId: string | null;
  oldValue: string | null;
  newValue: string | null;
  /** Who a new coach is. With a title, the role it means. With a cell, that the page doesn't call it one. */
  person: NewPerson | { role: string } | { likely: true } | null;
  page: string;
}

export interface PageCheck {
  coachId: string;
  listed: boolean;
  page: string;
}

const ROLES: Readonly<Record<string, string>> = { head: 'head_coach', associate: 'associate_head_coach', assistant: 'assistant_coach', director: 'director' };

const programOf = (teams: readonly Team[]): Program | null => (teams.length === 2 ? 'both' : teams[0] ?? null);
const known = (value: string | null | undefined) => value?.trim() || null;

export function findChanges(school: SchoolOnFile, read: SchoolRead): { changes: Change[]; checks: PageCheck[] } {
  const changes: Change[] = [];
  const checks: PageCheck[] = [];
  if (read.result !== 'read' || !read.page) return { changes, checks };

  const active = school.coaches.filter((coach) => !coach.is_archived);
  const isOwn = ownNumbers([...read.golf, ...read.others], read.places);
  for (const coach of active) {
    const golf = pick(coach, read.golf);
    const person = golf ?? pick(coach, read.others);
    if (person) {
      checks.push({ coachId: coach.id, listed: true, page: person.page });
      const job = !golf && read.complete ? otherJob(coach, person) : null;
      if (job) changes.push({ key: `gone:${coach.id}:${job.toLowerCase()}`, kind: 'not_listed', coachId: coach.id, oldValue: null, newValue: job, person: null, page: person.page });
      else changes.push(...differences(coach, person, active, isOwn), ...(golf ? golfDifferences(coach, golf, read.settled) : []));
      continue;
    }
    // The same last name may be them under another first name, or somebody else. Too little to say anything.
    const unsure = [...read.golf, ...read.others].some((other) => compareNames(coach.name, other.name) === 'maybe');
    if (!read.complete || unsure) continue;
    checks.push({ coachId: coach.id, listed: false, page: read.page });
    changes.push({ key: `gone:${coach.id}`, kind: 'not_listed', coachId: coach.id, oldValue: null, newValue: null, person: null, page: read.page });
  }

  for (const person of read.golf) {
    if (school.coaches.some((coach) => isSame(coach, person) || compareNames(coach.name, person.name) === 'maybe')) continue;
    const rank = rankOf(person.title);
    if (rank === 'other' || ((rank === 'assistant' || rank === 'associate') && !person.email && !person.phone)) continue;
    const { name, title, email, phone, cell, likelyCell } = person;
    changes.push({
      key: `new:${school.key}:${email ?? name.toLowerCase()}`, kind: 'new_coach', coachId: null, oldValue: null, newValue: null, page: person.page,
      person: {
        name, title, email, phone: likelyCell && digitsOf(likelyCell) === digitsOf(phone) ? null : phone, cell, likelyCell, role: ROLES[rank]!,
        program: programOf(person.teams), division: school.division, conference: school.conference ?? null, newSchool: school.coaches.length === 0,
      },
    });
  }
  return { changes, checks };
}

/** What the page has them down as, when that isn't golf. An athletic director who coaches golf as well is often listed once, for the first job. */
function otherJob(coach: CoachOnFile, person: StaffPerson): string | null {
  if (!person.title || /athletic|\/|&/i.test(coach.title ?? '')) return null;
  if (!isSupport(person.title) && (isGolf(person.title) || isGolf(person.section))) return null;
  return person.section && /^(?:(?:head|associate|assistant|interim|volunteer) )*coach$/i.test(person.title) ? `${person.title}, ${person.section}` : person.title;
}

/** By address first: two coaches at a school can share a name. */
function pick<T extends StaffPerson>(coach: CoachOnFile, people: readonly T[]): T | undefined {
  const email = known(coach.email)?.toLowerCase();
  return (email && people.find((person) => person.email === email)) || people.find((person) => compareNames(coach.name, person.name) === 'same');
}

const change = (coach: CoachOnFile, page: string, kind: ChangeKind, oldValue: string | null, newValue: string, over: { sameAs?: string; person?: Change['person'] } = {}): Change =>
  ({ key: `${kind}:${coach.id}:${over.sameAs ?? newValue.toLowerCase()}`, kind, coachId: coach.id, oldValue, newValue, person: over.person ?? null, page });

function differences(coach: CoachOnFile, person: (StaffPerson | SeenCoach) & { page: string }, everyone: readonly CoachOnFile[], isOwn: (phone: string | null) => boolean): Change[] {
  const found: Change[] = [];
  const [phone, cell] = [known(coach.phone), known(coach.cell_phone)];
  const same = (a: string | null, b: string | null) => digitsOf(a) === digitsOf(b);
  // The number on file may be the cell: one that nobody else in the CRM has, and unlike the school's office lines.
  const onFile = phone && isOwn(phone) && !everyone.some((other) => other.id !== coach.id && same(other.phone, phone)) ? phone : null;
  const likely = ('likelyCell' in person && person.likelyCell) || onFile;

  if (person.cell && !same(cell, person.cell)) found.push(change(coach, person.page, 'cell', cell, person.cell, { sameAs: digitsOf(person.cell) }));
  // Only where there is no cell: what somebody typed in is worth more than a likely one.
  else if (likely && !cell) found.push(change(coach, person.page, 'cell', null, likely, { sameAs: digitsOf(likely), person: { likely: true } }));
  if (person.phone && !same(person.phone, phone) && !same(person.phone, cell) && !same(person.phone, person.cell) && !same(person.phone, likely)) {
    found.push(change(coach, person.page, 'phone', phone, person.phone, { sameAs: digitsOf(person.phone) }));
  }

  const email = known(coach.email);
  // Somebody else's address on their row is the page's mistake, not a change.
  const isTaken = everyone.some((other) => other.id !== coach.id && known(other.email)?.toLowerCase() === person.email);
  if (person.email && person.email !== email?.toLowerCase() && !isTaken) found.push(change(coach, person.page, 'email', email, person.email));

  const title = known(coach.title);
  if (title && person.title && title !== person.title) {
    // “Head Men's Golf Coach” and “Head Coach, Men's Golf” are one job. A different rank is news.
    const [was, is] = [rankOf(title), rankOf(person.title)];
    const interim = /\b(?:interim|acting)\b/i;
    const sameJob = interim.test(title) === interim.test(person.title) && (was === is || (was === 'head' && is === 'director') || (was === 'director' && is === 'head'));
    if (!sameJob) found.push(titleChange(coach, person, title));
  }
  return found;
}

function titleChange(coach: CoachOnFile, person: StaffPerson & { page: string }, title: string | null): Change {
  const role = ROLES[rankOf(person.title)];
  return change(coach, person.page, 'title', title, person.title, { person: role ? { role } : null });
}

/** What only a golf coach's row can say: a title where there is none, and which team. */
function golfDifferences(coach: CoachOnFile, person: SeenCoach, settled: readonly Team[]): Change[] {
  const found: Change[] = [];
  if (!known(coach.title) && person.title) found.push(titleChange(coach, person, null));
  const program = programOf(person.teams);
  // From both teams to one takes the other team's page: a directory may name them once.
  const other = person.teams[0] === 'mens' ? 'womens' : 'mens';
  const proven = coach.program !== 'both' || settled.includes(other) || teamsIn(person.title).length === 1;
  if (program && program !== coach.program && proven) found.push(change(coach, person.page, 'program', coach.program, program));
  return found;
}
