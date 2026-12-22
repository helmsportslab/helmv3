import { describe, expect, it } from 'vitest';
import type { CoachUpdate } from '@/app/golf/actions/crm-coach-pages';
import type { Coach } from '../../../crm-config';
import { countDuplicates, isOddTitle, movedFrom, numbersOnFile, renamed, sharedNumbers, withUpdates } from '../coach-checks';

const coach = (id: string, over: Partial<Coach> = {}) => ({ id, name: `Coach ${id}`, school: 'Lakeside', title: null, email: `${id}@example.edu`, phone: null, ...over }) as Coach;
const update = (kind: CoachUpdate['kind'], over: Partial<CoachUpdate> = {}): CoachUpdate => ({ id: `u-${kind}`, kind, coach_id: 'a', school: 'Lakeside', old_value: null, new_value: null, person: null, page_url: 'https://example.edu/staff', seen_at: '2026-12-22T12:00:00Z', ...over });

it('counts each set of duplicates once', () => {
  expect(countDuplicates([coach('a', { email: 'X@example.edu' }), coach('b', { email: 'x@example.edu ' }), coach('c')])).toBe(1);
  expect(countDuplicates([coach('a', { name: 'Sam Fairway' }), coach('b', { name: 'sam fairway', school: 'lakeside ' })])).toBe(1);
  expect(countDuplicates([coach('a', { name: 'Sam', email: 'x@example.edu' }), coach('b', { name: 'Sam', email: 'x@example.edu' })])).toBe(1);
  expect(countDuplicates([coach('a', { email: null }), coach('b', { email: null })])).toBe(0);
});

it('puts a number used at two schools before an office line, and ignores an extension', () => {
  const shared = sharedNumbers([coach('a', { phone: '555-255-0111' }), coach('b', { phone: '(555) 255-0111 x2' }), coach('c', { phone: '555-255-0112' }), coach('d', { phone: '555.255.0112', school: 'Hillside' }), coach('e', { phone: '8219' }), coach('f', { phone: '8219' })]);
  expect(shared.map((s) => [s.coaches.map((c) => c.id), s.acrossSchools])).toEqual([[['c', 'd'], true], [['a', 'b'], false]]);
});

it.each([['Head Coach sam@example.edu', true], ['Head Coach | Third Season', true], ['Men\'s Golf Head Men\'s Golf Coach', true], ['Head Coach 555-0111', true], ['Head Men\'s & Women\'s Golf Coach', false], ['Assistant Coach and Director of Operations', false], ['Director of Athletics/Assistant Golf Coach', false], [null, false]])('an odd title? %s', (title, odd) => expect(isOddTitle(title)).toBe(odd));

it('says when a new coach is on file at another school', () => {
  const person = { name: 'Bill Tee', title: 'Head Golf Coach', email: null, phone: null, cell: null, likelyCell: null, role: 'head_coach', program: 'both' as const, division: 'D3', conference: null, newSchool: false };
  const from = movedFrom([coach('a', { name: 'William Tee', school: 'Hillside' }), coach('b', { name: 'Ann Tee', school: 'Hillside' })]);
  expect(from(update('new_coach', { coach_id: null, person }))?.id).toBe('a');
  expect(from(update('new_coach', { coach_id: null, person: { ...person, name: 'Jo Rough' } }))).toBeNull();
  expect(from(update('new_coach', { coach_id: null, person, school: 'Hillside' }))).toBeNull();
});

it('pairs a coach the page leaves out with a new one of the same first name', () => {
  const person = { name: 'Rosa B. Rough', title: 'Assistant Coach', email: null, phone: null, cell: null, likelyCell: null, role: 'assistant_coach', program: 'both' as const, division: 'D1', conference: null, newSchool: false };
  const files = new Map([['a', coach('a', { name: 'Rosa Pin' })], ['b', coach('b', { name: 'Tom Pin' })]]);
  const gone = { ...update('not_listed', { coach_id: 'a' }), id: 'gone' };
  const added = { ...update('new_coach', { coach_id: null, person }), id: 'new' };
  expect([...renamed([gone, added], files)]).toEqual([['gone', 'Rosa B. Rough'], ['new', 'Rosa Pin']]);
  expect(renamed([{ ...gone, coach_id: 'b' }, added], files).size).toBe(0);
  expect(renamed([{ ...gone, new_value: 'Athletic Trainer' }, added], files).size).toBe(0);
  expect(renamed([gone, { ...added, school: 'Elsewhere' }], files).size).toBe(0);
});

describe('what was approved shows in the list', () => {
  const list = [coach('a'), coach('b')];
  it('fills in the coach', () => {
    const [a, b] = withUpdates(list, [update('phone', { new_value: '555-255-0111' }), update('cell', { new_value: '555-255-0112' }), update('program', { new_value: 'womens' }), update('title', { new_value: 'Head Coach', person: { role: 'head_coach' } })]);
    expect(a).toMatchObject({ phone: '555-255-0111', cell_phone: '555-255-0112', title: 'Head Coach', role_level: 'head_coach', program: 'womens' });
    expect(b).toBe(list[1]);
  });
  it('takes out one who was archived, and leaves the list be when nothing was', () => {
    expect(withUpdates(list, [update('not_listed')]).map((c) => c.id)).toEqual(['b']);
    expect(withUpdates(list, [])).toBe(list);
  });
});

it('counts the numbers on file for each team, and a coach of both in each', () => {
  const list = [coach('a', { program: 'mens', phone: '555-255-0111' }), coach('b', { program: 'both', phone: '555-255-0112', cell_phone: '555-255-0113' }), coach('c', { program: 'womens' })];
  expect(numbersOnFile(list)).toEqual([{ team: 'mens', total: 2, cell: 1, phone: 1, neither: 0 }, { team: 'womens', total: 2, cell: 1, phone: 0, neither: 1 }]);
});
