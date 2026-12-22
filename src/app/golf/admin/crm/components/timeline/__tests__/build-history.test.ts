import { describe, expect, it } from 'vitest';
import type { TimelineItem } from '../../../types/foundations';
import { buildHistory, oneParagraph, outcomeLabel, pickHistory, stageItems, summarizeHistory, totals } from '../build-history';

const item = (over: Partial<TimelineItem>): TimelineItem => ({
  id: Math.random().toString(), source: 'contact_log', type: 'email', occurred_at: '2026-06-11T10:00:00Z',
  title: 'Email', body: null, actor_id: null, metadata: {}, ...over,
});
const email = (id: string, over: Partial<TimelineItem> = {}) => item({ id: `log-${id}`, metadata: { contact_log_id: id }, ...over });
/** An hour after the email arrived, unless it says when. */
const event = (id: string, type: string, occurred_at = type === 'email.delivered' ? '2026-06-11T10:00:05Z' : '2026-06-11T11:00:00Z') =>
  item({ source: 'email_event', type, occurred_at, metadata: { contact_log_id: id } });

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

  it('says a link was pressed when a person pressed it', () => {
    const [entry] = buildHistory([email('1'), event('1', 'email.delivered'), event('1', 'email.clicked')]);
    expect(outcomeLabel(entry!.outcome!)).toBe('Clicked a link');
  });

  it('does not count a mail scanner’s open or click as anything', () => {
    const [entry] = buildHistory([email('1'), event('1', 'email.delivered'), event('1', 'email.opened', '2026-06-11T10:00:20Z'), event('1', 'email.clicked', '2026-06-11T10:00:25Z')]);
    expect(outcomeLabel(entry!.outcome!)).toMatch(/^Delivered/);
  });

  it('does not count a click it cannot time', () => {
    const [entry] = buildHistory([email('1'), event('1', 'email.clicked')]);
    expect(outcomeLabel(entry!.outcome!)).not.toMatch(/Clicked/);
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

describe('what a history shows', () => {
  const task = (status: string) => item({ id: status, source: 'task', type: 'call', metadata: { status } });
  const note = (id: string, is_pinned = false) => item({ id, source: 'note', type: 'note', metadata: { is_pinned } });
  const ids = (filter: Parameters<typeof pickHistory>[1], items: TimelineItem[]) => pickHistory(buildHistory(items), filter).map((e) => e.item.id);

  it('puts pinned notes first, and leaves open tasks to their own list', () => {
    expect(ids('all', [email('1'), task('pending'), task('completed'), note('n'), note('pinned', true)])).toEqual(['pinned', 'log-1', 'completed', 'n']);
  });

  it('counts a note written in the contact log as a note, not as contact', () => {
    const items = [email('1'), item({ id: 'logged note', type: 'note' }), note('n'), task('completed')];
    expect(ids('contact', items)).toEqual(['log-1']);
    expect(ids('notes', items)).toEqual(['logged note', 'n']);
    expect(ids('tasks', items)).toEqual(['completed']);
  });

  it('shows a move between stages, and not the row that only marks when tracking began', () => {
    const row = (from_status: string | null) => ({ from_status, to_status: 'engaged', changed_at: '2026-08-01T00:00:00Z', source: 'manual' }) as Parameters<typeof stageItems>[0][number];
    expect(stageItems([row(null), row('contacted')], (s) => s.toUpperCase()).map((i) => i.title)).toEqual(['Moved from CONTACTED to ENGAGED']);
  });

  it('adds it up in words, and says nothing for nobody', () => {
    expect(totals(summarizeHistory([email('1'), email('2'), item({ type: 'call' }), item({ source: 'reply' })]))).toBe('2 emails, 1 call or meeting, 1 reply');
    expect(totals(summarizeHistory([]))).toBeUndefined();
  });

  it('closes up blank lines in a preview', () => {
    expect(oneParagraph('Hi Pat,\n\n\n  Thanks.\nNick\n')).toBe('Hi Pat,\nThanks.\nNick');
  });
});
