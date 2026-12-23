import { describe, expect, it, vi } from 'vitest';
import { findChanges } from '../find-changes';
import type { PageReader, Read } from '../polite-fetch';
import { readSchool, type CoachOnFile } from '../read-school';
import { asSaved, dueSchools } from '../refresh';
import { groupSchools, isUnderAnotherName, missingSchools } from '../schools';

vi.mock('../athletics-sites.json', () => ({ default: [{ names: ['Example College', 'Example Coll.'], site: 'golf.example.com', division: 'D3', conference: 'New' }, { names: ['Twin'], site: 'one.example.com', division: 'D1', conference: null }, { names: ['Twin'], site: 'two.example.com', division: 'D2', conference: null }, { names: ['New', 'New College'], site: 'new.example.com', division: 'D2', conference: 'New' }] }));

const coach = (over: Partial<CoachOnFile> = {}): CoachOnFile => ({
  id: 'c1', name: 'Sam Fairway', title: 'Head Coach', email: 'sam@example.edu', phone: null, cell_phone: null, school: 'Example College', division: 'D3', program: 'both', athletics_url: null, is_archived: false, ...over,
});
const person = (name: string, title: string, email = '', phone = '') => `<tr><td>${name}</td><td>${title}</td><td>${email}</td><td>${phone}</td></tr>`;
const page = (...rows: string[]) => `<table><tr><th>Name</th><th>Title</th><th>Email</th><th>Phone</th></tr>${rows.join('')}</table>`;
const SAM = person('Sam Fairway', 'Head Golf Coach', 'sam@example.edu', '555-255-0111');

function reader(pages: Record<string, string | Read>): PageReader & { asked: string[] } {
  const asked: string[] = [];
  return {
    asked,
    read: async (url) => {
      asked.push(url);
      const found = pages[url];
      return typeof found === 'string' ? { url, html: found } : found ?? { why: 'missing' };
    },
  };
}
const DIRECTORY = 'https://golf.example.com/staff-directory';

async function read(coaches: CoachOnFile[], pages: Record<string, string | Read>) {
  const [school] = groupSchools(coaches);
  const result = await readSchool(school!, reader(pages), Infinity);
  return { ...result, ...findChanges(school!, result, coaches) };
}
const said = (changes: Array<{ kind: string; oldValue: string | null; newValue: string | null; person: unknown }>) =>
  changes.map((c) => [c.kind, c.oldValue, c.newValue ?? (c.person as { name?: string } | null)?.name ?? null]);

