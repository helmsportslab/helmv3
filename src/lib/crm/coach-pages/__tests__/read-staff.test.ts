// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { linesOf, parseHtml, textOf } from '../html-tree';
import { compareNames, schoolCore, schoolWords } from '../names';
import { digitsOf, readNumbers, sameLine } from '../phone';
import { golfCoaches, looksLikeName, rankOf, readStaff, teamsIn } from '../read-staff';

// Everyone here is invented. The shapes are the ones the common makers of college sites use.
const DIRECTORY = `
<html><body><h1>Staff Directory</h1><table>
<thead><tr><th id="n">Name</th><th id="t">Title</th><th id="e">Email Address</th><th id="p">Phone</th></tr></thead>
<tr class="category"><th colspan="4">Athletic Administration</th></tr>
<tr><th><a href="/staff/1">Robin Fairly</a></th><td>Director of Athletics</td><td><a href="mailto:rfairly@example.edu">rfairly@example.edu</a></td><td>555-555-0100</td></tr>
<tr class="category"><th colspan="4">Men's Golf</th></tr>
<tr><th><a href="/staff/2">Casey Bunker '04</a></th><td>Head Coach</td><td><a href="mailto:CBunker@example.edu?subject=Hi">Email</a></td><td><a href="tel:5552550142">(555) 255-0142</a><br>Fax: 555-255-0199</td></tr>
<tr><th><a href="/staff/3">Bunker, Lee</a></th><td>Assistant Coach</td><td></td><td></td></tr>
<tr class="category"><th colspan="4">Women's Golf</th></tr>
<tr><th><a href="/staff/2">Casey Bunker '04</a></th><td>Head Coach</td><td>golf@example.edu</td><td>555-255-0142</td></tr>
<tr class="category"><th colspan="4">Women's Soccer</th></tr>
<tr><th><a href="/staff/4">Drew Keeper</a></th><td>Head Coach</td><td>dkeeper@example.edu</td><td>555-255-0177</td></tr>
</table></body></html>`;

const CARDS = `
<div class="page"><h2>Men's Golf Coaches</h2><ul>
<li><div class="card"><a href="/coaches/x"><img alt="Photo of Sam Fairway"></a><h3><a href="/coaches/x">Sam Fairway</a></h3><div>Head Men's Golf Coach</div>
<div><span>Email:</span> <a href="mailto:sfairway@example.edu">sfairway@example.edu</a></div><div>O: 555-255-0111 | C: 555-255-0112</div></div></li>
<li><div class="card"><h3><a href="/coaches/y">Jo Green</a></h3><div>Assistant Coach</div><div>Mobile: (555) 255-0113</div></div></li>
</ul><p><a href="/recruit">Recruit Questionnaire</a> | Coaches</p><h3>Call the pro shop on 555-255-0000</h3></div>`;

const golf = (html: string, onGolfPage = false) => golfCoaches(readStaff(html), onGolfPage);

