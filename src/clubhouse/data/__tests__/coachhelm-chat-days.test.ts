import type { UIMessage } from 'ai';
import { describe, expect, it } from 'vitest';
import { createdAtOf, dayBreaks, stampCreated } from '../coachhelm-chat-days';

const msg = (id: string, role: 'user' | 'assistant', metadata?: object): UIMessage => ({ id, role, parts: [{ type: 'text', text: id }], ...(metadata ? { metadata } : {}) }) as UIMessage;

describe('day breaks (option A, BUILD step 7)', () => {
  it('stamps restored messages next to their existing metadata and leaves unknown ones alone', () => {
    const out = stampCreated([msg('a', 'user', { client_turn_id: 't1' }), msg('b', 'assistant')], [{ id: 'a', created_at: '2026-12-15T15:00:00Z' }]);
    expect(out[0]?.metadata).toEqual({ client_turn_id: 't1', createdAt: '2026-12-15T15:00:00Z' });
    expect(createdAtOf(out[0])).toBe('2026-12-15T15:00:00Z');
    expect(createdAtOf(out[1])).toBeNull();
  });

  it('labels the first page of each day in the team zone, Today and Yesterday first', () => {
    const now = new Date('2026-12-17T20:00:00Z');
    const messages = stampCreated(
      [msg('p1', 'user'), msg('p2', 'user'), msg('p3', 'user'), msg('p4', 'user'), msg('live', 'user')],
      [
        { id: 'p1', created_at: '2026-12-15T15:00:00Z' },
        { id: 'p2', created_at: '2026-12-15T18:00:00Z' },
        { id: 'p3', created_at: '2026-12-16T15:00:00Z' },
        { id: 'p4', created_at: '2026-12-17T15:00:00Z' },
      ],
    );
    const breaks = dayBreaks([{ id: 'p1' }, { id: 'p2' }, { id: 'p3' }, { id: 'p4' }, { id: 'live' }], messages, 'America/New_York', now);
    expect([...breaks]).toEqual([
      ['p1', 'Tue, Dec 15'],
      ['p3', 'Yesterday'],
      ['p4', 'Today'],
    ]);
  });

  it('breaks on the team zone midnight, not UTC', () => {
    const messages = stampCreated([msg('a', 'user'), msg('b', 'user')], [{ id: 'a', created_at: '2026-12-16T03:00:00Z' }, { id: 'b', created_at: '2026-12-16T12:00:00Z' }]);
    // 03:00Z is 10pm Dec 15 in New York, 12:00Z is Dec 16.
    const breaks = dayBreaks([{ id: 'a' }, { id: 'b' }], messages, 'America/New_York', new Date('2026-12-20T12:00:00Z'));
    expect([...breaks.values()]).toEqual(['Tue, Dec 15', 'Wed, Dec 16']);
  });
});
