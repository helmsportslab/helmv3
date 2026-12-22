/** Finds one school's golf staff on its own site. Reads only; what it means for the CRM is decided in find-changes. */
import { baseDomain, domainOf } from '@/lib/crm/unmatched-mail';
import { homepageSite, linkedSite, ncaaSite, type FoundSite } from './find-site';
import { allTextOf, byTag, linesOf, parseHtml } from './html-tree';
import { compareNames, isSamePerson, personName } from './names';
import { digitsOf, numbersIn, readNumbers } from './phone';
import type { PageReader, WhyNot } from './polite-fetch';
import { fillNumbers, golfCoaches, isGolf, readStaffPage, teamsIn, type GolfCoach, type StaffPerson, type Team } from './read-staff';

export interface CoachOnFile {
  id: string;
  name: string;
  title: string | null;
  email: string | null;
  phone: string | null;
  cell_phone: string | null;
  school: string;
  conference?: string | null;
  division: string;
  program: 'mens' | 'womens' | 'both';
  athletics_url: string | null;
  is_archived: boolean;
  source?: string | null;
}

/**
 * Typed into a public form by anybody: asking for a demo makes a coach. What it says about a school decides nothing
 * about where this reads, or a stranger could send it to a page of their own.
 */
export const isFromForm = (coach: Pick<CoachOnFile, 'source'>) => coach.source === 'website' || coach.source === 'demo_gate';

export interface SchoolOnFile {
  key: string;
  school: string;
  division: string;
  /** Only for an NCAA member the CRM has nobody at. */
  conference?: string | null;
  /** Archived ones too: somebody put away is not new. */
  coaches: CoachOnFile[];
  /** Email domains no other school in the CRM uses. A campus of a state system shares its domain with the others. */
  ownDomains: ReadonlySet<string>;
  /** The site found last time. */
  known: FoundSite | null;
}

export interface SeenPerson extends StaffPerson {
  page: string;
}
export interface SeenCoach extends GolfCoach {
  page: string;
}

export type ReadResult =
  | 'read'
  /** The pages were read, and no golf coach is on them. */
  | 'no_coaches'
  | 'no_site'
  /** The staff on it write from somebody else's domain, so it may be another school's. */
  | 'not_confirmed'
  | WhyNot;

export interface SchoolRead {
  result: ReadResult;
  site: FoundSite | null;
  /** The page to look at: where the first golf coach was found. */
  page: string | null;
  golf: SeenCoach[];
  /** Everyone else on the same pages. A golf coach may be there as the athletic director. */
  others: SeenPerson[];
  /** Every page that answered was read to its end, and none was left out. Only then can a suggestion be out of date. */
  complete: boolean;
  /** What kept it from being complete. */
  problem: WhyNot | 'cut' | null;
  /** A staff directory with golf coaches on it was read. Somebody missing from it is missing from the staff. */
  directory: boolean;
  /** Teams whose own page was read and lists somebody. */
  teams: Team[];
  /** Teams whose own coaches page was read, or that the site has no page for. Only then does it mean anything that somebody isn't with them. */
  settled: Team[];
}

const DIRECTORIES = ['/staff-directory', '/information/directory/index'];
/** A page a coach, and most schools have two or three. */
const OWN_PAGES = 4;
/** No school has as many. A page that says so is not a golf staff. */
const MOST_COACHES = 40;

export const nothing = (result: ReadResult, site: FoundSite | null = null): SchoolRead => ({ result, site, page: null, golf: [], others: [], complete: false, problem: null, directory: false, teams: [], settled: [] });
/** The site may be the wrong one: an old address, or the college's own front page. The next place to look may have the right one. */
const LOOK_ON: ReadonlySet<ReadResult> = new Set<ReadResult>(['missing', 'no_coaches', 'not_confirmed', 'unreachable']);

