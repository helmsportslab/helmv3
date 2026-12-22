/** Whether a name on a page and a name on file are the same person, and whether two spellings are the same school. */
import { sameLine } from './phone';

const plain = (text: string) => text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

/** Names that may be one person's. Some are two people's as well (Chris is Christopher or Christina), so they never settle it. */
const NICKNAMES = [
  ['alexander', 'alexandra', 'alexandria', 'alex', 'xander', 'lexi'], ['andrew', 'andy', 'drew'], ['anthony', 'tony'], ['benjamin', 'ben'],
  ['bradley', 'brad'], ['catherine', 'katherine', 'kathryn', 'kate', 'katie', 'kathy', 'cathy', 'kat'], ['charles', 'charlie', 'chuck'],
  ['christopher', 'christina', 'christine', 'chris', 'christian', 'kris', 'tina'], ['daniel', 'danny', 'dan', 'danielle'], ['david', 'dave'],
  ['deborah', 'debbie', 'deb'], ['donald', 'don', 'donnie'], ['douglas', 'doug'], ['edward', 'ed', 'eddie', 'ted', 'ned'],
  ['elizabeth', 'liz', 'beth', 'betsy', 'lizzie', 'eliza'], ['eugene', 'gene'], ['frederick', 'fred', 'freddie'], ['gerald', 'jerry', 'gerry'], ['gregory', 'greg'],
  ['henry', 'hank'], ['jacob', 'jake'], ['james', 'jim', 'jimmy', 'jamie'], ['jeffrey', 'jeffery', 'geoffrey', 'jeff', 'geoff'],
  ['jennifer', 'jen', 'jenny', 'jenn'], ['john', 'jack', 'johnny', 'jon', 'jonathan', 'johnathan'], ['joseph', 'joe', 'joey'], ['joshua', 'josh'],
  ['kenneth', 'ken', 'kenny'], ['kimberly', 'kim'], ['lawrence', 'larry'], ['leonard', 'len', 'lenny'], ['margaret', 'maggie', 'meg', 'peggy'],
  ['matthew', 'matt'], ['michael', 'mike', 'mick', 'mickey'], ['mitchell', 'mitch'], ['nathaniel', 'nathan', 'nate'], ['nicholas', 'nick', 'nicolas'], ['pamela', 'pam'],
  ['patrick', 'patricia', 'pat', 'patty', 'trish'], ['peter', 'pete'], ['philip', 'phillip', 'phil'], ['raymond', 'ray'], ['rebecca', 'becky', 'becca'],
  ['richard', 'rick', 'dick', 'rich', 'ricky'], ['robert', 'bob', 'rob', 'bobby', 'robbie'], ['ronald', 'ron', 'ronnie'], ['russell', 'russ'],
  ['samuel', 'samantha', 'sam'], ['stephen', 'steven', 'steve', 'stephanie', 'steph'], ['susan', 'sue', 'suzanne'], ['terrence', 'terry', 'teresa', 'theresa'],
  ['thomas', 'tom', 'tommy'], ['timothy', 'tim'], ['victoria', 'vicki', 'vicky', 'tori'], ['vincent', 'vince', 'vinny'], ['walter', 'walt'],
  ['william', 'bill', 'will', 'billy', 'willie', 'liam'], ['zachary', 'zachery', 'zack', 'zach'],
];

interface PersonName {
  /** Every given name and nickname: “William (Bill) J.” has three. */
  given: string[];
  /** What they go by: the first name, and a nickname the name itself gives. */
  called: string[];
  last: string;
}