describe('what differs', () => {
  it('offers a phone where there was none, and nothing that is only written another way', async () => {
    const all = await read([coach()], { [DIRECTORY]: page(SAM) });
    expect(said(all.changes)).toEqual([['phone', null, '555-255-0111']]);
    expect(all.checks).toEqual([{ coachId: 'c1', listed: true, page: DIRECTORY }]);
    expect((await read([coach({ phone: '(555) 255-0111 x3', title: 'Men’s & Women’s Head Golf Coach', email: 'Sam@Example.edu ' })], { [DIRECTORY]: page(SAM) })).changes).toEqual([]);
    expect((await read([coach({ cell_phone: '555.255.0111' })], { [DIRECTORY]: page(SAM) })).changes).toEqual([]);
  });

  it('offers a title for another job, a dropped “interim”, and a new address', async () => {
    const now = (email: string) => ({ [DIRECTORY]: page(person('Sam Fairway', 'Director of Golf / Head Coach, Golf', email, '555-255-0111')) });
    const was = [coach({ title: 'Assistant Coach', phone: '555-255-0111' })];
    expect(said((await read(was, now('sam@example.edu'))).changes)).toEqual([['title', 'Assistant Coach', 'Director of Golf / Head Coach, Golf']]);
    // Under another address it may be somebody else of that name: the address is settled first.
    expect(said((await read(was, now('sfairway@example.edu'))).changes)).toEqual([['email', 'sam@example.edu', 'sfairway@example.edu']]);
    expect(said((await read([coach({ title: 'Interim Head Coach', phone: '555-255-0111' })], { [DIRECTORY]: page(SAM) })).changes)).toEqual([['title', 'Interim Head Coach', 'Head Golf Coach']]);
  });

  it('never offers one coach another’s address', async () => {
    const pages = { [DIRECTORY]: page(person('Sam Fairway', 'Head Golf Coach', 'jo@example.edu'), person('Jo Green', 'Assistant Golf Coach', 'jo@example.edu')) };
    expect((await read([coach(), coach({ id: 'c2', name: 'Jo Green', title: 'Assistant Coach', email: 'jo@example.edu' })], pages)).changes.filter((c) => c.kind === 'email')).toEqual([]);
  });

  it('offers a coach it doesn’t know, with their role and team, and leaves out volunteers and students', async () => {
    const { changes } = await read([coach({ phone: '555-255-0111' })], { [DIRECTORY]: page(SAM, person('Jo Green', 'Assistant Women’s Golf Coach', 'jo@example.edu'), person('Al Tee', 'Volunteer Golf Coach', 'al@example.edu'), person('Bo Tee', 'Graduate Assistant Golf Coach', 'bo@example.edu')) });
    expect(changes).toEqual([expect.objectContaining({ kind: 'new_coach', key: 'new:example college:jo green', coachId: null, person: { name: 'Jo Green', title: 'Assistant Women’s Golf Coach', email: 'jo@example.edu', phone: null, cell: null, role: 'assistant_coach', program: 'womens', division: 'D3', conference: null, newSchool: false } })]);
  });

  it('doesn’t offer an archived coach as new, or say anything of one with a last name it isn’t sure of', async () => {
    const pages = { [DIRECTORY]: page(SAM, person('Jo Green', 'Assistant Golf Coach', 'jo@example.edu')) };
    expect((await read([coach({ phone: '555-255-0111' }), coach({ id: 'c2', name: 'Jo Green', email: null, is_archived: true })], pages)).changes).toEqual([]);
    const unsure = await read([coach({ phone: '555-255-0111' }), coach({ id: 'c2', name: 'Kit Green', email: 'kit@example.edu' })], pages);
    expect(unsure.changes.filter((c) => c.coachId)).toEqual([]);
    expect(unsure.checks.map((c) => c.coachId)).toEqual(['c1']);
  });
});

describe('not listed', () => {
  const two = [coach({ phone: '555-255-0111' }), coach({ id: 'c2', name: 'Kit Rough', email: 'kit@example.edu' })];
  it('is said only when every page that could list them was read', async () => {
    const all = await read(two, { [DIRECTORY]: page(SAM) });
    expect(said(all.changes)).toEqual([['not_listed', 'Kit Rough', null]]);
    expect(all.checks).toContainEqual({ coachId: 'c2', listed: false, page: DIRECTORY });
  });

  it.each(['unreachable', 'refused', 'robots', 'no_time'] as const)('is not said when a coaches page answered “%s”', async (why) => {
    const all = await read(two, { [DIRECTORY]: page(SAM), 'https://golf.example.com/sports/mens-golf/coaches': { why } });
    expect(all).toMatchObject({ result: 'read', complete: false, changes: [] });
    expect(all.checks.map((c) => c.coachId)).toEqual(['c1']);
  });

  it.each(['unreachable', 'refused', 'robots', 'missing', 'no_time'] as const)('says nothing about anybody when the directory answered “%s”', async (why) => {
    expect(await read(two, { [DIRECTORY]: { why } })).toMatchObject({ changes: [], checks: [], complete: false });
  });

  it('says nothing when the page lists no golf coach, as when a script draws it', async () => {
    expect(await read(two, { [DIRECTORY]: '<div id="app"></div>' })).toMatchObject({ result: 'no_coaches', changes: [], checks: [] });
  });

  it('finds a golf coach who is on the page under another job', async () => {
    const all = await read([...two.slice(0, 1), coach({ id: 'c2', name: 'Kit Rough', title: 'Director of Athletics/Golf Coach', email: 'kit@example.edu', phone: '555-255-0100' })], { [DIRECTORY]: page(SAM, person('Kit Rough', 'Director of Athletics', 'kit@example.edu', '555-255-0100')) });
    expect(all.checks.map((c) => c.listed)).toEqual([true, true]);
    expect(all.changes.filter((c) => c.kind !== 'title')).toEqual([]);
  });

  it('says so when a coach is on the page for something else, and only when every golf page was read', async () => {
    const pages = { [DIRECTORY]: `<h2>Women's Golf</h2>${page(SAM)}<h2>Women's Soccer</h2>${page(person('Kit Rough', 'Head Coach', 'kit@example.edu'))}` };
    const all = await read(two, pages);
    expect(said(all.changes)).toEqual([['not_listed', 'Kit Rough', "Head Coach, Women's Soccer"]]);
    expect(all.checks.map((c) => c.listed)).toEqual([true, true]);
    expect((await read(two, { ...pages, 'https://golf.example.com/sports/mens-golf/coaches': { why: 'unreachable' } })).changes).toEqual([]);
    // Golf in a trainer's title is who they look after.
    expect(said((await read(two, { [DIRECTORY]: page(SAM, person('Kit Rough', 'Athletic Trainer (Golf, Tennis)', 'kit@example.edu')) })).changes)).toEqual([['not_listed', 'Kit Rough', 'Athletic Trainer (Golf, Tennis)']]);
  });

  // The table refuses a longer one (crm_coach_proposals_check3), and with it everything else the school's pages said.
  it('fits another job into the 40 characters the table takes, at a word', async () => {
    const job = async (title: string) => (await read(two, { [DIRECTORY]: page(SAM, person('Kit Rough', title, 'kit@example.edu')) })).changes.map((c) => c.newValue);
    expect(await job('Associate Athletic Director for Compliance and Student Services')).toEqual(['Associate Athletic Director for…']);
    expect(await job('Director of Facilities and Game Day Ops.')).toEqual(['Director of Facilities and Game Day Ops.']);
    expect(await job('x'.repeat(60))).toEqual([`${'x'.repeat(39)}…`]);
  });
});

