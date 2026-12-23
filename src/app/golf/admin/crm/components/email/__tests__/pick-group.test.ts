import { describe, expect, it } from 'vitest';
import type { Coach } from '../../../crm-config';
import { greetingIn } from '../greeting';
import { pickGroup } from '../pick-group';

const NOW = Date.parse('2026-12-22T12:00:00Z');
const daysAgo = (n: number) => new Date(NOW - n * 86_400_000).toISOString();
const coach = (id: string, over: Partial<Coach> = {}) => ({ id, name: `Alex ${id}`, email: `${id}@x.edu`, email_status: 'valid', school: `School ${id}`, division: 'D3', status: 'contacted', is_primary_contact: true, is_archived: false, last_contacted_at: null, ...over }) as Coach;
const ask = { division: 'all', restDays: 14, mainOnly: true, most: 100 };
const ids = (list: Coach[]) => list.map((c) => c.id);

describe('who a mass email goes to', () => {
  it('leaves out customers, the unsubscribed, the lately contacted, assistants and anyone without an address', () => {
    const people = [
      coach('ok'), coach('customer', { status: 'won' }), coach('stopped', { email_status: 'unsubscribed' }), coach('lately', { last_contacted_at: daysAgo(3) }),
      coach('assistant', { is_primary_contact: false }), coach('nowhere', { email: null }), coach('gone', { is_archived: true }),
    ];
    expect(ids(pickGroup(people, ask, {}, NOW).fits)).toEqual(['ok']);
    expect(ids(pickGroup(people, { ...ask, restDays: 0, mainOnly: false }, {}, NOW).fits).sort()).toEqual(['assistant', 'lately', 'ok']);
    expect(ids(pickGroup(people, ask, { customers: true }, NOW).fits)).toContain('customer');
  });
  it('gives it to whoever has waited longest, so tomorrow reaches the next ones', () => {
    const people = [coach('month', { last_contacted_at: daysAgo(30) }), coach('year', { last_contacted_at: daysAgo(365) }), coach('never')];
    const { fits, gets } = pickGroup(people, { ...ask, most: 2 }, {}, NOW);
    expect(fits).toHaveLength(3);
    expect(ids(gets)).toEqual(['never', 'year']);
  });
  it('never sends twice to one address', () => {
    expect(ids(pickGroup([coach('a', { email: 'Golf@x.edu' }), coach('b', { email: 'golf@x.edu' })], ask, {}, NOW).gets)).toEqual(['a']);
  });
  it('knows a coach by their address and a customer by their school', () => {
    const everybody = [
      coach('won', { status: 'won', school: 'State U' }), coach('assistant', { school: ' state u', is_primary_contact: false }),
      coach('old', { email: 'same@x.edu', last_contacted_at: daysAgo(1) }), coach('new', { email: 'Same@x.edu' }),
      coach('stopped', { email: 'no@x.edu', email_status: 'unsubscribed' }), coach('again', { email: 'no@x.edu' }), coach('ok'),
    ];
    // The list itself may not have the record that says no.
    const from = everybody.filter((c) => ['assistant', 'new', 'again', 'ok'].includes(c.id));
    expect(ids(pickGroup(from, { ...ask, mainOnly: false }, { everybody }, NOW).fits)).toEqual(['ok']);
  });
  it('keeps to one division', () => {
    expect(ids(pickGroup([coach('a'), coach('b', { division: 'D1' })], { ...ask, division: 'D1' }, {}, NOW).gets)).toEqual(['b']);
  });
});

describe('how each email starts', () => {
  const reed = coach('r', { name: 'Dr. Alex Van Reed, Ph.D.' });
  it.each([
    ['a plain email', { subject: '', body: 'Hi Coach {last_name|},\n\nHello.', format: 'text' as const }, 'Hi Coach Van Reed,'],
    ['a Helm letter, which Helm greets', { subject: '', body: 'Hello.', format: 'plain' as const }, 'Coach Van Reed,'],
    ['a design, under its headline', { subject: '', body: '<html><body><h1>News</h1><p>Hi Coach {last_name|},</p><p>Hello.</p></body></html>', format: 'html' as const }, 'Hi Coach Van Reed,'],
    ['one that greets nobody', { subject: '', body: 'A quick note for {school}.', format: 'text' as const }, 'A quick note for School r.'],
  ])('%s', (_name, words, line) => expect(greetingIn(words)(reed)).toBe(line));
});
