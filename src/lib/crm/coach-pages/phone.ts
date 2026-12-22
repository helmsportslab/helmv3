/** Phone numbers as staff pages write them. */
export interface PageNumbers {
  phone: string | null;
  /** Only a number the page itself calls a cell or a mobile. */
  cell: string | null;
  /** The page doesn't say what `phone` is. It could be anything, so it is never called a cell or saved with others in one go. */
  unlabelled?: true;
}

const NUMBER = /(^|[^\d-])(?:\+?1[\s.-]{0,2})?\(?([2-9]\d{2})\)?[\s./\u00a0–-]{0,3}([2-9]\d{2})[\s.\u00a0–-]{0,3}(\d{4})(?!\d)(?:[\s,;]{0,2}(?:x|ext\.?|extension)[\s.:]{0,2}(\d{1,6})\b)?/gi;

/** Where each number starts and ends. No lookbehind: a screen loads this file, and iPhones before iOS 16.4 can't read one. */
const numbersOf = (text: string) => [...text.matchAll(NUMBER)].map(({ 0: all, 1: lead = '', 2: area, 3: exchange, 4: line, 5: extension, index }) => ({ start: index + lead.length, end: index + all.length, digits: [area, exchange, line], extension }));

export const digitsOf = (phone: string | null | undefined) => (phone ?? '').replace(/(?:x|ext).*$/i, '').replace(/\D/g, '').replace(/^1(?=\d{10}$)/, '');

/** One line on one desk: a college's main number with two extensions is two. */
export function sameLine(a: string | null | undefined, b: string | null | undefined): boolean {
  const extension = (phone: string | null | undefined) => /(?:x|ext)\D*(\d+)/i.exec(phone ?? '')?.[1] ?? '';
  return digitsOf(a).length === 10 && digitsOf(a) === digitsOf(b) && extension(a) === extension(b);
}

/** A label that ends right before a number: “Cell:”, “(c)”, “Office Phone -”. With a comma or a bar between, it was about the number before. */
const BEFORE = {
  cell: /(?:\b(?:cell|mobile)(?:ular)?(?: ?(?:phone|number|\/ ?text))?|[([]\s?c\s?[)\]])[^a-z,;|/\d]{0,6}$/i,
  office: /(?:\b(?:office|work|desk|direct|main|tel(?:ephone)?|phone)(?: ?(?:phone|number|line))?|[([]\s?[op]\s?[)\]]|\b[owpt]\s?[:.])[^a-z,;|/\d]{0,6}$/i,
  fax: /\bfax[^a-z,;|/\d]{0,6}$|\bf\s?:\s?$/i,
};
/** And one right after the last number: “555-255-0112 (cell)”, “555-255-0112 cell”. */
const AFTER = {
  cell: /^\s?(?:[([]\s?(?:cell|mobile|c)(?: phone)?\s?[)\]]|[-–,]?\s?(?:cell|mobile)(?: phone)?\s?$)/i,
  office: /^\s?(?:[([]\s?(?:office|work|desk|o)(?: phone)?\s?[)\]]|[-–,]?\s?(?:office|work|desk)(?: phone)?\s?$)/i,
  fax: /^\s?[([]?\s?fax\b/i,
};

/** `column`: what the column's own heading says its numbers are. */
export function readNumbers(all: string, column: 'phone' | 'cell' | null = null): PageNumbers {
  const text = all.slice(0, 1_000);
  const found: PageNumbers = { phone: null, cell: null };
  const matches = numbersOf(text);
  // A bare “C:” counts only on a page that also writes “O:” or “W:”.
  const shortLabels = /\b[ow]\s?[:.)]/i.test(text);
  const tail = matches.length > 0 ? text.slice(matches.at(-1)!.end) : '';
  let labelsLead = false;
  for (const [i, { start, end, digits, extension }] of matches.entries()) {
    const number = `${digits.join('-')}${extension ? ` ext. ${extension}` : ''}`;
    const before = text.slice(Math.max(matches[i - 1]?.end ?? 0, start - 40), start);
    // What stands between two numbers may be about either, so only what follows the last one is its own.
    const after = i === matches.length - 1 ? text.slice(end, end + 40) : '';
    const leads = (label: RegExp) => label.test(before);
    if (i === 0) labelsLead = leads(BEFORE.cell) || leads(BEFORE.office) || leads(BEFORE.fax);
    if (leads(BEFORE.fax) || AFTER.fax.test(after)) continue;
    // “555-255-0112 cell 555-255-0111”: a bare word between two numbers, or labels that come after them, where nothing says that they come first.
    const unclear = i > 0 && !labelsLead && (/[a-z]\s*$/i.test(before) || AFTER.cell.test(tail) || AFTER.office.test(tail));
    const saysCell = !unclear && (leads(BEFORE.cell) || (shortLabels && /\bc\s?[:.)]\s?$/i.test(before)));
    const saysOffice = !unclear && !saysCell && leads(BEFORE.office);
    const isOffice = saysOffice || AFTER.office.test(after);
    if (!isOffice && (saysCell || AFTER.cell.test(after) || column === 'cell')) found.cell ??= number;
    else if (!found.phone) {
      found.phone = number;
      if (!isOffice && column !== 'phone') found.unlabelled = true;
    }
  }
  return found;
}

/** Every number in a text, by its digits. */
export const numbersIn = (text: string): Set<string> => new Set(numbersOf(text).map(({ digits }) => digits.join('')));
