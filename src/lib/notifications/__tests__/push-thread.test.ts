import { describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

import { generatePushPayload, pushThread } from '../push';

/** app-store-29: every push has a stack to join and a title that says who or what it is from. */
describe('push stacks and titles', () => {
  it('two messages from one chat share a stack, and another chat has its own', () => {
    const first = { conversationId: 'c-1', senderName: 'Avery Lane', preview: 'Hi' };
    const second = { conversationId: 'c-1', senderName: 'Sam Reed', preview: 'Hello' };
    expect(pushThread('new_message', first)).toBe(pushThread('new_message', second));
    expect(pushThread('new_message', { ...first, conversationId: 'c-2' })).not.toBe(pushThread('new_message', first));
    expect(generatePushPayload('new_message', first).title).toBe('Message from Avery Lane');
  });

  it('an event reminder stacks with its event', () => {
    expect(pushThread('event_rsvp_reminder', { eventId: 'e-1' })).toBe('event:e-1');
    expect(pushThread('event_rsvp_reminder', {})).toBe('events');
  });

  it('one practice plan stacks with itself', () => {
    expect(pushThread('practice_plan', { url: '/golf/dashboard/practice/plan/p-1' })).toBe('practice:p-1');
  });

  it('no kind falls back to the company name', () => {
    for (const type of ['watchlist_add', 'pipeline_stage_change', 'camp_registration', 'profile_view'] as const) {
      const { title } = generatePushPayload(type, {});
      expect(title).toBeTruthy();
      expect(title).not.toMatch(/helm/i);
    }
    expect(generatePushPayload('round_submitted', { playerName: 'Avery Lane', totalScore: 72 }).title).toBe('Round from Avery Lane');
    expect(generatePushPayload('team_announcement', { title: 'Bus at 6', teamName: 'Pine Valley' }).title).toBe('Announcement from Pine Valley');
  });
});
