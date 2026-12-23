/**
 * What a school's page says that the CRM doesn't. Every difference is a suggestion somebody approves; nothing here
 * writes to a coach. A name that isn't on the page is only that: people are left off pages, and pages go stale.
 */
import { cutTo } from './html-tree';
import { compareNames, nameKey, trimmed } from './names';
import { digitsOf } from './phone';
import { isGolf, isSupport, rankOf, teamsIn, type StaffPerson, type Team } from './read-staff';
import { isSame, type CoachOnFile, type SchoolOnFile, type SchoolRead, type SeenCoach, type SeenPerson } from './read-school';

export type ChangeKind = 'phone' | 'cell' | 'email' | 'title' | 'program' | 'not_listed' | 'new_coach';
export type Program = CoachOnFile['program'];

/** A coach the CRM already has, archived or at another school as well. */
export interface CoachRef {
  coach_id: string;
  name: string;
  school: string;
  archived: boolean;
}

/** The CRM has this address on another coach, so the suggestion can be looked at and skipped, never approved. */
export interface Held {
  heldBy: CoachRef;
}

export interface NewPerson extends Partial<Held> {
  name: string;
  title: string;
  email: string | null;
  phone: string | null;
  cell: string | null;
  /** The page doesn't say what `phone` is. */
  unlabelled?: true;
  /** crm_coaches.role_level. */
  role: string;
  /** Null where the page doesn't say which team. */
  program: Program | null;
  /** For a school the CRM has nobody at, as the NCAA lists it. */
  division: string;
  conference: string | null;
  newSchool: boolean;
  /** Somebody in the CRM who may be the same person. */
  perhaps?: CoachRef;
}

/** With a title, the role it means. With an address, who has it. With a phone, that the page doesn't say what it is. */
export type ChangeDetail = NewPerson | { role: string } | Held | { unlabelled: true };

export interface Change {
  /** The same finding always has the same key, so one that was skipped isn't suggested again. */
  key: string;
  kind: ChangeKind;
  coachId: string | null;
  /** What the CRM has now. For a coach who isn't listed, their name. */
  oldValue: string | null;
  newValue: string | null;
  person: ChangeDetail | null;
  page: string;
}

export interface PageCheck {
  coachId: string;
  listed: boolean;
  page: string;
}

const ROLES = { head: 'head_coach', associate: 'associate_head_coach', assistant: 'assistant_coach', director: 'director', other: null } as const;
/** The longest title the table takes. */
const TITLE = 200;
/** The longest other job it takes. A longer one is refused, and the whole school's read with it. */
const JOB = 40;

const programOf = (teams: readonly Team[]): Program | null => (teams.length === 2 ? 'both' : teams[0] ?? null);
const known = (value: string | null | undefined) => trimmed(value ?? '') || null;
const addressOf = (coach: CoachOnFile) => known(coach.email)?.toLowerCase() ?? null;
const refTo = ({ id, name, school, is_archived }: CoachOnFile): CoachRef => ({ coach_id: id, name, school: trimmed(school), archived: is_archived });

/** The job in the room there is for it, cut at a word. */
const shortJob = (job: string) => (job.length <= JOB ? job : `${cutTo(job, JOB - 1).replace(/(?<=\S)\s+\S*$/, '')}…`);

/** `crm`: every coach in it, archived ones too, because an address can be on file at another school. */
export function findChanges(school: SchoolOnFile, read: SchoolRead, crm: readonly CoachOnFile[]): { changes: Change[]; checks: PageCheck[] } {
  const changes: Change[] = [];
  const checks: PageCheck[] = [];
  if (read.result !== 'read' || !read.page) return { changes, checks };

  const active = school.coaches.filter((coach) => !coach.is_archived);
  const seen = active.map((coach) => ({ coach, ...find(coach, school, read) }));
  // When not one of them is there, it is the reader or the page that is wrong more often than all of them having left.
  const knowsAnyone = seen.some(({ golf, other, renewed }) => golf ?? other ?? renewed);

  for (const { coach, golf, other, renewed } of seen) {
    const person = golf ?? other;
    if (person) {
      checks.push({ coachId: coach.id, listed: true, page: person.page });
      const job = !golf && couldTell(coach, read) ? otherJob(coach, person) : null;
      if (job) changes.push({ key: `gone:${coach.id}:${job.toLowerCase()}`, kind: 'not_listed', coachId: coach.id, oldValue: coach.name, newValue: shortJob(job), person: null, page: person.page });
      else changes.push(...differences(coach, person, school, crm), ...(golf ? golfDifferences(coach, golf, read.settled) : []));
      continue;
    }
    if (renewed) {
      // The name is theirs and the address isn't. Whether it is them is asked about the address alone; the rest follows once that is settled.
      checks.push({ coachId: coach.id, listed: true, page: renewed.page });
      changes.push(...emailChange(coach, renewed, school, crm));
      continue;
    }
    // The same last name may be them under another first name, or somebody else. Too little to say anything, unless
    // that somebody is another coach the CRM has here.
    const unsure = [...read.golf, ...read.others].some((someone) => {
      const names = compareNames(coach.name, someone.name);
      return names !== 'different' && !(names === 'maybe' && school.coaches.some((other) => other.id !== coach.id && isSame(other, someone)));
    });
    if (!knowsAnyone || !couldTell(coach, read) || unsure) continue;
    checks.push({ coachId: coach.id, listed: false, page: read.page });
    changes.push({ key: `gone:${coach.id}`, kind: 'not_listed', coachId: coach.id, oldValue: coach.name, newValue: null, person: null, page: read.page });
  }

  const renewed = new Set(seen.map((one) => one.renewed));
  for (const person of read.golf) {
    if (renewed.has(person) || school.coaches.some((coach) => isSame(coach, person))) continue;
    const named = school.coaches.map((coach) => ({ coach, names: compareNames(coach.name, person.name) })).filter(({ names }) => names !== 'different');
    // Bill or William, and one of the two has no address: most likely the same person, and nothing shows it.
    if (named.some(({ coach, names }) => names === 'related' && !(addressOf(coach) && person.email))) continue;
    const role = ROLES[rankOf(person.title)];
    if (!role || ((role === 'assistant_coach' || role === 'associate_head_coach') && !person.email && !person.phone)) continue;
    const key = `new:${school.key}:${nameKey(person.name)}`;
    if (changes.some((change) => change.key === key)) continue;
    const holder = person.email ? crm.find((coach) => addressOf(coach) === person.email) : undefined;
    const closest = (['same', 'related', 'maybe'] as const).flatMap((how) => named.filter(({ names }) => names === how))[0]?.coach
      // Coaches move. One name at two schools is a question, not an answer.
      ?? crm.find((coach) => coach.id !== holder?.id && compareNames(coach.name, person.name) === 'same');
    changes.push({
      key, kind: 'new_coach', coachId: null, oldValue: null, newValue: null, page: person.page,
      person: {
        name: person.name, title: cutTo(person.title, TITLE), email: person.email, phone: person.phone, cell: person.cell, ...(person.phone && person.unlabelled ? { unlabelled: true } : {}), role,
        program: programOf(person.teams), division: school.division, conference: school.conference ?? null, newSchool: school.coaches.length === 0,
        ...(holder ? { heldBy: refTo(holder) } : closest ? { perhaps: refTo(closest) } : {}),
      },
    });
  }
  return { changes, checks };
}

