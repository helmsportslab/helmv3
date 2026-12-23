/**
 * EAR-C64: a message marked `is_test` (what a check run leaves behind) is not part of anyone's conversation. It is left
 * out of the thread, of what arrives while the thread is open, and of the unread count. The fake database applies the
 * `eq` filters it is given, so a read that never asks for the mark gets the marked row back.
 */
import { act, renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

type Row = Record<string, unknown>;
type Handler = (payload: { new: Row }) => void;
const CONVERSATION = 'conversation-1';
const db = vi.hoisted(() => ({ rows: [] as Record<string, unknown>[], on: {} as Record<string, unknown> }));

function client() {
  return {
    auth: { getUser: async () => ({ data: { user: { id: 'viewer' } }, error: null }) },
    storage: { from: () => ({ remove: vi.fn() }) },
    rpc: async () => ({ data: [], error: null }),
    from: (table: string) => {
      const keep: ((row: Row) => boolean)[] = [];
      const chain: Row = {};
      for (const method of ['in', 'not', 'gt', 'is', 'or', 'order', 'limit', 'range', 'single', 'maybeSingle', 'select']) chain[method] = () => chain;
      chain.eq = (column: string, value: unknown) => { keep.push((row) => !(column in row) || row[column] === value); return chain; };
      chain.neq = (column: string, value: unknown) => { keep.push((row) => row[column] !== value); return chain; };
      chain.then = (resolve: (value: unknown) => unknown) => {
        const data = table === 'golf_messages' ? db.rows.filter((row) => keep.every((test) => test(row))) : [];
        return Promise.resolve({ data, count: data.length, error: null }).then(resolve);
      };
      return chain;
    },
    channel: () => {
      const channel = {
        on: (_kind: string, filter: { table?: string; event?: string }, callback: Handler) => {
          if (filter.table === 'golf_messages' && filter.event) db.on[filter.event] = callback;
          return channel;
        },
        subscribe: () => channel,
        send: vi.fn(),
      };
      return channel;
    },
    removeChannel: vi.fn(),
  };
}

vi.mock('@/lib/supabase/client', () => ({ createClient: () => client() }));
vi.mock('@/app/golf/actions/messages', () => ({
  getGolfActiveTeamConversationIds: async () => null,
  getGolfConversationParticipantIdentities: async () => ({ participants: [] }),
  markGolfMessagesAsRead: async () => ({ success: true }),
  sendGolfMessage: vi.fn(), sendGolfMessageWithAttachments: vi.fn(), updateGolfMessage: vi.fn(), deleteGolfMessage: vi.fn(),
}));
vi.mock('@/lib/observability/supabase/realtime', () => ({ observeRealtimeChannel: (channel: unknown) => channel }));
vi.mock('@/lib/error-logging', () => ({ logError: vi.fn() }));
vi.mock('@/lib/storage/attachments', () => ({ uploadAttachment: vi.fn(), STORAGE_BUCKET: 'golf-attachments' }));

import { __resetCachedResourcesForTests } from '@/lib/golf/client-resource-cache';
import { countUnreadMessages } from '@/lib/golf/unread-message-count';
import { useGolfMessages } from '../use-golf-messages';

const message = (id: string, minute: number, is_test: boolean): Row => ({
  id, conversation_id: CONVERSATION, sender_id: 'coach', content: `Message ${id}`, created_at: `2026-12-20T12:0${minute}:00Z`,
  is_deleted: false, is_test, edited_at: null, kind: 'text', payload: null,
});

beforeEach(() => {
  __resetCachedResourcesForTests();
  window.sessionStorage.clear();
  db.on = {};
  db.rows = [message('real-1', 1, false), message('marked', 2, true), message('real-2', 3, false)];
});

async function openThread() {
  const hook = renderHook(() => useGolfMessages(CONVERSATION, 'viewer', { deferMarkRead: true }));
  await waitFor(() => expect(hook.result.current.loading).toBe(false));
  return hook;
}
const ids = (hook: Awaited<ReturnType<typeof openThread>>) => hook.result.current.messages.map((m) => m.id).sort();

describe('a message marked as a test stays out of the conversation (EAR-C64)', () => {
  it('shows every message but the marked one', async () => {
    expect(ids(await openThread())).toEqual(['real-1', 'real-2']);
  });

  it('leaves out one that arrives while the thread is open, and drops one marked later', async () => {
    const hook = await openThread();
    act(() => (db.on.INSERT as Handler)({ new: message('marked-live', 4, true) }));
    expect(ids(hook)).toEqual(['real-1', 'real-2']);
    act(() => (db.on.INSERT as Handler)({ new: message('real-3', 5, false) }));
    expect(ids(hook)).toEqual(['real-1', 'real-2', 'real-3']);
    act(() => (db.on.UPDATE as Handler)({ new: message('real-3', 5, true) }));
    expect(ids(hook)).toEqual(['real-1', 'real-2']);
  });

  it('does not count it as unread on the badge', async () => {
    const row = { conversation_id: CONVERSATION, last_read_at: null, hidden_at: null };
    expect(await countUnreadMessages(client() as never, 'viewer', [row as never])).toBe(2);
  });
});
