/** What the list itself shows is wrong: found in the browser, from the coaches already loaded. */
import { compareNames, personName, schoolKey, sharesFirstName } from '@/lib/crm/coach-pages/names';
import { digitsOf } from '@/lib/crm/coach-pages/phone';
import type { CoachUpdate } from '@/app/golf/actions/crm-coach-pages';
import type { NewPerson } from '@/lib/crm/coach-pages/find-changes';
import type { Coach } from '../../crm-config';

type Row = Pick<Coach, 'id' | 'name' | 'school' | 'title' | 'email' | 'phone'>;
export type Team = 'all' | 'mens' | 'womens';

/** Somebody whose page doesn't say belongs to either. */
export const onTeam = (program: string | null, team: Team) => team === 'all' || !program || program === 'both' || program === team;

/** A cell no page calls one. */
export const isLikely = ({ kind, person }: Pick<CoachUpdate, 'kind' | 'person'>) => kind === 'cell' && !!person && 'likely' in person;

export function numbersOnFile(coaches: ReadonlyArray<Pick<Coach, 'program' | 'phone' | 'cell_phone'>>) {
  return (['mens', 'womens'] as const).map((team) => {
    const mine = coaches.filter((c) => onTeam(c.program, team));
    const cell = mine.filter((c) => c.cell_phone?.trim()).length;
    const phone = mine.filter((c) => !c.cell_phone?.trim() && c.phone?.trim()).length;
    return { team, total: mine.length, cell, phone, neither: mine.length - cell - phone };
  });
}

const grouped = <T,>(items: readonly T[], keyOf: (item: T) => string): Map<string, T[]> => {
  const groups = new Map<string, T[]>();
  for (const item of items) {
    const key = keyOf(item);
    if (key) groups.set(key, [...(groups.get(key) ?? []), item]);
  }
  return groups;
};

/** The same address on two coaches, or the same name twice at a school. */
export function countDuplicates(coaches: readonly Row[]): number {
  const twice = (keyOf: (c: Row) => string) => [...grouped(coaches, keyOf).values()].filter((group) => group.length > 1);
  const byEmail = twice((c) => c.email?.trim().toLowerCase() ?? '');
  const seen = new Set(byEmail.flat().map((c) => c.id));
  const byName = twice((c) => `${c.name.trim().toLowerCase()}|${schoolKey(c.school)}`).filter((group) => !group.every((c) => seen.has(c.id)));
  return byEmail.length + byName.length;
}

export interface SharedNumber<T> {
  phone: string;
  coaches: T[];
  /** At more than one school, which an office line never is. */
  acrossSchools: boolean;
}

export function sharedNumbers<T extends Row>(coaches: readonly T[]): Array<SharedNumber<T>> {
  return [...grouped(coaches, (c) => { const digits = digitsOf(c.phone); return digits.length === 10 ? digits : ''; }).values()]
    .filter((group) => group.length > 1)
    .map((group) => ({ phone: group[0]!.phone!, coaches: group, acrossSchools: new Set(group.map((c) => schoolKey(c.school))).size > 1 }))
    .sort((a, b) => Number(b.acrossSchools) - Number(a.acrossSchools) || b.coaches.length - a.coaches.length);
}

/** A title that picked up something else from the page: an address, a number, a bar or its own words twice. */
export function isOddTitle(title: string | null): boolean {
  if (!title?.trim()) return false;
  if (/[@|]|https?:|\d{3}[-. ]\d{4}|\bseason\b/i.test(title) || title.length > 90) return true;
  return /\b(head|assistant|coach)\b.*\b\1\b.*\b\1\b/i.test(title) || /\b((?:wo)?men['’]?s golf)\b.*\b\1\b/i.test(title);
}

/** Someone of that name or address on file at another school: perhaps the same coach, who moved. */
export function movedFrom(coaches: readonly Row[]): (update: CoachUpdate) => Row | null {
  const byLast = grouped(coaches, (c) => personName(c.name)?.last ?? '');
  const byEmail = new Map(coaches.flatMap((c) => (c.email ? [[c.email.trim().toLowerCase(), c] as const] : [])));
  return (update) => {
    const person = update.person as NewPerson | null;
    if (update.kind !== 'new_coach' || !person) return null;
    const known = (person.email && byEmail.get(person.email)) || (byLast.get(personName(person.name)?.last ?? '') ?? []).find((c) => compareNames(c.name, person.name) === 'same');
    return known && schoolKey(known.school) !== schoolKey(update.school) ? known : null;
  };
}

/** A coach the page leaves out and a new one there with the same first name may be one person under a new last name. Both ways, by suggestion id. */
export function renamed(updates: readonly CoachUpdate[], coaches: ReadonlyMap<string, Pick<Coach, 'name'>>): ReadonlyMap<string, string> {
  const pairs = new Map<string, string>();
  const added = grouped(updates.filter((u) => u.kind === 'new_coach'), (u) => schoolKey(u.school));
  for (const gone of updates) {
    const old = gone.kind === 'not_listed' && !gone.new_value && coaches.get(gone.coach_id!)?.name;
    if (!old) continue;
    for (const update of added.get(schoolKey(gone.school)) ?? []) {
      const { name } = update.person as NewPerson;
      if (sharesFirstName(old, name)) pairs.set(gone.id, name).set(update.id, old);
    }
  }
  return pairs;
}

/** The coaches with what was approved, so the list needn't load again. A new coach or address takes a reload. */
export function withUpdates(coaches: Coach[], approved: readonly CoachUpdate[]): Coach[] {
  const byCoach = grouped(approved, (update) => update.coach_id ?? '');
  if (byCoach.size === 0) return coaches;
  return coaches.flatMap((coach) => {
    const mine = byCoach.get(coach.id);
    if (!mine) return [coach];
    if (mine.some((update) => update.kind === 'not_listed')) return [];
    const next = { ...coach };
    for (const { kind, new_value: value, person } of mine) {
      if (kind === 'phone') next.phone = value;
      if (kind === 'cell') next.cell_phone = value;
      if (kind === 'program') next.program = value as Coach['program'];
      if (kind === 'title') {
        next.title = value;
        if (person && 'role' in person) next.role_level = person.role;
      }
    }
    return [next];
  });
}
