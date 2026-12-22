/** Which athletics site is a school's own. */
import listed from './athletics-sites.json';
import { byTag, parseHtml, textOf } from './html-tree';
import { schoolCore, schoolWords } from './names';
import type { PageReader } from './polite-fetch';

/** `ncaa`: the NCAA's list of members. `homepage`: the Athletics link on the college's own page. `saved`: a link already in the CRM. `person`: typed in. */
export type SiteFrom = 'ncaa' | 'homepage' | 'saved' | 'person';
export interface FoundSite {
  host: string;
  from: SiteFrom;
}

export interface Member {
  names: string[];
  site: string;
  division: 'D1' | 'D2' | 'D3' | null;
  conference: string | null;
}
const MEMBERS = listed as Member[];

/** The conference the NCAA puts a site's school in. */
export const conferenceOf = (host: string): string | null => MEMBERS.find((member) => member.site === host)?.conference ?? null;

/** A spelling two members share (there are several Concordias) is nobody's. */
const members: Map<string, string | null> = new Map();
const add = (words: string, site: string) => members.set(words, members.has(words) && members.get(words) !== site ? null : site);
for (const { names, site, division } of MEMBERS) {
  for (const words of new Set(names.map(schoolWords))) add(words, site);
  // Looser each time, and looked at in that order.
  for (const core of new Set(names.map((name) => schoolCore(name)[0]))) add(`${division}:${core}`, site);
  for (const rest of new Set(names.map((name) => schoolCore(name)[1]))) add(`${division}~${rest}`, site);
}

export function ncaaSite(school: string, division: string): FoundSite | null {
  // Colleges outside the NCAA share names with members: only its own divisions are looked up.
  if (!/^D[123]$/.test(division)) return null;
  const [core, rest] = schoolCore(school);
  const spellings = [schoolWords(school), schoolWords(school.replace(/\([^)]*\)/g, '')), `${division}:${core}`, `${division}~${rest}`];
  const host = spellings.map((words) => members.get(words)).find((site) => !!site);
  return host ? { host, from: 'ncaa' } : null;
}

const SOCIAL = /(?:^|\.)(?:facebook|twitter|x|instagram|youtube|linkedin|tiktok|flickr|snapchat|threads|google|apple)\.com$/;
const NOT_THE_TEAMS = /academic|facilit|club sport|intramural|sports medicine|sports? management|training|calendar|ticket|donate|giv(?:e|ing)|camp|store|shop|recreation|foundation/;

/** The link on a page most likely to lead to the athletics site, and how sure that is: 3 or more leaves the college's own site for one with teams on it. */
function athleticsLink(html: string, page: string): { url: URL; score: number } | null {
  const here = new URL(page).hostname;
  const links: Array<{ url: URL; score: number }> = [];
  for (const link of byTag(parseHtml(html), 'a')) {
    let url: URL;
    try {
      url = new URL(link.attrs.href ?? '', page);
    } catch {
      continue;
    }
    if (!/^https?:$/.test(url.protocol) || SOCIAL.test(url.hostname)) continue;
    const own = textOf(link).toLowerCase();
    const words = `${own} ${link.attrs['aria-label'] ?? ''} ${link.attrs.title ?? ''}`.toLowerCase();
    const says = /athletic|\bsports\b/.test(words) && !NOT_THE_TEAMS.test(words);
    const elsewhere = url.hostname !== here;
    const teams = elsewhere && /^\/(?:sports|staff-directory|landing)(?:\/|$)/.test(url.pathname);
    if (!says && !teams) continue;
    links.push({ url, score: (elsewhere ? 2 : 0) + (says ? 1 : 0) + (teams ? 1 : 0) + (/^(?:athletics|sports)$/.test(own) ? 1 : 0) });
  }
  return links.sort((x, y) => y.score - x.score)[0] ?? null;
}

/** Its own menu has a golf team. A college's page may link to one on the athletics site. */
function hasGolfTeam(html: string, page: string): boolean {
  return byTag(parseHtml(html), 'a').some((link) => {
    const url = URL.canParse(link.attrs.href ?? '', page) ? new URL(link.attrs.href ?? '', page) : null;
    return url?.host === new URL(page).host && /^\/sports\/[a-z-]*golf/i.test(url.pathname);
  });
}

/** The Athletics link on the page of the college whose email its coaches use, or on the page that one leads to. */
export async function homepageSite(reader: PageReader, domain: string, until: number): Promise<FoundSite | null> {
  let page = await reader.read(`https://www.${domain}/`, until);
  if ('why' in page && page.why !== 'refused' && page.why !== 'robots') page = await reader.read(`https://${domain}/`, until);
  for (let step = 0; step < 2 && 'html' in page; step += 1) {
    // Where coaches write from the teams' own domain, this is the athletics site already.
    if (hasGolfTeam(page.html, page.url)) return { host: new URL(page.url).host, from: 'homepage' };
    const link = athleticsLink(page.html, page.url);
    if (!link) return null;
    if (link.score >= 3) return { host: link.url.host, from: 'homepage' };
    const from = new URL(page.url).host;
    page = await reader.read(link.url.href, until);
    if ('html' in page && new URL(page.url).host !== from) return { host: new URL(page.url).host, from: 'homepage' };
  }
  return null;
}

/** Where a link already in the CRM ends up. */
export async function linkedSite(reader: PageReader, link: string, until: number): Promise<FoundSite | null> {
  const page = await reader.read(link, until);
  return 'html' in page ? { host: new URL(page.url).host, from: 'saved' } : null;
}

/** The NCAA's members that no school in the CRM is. Two spellings can still hide one, so their page is checked against the CRM's coaches, too. */
export function membersWithout(schools: ReadonlyArray<{ school: string; division: string; known: FoundSite | null }>): Member[] {
  const names = new Set(schools.map(({ school }) => schoolWords(school)));
  const sites = new Set(schools.flatMap((school) => [school.known?.host, ncaaSite(school.school, school.division)?.host]));
  return MEMBERS.filter((member) => member.division && !sites.has(member.site) && !member.names.some((name) => names.has(schoolWords(name))));
}
