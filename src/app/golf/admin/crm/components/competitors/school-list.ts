/** His schools and what they use, for the lists and counts in Competitors. Pure: nothing here decides how sure a use is. */
import { ANY_APP, isGolf, type CompetitorIndex, type Competitors, type FoundWord, type Product, type SchoolName, type SchoolUse, type Use } from '@/lib/crm/competitors';
import { schoolKey } from '@/lib/crm/school-key';
import type { Coach } from '../../crm-config';

export interface SchoolRow {
  key: string;
  /** As it is written on his coaches. */
  school: string;
  division: string | null;
  coaches: number;
  uses: readonly Use[];
}

/** One row for each of his schools, by name. Two spellings he said are one school are one row, under the one with more coaches. */
export function schoolRows(coaches: readonly Pick<Coach, 'school' | 'division'>[], index: CompetitorIndex): SchoolRow[] {
  const spellings = new Map<string, Map<string, { school: string; division: string | null; coaches: number }>>();
  for (const { school, division } of coaches) {
    if (!schoolKey(school)) continue;
    const key = index.keyOf(school);
    const at = spellings.get(key) ?? new Map<string, { school: string; division: string | null; coaches: number }>();
    spellings.set(key, at);
    const own = at.get(schoolKey(school));
    if (own) own.coaches += 1;
    else at.set(schoolKey(school), { school: school.trim(), division: division ?? null, coaches: 1 });
  }
  return [...spellings].map(([key, at]) => {
    const all = [...at.values()];
    const main = all.reduce((a, b) => (b.coaches > a.coaches ? b : a));
    return { key, school: main.school, division: main.division, coaches: all.reduce((n, s) => n + s.coaches, 0), uses: index.bySchool.get(key) ?? [] };
  }).sort((a, b) => a.school.localeCompare(b.school));
}

/** How many of his schools have anything on file about each product. */
export function schoolsByProduct(rows: readonly SchoolRow[]): Map<string, number> {
  const counts = new Map<string, number>();
  for (const { uses } of rows) for (const { productId } of uses) counts.set(productId, (counts.get(productId) ?? 0) + 1);
  return counts;
}

/** Closest rival first, then the one most of his schools use, then by name. */
export const byCloseness = (schools: ReadonlyMap<string, number>) => (a: Product, b: Product): number =>
  b.closeness - a.closeness || (schools.get(b.id) ?? 0) - (schools.get(a.id) ?? 0) || a.shortName.localeCompare(b.shortName);

/** Every school with proof of anything. */
export const ANYTHING = 'any';

export interface SchoolFilter {
  /** A product, any golf app, or anything at all. */
  uses: string;
  word: FoundWord | 'all';
  division: string;
}

export interface FoundSchool extends SchoolRow {
  /** The newest date among the uses that were asked for. */
  newest: Pick<Use, 'newestOn' | 'newestExact'> | null;
}

/** The schools a filter picks, newest proof first. */
export function schoolsUsing(rows: readonly SchoolRow[], { uses, word, division }: SchoolFilter): FoundSchool[] {
  return rows.flatMap((row) => {
    if (division !== 'all' && row.division !== division) return [];
    const asked = row.uses.filter((u) => (uses === ANYTHING || (uses === ANY_APP ? u.product.kind === 'app' : u.productId === uses)) && (word === 'all' || u.word === word));
    if (asked.length === 0) return [];
    const newest = asked.reduce((a, b) => ((b.newestOn ?? '') > (a.newestOn ?? '') ? b : a));
    return [{ ...row, newest: newest.newestOn ? newest : null }];
  }).sort((a, b) => (b.newest?.newestOn ?? '').localeCompare(a.newest?.newestOn ?? '') || a.school.localeCompare(b.school));
}

// ── To check ──

export interface UnsureSchool { row: SchoolRow; uses: Use[] }
export interface UnknownSchool { key: string; school: string; uses: readonly Use[]; suggestions: string[] }
export interface Twins { a: SchoolRow; b: SchoolRow }
export interface Disagreement { use: SchoolUse; product: Product }

export interface ToCheck {
  unsure: UnsureSchool[];
  unknown: UnknownSchool[];
  twins: Twins[];
  disagree: Disagreement[];
  /** What he decided before: names left out or matched, and products he said a school never used. */
  names: SchoolName[];
  never: Array<{ use: SchoolUse; product: Product }>;
}

