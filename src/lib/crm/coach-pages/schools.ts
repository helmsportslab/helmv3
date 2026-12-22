/** The CRM's coaches as schools, each knowing which email domains are its alone. */
import { baseDomain, domainOf } from '@/lib/crm/unmatched-mail';
import { conferenceOf, membersWithout, ncaaSite, type FoundSite } from './find-site';
import { compareNames, schoolKey, schoolWords, trimmed } from './names';
import { isFromForm, type CoachOnFile, type SchoolOnFile, type SchoolRead } from './read-school';

/** Mailboxes anyone can have, and organisations golf coaches belong to. */
const NOT_A_SCHOOL = /^(?:gmail|yahoo|hotmail|outlook|aol|icloud|me|msn|live|comcast|verizon|att|sbcglobal|bellsouth|cox|charter|pga|lpga)\.(?:com|net|org)$/;

const domainsOf = (coach: CoachOnFile): string[] => {
  const domain = domainOf(coach.email ?? '');
  // A state system shares the end of its addresses: `a.state.edu` can be one college's while `state.edu` is nobody's.
  return domain && !NOT_A_SCHOOL.test(domain) ? [...new Set([domain, baseDomain(domain)])] : [];
};

/** Every school somebody on our side put in the CRM. One whose coaches are all put away still has a team, and a new coach. */
export function groupSchools(coaches: readonly CoachOnFile[], known: ReadonlyMap<string, FoundSite> = new Map()): SchoolOnFile[] {
  const schools = new Map<string, CoachOnFile[]>();
  const usedBy = new Map<string, Set<string>>();
  for (const coach of coaches) {
    const key = schoolKey(coach.school);
    schools.set(key, [...(schools.get(key) ?? []), coach]);
    if (!isFromForm(coach)) for (const domain of domainsOf(coach)) usedBy.set(domain, (usedBy.get(domain) ?? new Set()).add(key));
  }
  return [...schools].flatMap(([key, people]) => {
    const ours = people.filter((coach) => !isFromForm(coach));
    const first = ours.find((coach) => !coach.is_archived) ?? ours[0];
    if (!first) return [];
    const uses = new Map<string, number>();
    for (const domain of ours.flatMap(domainsOf)) if (usedBy.get(domain)!.size === 1) uses.set(domain, (uses.get(domain) ?? 0) + (domain.endsWith('.edu') ? 1.5 : 1));
    // The one most of them use first: a coach with a business address of their own is the exception.
    const ownDomains = new Set([...uses].sort((a, b) => b[1] - a[1]).map(([domain]) => domain));
    return [{ key, school: trimmed(first.school), division: first.division, coaches: people, ownDomains, known: known.get(key) ?? null }];
  });
}

/** The NCAA writes “Midwest” where the CRM has “Midwest Conference”: what most of the CRM's schools in it are filed under. */
function conferenceNames(schools: readonly SchoolOnFile[]): (conference: string | null) => string | null {
  const used = new Map<string, Map<string, number>>();
  for (const { school, division, coaches } of schools) {
    const theirs = conferenceOf(ncaaSite(school, division)?.host ?? '');
    const ours = coaches.find((coach) => coach.conference?.trim())?.conference?.trim();
    if (!theirs || !ours) continue;
    const names = used.get(theirs) ?? new Map<string, number>();
    used.set(theirs, names.set(ours, (names.get(ours) ?? 0) + 1));
  }
  return (conference) => (conference && [...(used.get(conference) ?? [])].sort((a, b) => b[1] - a[1])[0]?.[0]) || conference;
}

/** NCAA members the CRM has nobody at. Most have no golf team, which their own site says. */
export function missingSchools(schools: readonly SchoolOnFile[], known: ReadonlyMap<string, FoundSite> = new Map()): SchoolOnFile[] {
  const nameOf = conferenceNames(schools);
  return membersWithout(schools).map(({ names, site, division, conference }) => {
    const school = names.at(-1)!;
    const key = schoolKey(school);
    return { key, school, division: division!, conference: nameOf(conference), coaches: [], ownDomains: new Set<string>(), known: known.get(key) ?? { host: site, from: 'ncaa' } };
  });
}

/** A “missing” school is in the CRM under another spelling when a coach on its page is, or when they write from an address only one school in the CRM has. */
export function isUnderAnotherName(school: string, read: SchoolRead, everyone: readonly CoachOnFile[]): boolean {
  const coaches = everyone.filter((coach) => !isFromForm(coach));
  const usedBy = new Map<string, Set<string>>();
  for (const coach of coaches) for (const domain of domainsOf(coach)) usedBy.set(domain, (usedBy.get(domain) ?? new Set()).add(schoolKey(coach.school)));
  const named = new Set(schoolWords(school).split(' '));
  const isNear = (other: string) => {
    const theirs = new Set(schoolWords(other).split(' '));
    return [...named].every((word) => theirs.has(word)) || [...theirs].every((word) => named.has(word));
  };
  return read.golf.some(({ name, email }) => {
    // Some pages leave addresses out: the same person at “University of Example” and “University of Example at Town”.
    if (!email) return coaches.some((coach) => compareNames(coach.name, name) === 'same' && isNear(coach.school));
    if ([domainOf(email), baseDomain(domainOf(email))].some((domain) => usedBy.get(domain)?.size === 1)) return true;
    return coaches.some((coach) => {
      const theirs = coach.email?.trim().toLowerCase();
      return !!theirs && (theirs === email || (domainOf(theirs) === domainOf(email) && compareNames(coach.name, name) === 'same'));
    });
  });
}
