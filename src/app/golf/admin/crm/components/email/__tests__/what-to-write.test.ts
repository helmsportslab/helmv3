import { describe, expect, it } from 'vitest';
import type { CrmEmailTemplate } from '@/app/golf/actions/crm-templates';
import type { WaitingItem } from '@/lib/crm/activity-model';
import { NO_SETTINGS } from '@/lib/crm/settings';
import type { Coach } from '../../../crm-config';
import { fitting, isTalking, readyId, startWith, usualDays, wordsFor } from '../what-to-write';

const NOW = Date.parse('2026-12-22T15:00:00Z');
const ago = (days: number) => new Date(NOW - days * 86_400_000).toISOString();
const coach = (status: Coach['status'], over: Partial<Coach> = {}) => ({ status, last_contacted_at: ago(20), next_follow_up_at: null, ...over }) as Coach;
const waiting = (kind: WaitingItem['kind'], text = '') => ({ kind, text, at: ago(2) }) as WaitingItem;
const template = (over: Partial<CrmEmailTemplate>) => ({ id: 't1', category: 'follow_up', is_default: true, format: 'text', subject: 'S', body: 'B', ...over }) as CrmEmailTemplate;

describe('the email that fits', () => {
  it('answers what they did before anything else', () => {
    const now = (w: WaitingItem) => fitting({ coach: coach('contacted'), waiting: w }, NOW).id;
    expect([now(waiting('request')), now(waiting('visit')), now(waiting('reply', 'How much is it?')), now(waiting('reply', 'Sounds good'))]).toEqual(['demo-request', 'after-tour', 'price', 'answer']);
  });
  it('doesn’t take a price in our own quoted email for their question', () => {
    expect(fitting({ coach: null, waiting: waiting('reply', 'Sounds good\n\nOn Mon, Jun 1 A <a@x.test> wrote:\n> Ask me about pricing') }, NOW).id).toBe('answer');
  });
  it('follows where they stand, and starts over after two months of silence', () => {
    expect(fitting({ coach: coach('new_lead') }, NOW).id).toBe('first-email');
    expect(fitting({ coach: coach('contacted') }, NOW).id).toBe('no-reply');
    expect(fitting({ coach: coach('contacted', { last_contacted_at: ago(200) }) }, NOW).id).toBe('new-season');
  });
});

it('takes “talking” at its word only for someone who did something', () => {
  const engaged = { coach: coach('engaged') };
  expect([fitting(engaged, NOW).id, isTalking(engaged)]).toEqual(['check-back', true]);
  expect([fitting({ ...engaged, interested: true }, NOW).id, isTalking({ ...engaged, interested: true })]).toEqual(['check-back', true]);
  expect([fitting({ ...engaged, interested: false }, NOW).id, isTalking({ ...engaged, interested: false })]).toEqual(['no-reply', false]);
});

describe('what the window opens on', () => {
  it('prefers your usual template, but never one that is HTML code', () => {
    const reader = { coach: coach('contacted', { last_contacted_at: new Date().toISOString() }) };
    expect(startWith(reader, [template({})], null)).toBe('t1');
    expect(startWith(reader, [template({ format: 'html' })], null)).toBe(readyId({ id: 'no-reply' }));
  });
  it('uses the template picked for first emails only for a first email', () => {
    expect(startWith({ coach: coach('new_lead') }, [], 'mine')).toBe('mine');
    expect(startWith({ coach: coach('engaged') }, [], 'mine')).not.toBe('mine');
  });
  it('says sorry for a late answer', () => {
    const late = wordsFor(readyId({ id: 'answer' }), [], NO_SETTINGS, { at: ago(9) }, NOW);
    expect(late.body).toContain('sorry');
    expect(wordsFor(readyId({ id: 'answer' }), [], NO_SETTINGS, { at: ago(1) }, NOW).body).not.toContain('sorry');
  });
});

it('reminds in a week, unless a day is set or nobody has to chase them', () => {
  expect([usualDays(coach('contacted'), NOW), usualDays(coach('contacted', { next_follow_up_at: ago(-3) }), NOW), usualDays(coach('contacted', { next_follow_up_at: ago(3) }), NOW), usualDays(coach('won'), NOW), usualDays(null, NOW)]).toEqual([7, 0, 7, 0, 0]);
});
