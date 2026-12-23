/**
 * Item 41: "Send and notify anyway" was lost when a file went with the message. The attachment send stores the coach's
 * flag as the text send does, and hands the stored answer (the database resets it for anyone else) to the fan-out.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  inserted: [] as Array<Record<string, unknown>>,
  stored: { id: 'msg-1', notify_anyway: true } as Record<string, unknown>,
  notify: vi.fn(async () => undefined),
}));

vi.mock('next/server', () => ({ after: (fn: () => unknown) => void fn() }));
vi.mock('@/lib/server-error-logger', () => ({ logServerError: vi.fn(async () => {}) }));
vi.mock('@/lib/admin/observed-action', () => ({ withAdminObserved: (_n: string, _m: unknown, fn: unknown) => fn }));
vi.mock('@/lib/notifications/golf-message-fanout', () => ({ notifyGolfMessageRecipients: mocks.notify }));
vi.mock('@/lib/supabase/server', () => ({
  createClient: vi.fn(async () => ({
    auth: { getUser: async () => ({ data: { user: { id: 'coach-1' } } }) },
    storage: { from: () => ({ remove: vi.fn() }) },
    from: (table: string) => {
      if (table === 'golf_conversation_participants') return { select: () => ({ eq: () => ({ eq: () => ({ single: async () => ({ data: { id: 'p-1' } }) }) }) }) };
      if (table === 'golf_messages') return { insert: (row: Record<string, unknown>) => (mocks.inserted.push(row), { select: () => ({ single: async () => ({ data: mocks.stored, error: null }) }) }) };
      if (table === 'golf_message_attachments') return { insert: async () => ({ error: null }) };
      return { update: () => ({ eq: async () => ({ error: null }) }) };
    },
  })),
}));

import { sendGolfMessageWithAttachments } from '../message-attachments';

const FILE = { fileName: 'card.jpg', fileType: 'image' as const, mimeType: 'image/jpeg', fileSize: 1024, storagePath: 'golf/c/card.jpg' };

beforeEach(() => {
  mocks.inserted = [];
  mocks.stored = { id: 'msg-1', notify_anyway: true };
  mocks.notify.mockClear();
});

describe('notify anyway on a message with a file', () => {
  it('stores the flag and tells the fan-out', async () => {
    await sendGolfMessageWithAttachments('c', 'Card', [FILE], null, undefined, undefined, { notifyAnyway: true });
    expect(mocks.inserted[0]).toMatchObject({ notify_anyway: true });
    expect(mocks.notify).toHaveBeenCalledWith('c', 'coach-1', 'Card', expect.objectContaining({ notifyAnyway: true, messageId: 'msg-1' }));
  });

  it('goes by what the database stored, which resets it for anyone but the team’s coach', async () => {
    mocks.stored = { id: 'msg-1', notify_anyway: false };
    await sendGolfMessageWithAttachments('c', 'Card', [FILE], null, undefined, undefined, { notifyAnyway: true });
    expect(mocks.notify).toHaveBeenCalledWith('c', 'coach-1', 'Card', expect.not.objectContaining({ notifyAnyway: true }));
  });

  it('without it, nothing is written or claimed', async () => {
    await sendGolfMessageWithAttachments('c', 'Card', [FILE]);
    expect(mocks.inserted[0]).not.toHaveProperty('notify_anyway');
    expect(mocks.notify).toHaveBeenCalledWith('c', 'coach-1', 'Card', expect.not.objectContaining({ notifyAnyway: true }));
  });
});