export async function readSchool(school: SchoolOnFile, reader: PageReader, until: number): Promise<SchoolRead> {
  let first: SchoolRead | null = null;
  const tried = new Set<string>();
  for await (const site of sitesOf(school, reader, until)) {
    if (tried.has(site.host)) continue;
    tried.add(site.host);
    const read = await readSite(school, site, reader, until);
    if (!LOOK_ON.has(read.result)) return read.result === 'read' || !first ? read : first;
    first ??= read;
  }
  return first ?? nothing('no_site');
}

async function readSite(school: SchoolOnFile, site: FoundSite, reader: PageReader, until: number): Promise<SchoolRead> {
  const golf: SeenCoach[] = [];
  const others: SeenPerson[] = [];
  const numbers = new Set<string>();
  const teams = new Set<Team>();
  const settled = new Set<Team>();
  let directory = false;
  let answered = false;
  let problem: SchoolRead['problem'] = null;
  let html = '';
  let host = site.host;

  const take = async (path: string, isCoachesPage: boolean) => {
    const page = await reader.read(`https://${host}${path}`, until);
    if (!('html' in page)) {
      if (page.why !== 'missing') problem ??= page.why;
      return page.why;
    }
    const at = new URL(page.url);
    // Sent on to the front page: the page asked for isn't there.
    if (at.pathname === '/') return 'missing' as const;
    host = at.host;
    html = page.html;
    answered = true;
    for (const number of numbersIn(allTextOf(parseHtml(page.html)))) numbers.add(number);
    // Where it ended up counts, not what was asked for: some sites send the women's page to the men's.
    const team = isCoachesPage ? teamOf(at.pathname) : null;
    const staff = readStaffPage(page.html);
    if (page.cut || !staff.whole) problem ??= 'cut';
    const everyone = staff.people.map((person) => ({
      ...person,
      section: isCoachesPage && !(isGolf(person.section) && teamsIn(person.section).length > 0) ? team!.name : person.section,
      link: person.link && absolute(person.link, page.url),
    }));
    const found = golfCoaches(everyone, isCoachesPage);
    if (found.length > 0) {
      if (!team) directory = true;
      else for (const each of team.team ? [team.team] : (['mens', 'womens'] as const)) teams.add(each);
      if (team?.team) settled.add(team.team);
    }
    for (const person of found) if (!add(golf, { ...person, page: page.url })) problem ??= 'cut';
    for (const person of everyone) if (!found.some((coach) => coach.name === person.name)) others.push({ ...person, page: page.url });
    return null;
  };
  const stop = (why: string | null) => why === 'refused' || why === 'robots' || why === 'unreachable' || why === 'no_time';

  let why: WhyNot | null = 'missing';
  for (const path of DIRECTORIES) {
    why = await take(path, false);
    if (why !== 'missing') break;
  }
  if (why === 'refused' || (why === 'unreachable' && !answered)) return nothing(why, site);

  // Each team's own page says who coaches it, which a directory often doesn't.
  const { paths, offered } = coachesPages(html);
  for (const path of paths) {
    why = await take(path, true);
    // Some sites have no such page: the coaches stand under the players.
    if (why === 'missing' && golf.length === 0 && path.endsWith('/coaches')) why = await take(path.replace(/coaches$/, 'roster'), true);
    if (stop(why)) break;
  }
  if (offered) for (const team of ['mens', 'womens'] as const) if (!offered.includes(team)) settled.add(team);

  // Read again here: the pages are read inside another function, which the types don't follow.
  const kept = problem as SchoolRead['problem'];
  if (!answered) return nothing(kept && kept !== 'cut' ? kept : 'missing', site);
  if (golf.length === 0) return { ...nothing('no_coaches', site), others };
  if (!isTheirs(school, site, golf, others)) return nothing('not_confirmed', site);

  // Whatever their own pages don't say changes nothing about who is listed, so these don't touch `complete`.
  const hasCell = (person: SeenCoach) => school.coaches.some((coach) => coach.cell_phone && isSame(coach, person));
  for (const person of golf.filter((p) => !p.cell && p.link && !hasCell(p)).slice(0, OWN_PAGES)) {
    const page = await reader.read(person.link!, until);
    if ('html' in page) addOwnPage(person, page.html, numbers);
    else if (stop(page.why)) break;
  }
  return { result: 'read', site: { ...site, host }, page: golf[0]!.page, golf, others, complete: kept === null, problem: kept, directory, teams: [...teams], settled: [...settled] };
}