describe('whose page it is', () => {
  it('doesn’t trust a page whose staff write from somebody else’s domain', async () => {
    expect(await read([coach()], { [DIRECTORY]: page(person('Lee Other', 'Head Golf Coach', 'lee@another.example.org')) })).toMatchObject({ result: 'not_confirmed', changes: [], checks: [] });
  });
  it('uses the NCAA’s list only for its own divisions, and never a name two members share', async () => {
    const look = async (over: Partial<CoachOnFile>) => {
      const web = reader({});
      await readSchool(groupSchools([coach({ email: null, ...over })])[0]!, web, Infinity);
      return web.asked[0];
    };
    expect(await look({ school: 'Example Coll' })).toBe(DIRECTORY);
    expect(await look({ school: 'Twin' })).toBeUndefined();
    expect(await look({ division: 'NAIA' })).toBeUndefined();
  });
  it('otherwise follows the Athletics link on the college’s own page, then a saved link', async () => {
    const home = '<a href="/academics/athletic-training">Athletic Training</a><a href="https://www.facebook.com/exampleathletics">Athletics on Facebook</a><a href="https://teams.example.org/">Athletics</a>';
    const found = await read([coach({ division: 'NAIA' })], { 'https://www.example.edu/': home, 'https://teams.example.org/staff-directory': page(SAM) });
    expect(found).toMatchObject({ result: 'read', site: { host: 'teams.example.org', from: 'homepage' } });
    const saved = await read([coach({ division: 'NAIA', email: null, athletics_url: 'https://old.example.org/golf' })], { 'https://old.example.org/golf': { url: 'https://new.example.org/golf', html: '' }, 'https://new.example.org/staff-directory': page(SAM) });
    expect(saved.site).toEqual({ host: 'new.example.org', from: 'saved' });
  });
  it('looks further when the listed site is an old one, or the college’s own', async () => {
    const pages = { 'https://www.example.edu/': '<a href="https://teams.example.org/">Athletics</a>', 'https://teams.example.org/staff-directory': page(SAM) };
    expect((await read([coach()], { [DIRECTORY]: { why: 'unreachable' }, ...pages })).site).toEqual({ host: 'teams.example.org', from: 'homepage' });
    expect((await read([coach()], { [DIRECTORY]: '<p>Welcome</p>', ...pages })).result).toBe('read');
    // One that says no is the right one, and nothing better is found for one that is down.
    expect(await read([coach()], { [DIRECTORY]: { why: 'refused' }, ...pages })).toMatchObject({ result: 'refused', changes: [] });
    expect((await read([coach()], { [DIRECTORY]: { why: 'unreachable' } })).result).toBe('unreachable');
  });
  it('knows the athletics site when coaches write from its own domain', async () => {
    const pages = { 'https://www.example.edu/': '<a href="/sports/mens-golf">Golf</a><a href="https://fund.example.org/sports/">Athletics Fund</a>', 'https://www.example.edu/staff-directory': page(SAM) };
    expect((await read([coach({ school: 'Unlisted' })], pages)).site).toEqual({ host: 'www.example.edu', from: 'homepage' });
  });
  it('follows a college’s link to a golf team that is on another site', async () => {
    const pages = { 'https://www.example.edu/': '<a href="https://teams.example.org/sports/mens-golf">Men’s Golf</a>', 'https://teams.example.org/staff-directory': page(SAM) };
    expect((await read([coach({ school: 'Unlisted' })], pages)).site).toMatchObject({ host: 'teams.example.org' });
  });
  it('looks under the players when no other page has a golf coach', async () => {
    const roster = 'https://golf.example.com/sports/mens-golf/roster';
    expect(await read([coach()], { [DIRECTORY]: '<p>Athletics</p>', [roster]: page(SAM) })).toMatchObject({ result: 'read', page: roster });
  });
  it('gives a shared state domain to nobody, and a campus’s own part of it to that campus', () => {
    const [a, b] = groupSchools([coach({ school: 'A', email: 'x@a.state.edu' }), coach({ id: 'c2', school: 'B', email: 'y@b.state.edu' }), coach({ id: 'c3', school: 'B', email: 'coach@gmail.com' })]);
    expect([[...a!.ownDomains], [...b!.ownDomains]]).toEqual([['a.state.edu'], ['b.state.edu']]);
  });
});