const LITTLE = new Set(['of', 'the', 'at', 'and']);
const wordsOf = (school: string) => schoolKey(school).split(/[^\p{L}\p{N}]+/u).filter((w) => w && !LITTLE.has(w));
/** The same for "Findlay University" and "University of Findlay". */
const sameWords = (school: string) => wordsOf(school).sort().join(' ');
const initials = (school: string) => wordsOf(school.replace(/[,(].*$/, '')).map((w) => w[0]).join('');

/** His schools that a name could be: the same words in another order, or the letters it goes by. */
function suggest(found: string, rows: readonly SchoolRow[]): string[] {
  const same = rows.filter((r) => sameWords(r.school) === sameWords(found));
  if (same.length > 0) return same.map((r) => r.school);
  if (!/^\p{Lu}{2,6}$/u.test(found.trim())) return [];
  const letters = found.trim().toLowerCase();
  const exact = rows.filter((r) => initials(r.school) === letters);
  return (exact.length > 0 ? exact : rows.filter((r) => initials(r.school) === `${letters}u`)).slice(0, 4).map((r) => r.school);
}

/** His schools for a typed name, or the likeliest ones for a name from research. */
export function searchSchools(rows: readonly SchoolRow[], typed: string, found: string, max = 8): SchoolRow[] {
  const query = schoolKey(typed);
  if (query) return rows.filter((r) => schoolKey(r.school).includes(query)).slice(0, max);
  const words = new Set(wordsOf(found).filter((w) => w !== 'university' && w !== 'college'));
  return rows
    .map((row) => ({ row, shared: wordsOf(row.school).filter((w) => words.has(w)).length }))
    .filter(({ shared }) => shared > 0)
    .sort((a, b) => b.shared - a.shared || a.row.school.length - b.row.school.length)
    .slice(0, max)
    .map(({ row }) => row);
}

const golfProof = (uses: readonly Use[]) => uses.some((u) => isGolf(u.programs));

/**
 * Two spellings worth asking about. When each has golf proof of its own and none of it is the same, research told them
 * apart already: College of the Holy Cross and Holy Cross College are two schools.
 */
function mayBeOne({ a, b }: Twins): boolean {
  if (!golfProof(a.uses) || !golfProof(b.uses)) return golfProof(a.uses) || golfProof(b.uses);
  return a.uses.some((u) => b.uses.some((v) => v.productId === u.productId));
}

/** Research found something new since he answered, and it points the other way. */
function disagrees({ answer, answeredAt, foundWord, newestFoundAt }: SchoolUse): boolean {
  if (!answer || !answeredAt || !newestFoundAt || Date.parse(newestFoundAt) <= Date.parse(answeredAt)) return false;
  return answer === 'uses' ? foundWord === 'past' : foundWord === 'confirmed' || foundWord === 'likely';
}

/** Only what research can't settle by itself. */
export function findToCheck(rows: readonly SchoolRow[], index: CompetitorIndex, { uses, names }: Competitors): ToCheck {
  const his = new Set(rows.map((r) => r.key));
  const decided = new Map(names.map((n) => [n.foundKey, n.school] as const));

  const byWords = new Map<string, SchoolRow[]>();
  for (const row of rows) byWords.set(sameWords(row.school), [...(byWords.get(sameWords(row.school)) ?? []), row]);

  const unknown = [...index.bySchool].filter(([key, some]) => !his.has(key) && golfProof(some));
  const withProduct = (use: SchoolUse) => { const product = index.products.get(use.productId); return product ? [{ use, product }] : []; };
  return {
    unsure: rows.flatMap((row) => {
      const some = row.uses.filter((u) => u.word === 'unsure' && u.product.kind === 'app');
      return some.length > 0 ? [{ row, uses: some }] : [];
    }),
    unknown: unknown
      .map(([key, some]) => ({ key, school: some[0]!.school, uses: some, suggestions: suggest(some[0]!.school, rows) }))
      .sort((a, b) => b.suggestions.length - a.suggestions.length || a.school.localeCompare(b.school)),
    twins: [...byWords.values()].flatMap((same) => same.flatMap((a, i) => same.slice(i + 1).map((b) => ({ a, b }))))
      // Both kept as schools of their own means he was asked before.
      .filter((pair) => mayBeOne(pair) && !(decided.has(schoolKey(pair.a.school)) && decided.has(schoolKey(pair.b.school)))),
    disagree: uses.filter(disagrees).flatMap(withProduct),
    names: names.filter((n) => n.school === null || schoolKey(n.school) !== n.foundKey),
    never: uses.filter((u) => u.word === 'no' && !disagrees(u)).flatMap(withProduct),
  };
}

/** One for each yes or no: a school with two unsure apps is two questions. */
export const unsureCount = (check: ToCheck): number => check.unsure.reduce((n, { uses }) => n + uses.length, 0);
export const openCount = (check: ToCheck): number => unsureCount(check) + check.unknown.length + check.twins.length + check.disagree.length;