/** Where to look, best first. Each is only worked out when the one before it had no golf coaches. */
async function* sitesOf(school: SchoolOnFile, reader: PageReader, until: number): AsyncGenerator<FoundSite> {
  if (school.known) yield school.known;
  // Somebody typed it in: no other will do.
  if (school.known?.from === 'person') return;
  const listed = ncaaSite(school.school, school.division);
  if (listed) yield listed;
  // The list has the college's own site for some, and its Athletics link leads on.
  const college = (listed ?? school.known)?.host;
  for (const domain of new Set([...[...school.ownDomains].slice(0, 3), ...(college?.endsWith('.edu') ? [baseDomain(college)] : [])])) {
    const found = await homepageSite(reader, domain, until);
    if (found) yield found;
  }
  const link = school.coaches.find((coach) => !isFromForm(coach) && coach.athletics_url?.startsWith('http'))?.athletics_url;
  const saved = link ? await linkedSite(reader, link, until) : null;
  if (saved) yield saved;
}

/** Where this site keeps its golf coaches, from its own menu when it has one, and which teams that menu has. */
function coachesPages(html: string): { paths: string[]; offered: Team[] | null } {
  const presto = /prestosports/i.test(html);
  const inMenu = [...new Set([...html.matchAll(/\/sports\/([a-z0-9-]{0,20}golf[a-z0-9-]{0,20})(?=[/"'?#])/gi)].map((m) => m[1]!.toLowerCase()))].filter((slug) => !/course|club|camp|disc/.test(slug));
  const slugs = inMenu.length > 0 ? inMenu.slice(0, 3) : presto ? ['mgolf', 'wgolf'] : ['mens-golf', 'womens-golf'];
  const teams = inMenu.map((slug) => teamOf(`/sports/${slug}/`).team);
  return {
    paths: slugs.map((slug) => (presto ? `/sports/${slug}/coaches/index` : `/sports/${slug}/coaches`)),
    // One page called just “golf” may be for either team.
    offered: teams.length > 0 && !teams.includes(null) ? (teams as Team[]) : null,
  };
}

function teamOf(path: string): { team: Team | null; name: string } {
  const slug = /\/sports\/([a-z0-9-]*golf[a-z0-9-]*)/i.exec(path)?.[1]?.toLowerCase() ?? '';
  if (slug.startsWith('w') || slug.includes('women')) return { team: 'womens', name: 'Women’s Golf' };
  return slug.startsWith('m') ? { team: 'mens', name: 'Men’s Golf' } : { team: null, name: 'Golf' };
}

function absolute(link: string, from: string): string | null {
  try {
    const url = new URL(link, from);
    return url.host === new URL(from).host ? url.href : null;
  } catch {
    return null;
  }
}

const LONG_TITLE = 90;

/** The same person from a second page fills what the first one left out. False when there is no room for another. */
function add(people: SeenCoach[], person: SeenCoach): boolean {
  const known = people.find((other) => isSame({ ...other, cell_phone: other.cell }, person));
  if (!known) return people.length < MOST_COACHES && people.push(person) > 0;
  known.email ??= person.email;
  fillNumbers(known, person);
  known.link ??= person.link;
  known.teams = [...new Set([...known.teams, ...person.teams])].sort();
  // One page has the golf job, the other every job they hold.
  if (known.title.length > LONG_TITLE && person.title.length <= LONG_TITLE && isGolf(person.title)) Object.assign(known, { title: person.title, page: person.page });
  // “Head Coach, Men's Golf” on one page and “Head Coach, Women's Golf” on the other.
  const [men, women] = [', Men’s Golf', ', Women’s Golf'];
  const job = (title: string) => title.replace(men, '').replace(women, '');
  if (known.title !== person.title && job(known.title) === job(person.title) && known.title.endsWith(' Golf')) known.title = `${job(known.title)}, Men’s and Women’s Golf`;
  return true;
}

/** Their own page: a number it calls a cell. Where they have no number at all, one on a line of its own that the rest of the site doesn't show. */
function addOwnPage(person: SeenCoach, html: string, elsewhere: ReadonlySet<string>): void {
  const root = parseHtml(html);
  const last = personName(person.name)?.last ?? '';
  if (!last || !allTextOf(root).toLowerCase().replace(/[^a-z]/g, '').includes(last)) return;
  const lines = linesOf(root);
  const isTheirs = (number: string) => !elsewhere.has(digitsOf(number)) || digitsOf(number) === digitsOf(person.phone);
  let phone: Pick<StaffPerson, 'phone' | 'unlabelled'> | null = null;
  for (const [i, line] of lines.entries()) {
    // The label is often on the line above: “Cell:”, then the number.
    const label = /^(?:cell|mobile|phone|office|work)[^\d]{0,12}$/i.test(lines[i - 1] ?? '') ? `${lines[i - 1]!.replace(/[\s:]+$/, '')}: ` : '';
    const found = readNumbers(label + line);
    if (found.cell && line.length < 80 && isTheirs(found.cell)) person.cell ??= found.cell;
    const alone = found.phone && line.replace(/^(?:phone|office|tel(?:ephone)?|work)\s?:?\s?/i, '').replace(/[\d\s().+-]/g, '') === '';
    if (alone && isTheirs(found.phone!)) phone ??= found;
  }
  if (phone && !person.phone) fillNumbers(person, { ...person, ...phone, cell: null });
  const written = new Set(byTag(root, 'a').slice(0, 2_000).flatMap((a) => /^mailto:([^?]{3,254})(?:\?|$)/i.exec(a.attrs.href ?? '')?.[1]?.trim().toLowerCase() ?? []).filter((email) => /^[^@\s]+@[^@\s]+\.[a-z]+$/.test(email) && email.split('@')[0]!.replace(/[^a-z]/g, '').includes(last.slice(0, 5))));
  if (written.size === 1) person.email ??= [...written][0]!;
}

export const isSame = (coach: Pick<CoachOnFile, 'name' | 'email' | 'phone' | 'cell_phone'>, person: Pick<StaffPerson, 'name' | 'email' | 'phone' | 'cell'>): boolean =>
  isSamePerson({ name: coach.name, email: coach.email, phones: [coach.phone, coach.cell_phone] }, { name: person.name, email: person.email, phones: [person.phone, person.cell] });

function isTheirs(school: SchoolOnFile, site: FoundSite, golf: readonly StaffPerson[], others: readonly StaffPerson[]): boolean {
  if (site.from === 'person' || school.coaches.length === 0) return true;
  // A name is enough to know the page by. Whether it is that very coach is another question.
  const isNamed = (coach: CoachOnFile, person: StaffPerson) => isSame(coach, person) || ['same', 'related'].includes(compareNames(coach.name, person.name));
  if (school.coaches.some((coach) => !isFromForm(coach) && golf.some((person) => isNamed(coach, person)))) return true;
  const domains = new Set([...golf, ...others].flatMap(({ email }) => (email ? [domainOf(email), baseDomain(domainOf(email))] : [])));
  if ([...school.ownDomains].some((domain) => domains.has(domain))) return true;
  // The NCAA's own list says whose site it is, unless the addresses on it say otherwise.
  return site.from === 'ncaa' && domains.size === 0;
}
