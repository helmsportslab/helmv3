/** Who somebody on a page is, when a missing name means anything, and what the CRM already has. All made up. */
import { describe, expect, it, vi } from 'vitest';
import { findChanges } from '../find-changes';
import { readNumbers } from '../phone';
import type { PageReader, Read } from '../polite-fetch';
import { readSchool, type CoachOnFile } from '../read-school';
import { readStaff, golfCoaches } from '../read-staff';
import { asSaved } from '../refresh';
import { groupSchools } from '../schools';

vi.mock('../athletics-sites.json', () => ({ default: [{ names: ['Example College'], site: 'golf.example.com', division: 'D3', conference: 'New' }] }));

const coach = (over: Partial<CoachOnFile> = {}): CoachOnFile => ({
  id: 'c1', name: 'Sam Fairway', title: 'Head Coach', email: 'sam@example.edu', phone: '555-255-0111', cell_phone: null, school: 'Example College', division: 'D3', program: 'mens', athletics_url: null, is_archived: false, ...over,
});
const person = (name: string, title: string, email = '', phone = '') => `<tr><td>${name}</td><td>${title}</td><td>${email}</td><td>${phone}</td></tr>`;
const page = (...rows: string[]) => `<table><tr><th>Name</th><th>Title</th><th>Email</th><th>Phone</th></tr>${rows.join('')}</table>`;
const SAM = person('Sam Fairway', 'Head Men’s Golf Coach', 'sam@example.edu', '555-255-0111');
const SITE = 'https://golf.example.com';
const DIRECTORY = `${SITE}/staff-directory`;
const [MEN, WOMEN] = [`${SITE}/sports/mens-golf/coaches`, `${SITE}/sports/womens-golf/coaches`];
const MENU = '<a href="/sports/mens-golf/roster">Golf</a><a href="/sports/womens-golf/roster">Golf</a>';

const web = (pages: Record<string, string | Read>): PageReader => ({
  read: async (url) => {
    const found = pages[url];
    return typeof found === 'string' ? { url, html: found } : found ?? { why: 'missing' };
  },
});
/** `crm`: everybody in it, where that is more than the school. */
async function read(coaches: CoachOnFile[], pages: Record<string, string | Read>, crm = coaches) {
  const school = groupSchools(crm).find((s) => s.key === 'example college')!;
  const result = await readSchool(school, web(pages), Infinity);
  return { ...result, ...findChanges(school, result, crm) };
}
const kinds = (changes: ReadonlyArray<{ kind: string; coachId: string | null }>) => changes.map((c) => `${c.kind}:${c.coachId ?? 'new'}`);
const nobodyGone = (changes: ReadonlyArray<{ kind: string }>) => changes.filter((c) => c.kind === 'not_listed').length === 0;

describe('which number is the cell', () => {
  it.each([
    ['Phone: 555-234-1111 Cell: 555-345-2222', '555-234-1111', '555-345-2222'],
    ['555-234-1111 Mobile: 555-345-2222', '555-234-1111', '555-345-2222'],
    ['555-234-1111 (c) 555-345-2222', '555-234-1111', '555-345-2222'],
    ['Cell: 555-345-2222 Office: 555-234-1111', '555-234-1111', '555-345-2222'],
    ['555-234-1111 (o) 555-345-2222 (c)', '555-234-1111', '555-345-2222'],
    ['Phone: 555-234-1111 Fax: 555-345-2222', '555-234-1111', null],
    // Golf's own shorthand for the men's team.
    ['Golf (M) 555-234-1111', '555-234-1111', null],
    ['555-345-2222 cell 555-234-1111 office', '555-345-2222', null],
    ['555-345-2222 cell', null, '555-345-2222'],
    // The page may mean either one, so neither is called a cell.
    ['555-234-1111 (cell), 555-345-2222', '555-234-1111', null],
  ])('%s', (text, phone, cell) => expect(readNumbers(text)).toMatchObject({ phone, cell }));
});

