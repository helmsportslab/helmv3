// The filters behind Coaches, its ready-made lists, their counts, and who a sequence adds.
import { describe, expect, it } from 'vitest';
import type { CoachSigns } from '@/lib/crm/coach-signs';
import type { Coach } from '../../../crm-config';
import { READY_LISTS } from '../../segments/ready-lists';
import { DEFAULT_FILTERS } from '../../filters';
import { needsSigns, pickCoaches } from '../pick-coaches';

const coach = (id: string, over: Partial<Coach> = {}) => ({ id, name: id, school: 'Lakeside', status: 'contacted', priority: 0, is_starred: false, last_contacted_at: '2026-06-01T00:00:00Z', next_follow_up_at: null, updated_at: '2026-06-01T00:00:00Z', assigned_to: null, ...over }) as Coach;
const did = (over: Partial<CoachSigns>): CoachSigns => ({ asked_at: null, replied_at: null, toured_at: null, opened_at: null, ...over });
const signs = { wrote: did({ replied_at: '2026-06-02T00:00:00Z', opened_at: '2026-06-02T00:00:00Z' }), opened: did({ opened_at: '2026-06-02T00:00:00Z' }), customer: did({ asked_at: '2026-06-02T00:00:00Z' }) };
const coaches = [
  coach('wrote', { next_follow_up_at: '2027-01-01T00:00:00Z' }), coach('opened', { next_follow_up_at: '2027-01-01T00:00:00Z' }), coach('customer', { status: 'won' }),
  coach('waiting'), coach('fresh', { status: 'new_lead', last_contacted_at: null }),
];
const list = (id: string) => pickCoaches(coaches, READY_LISTS.find((l) => l.id === id)!.filters, 'all', { signs, enrollments: {} }).map((c) => c.id);

describe('the ready-made lists', () => {
  it('holds who each one says it does', () => {
    expect(list('interested')).toEqual(['wrote']);
    expect(list('opened')).toEqual(['opened']);
    expect(list('no-next-step')).toEqual(['waiting']);
    expect(list('never-contacted')).toEqual(['fresh']);
  });
  it('waits for what coaches did only where the list needs it', () => {
    expect(READY_LISTS.filter((l) => needsSigns(l.filters)).map((l) => l.id)).toEqual(['interested', 'opened']);
  });
});

it('puts starred coaches first, then priority, and keeps to one owner', () => {
  const all = [coach('low'), coach('high', { priority: 2 }), coach('star', { is_starred: true }), coach('mine', { assigned_to: 'nick' as Coach['assigned_to'] })];
  const pick = (owner: Parameters<typeof pickCoaches>[2]) => pickCoaches(all, DEFAULT_FILTERS, owner, { signs: {}, enrollments: {} }).map((c) => c.id);
  expect(pick('all').slice(0, 2)).toEqual(['star', 'high']);
  expect(pick('unassigned')).not.toContain('mine');
});