/** Whether these pages would have shown the coach: a directory that lists the golf staff, or their own team's page. */
function couldTell(coach: CoachOnFile, read: SchoolRead): boolean {
  if (!read.complete) return false;
  if (read.directory) return true;
  if (coach.program !== 'both') return read.teams.includes(coach.program);
  return read.teams.length > 0 && (['mens', 'womens'] as const).every((team) => read.teams.includes(team) || read.settled.includes(team));
}

/** What the page has them down as, when that isn't golf. An athletic director who coaches golf as well is often listed once, for the first job. */
function otherJob(coach: CoachOnFile, person: StaffPerson): string | null {
  if (!person.title || /athletic|\/|&/i.test(coach.title ?? '')) return null;
  if (!isSupport(person.title) && (isGolf(person.title) || isGolf(person.section))) return null;
  return cutTo(person.section && /^(?:(?:head|associate|assistant|interim|volunteer) )*coach$/i.test(person.title) ? `${person.title}, ${person.section}` : person.title, TITLE);
}

/** The coach on the page. By address first: two coaches at a school can share a name. `renewed` has their very name and another address. */
function find(coach: CoachOnFile, school: SchoolOnFile, read: SchoolRead): { golf?: SeenCoach; other?: SeenPerson; renewed?: SeenCoach } {
  const pick = <T extends StaffPerson>(people: readonly T[]) => {
    const theirs = people.filter((person) => isSame(coach, person));
    return theirs.find((person) => person.email && person.email === addressOf(coach)) ?? theirs[0];
  };
  const golf = pick(read.golf);
  const other = golf ? undefined : pick(read.others);
  if (golf || other) return { golf, other };
  // Unless the school has another coach of that address: then the row is about them.
  return { renewed: read.golf.find((person) => compareNames(coach.name, person.name) === 'same' && !school.coaches.some((someone) => someone.id !== coach.id && isSame(someone, person))) };
}

const change = (coach: CoachOnFile, page: string, kind: ChangeKind, oldValue: string | null, newValue: string, over: { sameAs?: string; person?: Change['person'] } = {}): Change =>
  ({ key: `${kind}:${coach.id}:${over.sameAs ?? newValue.toLowerCase()}`, kind, coachId: coach.id, oldValue, newValue, person: over.person ?? null, page });

function differences(coach: CoachOnFile, person: SeenPerson, school: SchoolOnFile, crm: readonly CoachOnFile[]): Change[] {
  const found: Change[] = [];
  const [phone, cell] = [known(coach.phone), known(coach.cell_phone)];
  const same = (a: string | null, b: string | null) => digitsOf(a) === digitsOf(b);

  if (person.cell && !same(cell, person.cell)) found.push(change(coach, person.page, 'cell', cell, person.cell, { sameAs: digitsOf(person.cell) }));
  if (person.phone && !same(person.phone, phone) && !same(person.phone, cell) && !same(person.phone, person.cell)) {
    found.push(change(coach, person.page, 'phone', phone, person.phone, { sameAs: digitsOf(person.phone), person: person.unlabelled ? { unlabelled: true } : null }));
  }
  found.push(...emailChange(coach, person, school, crm));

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

function emailChange(coach: CoachOnFile, person: SeenPerson, school: SchoolOnFile, crm: readonly CoachOnFile[]): Change[] {
  if (!person.email || person.email === addressOf(coach)) return [];
  const holder = crm.find((other) => other.id !== coach.id && addressOf(other) === person.email);
  // A colleague's address on their row is the page's mistake, not a change.
  if (holder && !holder.is_archived && school.coaches.some((other) => other.id === holder.id)) return [];
  return [change(coach, person.page, 'email', known(coach.email), person.email, { person: holder ? { heldBy: refTo(holder) } : null })];
}

function titleChange(coach: CoachOnFile, person: SeenPerson, title: string | null): Change {
  const role = ROLES[rankOf(person.title)];
  return change(coach, person.page, 'title', title, cutTo(person.title, TITLE), { person: role ? { role } : null });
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