describe('two people are not one', () => {
  it.each([['Chris', 'Christina'], ['Patrick', 'Patricia'], ['Daniel', 'Danielle'], ['Sam', 'Samantha']])('keeps %s and %s of one surname apart on a page', (a, b) => {
    const html = page(person(`${a} Tee`, 'Head Golf Coach', 'one@example.edu', '555-255-0101'), person(`${b} Tee`, 'Assistant Golf Coach', 'two@example.edu', '555-255-0102'));
    expect(golfCoaches(readStaff(html), true).map((p) => [p.name, p.email, p.phone])).toEqual([[`${a} Tee`, 'one@example.edu', '555-255-0101'], [`${b} Tee`, 'two@example.edu', '555-255-0102']]);
    // Without addresses the names still don't join them.
    const bare = page(person(`${a} Tee`, 'Head Golf Coach', '', '555-255-0101'), person(`${b} Tee`, 'Assistant Golf Coach'));
    expect(golfCoaches(readStaff(bare), true).map((p) => p.phone)).toEqual(['555-255-0101', null]);
  });
  it('keeps them apart across a school’s pages', async () => {
    const found = await read([coach()], { [DIRECTORY]: page(SAM, person('Chris Tee', 'Assistant Golf Coach', 'chris@example.edu', '555-255-0101')) + MENU, [WOMEN]: page(person('Christina Tee', 'Head Coach', 'christina@example.edu')) });
    expect(found.golf.map((p) => [p.name, p.email, p.phone])).toContainEqual(['Christina Tee', 'christina@example.edu', null]);
    expect(found.golf).toHaveLength(3);
  });
  it('gives a coach on file nothing of a namesake’s', async () => {
    const all = await read([coach(), coach({ id: 'c2', name: 'Chris Tee', email: 'chris@example.edu', phone: null })], { [DIRECTORY]: page(SAM, person('Christina Tee', 'Assistant Women’s Golf Coach', 'christina@example.edu', '555-255-0102')) });
    expect(all.changes.filter((c) => c.coachId === 'c2' && c.kind !== 'not_listed')).toEqual([]);
  });
  it('still knows a nickname by the address or the number', async () => {
    const bill = coach({ id: 'c2', name: 'Bill Tee', title: 'Assistant Coach', email: null, phone: '555-255-0102' });
    const byPhone = await read([coach(), bill], { [DIRECTORY]: page(SAM, person('William Tee', 'Assistant Men’s Golf Coach', 'wtee@example.edu', '555-255-0102')) });
    expect(kinds(byPhone.changes).filter((kind) => kind.endsWith(':c2'))).toEqual(['email:c2']);
    const byEmail = await read([coach(), { ...bill, email: 'wtee@example.edu', phone: null }], { [DIRECTORY]: page(SAM, person('William Tee', 'Assistant Men’s Golf Coach', 'wtee@example.edu', '555-255-0102')) });
    expect(kinds(byEmail.changes)).toEqual(['phone:c2']);
  });
  it('takes the same name with another address as a question about the address and nothing else', async () => {
    const all = await read([coach({ phone: null, title: 'Assistant Coach' })], { [DIRECTORY]: page(person('Sam Fairway', 'Head Men’s Golf Coach', 'sfairway@example.edu', '555-255-0111')) });
    expect(kinds(all.changes)).toEqual(['email:c1']);
  });
});

describe('what the CRM already has', () => {
  const other = coach({ id: 'x9', name: 'Lee Bunker', email: 'lee@example.edu', school: 'Away College', is_archived: true });
  it('says who has a new coach’s address, wherever and however they are filed', async () => {
    const pages = { [DIRECTORY]: page(SAM, person('Lee Bunker', 'Assistant Men’s Golf Coach', 'lee@example.edu')) };
    const [added] = (await read([coach()], pages, [coach(), other])).changes;
    expect(added).toMatchObject({ kind: 'new_coach', person: { name: 'Lee Bunker', heldBy: { coach_id: 'x9', name: 'Lee Bunker', school: 'Away College', archived: true } } });
  });
  it('says so of a changed address, too', async () => {
    const pages = { [DIRECTORY]: page(person('Sam Fairway', 'Head Men’s Golf Coach', 'lee@example.edu', '555-255-0111')) };
    const [email] = (await read([coach()], pages, [coach(), other])).changes;
    expect(email).toMatchObject({ kind: 'email', coachId: 'c1', person: { heldBy: { coach_id: 'x9', school: 'Away College' } } });
  });
  it('reads a school whose coaches are all put away', () => {
    expect(groupSchools([coach({ is_archived: true })]).map((s) => [s.key, s.coaches.length])).toEqual([['example college', 1]]);
  });
  it('offers somebody with a surname on file, and says who it may be', async () => {
    const pages = { [DIRECTORY]: page(SAM, person('Jo Green', 'Assistant Men’s Golf Coach', 'jo@example.edu')) };
    const added = (await read([coach(), coach({ id: 'c2', name: 'Kit Green', email: 'kit@example.edu' })], pages)).changes.find((c) => c.kind === 'new_coach');
    expect(added).toMatchObject({ person: { perhaps: { coach_id: 'c2', name: 'Kit Green', school: 'Example College', archived: false } } });
  });
  it('gives a new coach one key, with an address or without', async () => {
    const key = async (email: string) => (await read([coach()], { [DIRECTORY]: page(SAM, person('Jo Green', 'Head Women’s Golf Coach', email, '555-255-0109')) })).changes.find((c) => c.kind === 'new_coach')!.key;
    expect(await key('jo@example.edu')).toBe(await key(''));
  });
});

