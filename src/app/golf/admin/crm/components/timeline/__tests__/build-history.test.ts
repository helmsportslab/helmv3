import { describe, expect, it } from 'vitest';
import type { TimelineItem } from '../../../types/foundations';
import { buildHistory, outcomeLabel, summarizeHistory } from '../build-history';

const item = (over: Partial<TimelineItem>): TimelineItem => ({
  id: Math.random().toString(), source: 'contact_log', type: 'email', occurred_at: '2026-06-11T10:00:00Z',
  title: 'Email', body: null, actor_id: null, metadata: {}, ...over,
});
const email = (id: string, over: Partial<TimelineItem> = {}) => item({ id: `log-${id}`, metadata: { contact_log_id: id }, ...over });
const event = (id: string, type: string) => item({ source: 'email_event', type, metadata: { contact_log_id: id } });

describe('buildHistory', () => {
  it('folds deliveries and opens into the email they belong to', () => {
    const entries = buildHistory([email('1'), event('1', 'email.delivered'), event('1', 'email.opened'), event('1', 'email.opened'), email('2')]);
    expect(entries.map((e) => e.item.id)).toEqual(['log-1', 'log-2']);
    expect(outcomeLabel(entries[0]!.outcome!)).toBe('Opened 2 times');
    expect(entries[1]!.outcome).toBeNull();
  });

  it('keeps an event whose email is not in the list, rather than losing it', () => {
    expect(buildHistory([event('gone', 'email.bounced')])).toHaveLength(1);
  });

  it('puts a bounce ahead of an open, which a mail filter can cause', () => {
    const [entry] = buildHistory([email('1'), event('1', 'email.opened'), event('1', 'email.bounced')]);
    expect(outcomeLabel(entry!.outcome!)).toBe('Bounced, never arrived');
  });

  it('does not count a click as anything', () => {
    const [entry] = buildHistory([email('1'), event('1', 'email.clicked')]);
    expect(outcomeLabel(entry!.outcome!)).toBeNull();
  });
});

describe('summarizeHistory', () => {
  it('counts contacts, not notes or meetings still to come', () => {
    const now = Date.parse('2026-07-01T00:00:00Z');
    expect(summarizeHistory([
      email('1'), email('2', { occurred_at: '2026-06-20T10:00:00Z' }),
      item({ type: 'call' }), item({ type: 'note', occurred_at: '2026-06-30T10:00:00Z' }),
      item({ type: 'meeting', occurred_at: '2026-07-09T10:00:00Z' }),
      item({ source: 'reply', occurred_at: '2026-06-21T10:00:00Z' }), item({ source: 'demo_session' }),
    ], now)).toEqual({
      emails: 2, conversations: 1, replies: 1, demoVisits: 1,
      lastContactAt: '2026-06-20T10:00:00Z', lastReplyAt: '2026-06-21T10:00:00Z',
    });
  });

  it('has no dates for a coach nobody contacted', () => {
    expect(summarizeHistory([])).toMatchObject({ emails: 0, lastContactAt: null, lastReplyAt: null });
  });
});
