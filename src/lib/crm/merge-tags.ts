/**
 * The details a CRM email can fill in for each coach: `{first_name}`, or `{conference|your conference}` with words to
 * use when the coach has none. Every sender, preview and Gmail window fills them in here, so a template reads the same
 * however it goes out.
 *
 * Pure: the browser, the server and scripts/crm/process-sequence-batch.mjs all use it.
 */
export interface Recipient {
  id: string;
  email: string;
  name: string;
  title?: string | null;
  school?: string | null;
  conference?: string | null;
  division?: string | null;
  program?: string | null;
  team_size?: number | null;
  current_software?: string | null;
  /** The one golf app their school is confirmed to use (competitorToName). Empty when that isn't certain. */
  competitor?: string | null;
}

export const MERGE_TOKENS = [
  'name',
  'first_name',
  'last_name',
  'email',
  'title',
  'school',
  'conference',
  'division',
  'program',
  'team_size',
  'current_software',
  'competitor',
] as const;

/**
 * Filled in on the server only, by applyUnsubTag() (unsubscribe-token.ts): the link needs a secret key. mergeTags()
 * leaves it as written, and so does a preview.
 */
export const SERVER_TOKENS = ['unsubscribe_url'] as const;

export type MergeToken = (typeof MERGE_TOKENS)[number];

const TITLE = /^(dr|mr|mrs|ms|miss|prof|professor|coach|father|fr|rev)\.?$/i;
const AFTER_NAME = /^(jr|sr|ii|iii|iv|ph\.?d|ed\.?d|m\.?s|m\.?b\.?a|cscs|l?pga|lcsw(-c)?)\.?$/i;
const INITIAL = /^\p{L}\.?$/u;
/** The start of a two-part last name: Van Horn, De La Cruz, St. John. */
const LAST_NAME_START = /^(van|von|der|den|de|del|della|di|da|dos|la|le|los|las|st\.?|san|santa|mac|mc|al|el|bin)$/i;

/**
 * How to address someone. Names come from athletics sites, so some carry a title, a degree or a nickname. Split at the
 * first space, "Dr. Alex Reed" was greeted as "Hi Dr.," and "Alex Reed, Ph.D." as "Coach Reed, Ph.D.,".
 */
export function personName(full: string | null | undefined): { first: string; last: string } {
  const words = (full ?? '')
    .replace(/\([^)]*\)|["“”][^"“”]*["“”]/g, ' ') // a nickname
    .replace(/,.*$/, '') // ", Ph.D." and ", Jr."
    .split(/\s+/)
    .filter((word) => word && !/^['’]\d/.test(word)); // "'25", a class year

  while (words.length > 1 && TITLE.test(words[0]!)) words.shift();
  while (words.length > 1 && (AFTER_NAME.test(words.at(-1)!) || (words.length > 2 && INITIAL.test(words.at(-1)!)))) words.pop();
  // "E. Lee Reed" goes by Lee.
  if (words.length > 2 && INITIAL.test(words[0]!) && !INITIAL.test(words[1]!)) words.shift();

  const first = words[0] ?? '';
  let start = words.length - 1;
  while (start > 1 && LAST_NAME_START.test(words[start - 1]!)) start -= 1;
  // "Coach Cher," and not "Coach ,".
  return { first, last: words.length > 1 ? words.slice(start).join(' ') : first };
}

/**
 * The name to write to someone with. A form left without one is saved under the start of the address, "new.person", and
 * the school under its domain: they tell Nick who it is, but nobody should be greeted with them.
 */
export function knownName(r: Pick<Recipient, 'name' | 'email'>): string {
  const name = (r.name ?? '').trim();
  return /^\S+@\S+$/.test(name) || name === (r.email ?? '').split('@')[0] ? '' : name;
}
function knownSchool(r: Pick<Recipient, 'school' | 'email'>): string {
  const school = (r.school ?? '').trim();
  return school === (r.email ?? '').split('@')[1]?.split('.')[0] ? '' : school;
}

/** For putting plain words into an email's HTML. */
export function escapeHtml(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

/** `{token}` or `{token|words when there is none}`. */
const TAG = /\{([a-z_]+)(?:\|([^{}\n]*))?\}/g;

/** Every detail this person has. A missing one is empty, and so is a conference the website form saved as "Unknown". */
export function detailsOf(r: Recipient): Record<MergeToken, string> {
  const name = knownName(r);
  const { first, last } = personName(name);
  const known = (value: string | null | undefined) => (value && !/^\s*unknown\s*$/i.test(value) ? value.trim() : '');
  return {
    name,
    first_name: first,
    last_name: last,
    email: r.email ?? '',
    title: known(r.title),
    school: known(knownSchool(r)),
    conference: known(r.conference),
    division: known(r.division),
    program: known(r.program),
    team_size: String(r.team_size ?? ''),
    current_software: known(r.current_software),
    competitor: known(r.competitor),
  };
}

/** Stands where a detail was left out, until the space before it is closed up. */
const NOTHING = '\uE000';

/** Fills in the details. Anything else in braces stays as written. */
export function mergeTags(text: string, r: Recipient, { html = false, keepMissing = false }: { html?: boolean; keepMissing?: boolean } = {}): string {
  const details: Record<string, string> = detailsOf(r);
  return (text || '')
    .replace(TAG, (whole, token: string, otherwise: string | undefined) => {
      const value = details[token];
      if (value === undefined) return whole;
      // The template's own markup is meant; a "<" in someone's name is not.
      if (value) return html ? escapeHtml(value) : value;
      return (otherwise ?? (keepMissing ? whole : '')) || NOTHING;
    })
    // "Hi Coach {last_name}," reads "Hi Coach," to someone whose name isn't known.
    .replace(/ ?\uE000(?=[.,!?;:]|$)|\uE000/gm, '');
}

/** Which details a text fills in, and what it says without them. */
export function tagsIn(text: string): Array<{ token: string; otherwise: string | null }> {
  return [...(text || '').matchAll(TAG)].map((m) => ({ token: m[1]!, otherwise: m[2] ?? null }));
}
