import { describe, expect, it } from 'vitest';
import type { Coach } from '../../../crm-config';
import { reachOut } from '../reach-out';

const NOW = Date.parse('2026-12-22T15:00:00Z');
const coach = (id: string, over: Partial<Coach> = {}) => ({ id, name: id, school: `School ${id}`, email: `${id}@x.edu`, email_status: 'valid', status: 'new_lead', priority: 0, conference: 'Far', division: 'D1', role_level: 'head_coach', is_primary_contact: true, last_contacted_at: null, ...over }) as Coach;
const ids = (coaches: Coach[], more: Partial<Parameters<typeof reachOut>[0]> = {}) => reachOut({ coaches, now: NOW, ...more }).map((r) => r.coach.id);

describe('who to write to next', () => {
  it('puts a conference with customers first, unless a priority was set by hand', () => {
    const won = coach('won', { status: 'won', conference: 'ODAC' });
    expect(ids([won, coach('far'), coach('near', { conference: 'ODAC' })])).toEqual(['near', 'far']);
    expect(ids([won, coach('hot', { priority: 2 }), coach('near', { conference: 'ODAC' })])).toEqual(['hot', 'near']);
  });
  it('writes to one person at a school, never an assistant', () => {
    expect(ids([coach('assistant', { school: 'S', role_level: 'assistant_coach' }), coach('head', { school: 'S' }), coach('director', { school: 'S', role_level: 'director', is_primary_contact: false })])).toEqual(['head']);
    expect(ids([coach('assistant', { role_level: 'assistant_coach' })])).toEqual([]);
  });
  it('leaves out who can’t be emailed or was contacted this week', () => {
    expect(ids([coach('a', { email: null }), coach('b', { email_status: 'bounced' }), coach('c', { email: 'not an address' }), coach('d', { last_contacted_at: '2026-12-20T00:00:00Z' }), coach('e', { status: 'contacted' }), coach('ok')])).toEqual(['ok']);
  });
  it('leaves a school alone while a sequence is writing to anyone there', () => {
    const both = [coach('a', { school: 'S' }), coach('b', { school: 'S', is_primary_contact: false })];
    expect(ids(both, { enrollments: { b: { status: 'active', next_send_at: '2026-12-25T00:00:00Z' } } })).toEqual([]);
  });
});
