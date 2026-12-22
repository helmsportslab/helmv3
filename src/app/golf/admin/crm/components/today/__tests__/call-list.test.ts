import { describe, expect, it } from 'vitest';
import type { SignsByCoach } from '@/lib/crm/coach-signs';
import type { Coach } from '../../../crm-config';
import { callList, dialable, numberFor, workday } from '../call-list';

const NOW = Date.parse('2026-12-22T15:00:00Z');
let n = 0;
const coach = (id: string, over: Partial<Coach> = {}) => ({ id, name: id, school: `School ${id}`, email: `${id}@x.edu`, phone: `555-010-${String(1000 + (n += 1))}`, email_status: 'valid', status: 'contacted', priority: 0, conference: 'Far', division: 'D3', role_level: 'head_coach', is_primary_contact: true, is_archived: false, next_follow_up_at: null, last_contacted_at: '2026-11-20T00:00:00Z', ...over }) as Coach;
const none = { asked_at: null, replied_at: null, toured_at: null, opened_at: null };
const list = (coaches: Coach[], more: Partial<Parameters<typeof callList>[0]> = {}) => callList({ coaches, signs: {}, now: NOW, ...more });
const ids = (...args: Parameters<typeof list>) => list(...args).map((r) => r.coach.id);

describe('who to ring', () => {
  it('starts with who did something, then who an email can’t reach, then who never answered, then who is new', () => {
    const signs: SignsByCoach = { opened: { ...none, opened_at: '2026-12-20T00:00:00Z' }, toured: { ...none, toured_at: '2026-06-01T00:00:00Z' } };
    const rows = list([
      coach('new', { status: 'new_lead', last_contacted_at: null }), coach('quiet'), coach('noemail', { email: null, status: 'new_lead', last_contacted_at: null }),
      coach('bounced', { email_status: 'bounced' }), coach('opened'), coach('toured'),
    ], { signs });
    expect(rows.map((r) => r.coach.id)).toEqual(['toured', 'opened', 'bounced', 'noemail', 'quiet', 'new']);
    expect(rows.map((r) => r.why)).toEqual([expect.stringContaining('Toured the demo'), expect.stringContaining('Opened an email'), 'Their email bounced', 'No email address on file', expect.stringContaining('Last contacted'), expect.stringContaining('Never contacted')]);
  });

  it.each<[string, Partial<Coach>]>([
    ['no phone', { phone: null }],
    ['only an extension', { phone: 'x4412' }],
    ['an assistant', { role_level: 'assistant_coach' }],
    ['a customer', { status: 'won' }],
    ['a no', { status: 'lost' }],
    ['archived', { is_archived: true }],
    ['asked us to stop', { email_status: 'unsubscribed' }],
    ['reported us as spam', { email_status: 'complained' }],
    ['a next step already', { next_follow_up_at: '2026-12-28T14:00:00Z' }],
    ['heard from us this week', { last_contacted_at: '2026-12-20T00:00:00Z' }],
  ])('leaves out: %s', (_why, over) => expect(ids([coach('a', over)])).toEqual([]));

  it('leaves out who booked a time, who is higher up the page, and schools that are customers', () => {
    expect(ids([coach('a')], { signs: { a: { ...none, meeting_at: '2026-12-29T00:00:00Z' } } })).toEqual([]);
    // One that is over is no reason to stop calling.
    expect(ids([coach('a')], { signs: { a: { ...none, booked_at: '2026-10-01T00:00:00Z' } } })).toEqual(['a']);
    expect(ids([coach('a')], { exclude: new Set(['a']) })).toEqual([]);
    expect(ids([coach('won', { school: 'S', status: 'won' }), coach('a', { school: ' s ' })])).toEqual([]);
  });

  it.each<[string, Partial<Coach>, Partial<Parameters<typeof callList>[0]>?]>([
    ['was just rung', { last_contacted_at: '2026-12-22T14:00:00Z' }],
    ['has a next step', { next_follow_up_at: '2026-12-28T14:00:00Z' }],
    ['is higher up the page', {}, { exclude: new Set(['a']) }],
    ['has a meeting coming', {}, { signs: { a: { ...none, meeting_at: '2026-12-29T00:00:00Z' } } }],
  ])('leaves a colleague alone on the same phone or at the same school when one %s', (_why, over, more) => {
    expect(ids([coach('a', { school: 'S', ...over }), coach('b', { school: 'S' })], more)).toEqual([]);
    expect(ids([coach('a', { phone: '(555) 010-9999', ...over }), coach('b', { phone: '555.010.9999' })], more)).toEqual([]);
  });

  it('rings a school and a phone number once, and stops at eight', () => {
    expect(ids([coach('a', { school: 'S', priority: 2 }), coach('b', { school: 'S' })])).toEqual(['a']);
    expect(ids([coach('a', { phone: '(555) 010-9999', priority: 2 }), coach('b', { phone: '+1 555.010.9999' })])).toEqual(['a']);
    expect(ids([coach('a', { cell_phone: '555-010-7777', phone: '(555) 010-9999', priority: 2 }), coach('b', { phone: '555.010.9999' })])).toEqual(['a']);
    expect(ids(Array.from({ length: 12 }, (_, i) => coach(`c${i}`)))).toHaveLength(8);
  });
});

it('reads a number the ways colleges write them', () => {
  expect(['555-010-1234', '+1 (555) 010-1234', '555.010.1234 x22', '555-010-1234 ext. 9', '010-1234', '', null].map(dialable)).toEqual(['5550101234', '5550101234', '5550101234', '5550101234', null, null, null]);
});

it('rings the cell where there is one, and a coach who only has a cell', () => {
  expect(numberFor(coach('a', { cell_phone: '555-010-7777' }))).toBe('555-010-7777');
  expect(numberFor(coach('a', { cell_phone: null, phone: '555-010-1234' }))).toBe('555-010-1234');
  expect(callList({ coaches: [coach('a', { phone: null, cell_phone: '555-010-7777' })], signs: {} }).map((row) => row.coach.id)).toEqual(['a']);
});

it('comes back on a working day', () => {
  expect(workday(2, new Date(2026, 11, 22))).toBe('2026-12-24');
  expect(workday(2, new Date(2026, 11, 24))).toBe('2026-12-28');
});