it('fills what the directory hides from the coaches page, and joins the two teams', async () => {
  const found = await read([coach({ phone: '555-255-0111' })], {
    [DIRECTORY]: page(person('Sam Fairway', 'Head Golf Coach', '', '555-255-0111')) + '<a href="/sports/mens-golf/roster">Golf</a><a href="/sports/womens-golf/roster">Golf</a>',
    'https://golf.example.com/sports/mens-golf/coaches': page(person('Sam Fairway', 'Head Coach', 'sam@example.edu'), person('Jo Green', 'Assistant Coach', 'jo@example.edu')),
    'https://golf.example.com/sports/womens-golf/coaches': page(person('Jo Green', 'Assistant Coach', 'jo@example.edu')),
  });
  expect(found.golf.map((p) => [p.name, p.title, p.email])).toEqual([['Sam Fairway', 'Head Golf Coach', 'sam@example.edu'], ['Jo Green', 'Assistant Coach, Men’s and Women’s Golf', 'jo@example.edu']]);
});

it('takes the golf page’s title over a directory’s list of every job', async () => {
  const every = 'Head Men’s Golf Coach / Assistant Athletic Director for Sport Administration, Student Initiatives and Communications';
  const pages = { [DIRECTORY]: page(person('Sam Fairway', every, 'sam@example.edu')) + '<a href="/sports/mens-golf/roster">Golf</a>', 'https://golf.example.com/sports/mens-golf/coaches': page(person('Sam Fairway', 'Head Golf Coach', 'sam@example.edu')) };
  expect((await read([coach()], pages)).golf.map((p) => [p.title, p.page])).toEqual([['Head Golf Coach', 'https://golf.example.com/sports/mens-golf/coaches']]);
});

