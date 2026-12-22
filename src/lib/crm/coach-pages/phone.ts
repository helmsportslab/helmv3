/** Phone numbers as staff pages write them. */
export interface PageNumbers {
  phone: string | null;
  /** Only a number the page itself calls a cell or a mobile. */
  cell: string | null;
}

const NUMBER = /(?<![\d-])(?:\+?1[\s.-]{0,2})?\(?([2-9]\d{2})\)?[\s./\u00a0–-]{0,3}([2-9]\d{2})[\s.\u00a0–-]{0,3}(\d{4})(?!\d)(?:[\s,;]{0,2}(?:x|ext\.?|extension)[\s.:]{0,2}(\d{1,6})\b)?/gi;

export const digitsOf = (phone: string | null | undefined) => (phone ?? '').replace(/(?:x|ext).*$/i, '').replace(/\D/g, '').replace(/^1(?=\d{10}$)/, '');

/** `columnIsCell`: the column's own heading says cell or mobile. */
export function readNumbers(text: string, columnIsCell = false): PageNumbers {
  const found: PageNumbers = { phone: null, cell: null };
  let from = 0;
  for (const match of text.matchAll(NUMBER)) {
    const number = `${match[1]}-${match[2]}-${match[3]}${match[4] ? ` ext. ${match[4]}` : ''}`;
    const before = text.slice(from, match.index).toLowerCase();
    const after = text.slice(match.index + match[0].length, match.index + match[0].length + 12).toLowerCase();
    from = match.index + match[0].length;
    if (/fax/.test(before.slice(-12)) || /^\s*\(?fax/.test(after)) continue;
    // A bare “C:” counts only on a page that also writes “O:” or “W:”.
    const labelled = /(?:cell|mobile)[^a-z]*(?:phone|number)?[^a-z]*$/.test(before) || /^\s*[([-]?\s*(?:cell|mobile|c\))/.test(after)
      || (/\bc\s*[:.)]\s*$/.test(before) && /\b[ow]\s*[:.)]/i.test(text));
    const isOffice = /(?:office|work|desk)[^a-z]*(?:phone|number)?[^a-z]*$/.test(before);
    if ((labelled || columnIsCell) && !isOffice) found.cell ??= number;
    else found.phone ??= number;
  }
  return found;
}

/** Every number in a text, by its digits. */
export const numbersIn = (text: string): Set<string> => new Set([...text.matchAll(NUMBER)].map((m) => `${m[1]}${m[2]}${m[3]}`));

/** Numbers a page gives to a place: “Golf (M) 555-255-0100”, or “Main office:” with the number on the next line. */
export function placeNumbers(lines: readonly string[]): Set<string> {
  const places = new Set<string>();
  for (const [i, line] of lines.entries()) {
    const at = line.search(NUMBER);
    if (at < 0) continue;
    const label = line.slice(0, at).replace(/[^a-z]+/gi, ' ').trim() || (lines[i - 1] ?? '');
    if (label.length < 40 && /\b(?:golf|main|department|athletics|pro shop|course|clubhouse|cent(?:er|re)|front desk)\b/i.test(label) && !/coach|director|assistant|manager|coordinator|trainer|@/i.test(label)) for (const number of numbersIn(line)) places.add(number);
  }
  return places;
}

/**
 * Whether a number is somebody's own, which is nearly always a cell. A college's office lines share their first six
 * digits, so where five or more people do, a number that shares its own with nobody is not one of them. It stays
 * "probably": a page that says cell is the only proof.
 */
export function ownNumbers(people: ReadonlyArray<{ name: string; phone: string | null }>, places: ReadonlySet<string> = new Set()): (phone: string | null) => boolean {
  const users = new Map<string, Set<string>>();
  for (const { name, phone } of people) {
    const digits = digitsOf(phone);
    if (digits.length === 10) users.set(digits.slice(0, 6), (users.get(digits.slice(0, 6)) ?? new Set()).add(name.toLowerCase()));
  }
  const hasOffice = [...users.values()].some((names) => names.size >= 5);
  return (phone) => {
    const digits = digitsOf(phone);
    return hasOffice && digits.length === 10 && !places.has(digits) && !/x|ext/i.test(phone!) && !/^8(?:00|33|44|55|66|77|88)/.test(digits) && (users.get(digits.slice(0, 6))?.size ?? 0) <= 1;
  };
}
