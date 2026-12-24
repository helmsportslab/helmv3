// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { addToOutbox, clearOutboxes, markOutboxEntry, outboxConversations, outboxKey, readOutbox, removeFromOutbox, waitingEntries, type OutboxEntry } from '../message-outbox';

/** MSG-1 (owner pick, 3 Dec 2026): the Messages outbox, per signed-in user and conversation, in localStorage. */
const entry = (id: string, at: string, over: Partial<OutboxEntry> = {}): OutboxEntry => ({ id, conversationId: 'c1', content: `text ${id}`, replyToId: null, createdAt: at, ...over });

beforeEach(() => window.localStorage.clear());
afterEach(() => vi.restoreAllMocks());

describe('70702 the outbox', () => {
  it('keeps entries per user and conversation, oldest first, and adding the same id twice keeps one', () => {
    expect(addToOutbox('u1', entry('b', '2026-12-03T10:02:00Z'))).toBe(true);
    expect(addToOutbox('u1', entry('a', '2026-12-03T10:01:00Z'))).toBe(true);
    expect(addToOutbox('u1', entry('a', '2026-12-03T10:01:00Z'))).toBe(true);
    addToOutbox('u2', entry('x', '2026-12-03T10:00:00Z'));
    expect(readOutbox('u1', 'c1').map((e) => e.id)).toEqual(['a', 'b']);
    expect(readOutbox('u2', 'c1').map((e) => e.id)).toEqual(['x']);
    expect(window.localStorage.getItem(outboxKey('u1', 'c1'))).toContain('"a"');
  });

  it('only waiting entries are sent by themselves, across the user’s conversations in time order', () => {
    addToOutbox('u1', entry('a', '2026-12-03T10:03:00Z'));
    addToOutbox('u1', entry('b', '2026-12-03T10:01:00Z', { conversationId: 'c2' }));
    addToOutbox('u1', entry('c', '2026-12-03T10:02:00Z'));
    markOutboxEntry('u1', 'c1', 'c', 'unknown');
    expect(outboxConversations('u1').sort()).toEqual(['c1', 'c2']);
    expect(waitingEntries('u1').map((e) => e.id)).toEqual(['b', 'a']);
    expect(readOutbox('u1', 'c1').find((e) => e.id === 'c')?.state).toBe('unknown');
    removeFromOutbox('u1', 'c1', 'a');
    removeFromOutbox('u1', 'c1', 'c');
    expect(window.localStorage.getItem(outboxKey('u1', 'c1'))).toBeNull();
  });

  it('no user, unreadable JSON or refused storage read as nothing waiting; a refused write says so', () => {
    expect(addToOutbox(null, entry('a', '2026-12-03T10:00:00Z'))).toBe(false);
    window.localStorage.setItem(outboxKey('u1', 'c1'), '{not json');
    expect(readOutbox('u1', 'c1')).toEqual([]);
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('QuotaExceededError'); });
    expect(addToOutbox('u1', entry('a', '2026-12-03T10:00:00Z'))).toBe(false);
  });

  it('clearOutboxes forgets one person’s lists and nothing else', () => {
    addToOutbox('u1', entry('a', '2026-12-03T10:00:00Z'));
    addToOutbox('u1', entry('c', '2026-12-03T10:00:00Z', { conversationId: 'c2' }));
    addToOutbox('u2', entry('b', '2026-12-03T10:00:00Z'));
    window.localStorage.setItem('ch-draft:v1:u1', 'keep');
    clearOutboxes('u1');
    expect(waitingEntries('u1')).toEqual([]);
    expect(waitingEntries('u2').map((e) => e.id)).toEqual(['b']);
    expect(window.localStorage.getItem('ch-draft:v1:u1')).toBe('keep');
  });
});
