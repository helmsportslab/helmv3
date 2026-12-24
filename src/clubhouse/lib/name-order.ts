/**
 * The one rule for a list in last-name order (REC-C24): by the saved last name when the row carries it, else by the last
 * word of the name that isn't a suffix. Splitting the full name on spaces put "Zed Alpha " (a stray space) first of all
 * and "Bo Carter Jr." under J.
 */
export interface NamedRow {
  name: string;
  /** The last name as it was saved. A row built without it falls back to the full name. */
  lastName?: string | null;
}

const SUFFIX = /^(?:jr|sr|ii|iii|iv|v)\.?$/i;

const words = (text: string) => text.trim().split(/\s+/).filter(Boolean);

export function lastNameOf(row: NamedRow): string {
  const saved = (row.lastName ?? '').trim();
  // "Jr." alone in the last name field is not a last name.
  if (saved && !SUFFIX.test(saved)) return saved;
  const all = words(row.name);
  const named = all.filter((w, i) => i === 0 || !SUFFIX.test(w.replace(/,$/, '')));
  return (named[named.length - 1] ?? '').replace(/,$/, '');
}

/** Last name, then the whole name, so two players who share a last name keep one order everywhere. */
export function byLastName(a: NamedRow, b: NamedRow): number {
  return lastNameOf(a).localeCompare(lastNameOf(b)) || a.name.trim().localeCompare(b.name.trim());
}