describe('a staff table', () => {
  it('gives each coach their own row, and one row to somebody who coaches both teams', () => {
    expect(golf(DIRECTORY)).toEqual([
      expect.objectContaining({ name: 'Casey Bunker', title: 'Head Coach, Men’s and Women’s Golf', email: 'cbunker@example.edu', phone: '555-255-0142', cell: null }),
      expect.objectContaining({ name: 'Lee Bunker', title: 'Assistant Coach, Men’s Golf', email: null, phone: null, cell: null }),
    ]);
  });

  it('believes a title about the team before the page it is on', () => {
    const html = `<h2>Men's Golf</h2><table><tr><th>Name</th><th>Title</th></tr>${[['Lee Bunker', "Head Women's Golf Coach"], ['Jo Green', "Director of Golf / Head Women's Golf Coach"], ['Pat Rough', 'Assistant Coach']].map(([name, title]) => `<tr><td>${name}</td><td>${title}</td></tr>`).join('')}</table>`;
    expect(golf(html).map((coach) => coach.teams)).toEqual([['womens'], ['mens', 'womens'], ['mens']]);
  });

  it('ends the golf section at the next sport’s heading, which looks like a name', () => {
    const table = (name: string) => `<table><tr><th>Name</th><th>Title</th></tr><tr><td>${name}</td><td>Head Coach</td></tr></table>`;
    const html = ["Men's Golf|Lee Bunker", "Men's Soccer|Drew Keeper", 'Volleyball, Women’s|Pat Setter', 'Cross Country|Jo Miler'].map((s) => s.split('|')).map(([sport, name]) => `<section><h2>${sport}</h2>${table(name!)}</section>`).join('');
    expect(golf(html).map((coach) => coach.name)).toEqual(['Lee Bunker']);
    expect(["Men's Soccer", 'Track Field', 'Sally Field', 'Ed Bowling'].map(looksLikeName)).toEqual([false, false, true, true]);
  });

  it('leaves the school’s name off a title', () => {
    expect(golf(`<table><tr><th>Name</th><th>Title</th></tr><tr><td>Lee Bunker</td><td>Head Golf Coach<br>Example College</td></tr></table>`)[0]!.title).toBe('Head Golf Coach');
  });

  it('keeps a cell apart when a column says cell', () => {
    const [coach] = golf('<table><tr><th>Name</th><th>Position</th><th>Office</th><th>Cell</th></tr><tr><td>Sam Fairway</td><td>Golf Coach</td><td>555-255-0111 x204</td><td>555.255.0112</td></tr></table>');
    expect(coach).toMatchObject({ phone: '555-255-0111 ext. 204', cell: '555-255-0112' });
  });

  it('reads a table whose cells say what they are, with no headings', () => {
    const [coach] = golf('<table><tr><td class="staff_name">Sam Fairway</td><td class="staff_title">Head Golf Coach</td><td class="staff_email"><a href="mailto:sam@example.edu">Email</a></td><td class="staff_phone">555-255-0111</td></tr></table>');
    expect(coach).toMatchObject({ name: 'Sam Fairway', email: 'sam@example.edu', phone: '555-255-0111' });
  });

  it('never borrows a number from the next row', () => {
    const [first] = golf('<table><tr><th>Name</th><th>Title</th><th>Phone</th></tr><tr><td>Sam Fairway</td><td>Golf Coach</td><td></td></tr><tr><td>Jo Green</td><td>Golf Coach</td><td>555-255-0113</td></tr></table>');
    expect(first).toMatchObject({ name: 'Sam Fairway', phone: null });
  });
});

describe('a page of cards', () => {
  it('reads each card on its own', () => {
    expect(golf(CARDS, true)).toEqual([
      expect.objectContaining({ name: 'Sam Fairway', title: 'Head Men\'s Golf Coach', email: 'sfairway@example.edu', phone: '555-255-0111', cell: '555-255-0112' }),
      expect.objectContaining({ name: 'Jo Green', title: 'Assistant Coach, Men’s Golf', email: null, phone: null, cell: '555-255-0113' }),
    ]);
  });

  it('finds nobody on a page a script draws, or that is somewhere else', () => {
    expect(readStaff('<html><body><div id="app"></div><script>var a = "<td>Sam Fairway</td><td>Head Golf Coach</td>"</script></body></html>')).toEqual([]);
    expect(golf('<h1>Page not found</h1><p>Try the staff directory.</p>', true)).toEqual([]);
  });
});

it('leaves out golf course staff and other people’s sports', () => {
  const rows = [['Ann Pro', 'Golf Course Superintendent'], ['Bo Cart', 'Director of Golf Operations Center'], ['Cy Net', 'Head Coach, Tennis'], ['Di Lift', 'Strength Coach, Golf'], ['Ed Tee', 'Director of Golf'], ['Flo Disc', 'Head Disc Golf Coach'], ['Gil Press', 'Head Coach, Athletic Performance'], ['Hal Pin', 'Assistant Coach / Nutrition & Player Development']];
  const html = `<table><tr><th>Name</th><th>Title</th></tr>${rows.map(([name, title]) => `<tr><td>${name}</td><td>${title}</td></tr>`).join('')}</table>`;
  expect(golf(html, true).map((p) => p.name)).toEqual(['Ed Tee', 'Hal Pin']);
});

it('gives nobody the title of the person above them', () => {
  const html = '<ul><li><span>Mark Tee</span> - <span>Head Coach</span></li><li><span>Perry Pin</span> - <span></span></li></ul>';
  expect(readStaff(html).filter((p) => p.name === 'Perry Pin' && p.title)).toEqual([]);
});