/** Without credentials and suffixes: “Dr. Ana Lee-Ruiz, PGA” is ana / leeruiz. */
export function personName(full: string): PersonName | null {
  const name = full.slice(0, 200);
  const nicknames = [...name.matchAll(/["“(‘']([^"”)’']{2,20})["”)’']/g)].map((m) => m[1]!);
  let bare = plain(name).replace(/["“(‘'][^"”)’']{2,20}["”)’']/g, ' ');
  // “Lee, Ana” is the other way round. “Ana Lee, PGA” is not.
  const [before, after] = bare.split(',').map((part) => part.trim());
  if (after !== undefined) bare = /^(?:[a-z'.-]+)(?: [a-z]\.?)?$/.test(after) && before!.split(' ').length <= 2 && !/^(?:jr|sr|ii|iii|iv|pga|lpga|phd|ph\.d|ed\.?d|m\.?ed|ms|ma|mba|cga|atc)\b/.test(after) ? `${after} ${before}` : before!;
  const words = bare
    .replace(/\b(?:dr|mr|mrs|ms|coach)\.? /g, ' ')
    .replace(/[’'.-]/g, '')
    .split(/[^a-z]+/)
    .filter((word) => word && !/^(?:jr|sr|ii|iii|iv|pga|lpga|phd)$/.test(word));
  const last = words.pop();
  if (!last || words.length === 0) return null;
  const also = nicknames.map((n) => plain(n).replace(/[^a-z]/g, '')).filter(Boolean);
  return { given: [...words, ...also], called: [words[0]!, ...also], last };
}

const related = (a: string, b: string) => a === b || (a.length === 1 || b.length === 1 ? a[0] === b[0] : a.length > 2 && b.length > 2 && (a.startsWith(b) || b.startsWith(a))) || NICKNAMES.some((set) => set.includes(a) && set.includes(b));

/**
 * `same`: one last name, and one first name spelled one way. `related`: the first names can be one person's (Bill and
 * William, an initial) and can be two people's (Chris and Christina). `maybe`: only the last name agrees.
 */
export function compareNames(a: string, b: string): 'same' | 'related' | 'maybe' | 'different' {
  const [one, two] = [personName(a), personName(b)];
  if (!one || !two || one.last !== two.last) return 'different';
  if (one.called.some((x) => two.called.includes(x))) return 'same';
  // The first name counts, not a middle initial that happens to agree.
  const firsts = (name: PersonName) => name.given.filter((given, i) => i === 0 || given.length > 1);
  return firsts(one).some((x) => firsts(two).some((y) => related(x, y))) ? 'related' : 'maybe';
}

export interface Known {
  name: string;
  email: string | null;
  phones?: ReadonlyArray<string | null>;
}

/**
 * Whether two entries are one person. Two addresses are two people, whatever the names. A first name that only might be
 * the same takes the same address or number as well. An address under a whole other name went to a successor.
 */
export function isSamePerson(a: Known, b: Known): boolean {
  const names = compareNames(a.name, b.name);
  const [one, two] = [a.email, b.email].map((email) => trimmed(email ?? '').toLowerCase());
  if (one && two) return one === two && (names !== 'different' || sharesFirstName(a.name, b.name) || !personName(a.name) || !personName(b.name));
  return names === 'same' || (names === 'related' && !!a.phones?.some((x) => b.phones?.some((y) => sameLine(x, y))));
}

/** One key for a name however its middle initial or credentials are written. */
export function nameKey(name: string): string {
  const parts = personName(name);
  return parts ? `${parts.called[0]} ${parts.last}` : trimmed(name).toLowerCase();
}

/** One first name with two last names: it may be one person who married. */
export function sharesFirstName(a: string, b: string): boolean {
  const [one, two] = [personName(a), personName(b)];
  return !!one && !!two && one.last !== two.last && one.given[0]!.length > 1 && related(one.given[0]!, two.given[0]!);
}

/** What the database's own functions trim (20261223030000), so that a value read here is equal there. */
export const trimmed = (text: string) => text.replace(/^[ \t\n\r\v\f\u00a0\ufeff]+|[ \t\n\r\v\f\u00a0\ufeff]+$/g, '');

/** The CRM keeps a school as typed. This is the key its pages are saved under. */
export const schoolKey = (school: string) => trimmed(school).toLowerCase();

/** One spelling for “Univ. of St. Mary’s (Tex.)” and “University of Saint Mary's (Texas)”. */
export function schoolWords(school: string): string {
  return plain(school)
    .replace(/&/g, ' and ')
    .replace(/[’']/g, '')
    .replace(/(?<=\w )st\.?(?= univ)/g, 'state')
    .replace(/\bst\.?(?= )/g, 'saint')
    .replace(/\bst\.?$/g, 'state')
    .replace(/\buniv\b\.?/g, 'university')
    .replace(/[^a-z0-9]+/g, ' ')
    .replace(/\b(?:the|of|at|and|in)\b/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

const STATES = new Map(Object.entries({
  ala: 'alabama', al: 'alabama', ark: 'arkansas', ar: 'arkansas', calif: 'california', ca: 'california', colo: 'colorado', co: 'colorado', conn: 'connecticut', ct: 'connecticut', fla: 'florida', fl: 'florida', ga: 'georgia',
  ill: 'illinois', il: 'illinois', ind: 'indiana', in: 'indiana', ia: 'iowa', kan: 'kansas', ks: 'kansas', ky: 'kentucky', la: 'louisiana', mass: 'massachusetts', ma: 'massachusetts', md: 'maryland', me: 'maine', mich: 'michigan', mi: 'michigan',
  minn: 'minnesota', mn: 'minnesota', miss: 'mississippi', ms: 'mississippi', mo: 'missouri', neb: 'nebraska', ne: 'nebraska', nh: 'new hampshire', nj: 'new jersey', ny: 'new york', nc: 'north carolina', ohio: 'ohio', oh: 'ohio', okla: 'oklahoma', ok: 'oklahoma',
  ore: 'oregon', or: 'oregon', pa: 'pennsylvania', ri: 'rhode island', sc: 'south carolina', sd: 'south dakota', tenn: 'tennessee', tn: 'tennessee', tex: 'texas', tx: 'texas', va: 'virginia', vt: 'vermont', wash: 'washington', wa: 'washington', wva: 'west virginia', wv: 'west virginia', wis: 'wisconsin', wi: 'wisconsin',
}));
const STATE_NAMES = new Set(STATES.values());
const NOT_A_NAME = /^(?:state|tech|(?:north|south|mid)?(?:east|west)?(?:ern)?|(?:north|south)(?:ern)?|central|middle|new)$/;

/**
 * What tells a school apart once colleges that became universities, and the ways to write a state system, are put aside:
 * “California State University, Example” and “Cal State-Example”. The second leaves the state off the end as well.
 * Looser than a name, so only good where one school fits.
 */
export function schoolCore(school: string): [string, string] {
  const spelled = school.replace(/\(([^)]*)\)/g, (_, inside: string) => ` ${STATES.get(inside.toLowerCase().replace(/[^a-z]/g, '')) ?? inside} `);
  const core = schoolWords(spelled)
    .replace(/\b(?:california state university|cal state|csu)\b/g, 'calstate')
    .replace(/\bstate university new york\b/g, 'suny')
    .replace(/\buniversity north carolina\b/g, 'unc')
    .replace(/\b(?:polytechnic institute state|institute technology)\b/g, 'tech')
    .replace(/\b(?:university|college|main campus)\b/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  const words = core.split(' ');
  for (const length of [2, 1]) {
    const rest = words.slice(0, -length).join(' ');
    if (rest && STATE_NAMES.has(words.slice(-length).join(' ')) && !NOT_A_NAME.test(rest) && !STATE_NAMES.has(rest)) return [core, rest];
  }
  return [core, core];
}