describe('when a missing name means something', () => {
  const Kit = coach({ id: 'c2', name: 'Kit Rough', email: 'kit@example.edu', program: 'womens' });
  it('says it on a directory that lists the golf coaches', async () => {
    expect(kinds((await read([coach(), Kit], { [DIRECTORY]: page(SAM) })).changes)).toEqual(['not_listed:c2']);
  });
  it('says it on their own team’s page', async () => {
    expect(kinds((await read([coach(), Kit], { [DIRECTORY]: MENU, [MEN]: page(SAM), [WOMEN]: page(person('Jo Green', 'Head Coach', 'jo@example.edu')) })).changes)).toContain('not_listed:c2');
  });
  it('doesn’t when their team’s page and the directory aren’t there', async () => {
    expect(nobodyGone((await read([coach(), Kit], { [MEN]: page(SAM) })).changes)).toBe(true);
  });
  it('doesn’t when those pages list nobody', async () => {
    expect(nobodyGone((await read([coach(), Kit], { [DIRECTORY]: `<p>Our staff</p>${MENU}`, [MEN]: page(SAM), [WOMEN]: '<div id="app"></div>' })).changes)).toBe(true);
  });
  it('doesn’t when a page was cut short', async () => {
    const all = await read([coach(), Kit], { [DIRECTORY]: { url: DIRECTORY, html: page(SAM), cut: true } });
    expect(nobodyGone(all.changes)).toBe(true);
    expect(all.complete).toBe(false);
  });
  it('doesn’t when none of a school’s coaches were found, which is more likely to be the reader', async () => {
    const all = await read([Kit], { [DIRECTORY]: page(person('Jo Green', 'Head Golf Coach', 'jo@example.edu')) });
    expect(nobodyGone(all.changes)).toBe(true);
    expect(all.checks).toEqual([]);
  });
  it('tells the database a read was partial, and comes back in a day', async () => {
    const school = groupSchools([coach(), Kit])[0]!;
    const partial = await readSchool(school, web({ [DIRECTORY]: page(SAM) + MENU, [WOMEN]: { why: 'unreachable' } }), Infinity);
    expect(asSaved(school, partial, 0, [])).toMatchObject({ result: 'read', complete: false, due_at: '1970-01-02T00:00:00.000Z' });
    const whole = await readSchool(school, web({ [DIRECTORY]: page(SAM) }), Infinity);
    expect(asSaved(school, whole, 0, [])).toMatchObject({ complete: true, due_at: '1970-01-31T00:00:00.000Z' });
  });
});

it('never calls a number a cell that no page does', async () => {
  const desks = Array.from({ length: 6 }, (_, n) => person(`${['Al', 'Bo', 'Cy', 'Di', 'Ed', 'Flo'][n]} Desk`, 'Athletic Trainer', `desk${n}@example.edu`, `555-300-010${n}`));
  const all = await read([coach({ phone: null })], { [DIRECTORY]: page(SAM, ...desks) });
  expect(all.changes).toEqual([expect.objectContaining({ kind: 'phone', newValue: '555-255-0111', person: null })]);
  expect(JSON.stringify(all.changes)).not.toMatch(/likely/i);
});

it('says that somebody isn’t listed though a colleague on the page has their last name', async () => {
  const kit = coach({ id: 'c2', name: 'Kit Fairway', email: 'kit@example.edu', phone: null });
  const { changes } = await read([coach(), kit], { [SITE]: MENU, [DIRECTORY]: page(SAM), [MEN]: page(SAM), [WOMEN]: page(SAM) });
  expect(kinds(changes)).toEqual(['not_listed:c2']);
  // Somebody of that last name whom nobody on file is may be them.
  const stranger = page(SAM, person('Jo Fairway', 'Assistant Men’s Golf Coach', 'jo@example.edu'));
  expect(nobodyGone((await read([coach(), kit], { [SITE]: MENU, [DIRECTORY]: stranger, [MEN]: stranger, [WOMEN]: page(SAM) })).changes)).toBe(true);
});
