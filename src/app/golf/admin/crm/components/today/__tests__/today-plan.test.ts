import { describe, expect, it } from 'vitest';
import type { WaitingItem } from '@/lib/crm/activity-model';
import type { Coach } from '../../../crm-config';
import { lateness, morningIn, orderWaiting, pace, planToday, toFollowUp } from '../today-plan';

const now = new Date(2026, 11, 21, 8, 0);
const waiting = (over: Partial<WaitingItem>) => ({ kind: 'reply', id: 'x', coachId: null, email: 'a@x.edu', at: '2026-12-01T00:00:00Z', ...over }) as WaitingItem;
const coach = (id: string, over: Partial<Coach> = {}) => ({ id, status: 'contacted', is_archived: false, email_status: 'valid', priority: 0, next_follow_up_at: null, last_contacted_at: null, ...over }) as Coach;
const ids = (list: ReadonlyArray<{ id: string }>) => list.map((x) => x.id);

describe('orderWaiting', () => {
  it('puts a demo request before a reply before a visit, longest wait first', () => {
    expect(ids(orderWaiting([
      waiting({ id: 'visit', kind: 'visit', email: '1' }),
      waiting({ id: 'new reply', email: '2', at: '2026-12-10T00:00:00Z' }),
      waiting({ id: 'old reply', email: '3' }),
      waiting({ id: 'request', kind: 'request', email: '4', at: '2026-12-20T00:00:00Z' }),
    ]))).toEqual(['request', 'old reply', 'new reply', 'visit']);
  });

  it('lists a person once, by coach or by address', () => {
    expect(ids(orderWaiting([
      waiting({ id: '1', coachId: 'c' }), waiting({ id: '2', coachId: 'c', kind: 'visit' }),
      waiting({ id: '3', email: 'Pat@x.edu' }), waiting({ id: '4', email: ' pat@x.edu', kind: 'visit' }),
    ]))).toEqual(['1', '3']);
  });
});

describe('planToday', () => {
  const plan = (coaches: Coach[], input: Partial<Parameters<typeof planToday>[0]> = {}) => planToday({ waiting: [], tasks: [], coaches, now, ...input });

  it('never lists someone twice', () => {
    const due = { next_follow_up_at: new Date(2026, 11, 20, 9).toISOString() };
    const { followUps, noNextStep } = plan([coach('waiting', due), coach('task', due), coach('due', due), coach('idle')], {
      waiting: [waiting({ coachId: 'waiting' })], tasks: [{ coach_id: 'task' }],
    });
    expect(ids(followUps)).toEqual(['due']);
    expect(ids(noNextStep)).toEqual(['idle']);
  });

  it('counts anything due today as due, however late in the day, and nothing from tomorrow', () => {
    expect(ids(plan([
      coach('tonight', { next_follow_up_at: new Date(2026, 11, 21, 22).toISOString() }),
      coach('tomorrow', { next_follow_up_at: new Date(2026, 11, 22, 0, 1).toISOString() }),
    ]).followUps)).toEqual(['tonight']);
  });

  it('leaves out closed and archived coaches, and keeps one whose archive flag was never set', () => {
    expect(ids(plan([coach('won', { status: 'won' }), coach('gone', { is_archived: true }), coach('unset', { is_archived: null as unknown as boolean })]).noNextStep)).toEqual(['unset']);
  });

  it('does not ask for a next step with someone who can’t be emailed, but keeps a follow-up somebody planned', () => {
    const { followUps, noNextStep } = plan([
      coach('bounced', { email_status: 'bounced' }),
      coach('call them', { email_status: 'bounced', next_follow_up_at: new Date(2026, 11, 21, 9).toISOString() }),
    ]);
    expect(noNextStep).toEqual([]);
    expect(ids(followUps)).toEqual(['call them']);
  });
});

describe('dates', () => {
  it('counts lateness in calendar days', () => {
    expect(lateness(new Date(2026, 11, 20, 23).toISOString(), now)).toBe('1 day late');
    expect(lateness(new Date(2026, 11, 4, 9).toISOString(), now)).toBe('17 days late');
    expect(lateness(new Date(2026, 11, 21, 7).toISOString(), now)).toBe('Today');
  });
  it('plans a follow-up for 9 in the morning', () => {
    expect(new Date(morningIn(3, now))).toEqual(new Date(2026, 11, 24, 9));
  });
});

describe('toFollowUp', () => {
  const ago = (days: number) => new Date(now.getTime() - days * 86_400_000).toISOString();
  const written = (id: string, over: Partial<Coach> = {}) => coach(id, { email: `${id}@x.edu`, last_contacted_at: ago(10), ...over });
  const pick = (followUps: Coach[], noNextStep: Coach[] = [], signs: Parameters<typeof toFollowUp>[0]['signs'] = {}) => ids(toFollowUp({ followUps, noNextStep, signs, now: now.getTime() }));

  it('takes those due first, and only people who had an email and did nothing', () => {
    const replied = { asked_at: null, replied_at: ago(3), toured_at: null, opened_at: null };
    const opened = { ...replied, replied_at: null, opened_at: ago(3) };
    expect(pick([written('due')], [written('undated'), written('replied'), written('opened'), written('lately', { last_contacted_at: ago(2) }), written('talking', { status: 'engaged' }), written('bounced', { email_status: 'bounced' })], { replied, opened }))
      .toEqual(['due', 'undated', 'opened']);
  });

  it('offers nobody until what coaches did is known', () => {
    expect(pick([written('a')], [], null)).toEqual([]);
  });
});

it('counts the coaches contacted since midnight, and the weeks the rest will take', () => {
  const coaches = [coach('a', { last_contacted_at: new Date(2026, 11, 21, 0, 1).toISOString() }), coach('b', { last_contacted_at: new Date(2026, 11, 20, 23, 59).toISOString() })];
  expect(pace({ coaches, goal: 20, left: 753, now })).toEqual({ done: 1, days: 38 });
  expect(pace({ coaches, goal: 0, left: 753, now }).days).toBeNull();
});
