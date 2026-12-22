/**
 * The people on a school's staff directory or golf coaches page. College sites come from a few makers, so there are two
 * shapes: a table with a heading for each column, or a card for each person. A person's phone is the one in their own
 * row or card, never the nearest number on the page.
 */
import { byTag, cutTo, fewLinesOf, findAll, linesOf, parseHtml, textOf, type El } from './html-tree';
import { compareNames, isSamePerson, personName } from './names';
import { readNumbers } from './phone';

/**
 * The most taken from one page. The biggest directories list about 600 people and no school has 40 golf coaches, so a
 * page with more is not one, and may be built to keep a reader busy. What was cut is never taken for missing.
 */
const MOST = { tables: 500, rows: 5_000, cells: 30, names: 1_000, coaches: 40 };
const TITLE = 200;
const EMAIL_LENGTH = 254;

export interface StaffPerson {
  name: string;
  title: string;
  email: string | null;
  phone: string | null;
  cell: string | null;
  /** The page doesn't say what the phone number is. */
  unlabelled?: true;
  /** The heading they stand under: “Men's Golf”. */
  section: string;
  /** Their own page. */
  link: string | null;
}

export type Team = 'mens' | 'womens';
/** Somebody who coaches golf, and the teams the page puts them with. None: it doesn't say. */
export interface GolfCoach extends StaffPerson {
  teams: Team[];
}

/** “Men's Basketball”, in the title of somebody who coaches golf as well. */
const OTHER_TEAM = /\b(?:wo)?m[ae]n['’]?s?(?: ?(?:and|&|\/) ?(?:wo)?m[ae]n['’]?s?)? (?:ice |field |beach )?(?:basketball|soccer|tennis|lacrosse|volleyball|swimming|diving|track|cross country|hockey|water polo|wrestling|bowling|rowing|crew|rugby|squash|gymnastics|football|baseball|softball|fencing|triathlon|ski)/gi;