describe('men’s and women’s', () => {
  const MEN = 'https://golf.example.com/sports/mens-golf/coaches';
  const WOMEN = 'https://golf.example.com/sports/womens-golf/coaches';
  const menu = '<a href="/sports/mens-golf/roster">Golf</a><a href="/sports/womens-golf/roster">Golf</a>';
  const Sam = person('Sam Fairway', 'Head Coach', 'sam@example.edu');
  const Jo = person('Jo Green', 'Head Coach', 'jo@example.edu');
  const programs = (changes: Array<{ kind: string; oldValue: string | null; newValue: string | null }>) => changes.filter((c) => c.kind === 'program').map((c) => [c.oldValue, c.newValue]);

  it('takes a coach’s team from the page that lists them', async () => {
    const pages = { [DIRECTORY]: page(person('Sam Fairway', 'Head Golf Coach', 'sam@example.edu')) + menu, [MEN]: page(Sam), [WOMEN]: page(Jo) };
    const found = await read([coach({ phone: '555-255-0111' })], pages);
    expect(found.golf.map((p) => [p.name, p.teams])).toEqual([['Sam Fairway', ['mens']], ['Jo Green', ['womens']]]);
    expect(programs(found.changes)).toEqual([['both', 'mens']]);
    expect(found.changes.find((c) => c.kind === 'new_coach')?.person).toMatchObject({ name: 'Jo Green', program: 'womens' });
    expect(programs((await read([coach({ program: 'womens' })], pages)).changes)).toEqual([['womens', 'mens']]);
  });
  it('takes nobody off a team whose page couldn’t be read', async () => {
    const pages = { [DIRECTORY]: page(person('Sam Fairway', 'Head Golf Coach', 'sam@example.edu')) + menu, [MEN]: page(Sam), [WOMEN]: { why: 'unreachable' as const } };
    expect(programs((await read([coach()], pages)).changes)).toEqual([]);
  });
  it('believes the page it was sent to, not the one it asked for', async () => {
    const pages = { [DIRECTORY]: menu, [MEN]: page(Sam), [WOMEN]: { url: MEN, html: page(Sam) } };
    const found = await read([coach({ program: 'mens' })], pages);
    expect(found.golf.map((p) => p.teams)).toEqual([['mens']]);
    expect(programs(found.changes)).toEqual([]);
  });
  it('says nothing about the team when the page doesn’t', async () => {
    const found = await read([coach({ program: 'mens' })], { [DIRECTORY]: page(SAM) });
    expect(found.golf[0]!.teams).toEqual([]);
    expect(programs(found.changes)).toEqual([]);
  });
});

describe('cells', () => {
  const LINK = 'https://golf.example.com/staff-directory/sam-fairway/7';
  const linked = (phone = '') => page(`<tr><td><a href="/staff-directory/sam-fairway/7">Sam Fairway</a></td><td>Head Golf Coach</td><td>sam@example.edu</td><td>${phone}</td></tr>`) + '<footer>Call 555-900-0100</footer>';
  const own = (body: string, phone = '') => ({ [DIRECTORY]: linked(phone), [LINK]: `<h1>Sam Fairway</h1>${body}<footer>555-900-0100</footer>` });
  const numbers = (changes: Array<{ kind: string; newValue: string | null; person: unknown }>) => changes.map((c) => [c.kind, c.newValue, c.person]);

  it('takes one from the coach’s own page only where it says cell, and never a number the whole site has', async () => {
    expect(numbers((await read([coach()], own('<p>Cell:</p><p>555-255-0133</p>'))).changes)).toEqual([['cell', '555-255-0133', null]]);
    expect(numbers((await read([coach()], own('<p>Cell: 555-900-0100</p>'))).changes)).toEqual([]);
    // The directory calls it a phone, their own page a cell.
    expect(numbers((await read([coach()], own('<p>Cell: 555-255-0133</p>', '555-255-0133'))).changes)).toEqual([['cell', '555-255-0133', null]]);
  });
  it('takes any other number there as a phone, says when it has no name, and leaves one in a sentence', async () => {
    expect(numbers((await read([coach()], own('<p>Phone: 555-255-0133</p>'))).changes)).toEqual([['phone', '555-255-0133', null]]);
    expect(numbers((await read([coach()], own('<p>555-255-0133</p>'))).changes)).toEqual([['phone', '555-255-0133', { unlabelled: true }]]);
    expect(numbers((await read([coach()], own('<p>555-255-0133</p>', '555-255-0111'))).changes)).toEqual([['phone', '555-255-0111', null]]);
    expect(numbers((await read([coach()], own('<p>He once shot 65 and called 555-255-0133 about it.</p>'))).changes)).toEqual([]);
    expect(numbers((await read([coach()], own(''))).changes)).toEqual([]);
  });
  it('believes only a page on the same site', async () => {
    const away = { [DIRECTORY]: linked().replace('/staff-directory/sam-fairway/7', 'https://elsewhere.example.org/sam'), 'https://elsewhere.example.org/sam': '<h1>Sam Fairway</h1><p>Cell:</p><p>555-255-0133</p>' };
    expect((await read([coach()], away)).changes).toEqual([]);
  });
});