it.each([['Office: 555-255-0111', '555-255-0111', null], ['Cell 555-255-0112', null, '555-255-0112'], ['555-255-0112 (cell)', null, '555-255-0112'], ['555-255-0111 / 555-255-0114', '555-255-0111', null], ['C: 555-255-0112', '555-255-0112', null], ['Fax: 555-255-0199', null, null], ['+1 (555) 255-0111, ext 7', '555-255-0111 ext. 7', null], ['Room 555, 2024-2025', null, null]])('reads %s', (text, phone, cell) => {
  expect(readNumbers(text)).toMatchObject({ phone, cell });
});
it('says when the page doesn’t name a number', () => {
  const said = (text: string, column: 'phone' | 'cell' | null = null) => readNumbers(text, column).unlabelled ?? false;
  expect(['555-255-0111', 'Phone: 555-255-0111', 'O: 555-255-0111', '555-255-0111 (office)', 'Golf (M) 555-255-0111'].map((text) => said(text))).toEqual([true, false, false, false, true]);
  expect(said('555-255-0111', 'phone')).toBe(false);
});
it('tells two extensions of one number apart', () => expect([['555-255-0111 ext. 7', '(555) 255-0111 x7'], ['555-255-0111 ext. 7', '555-255-0111 ext. 8'], ['', '']].map(([a, b]) => sameLine(a, b))).toEqual([true, false, false]));
it('compares numbers by their digits', () => expect(digitsOf('+1 (555) 255-0111 ext. 7')).toBe(digitsOf('555.255.0111')));

it.each([['Bill Tee', 'William Tee', 'related'], ['William (Bill) Tee', 'Bill Tee', 'same'], ['J. Tee', 'Jo Tee', 'related'], ['William Casey Tee', 'Casey Tee', 'related'], ['Dr. Ana Lee-Ruiz, PGA', 'Ana Lee Ruiz', 'different'], ['Ana Lee-Ruiz, PGA', 'Ana Leeruiz', 'same'], ['Lee, Ana', 'Ana Lee', 'same'], ['J.J. Tee', 'JJ Tee', 'same'], ['José Tee', 'Jose Tee Jr.', 'same'], ['Ana Lee', 'Tom Lee', 'maybe'], ['Ana Lee', 'Ana Leigh', 'different']])('%s and %s: %s', (a, b, result) => {
  expect(compareNames(a, b)).toBe(result);
});
it.each([['Men’s Golf Office', false], ['Vacant', false], ['TBA', false], ['Recruit Questionnaire', false], ['Program Overview', false], ['Ana Lee', true], ['Ana Lee \'14', true], ['ana lee', false]])('a name? %s', (text, is) => expect(looksLikeName(text)).toBe(is));
it.each([['Head Men\'s Golf Coach', 'head'], ['Associate Head Coach', 'associate'], ['Assistant Athletic Director / Head Golf Coach', 'head'], ['Volunteer Assistant Coach', 'other'], ['Graduate Assistant', 'other'], ['Director of Golf', 'director'], ['Golf Coach', 'head'], ['Director of Golf Operations', 'director'], ['Associate Director of Golf Operations', 'other'], ['Director of Operations/Assistant Coach', 'assistant']])('%s is %s', (title, rank) => expect(rankOf(title)).toBe(rank));
it.each([
  ['California State University, Example', 'Cal State-Example', 0], ['State University of New York at Example', 'SUNY, Example', 0], ['The University of North Carolina at Example', 'UNC Example', 0],
  ['Example University (South Carolina)', 'Example College (S.C.)', 0], ['Example Institute of Technology', 'Example Tech', 0], ['Example University of Pennsylvania', 'Example University', 1],
])('%s is %s', (one, other, level) => expect(schoolCore(one)[level]).toBe(schoolCore(other)[level]));
it.each([['Example University (Ohio)', 'Example University (Tex.)'], ['Eastern Kentucky University', 'Eastern Michigan University'], ['Indiana University of Pennsylvania', 'Indiana University'], ['West Virginia University', 'Western University']])('%s is not %s', (one, other) => expect(schoolCore(one)[0]).not.toBe(schoolCore(other)[0]));
it('never leaves only a direction or a state of a name', () => expect(['Eastern Kentucky University', 'Indiana University of Pennsylvania', 'New Mexico'].map((name) => schoolCore(name)[1])).toEqual(['eastern kentucky', 'indiana pennsylvania', 'new mexico']));
it('gives one spelling to a school', () => expect(schoolWords('Univ. of St. Example')).toBe(schoolWords('The University of Saint Example')));
it('knows St. for State before University', () => expect(schoolWords('Example St. University')).toBe(schoolWords('Example State University')));

