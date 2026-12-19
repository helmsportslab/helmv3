import 'server-only';

/**
 * The objectionable-language filter for what people write to each other in GolfHelm (App Store Guideline 1.2: "a method
 * for filtering objectionable material"). Server only: the list never ships in a client bundle, and every write that
 * puts words in front of a teammate checks here first (a message, an edit, a message with files, a poll, an
 * announcement). A refusal is a plain sentence the composer shows; nothing is stored.
 *
 * What it blocks: slurs, sexually explicit terms and "kill yourself". What it does not: ordinary swearing, which is the
 * team's and the coach's business, not the app's (decision noted in the PR; add a term below to change it).
 *
 * Matching (no Scunthorpe problem): case and accents are folded, common digit and symbol swaps read as letters
 * ("n1", "@", "$"), a letter may repeat ("cuuunt"), and a term matches only as a whole word with an optional plural
 * `s`, never inside a longer word: "Scunthorpe", "spice", "raccoon" and "retardant" pass.
 *
 * The terms are stored ROT13 so the file does not read as a list of slurs. To add one:
 *   node -e "console.log(process.argv[1].replace(/[a-z]/g, c => String.fromCharCode((c.charCodeAt(0) - 97 + 13) % 26 + 97)))" word
 */

const WORDS_ROT13 =
  'avttre avttn avttnf avttnm fnaqavttre snttbg snt xvxr fcvp jrgonpx ornare tbbx enturnq gbjryurnq ergneq ergneqrq genaal phag juber fyhg oybjwbo unaqwbo phzfubg wvmm qvyqb cbea cbeab';
const PHRASES_ROT13 = ['xvyy lbhefrys', 'xvyy hefrys', 'xlf'];

/** What the person sees when a write is refused. Plain, no "not allowed" (that reads as a permissions problem). */
export const OBJECTIONABLE_LANGUAGE_MESSAGE = 'This has language GolfHelm doesn’t accept. Change it, then try again.';

const rot13 = (s: string) => s.replace(/[a-z]/g, (c) => String.fromCharCode(((c.charCodeAt(0) - 97 + 13) % 26) + 97));

/** Digits and symbols people swap in for letters. */
const LEET: Record<string, string> = { '0': 'o', '1': 'i', '3': 'e', '4': 'a', '5': 's', '7': 't', '@': 'a', '$': 's' };

/** Lower case, accents off, swapped digits and symbols read as the letters they stand for. */
export function normalizeForFilter(text: string): string {
  return text
    .normalize('NFKD')
    // Format characters (zero-width space and joiners, soft hyphen, bidi marks) are invisible: dropped, so they can't
    // split a word to slip it past the filter.
    .replace(/\p{Cf}+/gu, '')
    .replace(/\p{M}+/gu, '')
    .toLowerCase()
    .replace(/[013457@$]/g, (c) => LEET[c] ?? c);
}

/** A term as a pattern: each letter may repeat, words are split by any run of space. */
const termPattern = (term: string) =>
  term
    .split(' ')
    .map((word) => [...word].map((c) => `${c.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}+`).join(''))
    .join('\\s+');

// No lookbehind (iOS < 16.4 cannot parse one): a consumed non-letter or the
// start of the text stands in for it, which is fine for a boolean .test().
const PATTERN = new RegExp(
  `(?:^|[^\\p{L}\\p{N}])(?:${[...WORDS_ROT13.split(' '), ...PHRASES_ROT13].map((t) => termPattern(rot13(t))).join('|')})s?(?![\\p{L}\\p{N}])`,
  'u',
);

/** True when the text holds a blocked term as a whole word. */
export function hasObjectionableLanguage(text: string | null | undefined): boolean {
  if (!text) return false;
  return PATTERN.test(normalizeForFilter(text));
}

/** True when any of the texts holds a blocked term (a poll's question and choices, an announcement's title and body). */
export function anyObjectionableLanguage(texts: ReadonlyArray<string | null | undefined>): boolean {
  return texts.some((t) => hasObjectionableLanguage(t));
}
