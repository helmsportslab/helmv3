/** Pages and rules built to break the reader or to keep it busy. A run has 300 seconds for 32 schools, so each of these has well under two. */
import { describe, expect, it } from 'vitest';
import { decodeEntities, parseHtml, textOf } from '../html-tree';
import { schoolCore } from '../names';
import { readNumbers } from '../phone';
import { readRobots } from '../polite-fetch';
import { golfCoaches, readStaff, readStaffPage } from '../read-staff';

const page = (body: string) => `<html><body>${body}</body></html>`;
const LIMIT_MS = 1_500;
const row = (cells: string[]) => `<table><tr><th>Name</th><th>Title</th></tr><tr>${cells.map((cell) => `<td>${cell}</td>`).join('')}</tr></table>`;

describe('is quick with', () => {
  it.each<[string, () => unknown]>([
    ['a line of commas', () => readStaff(page(`<p>${','.repeat(400_000)}x</p>`))],
    ['a cell of letters', () => readStaff(page(`<table><tr><td>${'a'.repeat(400_000)}</td><td>b</td></tr></table>`))],
    ['a title that is one long word', () => readStaff(page(row(['Ana Lee', `Head Golf Coach ${'a'.repeat(400_000)}`])))],
    ['dots before a number', () => readNumbers(`cell${'.'.repeat(400_000)}x 555-255-0100`)],
    ['a comment in robots.txt that never ends', () => readRobots(`${'#'.repeat(400_000)}\rx`)],
    ['thousands of names in one box', () => readStaff(page('<p>Ana Lee</p>'.repeat(40_000)))],
    ['thousands of cards in a row', () => readStaff(page('<div><h3>Ana Lee</h3><p>Head Golf Coach</p></div>'.repeat(20_000)))],
    ['elements deep inside each other', () => parseHtml('<b>'.repeat(400) + '<p>'.repeat(300_000))],
    ['names deep inside each other', () => readStaff(page('<div>'.repeat(20_000) + 'Ana Lee'))],
    ['tables inside tables', () => readStaff(page('<table><tr><td>'.repeat(20_000) + 'Ana Lee'))],
    ['thousands of golf coaches', () => golfCoaches(readStaff(page(`<table><tr><th>Name</th><th>Title</th></tr>${Array.from({ length: 20_000 }, (_, n) => `<tr><td>Ana L${'abcdefghij'[n % 10]}${'klmnopqrst'[(n / 10) % 10 | 0]}e</td><td>Golf Coach</td></tr>`).join('')}</table>`)), true)],
  ])('%s', (_, run) => {
    const start = performance.now();
    run();
    expect(performance.now() - start).toBeLessThan(LIMIT_MS);
  });
});

it('reads a tag, an entity or a state named like something every object has', () => {
  expect(textOf(parseHtml('<div><constructor>a</constructor><valueof>b</valueof><tostring>c</tostring></div>'))).toBe('abc');
  expect(readStaff(page('<constructor><table><tr><th>Name</th><th>Title</th></tr><tr constructor="x" __proto__="y"><td>Ana Lee</td><td>Golf Coach</td></tr></table></constructor>'))).toHaveLength(1);
  expect(decodeEntities('&valueof; &toString; &amp;')).toBe('&valueof; &toString; &');
  expect(schoolCore('Example (constructor)')[0]).toBe('example constructor');
});

it('keeps a script’s end in its place after a capital that grows when made small', () => {
  expect(textOf(parseHtml(`${'İ'.repeat(50)}<script>var a = 1;</script><p>Ana Lee</p>`))).toBe(`${'İ'.repeat(50)} Ana Lee`);
});

it('cuts a title at 200 characters, and leaves out what can’t be seen or stored', () => {
  const title = (text: string) => readStaff(page(row(['Ana Lee', text])))[0]!.title;
  expect(title(`Head Golf Coach ${'x'.repeat(1_000)}`)).toHaveLength(200);
  expect(title('Head Golf Coach\u0000 \u202Egnp.exe&#x202e;&#0;&#1;\uE001')).toBe('Head Golf Coach gnp.exe');
  // Half of a pair, which JSON takes and the database doesn't.
  expect(title(`Golf Coach ${'😀'.repeat(200)}`).isWellFormed()).toBe(true);
  expect(golfCoaches(readStaff(`<h2>Men’s and Women’s Golf</h2>${row(['Ana Lee', `Coach ${'x'.repeat(300)}`])}`), false)[0]!.title.length).toBeLessThanOrEqual(200);
});

it('says when there was more on a page than it reads', () => {
  const people = (n: number) => `<table><tr><th>Name</th><th>Title</th></tr>${'<tr><td>Ana Lee</td><td>Trainer</td></tr>'.repeat(n)}</table>`;
  expect([readStaffPage(people(600)).whole, readStaffPage(people(6_000)).whole]).toEqual([true, false]);
});