describe('the tree', () => {
  const words = (text: string | null) => (text ?? '').replace(/\s+/g, ' ').trim();
  it.each([DIRECTORY, CARDS, '<table><tr><td>One<td>Two<tr><td>Three</table>', '<ul><li>a<li>b &amp; c</ul><p>d<p>e &#8217; &#x27;', '<div title="a > b">x</div><br/>y < z', '<table><tr><td>a</div>b</td></tr></table>c'])('holds the words a browser shows (%#)', (html) => {
    const doc = new DOMParser().parseFromString(html, 'text/html');
    expect(textOf(parseHtml(html)).replace(/\s/g, '')).toBe(words(doc.documentElement.textContent).replace(/\s/g, ''));
  });
  it('is quick with a page built to be slow', () => {
    const start = Date.now();
    parseHtml('<div>'.repeat(100_000) + '<td '.repeat(20_000));
    readStaff(`<table>${'<tr><td>'.repeat(20_000)}`);
    expect(Date.now() - start).toBeLessThan(3_000);
  });
  it('puts each block on its own line', () => expect(linesOf(parseHtml('<div>a<br>b <b>c</b></div><p>d</p>'))).toEqual(['a', 'b c', 'd']));
});

it.each([
  ['Men’s Basketball Head Coach/Golf Head Coach', []],
  ['Head Men’s and Women’s Tennis Coach, Assistant Men’s Golf Coach', ['mens']],
  ['Men’s/Women’s Golf Head Coach', ['mens', 'womens']],
  ['Golf (M/W)', ['mens', 'womens']],
  ['M/W Golf', ['mens', 'womens']],
  ['Golf (W)', ['womens']],
  ['Women’s Head Golf Coach', ['womens']],
])('takes the golf team from “%s”, and not another sport’s', (text, teams) => {
  expect(teamsIn(text)).toEqual(teams);
});

it('puts somebody who also coaches another sport with the teams of the golf heading', () => {
  const row = '<tr><td>Kit Tee</td><td>Men’s Basketball Head Coach/Golf Head Coach</td><td>kit@example.edu</td></tr>';
  const table = (heading: string) => `<h2>${heading}</h2><table><tr><th>Name</th><th>Title</th><th>E-Mail</th></tr>${row}</table>`;
  expect(golf(table('Basketball (M)') + table('Golf (M/W)')).map((coach) => [coach.name, coach.teams])).toEqual([['Kit Tee', ['mens', 'womens']]]);
});

it.each([
  ['<th>Office</th><th>Office Phone</th>', '<td>Smith Hall 210</td><td>555-255-0114</td>'],
  ['<th>Phone</th><th>Office</th>', '<td>555-255-0114</td><td>Smith Hall 210</td>'],
  ['<th>Office</th>', '<td>555-255-0114</td>'],
])('takes the number and not the room, under %s', (heads, cells) => {
  const table = `<h2>Golf</h2><table><tr><th>Name</th><th>Title</th>${heads}</tr><tr><td>Kit Tee</td><td>Golf Head Coach</td>${cells}</tr></table>`;
  expect(readStaff(table).map((person) => [person.name, person.phone, person.unlabelled])).toEqual([['Kit Tee', '555-255-0114', undefined]]);
});

it('keeps its columns below somebody whose job has “Title” in it', () => {
  const row = (...cells: string[]) => `<tr>${cells.map((cell) => `<td>${cell}</td>`).join('')}</tr>`;
  const table = `<table><tr><th>Name</th><th>Title</th><th>Email Address</th><th>Phone</th><th>Office</th></tr>${row('Ann Rule', 'Associate A.D. / Title IX Coordinator', '', '555-255-0120', 'Hall 318')}${row('Kit Tee', 'Golf Head Coach', '', '555-255-0121', 'Hall 112')}</table>`;
  expect(readStaff(table).map((person) => [person.name, person.title, person.phone])).toEqual([['Ann Rule', 'Associate A.D. / Title IX Coordinator', '555-255-0120'], ['Kit Tee', 'Golf Head Coach', '555-255-0121']]);
});
