/**
 * Who to write to next: one main contact at each school nobody has written to, the best fit first. Today's list and the
 * Gmail batch both read this, so the batch goes to the people the list shows. Pure.
 *
 * A school is left out while a sequence is emailing anyone there. The best fit is a conference that has customers, then
 * the division they are in; a priority set by hand outranks both.
 */
import type { Coach } from '../../crm-config';
import { isEnrollmentWorking, type EnrollmentState } from '../enrollment-state';

const WEEK = 7 * 86_400_000;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
/** High is 30 and Hot is 60, which is more than any conference is worth. */
const PRIORITY = 30;
/** How small a program is, where nobody in the conference is a customer yet. */
const BY_DIVISION: Record<string, number> = { D3: 15, NAIA: 12, D2: 12, JUCO: 8, D1: 5 };
const RANK: Record<string, number> = { head_coach: 5, director: 4, associate_head_coach: 3, assistant_coach: 2, volunteer: 1 };

export interface Reach {
  coach: Coach;
  /** Why they are this high, in words. */
  why: string;
}

const key = (value: string | null | undefined) => (value ?? '').trim().toLowerCase();
const role = (c: Coach) => key(c.role_level);

/** Someone who decides. An unread title counts only for the school's main contact, and an assistant never does. */
export function decides(c: Coach): boolean {
  if (role(c) === 'assistant_coach' || role(c) === 'volunteer') return false;
  return role(c) === 'head_coach' || role(c) === 'director' || role(c) === 'associate_head_coach' || c.is_primary_contact === true;
}

/** Where the customers are, counted from the list itself: one per school. */
function customers(coaches: readonly Coach[]) {
  const schools = new Map(coaches.filter((c) => c.status === 'won').map((c) => [key(c.school) || c.id, c] as const));
  const conferences = new Map<string, number>();
  const divisions = new Map<string, number>();
  const add = (to: Map<string, number>, name: string) => { if (name) to.set(name, (to.get(name) ?? 0) + 1); };
  for (const c of schools.values()) {
    add(conferences, key(c.conference));
    add(divisions, key(c.division));
  }
  return { total: schools.size, conferences, divisions };
}

export function reachOut({ coaches, enrollments = {}, exclude, now = Date.now() }: {
  coaches: readonly Coach[];
  /** By coach id. */
  enrollments?: Readonly<Record<string, EnrollmentState | undefined>>;
  /** People already listed elsewhere. */
  exclude?: ReadonlySet<string>;
  now?: number;
}): Reach[] {
  const { total, conferences, divisions } = customers(coaches);
  const near = (c: Coach) => conferences.get(key(c.conference)) ?? 0;
  const place = (c: Coach) => (near(c) > 0 ? 20 + 5 * Math.min(near(c), 4) : BY_DIVISION[key(c.division).toUpperCase()] ?? 0);
  const fit = (c: Coach) => place(c) + c.priority * PRIORITY;
  const why = (c: Coach) => {
    const division = key(c.division).toUpperCase();
    const same = divisions.get(key(c.division)) ?? 0;
    const words =
      near(c) > 0 ? `${c.conference} · ${near(c)} customer${near(c) === 1 ? '' : 's'}`
      : !division ? 'New lead'
      : same > 0 ? `${division} · ${same} of ${total} customers`
      : `${division} · no customers yet`;
    return c.priority > 0 && c.priority * PRIORITY >= place(c) ? `High priority · ${words}` : words;
  };
  /** The main contact first, then who is most senior, then the better fit. */
  const better = (a: Coach, b: Coach) =>
    Number(b.is_primary_contact) - Number(a.is_primary_contact)
    || (RANK[role(b)] ?? 0) - (RANK[role(a)] ?? 0)
    || fit(b) - fit(a)
    || a.name.localeCompare(b.name);

  const beingEmailed = new Set(coaches.filter((c) => isEnrollmentWorking(enrollments[c.id], now)).map((c) => key(c.school)));
  const bySchool = new Map<string, Coach>();
  for (const c of coaches) {
    if (c.status !== 'new_lead' || exclude?.has(c.id) || !decides(c)) continue;
    if (!c.email || !EMAIL.test(c.email.trim()) || (c.email_status && c.email_status !== 'valid')) continue;
    if (c.last_contacted_at && Date.parse(c.last_contacted_at) >= now - WEEK) continue;
    const school = key(c.school);
    if (!school || beingEmailed.has(school)) continue;
    const known = bySchool.get(school);
    if (!known || better(c, known) < 0) bySchool.set(school, c);
  }
  return [...bySchool.values()]
    .sort((a, b) => fit(b) - fit(a) || a.conference.localeCompare(b.conference) || a.name.localeCompare(b.name))
    .map((coach) => ({ coach, why: why(coach) }));
}