it('lists the members the CRM has nobody at, by name or by site', () => {
  const missing = (over: Partial<CoachOnFile>) => missingSchools(groupSchools([coach(over)])).map((s) => [s.school, s.division, s.conference]);
  expect(missing({})).toContainEqual(['New College', 'D2', 'New']);
  // Filed under the conference as the CRM spells it.
  expect(missing({ conference: 'New Conference' })).toContainEqual(['New College', 'D2', 'New Conference']);
  expect(missing({}).some(([name]) => name === 'Example Coll.')).toBe(false);
  expect(missing({ school: 'New' }).some(([name]) => name === 'New College')).toBe(false);
  expect(missingSchools(groupSchools([coach({ school: 'Spelled Otherwise' })], new Map([['spelled otherwise', { host: 'new.example.com', from: 'homepage' }]]))).some((s) => s.school === 'New College')).toBe(false);
});

it('knows a school by its coaches or its own email domain, whatever the CRM calls it', () => {
  const on = (email: string, name = 'Lee Newcomer') => ({ golf: [{ name, email }] }) as unknown as Parameters<typeof isUnderAnotherName>[1];
  const crm = [coach(), coach({ id: 'c2', school: 'State, North', email: 'kit@state.edu', name: 'Kit Rough' }), coach({ id: 'c3', school: 'State, South', email: 'jo@state.edu', name: 'Jo Green' })];
  expect(isUnderAnotherName('Example', on('lee@example.edu'), crm)).toBe(true);
  // Two schools share this one, so it takes the coach.
  expect(isUnderAnotherName('Example', on('lee@state.edu'), crm)).toBe(false);
  expect(isUnderAnotherName('Example', on('jgreen@state.edu', 'Jo Green'), crm)).toBe(true);
  expect(isUnderAnotherName('Example', on('lee@elsewhere.edu'), crm)).toBe(false);
  // No address on the page: the same name at a school that could be the same one.
  expect(['University of Example', 'University of Elsewhere'].map((school) => isUnderAnotherName(school, on('', 'Sam Fairway'), [coach({ school: 'University of Example at Town' })]))).toEqual([true, false]);
});

describe('one run', () => {
  const schools = groupSchools(['A', 'B', 'C', 'D'].map((school) => coach({ id: school, school })));
  const row = (school_key: string, due_at: string) => ({ school_key, due_at, site: null, site_from: null });
  it('takes schools never tried, then the longest overdue, and none before their day', () => {
    expect(dueSchools(schools, [row('a', '2026-12-20T00:00:00Z'), row('b', '2026-12-30T00:00:00Z'), row('d', '2026-12-01T00:00:00Z')], Date.parse('2026-12-22T00:00:00Z')).map((s) => s.key)).toEqual(['c', 'd', 'a']);
  });
  it('reads a site somebody pasted in before the schools it never tried', () => {
    const pasted = { ...row('d', '2026-12-22T00:00:00Z'), site: 'golf.example.com', site_from: 'person' as const };
    expect(dueSchools(schools, [row('a', '2026-12-20T00:00:00Z'), row('b', '2026-12-30T00:00:00Z'), pasted], Date.parse('2026-12-22T00:00:00Z')).map((s) => s.key)).toEqual(['d', 'c', 'a']);
  });
  it('keeps a site only when it proved to be theirs, and leaves one that refused for a season', () => {
    const site = { host: 'golf.example.com', from: 'ncaa' as const };
    const nothing = { site, page: null, golf: [], others: [], complete: false, problem: null, directory: false, teams: [], settled: [] };
    expect(asSaved(schools[0]!, { ...nothing, result: 'refused' }, 0, [])).toMatchObject({ site: null, page: 'https://golf.example.com/', due_at: '1970-04-01T00:00:00.000Z', checks: [], changes: [] });
    expect(asSaved(schools[0]!, { ...nothing, result: 'read', page: DIRECTORY }, 0, [])).toMatchObject({ site: 'golf.example.com', site_from: 'ncaa' });
  });
});