/** The golf teams a title or a heading names. */
export function teamsIn(words: string): Team[] {
  const text = words.replace(OTHER_TEAM, ' ');
  const both = /\b(?:m ?[/&] ?w|w ?[/&] ?m)\b/i.test(text);
  const women = both || /\bwom[ae]n|\(w\)/i.test(text);
  const men = both || /\bm[ae]n['’]?s?\b|\(m\)/i.test(text);
  return [...(men ? (['mens'] as const) : []), ...(women ? (['womens'] as const) : [])];
}

type Column = 'name' | 'first' | 'last' | 'title' | 'email' | 'phone' | 'cell' | 'section' | 'other';

function columnOf(words: string): Column | null {
  const text = words.toLowerCase().trim();
  if (!text || text.length > 40) return null;
  if (/e-?mail/.test(text)) return 'email';
  if (/\b(?:cell|mobile)\b/.test(text)) return 'cell';
  if (/phone|telephone|^(?:office|ext\.?|extension|tel\.?|number)$/.test(text)) return 'phone';
  if (/^first(?: name)?$/.test(text)) return 'first';
  if (/^last(?: name)?$/.test(text)) return 'last';
  if (/title|position|\brole\b/.test(text)) return 'title';
  if (/^(?:full |staff |coach(?:es)? )?names?$|^(?:staff member|coach|member|staff)$/.test(text)) return 'name';
  if (/^(?:sports?|departments?|team|area)$/.test(text)) return 'section';
  return 'other';
}

/** For tables that name a column on each cell and not above it. */
function columnFromCell(cell: El): Column | null {
  const hint = `${cell.attrs.headers ?? ''} ${cell.attrs.class ?? ''} ${cell.attrs['data-label'] ?? ''} ${cell.attrs['data-title'] ?? ''}`.toLowerCase();
  if (/email/.test(hint)) return 'email';
  if (/\b(?:cell[ _-]?phone|mobile[ _-]?phone|staff_cell)\b/.test(hint)) return 'cell';
  if (/phone/.test(hint)) return 'phone';
  if (/fullname|full_name|(?:__|[-_])name\b/.test(hint)) return 'name';
  if (/title|position\b/.test(hint)) return 'title';
  return null;
}

const EMAIL = /[a-z0-9._%+'-]+@[a-z0-9-]+(?:\.[a-z0-9-]+)+/i;
/** A shared inbox says nothing about one person. */
const SHARED_INBOX = /^(?:athletics?|info|golf|mgolf|wgolf|mensgolf|womensgolf|sports|sportsinfo|sid|contact|admin|office|recruiting|webmaster|compliance|tickets|camps?)@/i;

function emailIn(el: El): string | null {
  for (const link of byTag(el, 'a')) {
    const to = /^mailto:([^?]+)/i.exec(link.attrs.href ?? '')?.[1];
    const address = to && EMAIL.exec(safeDecode(to.slice(0, 500)))?.[0];
    if (address && address.length <= EMAIL_LENGTH) return address.toLowerCase();
  }
  const written = EMAIL.exec(textOf(el).slice(0, 2_000))?.[0].toLowerCase();
  return written && written.length <= EMAIL_LENGTH ? written : null;
}

function safeDecode(text: string): string {
  try {
    return decodeURIComponent(text);
  } catch {
    return text;
  }
}

/** The numbers in it. Pages often write one twice, for phones and for desktops. */
function numbersIn(el: El, column: 'phone' | 'cell' | null = null) {
  const shown = readNumbers(textOf(el), column);
  if (shown.phone || shown.cell) return shown;
  const link = byTag(el, 'a').map((a) => a.attrs.href ?? '').find((href) => /^tel:/i.test(href));
  return link ? readNumbers(safeDecode(link.slice(4, 100)), column ?? (/\b(?:cell|mobile)\b/i.test(textOf(el)) ? 'cell' : null)) : shown;
}

function linkIn(cell: El): string | null {
  return byTag(cell, 'a').map((a) => a.attrs.href ?? '').find((href) => href && !/^(?:mailto|tel|javascript|#)/i.test(href)) ?? null;
}

/** The link's own words, because a photo's description often stands beside the name. */
function nameIn(cell: El): string {
  const link = byTag(cell, 'a').map((a) => textOf(a)).find((text) => personName(text));
  return tidyName(link ?? textOf(cell));
}

const CREDENTIAL = /,?\s+(?:PGA|LPGA|CGA|ATC|Ph\.?D\.?|Ed\.?D\.?|M\.?Ed\.?|MBA)\.?$/;

function tidyName(text: string): string {
  const name = text.slice(0, 200).replace(/\s+/g, ' ')
    // “Ana Lee '14” is an alumna of the school.
    .replace(/,?\s*\(?['’‘]\d{2}(?:,? ?[A-Z]?['’‘]?\d{2})*\)?.*$/, '')
    .replace(/[\s,;:*]+$/, '').replace(CREDENTIAL, '').trim();
  const flipped = /^([\p{L}'’-]+(?: [\p{L}'’-]+)?), ([\p{L}'’.-]+(?: \p{L}\.?)?)$/u.exec(name);
  return flipped && !/^(?:jr|sr|ii|iii|iv|pga|lpga|ph\.?d|ed\.?d|m\.?ed|ms|ma|mba|cga)\b/i.test(flipped[2]!) ? `${flipped[2]} ${flipped[1]}` : name;
}

/** “Men's Soccer” is two capitalised words, too, and as a heading it ends the golf section. “Field” and “Bowling” are surnames. */
const SPORT = /\b(?:(?:wo)?men['’‘]?s|soccer|tennis|(?:basket|volley|foot|base|soft)ball|cross country|track|swimming|diving|lacrosse|wrestling|rowing|hockey|gymnastics|cheer(?:leading)?|e-?sports|rodeo|triathlon|water polo|pickleball)\b/i;

/** Letters only, two to five words. “Men's Golf Office” and “Vacant” are not people. */
export function looksLikeName(shown: string): boolean {
  if (shown.length > 200) return false;
  const text = tidyName(shown);
  if (text.length > 60 || /[@\d/]/.test(text) || SPORT.test(text)) return false;
  if (/\b(?:golf|coach(?:es|ing)?|staff|office|department|athletics?|sports?|team|vacant|tba|tbd|director|university|college|room|roster|schedule|news|more|view|bio|email|phone|open position|recruit(?:s|ing)?|questionnaire|camps?|facilit(?:y|ies)|history|records|click here|program|overview|summary|mission|philosophy|information|contacts?|directions|social media)\b/i.test(text)) return false;
  const words = text.split(' ').filter(Boolean);
  return words.length >= 2 && words.length <= 6 && /^\p{Lu}/u.test(text) && personName(text) !== null;
}

function peopleInTable(table: El): StaffPerson[] {
  const rows = byTag(table, 'tr').slice(0, MOST.rows).filter((row) => closestTable(row) === table);
  const people: StaffPerson[] = [];
  let columns: Array<Column | null> = [];
  let section = headingBefore(table);
  for (const row of rows) {
    const cells = row.children.filter((c): c is El => typeof c !== 'string' && (c.tag === 'td' || c.tag === 'th')).slice(0, MOST.cells);
    if (cells.length === 0) continue;
    const words = cells.map((cell) => textOf(cell));
    const filled = words.filter(Boolean);
    const named = words.map(columnOf);
    // One word isn't enough in an ordinary row: a “Title IX Coordinator” is somebody's job.
    const isHeading = named.filter((c) => c && c !== 'other').length >= 2 || (named.includes('title') && cells.every((cell) => cell.tag === 'th'));
    if (isHeading && !filled.some((text) => EMAIL.test(text))) {
      columns = named;
      continue;
    }
    if (filled.length === 1 && (cells.length === 1 || cells.every((cell) => cell.tag === 'th') || /category|department|heading|section/i.test(`${row.attrs.class ?? ''} ${cells[0]!.attrs.class ?? ''}`)) && !emailIn(row)) {
      section = filled[0]!;
      continue;
    }
    const under = (column: Column) => cells.filter((cell, i) => (columns[i] ?? columnFromCell(cell)) === column);
    const at = (column: Column) => under(column)[0];
    const nameCell = at('name') ?? (at('first') ? undefined : cells.find((cell) => looksLikeName(nameIn(cell))));
    const name = nameCell ? nameIn(nameCell) : tidyName([at('first'), at('last')].map((cell) => (cell ? textOf(cell) : '')).join(' '));
    if (!looksLikeName(name)) continue;
    const titleCell = at('title') ?? cells.find((cell) => cell !== nameCell && /coach|director/i.test(textOf(cell)));
    // “Office” can be the room, with the number in a column of its own.
    const phoneCell = under('phone').find((cell) => numbersIn(cell, 'phone').phone) ?? at('phone');
    const cellCell = at('cell');
    const office = phoneCell ? numbersIn(phoneCell, 'phone') : columns.length > 0 ? { phone: null, cell: null } : numbersIn(row);
    const own = at('section');
    people.push({
      name,
      title: titleCell ? titleIn(titleCell) : '',
      email: emailIn(row),
      phone: office.phone,
      ...('unlabelled' in office ? { unlabelled: true as const } : {}),
      cell: (cellCell && numbersIn(cellCell, 'cell').cell) ?? office.cell,
      section: (own && textOf(own)) || section,
      link: nameCell ? linkIn(nameCell) : null,
    });
  }
  return people;
}

function closestTable(el: El): El | null {
  let node = el.parent;
  while (node && node.tag !== 'table') node = node.parent;
  return node;
}

/** The job. Some pages put the school's name on a line of its own below it. */
function titleIn(cell: El): string {
  return linesOf(cell).filter((line, i) => i === 0 || /coach|director/i.test(line) || !/\b(?:college|university)\b/i.test(line)).join(' ') || textOf(cell);
}

/** How many elements back a heading is looked for. */
const FAR_BACK = 2_000;
const headings = new WeakMap<El, string>();

/** The last heading in it. On a page of cards each name is a heading, too, and those don't count. */
function headingIn(el: El): string {
  const known = headings.get(el);
  if (known !== undefined) return known;
  const all = /^h[1-6]$/.test(el.tag) ? [el] : byTag(el, 'h1', 'h2', 'h3', 'h4', 'h5', 'h6');
  let last = '';
  for (let i = all.length - 1; i >= 0 && !last; i -= 1) {
    const text = textOf(all[i]!);
    if (text && !looksLikeName(text)) last = text;
  }
  headings.set(el, last);
  return last;
}

/** The last heading before it, when there is one inside the same part of the page. */
function headingBefore(el: El): string {
  const caption = byTag(el, 'caption')[0];
  const captioned = caption ? textOf(caption) : '';
  if (/golf/i.test(captioned)) return captioned;
  for (let node: El | null = el, up = 0; node?.parent && up < 4; node = node.parent, up += 1) {
    const all: Array<El | string> = node.parent.children;
    const at = all.indexOf(node);
    for (let i = at - 1; i >= 0 && i > at - FAR_BACK; i -= 1) {
      const sibling = all[i]!;
      const heading = typeof sibling === 'string' ? '' : headingIn(sibling);
      if (heading) return heading;
    }
  }
  return '';
}

const COACHES = /\bcoach(?!es\b)|director of (?:men['’]?s |women['’]?s |men['’]?s (?:and|&) women['’]?s )?golf/i;

/** More than this many characters and elements is not one person's card. */
const CARD = 20_000;
const NAME = 1_000;

/** The smallest box around each name that also holds a coach's title. */
function peopleInCards(root: El): StaffPerson[] {
  const people: StaffPerson[] = [];
  const taken = new Set<El>();
  const areNames = new Map<El, boolean>();
  const isName = (el: El) => {
    const is = areNames.get(el) ?? looksLikeName(fewLinesOf(el, NAME)?.join(' ') ?? '');
    areNames.set(el, is);
    return is;
  };
  const boxes = new Map<El, string[] | null>();
  /** What a card says, or null for a box that holds more than one card does. */
  const cardLines = (el: El) => {
    const known = boxes.get(el);
    if (known !== undefined) return known;
    const lines = fewLinesOf(el, CARD);
    const card = lines && lines.length <= 14 ? lines : null;
    boxes.set(el, card);
    return card;
  };
  const names = findAll(root, (el) => /^(?:a|h[1-6]|strong|b|span|p|div)$/.test(el.tag) && isName(el) && !el.children.some((c) => typeof c !== 'string' && isName(c))).slice(0, MOST.names);
  for (const nameEl of names) {
    const name = tidyName(textOf(nameEl));
    for (let box = nameEl.parent, up = 0; box && up < 6 && !taken.has(box); box = box.parent, up += 1) {
      const lines = cardLines(box);
      if (!lines) break;
      const title = lines.find((line) => line !== name && line.length <= 120 && COACHES.test(line));
      if (!title) continue;
      // Two people in it means the title may be the other one's. “Ana Lee - Head Coach” is somebody too.
      const others = lines.map((line) => line.split(/\s+[-–—|]\s+/)[0]!).filter((line) => looksLikeName(line) && compareNames(line, name) !== 'same');
      if (others.length > 0) break;
      taken.add(box);
      const own = title.startsWith(name) ? title.slice(name.length).replace(/^[\s,–—-]+/, '') : title;
      // Three or fewer steps further out the card may hold their contact lines.
      let card = box;
      for (let out = box.parent, step = 0; out && step < 3; out = out.parent, step += 1) {
        const more = cardLines(out);
        if (!more || more.some((line) => looksLikeName(line) && compareNames(line, name) !== 'same')) break;
        card = out;
      }
      people.push({ name, title: own, email: emailIn(card), ...numbersIn(card), section: headingBefore(card), link: nameEl.tag === 'a' ? nameEl.attrs.href ?? null : linkIn(nameEl) ?? linkIn(card) });
      break;
    }
  }
  return people;
}

export interface StaffPage {
  people: StaffPerson[];
  /** False when there was more on it than is read. */
  whole: boolean;
}

/** Everyone on the page, once each for every heading they stand under. */
export function readStaffPage(html: string): StaffPage {
  const root = parseHtml(html);
  const tables = byTag(root, 'table');
  const listed: StaffPerson[] = [];
  for (const table of tables.slice(0, MOST.tables)) if (listed.length < MOST.names) listed.push(...peopleInTable(table));
  const all = listed.some((person) => person.title) ? listed : peopleInCards(root);
  const people = all.slice(0, MOST.names).map((person) => ({ ...person, title: cutTo(person.title, TITLE), section: cutTo(person.section, TITLE), email: person.email && !SHARED_INBOX.test(person.email) ? person.email : null }));
  return { people, whole: all.length < MOST.names && tables.length <= MOST.tables };
}

export const readStaff = (html: string): StaffPerson[] => readStaffPage(html).people;

const NOT_A_COACH = /strength|conditioning|trainer|training|sports? information|communications?|academic|equipment|video|nutrition|marketing|ticket|compliance|sports? medicine|\bperformance\b|life coach|camp/i;
const NOT_THE_TEAM = /golf (?:course|club|shop|operations center|outing|tournament)|(?:mini|disc|frisbee) ?golf/i;

export const isGolf = (text: string) => /\bgolf\b/i.test(text) && !NOT_THE_TEAM.test(text);

/** Those who coach golf. On a golf coaches page that is everyone with a coach's title. */
export function golfCoaches(people: readonly StaffPerson[], onGolfPage: boolean): GolfCoach[] {
  const golf = people.filter((person) => {
    if (!COACHES.test(person.title) || isSupport(person.title)) return false;
    if (NOT_THE_TEAM.test(person.title) && !/\bcoach\b/i.test(person.title)) return false;
    // “Head Coach, Women's Soccer” on a golf page is there for another reason.
    const otherSport = /\b(?:soccer|basketball|baseball|softball|volleyball|football|tennis|lacrosse|swim|track|cross country|hockey|wrestling|rowing|bowling|esports|disc golf)\b/i.test(person.title);
    return isGolf(person.title) || (!otherSport && (onGolfPage || isGolf(person.section)));
  });
  return mergePeople(golf.slice(0, MOST.coaches));
}

/** Looks after golfers without coaching golf: “Athletic Trainer (Golf, Tennis)”. “Assistant Coach / Nutrition” has two jobs, and one is coaching. */
export const isSupport = (title: string) => NOT_A_COACH.test(title) && !title.split('/').some((job) => /^\s*(?:head|associate|assistant) (?:(?:wo)?men['’]?s )?(?:golf )?coach\s*$/i.test(job));

/** Somebody listed under Men's Golf and again under Women's Golf is one person who coaches both. */
function mergePeople(people: readonly StaffPerson[]): GolfCoach[] {
  const merged: Array<StaffPerson & { sections: string[]; teams: Set<Team> }> = [];
  for (const person of people) {
    // One page writes a name one way: Chris and Christina in the same list are two people, even on one number.
    const known = merged.find((other) => isSamePerson({ name: person.name, email: person.email }, { name: other.name, email: other.email }));
    if (!known) {
      merged.push({ ...person, sections: [person.section], teams: new Set(teamsOf(person)) });
      continue;
    }
    for (const team of teamsOf(person)) known.teams.add(team);
    known.link ??= person.link;
    known.sections.push(person.section);
    known.email ??= person.email;
    fillNumbers(known, person);
    if (!isGolf(known.title) && isGolf(person.title)) known.title = person.title;
  }
  return merged.map(({ sections, teams, ...person }) => ({ ...person, teams: [...teams].sort(), title: cutTo(fullTitle(person.title, sections), TITLE), section: sections.filter(Boolean).join(' / ') }));
}

/** What a second row or page adds to the first: numbers it left out. */
export function fillNumbers(known: StaffPerson, person: StaffPerson): void {
  if (!known.phone && person.phone) {
    known.phone = person.phone;
    if (person.unlabelled) known.unlabelled = true;
  }
  known.cell ??= person.cell;
}

/** A heading that isn't golf's says nothing about the golf teams: “Women's Tennis”. */
const teamsOf = (person: StaffPerson): Team[] => {
  const own = teamsIn(isGolf(person.title) ? person.title : '');
  // “Head Women's Golf Coach” on the men's page still coaches the women. A director of golf has both.
  if (own.length === 1 && !/director of golf/i.test(person.title)) return own;
  return [...new Set([...own, ...teamsIn(isGolf(person.section) ? person.section : '')])];
};

/** “Head Coach” under “Men's Golf” is “Head Coach, Men's Golf”. */
function fullTitle(title: string, sections: string[]): string {
  if (isGolf(title)) return title;
  const golf = sections.filter(isGolf).map((section) => section.replace(/\s*\(?\d{3}\)?[-. ]\d{3}[-. ]\d{4}.*$/, ''));
  const teams = new Set(golf.flatMap(teamsIn));
  const [men, women] = [teams.has('mens'), teams.has('womens')];
  const team = men && women ? 'Men’s and Women’s Golf' : women ? 'Women’s Golf' : men ? 'Men’s Golf' : golf.length > 0 ? 'Golf' : '';
  return team ? `${title}, ${team}` : title;
}

export type Rank = 'head' | 'associate' | 'assistant' | 'director' | 'other';

export function rankOf(title: string): Rank {
  if (/graduate|student|volunteer|\bGA\b|intern\b/i.test(title)) return 'other';
  // Runs the travel and the budget. “Director of Golf Operations” is who some pages list alone.
  if (/operations/i.test(title) && !/coach/i.test(title)) return /^director\b/i.test(title) ? 'director' : 'other';
  if (/associate/i.test(title) && !/associate (?:athletic|ad\b|director of athletics)/i.test(title)) return 'associate';
  if (/assistant|asst/i.test(title) && !/assistant (?:athletic|ad\b|director of athletics)/i.test(title)) return 'assistant';
  if (/head/i.test(title)) return 'head';
  if (/director of (?:men|women|golf|the golf)/i.test(title)) return 'director';
  return /coach/i.test(title) ? 'head' : 'other';
}
